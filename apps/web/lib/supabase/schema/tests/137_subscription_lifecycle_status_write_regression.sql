-- Run only against an isolated local Supabase database after applying the
-- numbered schema patches, including migration 137. Every fixture and test
-- trigger is rolled back at the end of this script.
BEGIN;

CREATE SCHEMA retivox_lifecycle_test;

CREATE TABLE retivox_lifecycle_test.lifecycle_write_audit (
  table_name text NOT NULL,
  record_id uuid NOT NULL,
  business_id uuid NOT NULL
);

CREATE FUNCTION retivox_lifecycle_test.audit_subscription_status_write()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  INSERT INTO retivox_lifecycle_test.lifecycle_write_audit(table_name, record_id, business_id)
  VALUES ('subscriptions', NEW.id, NEW.business_id);
  RETURN NEW;
END;
$$;

CREATE FUNCTION retivox_lifecycle_test.audit_business_subscription_status_write()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  INSERT INTO retivox_lifecycle_test.lifecycle_write_audit(table_name, record_id, business_id)
  VALUES ('businesses', NEW.id, NEW.id);
  RETURN NEW;
END;
$$;

CREATE TRIGGER retivox_test_subscription_status_write_audit
AFTER UPDATE OF status ON public.subscriptions
FOR EACH ROW EXECUTE FUNCTION retivox_lifecycle_test.audit_subscription_status_write();

CREATE TRIGGER retivox_test_business_status_write_audit
AFTER UPDATE OF subscription_status ON public.businesses
FOR EACH ROW EXECUTE FUNCTION retivox_lifecycle_test.audit_business_subscription_status_write();

DO $$
DECLARE
  v_business_already_expired uuid;
  v_business_transition uuid;
  v_business_lifetime uuid;
  v_owner_already_expired uuid;
  v_owner_transition uuid;
  v_subscription_already_expired uuid;
  v_subscription_transition uuid;
  v_subscription_lifetime uuid;
  v_result jsonb;
  v_expected_expired integer;
  v_notice_count integer;
  v_provider_setting_count integer;
BEGIN
  INSERT INTO public.businesses (
    name, slug, country, currency, timezone, subscription_plan, subscription_status
  ) VALUES (
    'Lifecycle no-op test expired', 'lifecycle-expired-' || gen_random_uuid()::text,
    'KE', 'KES', 'Africa/Nairobi', 'trial', 'expired'
  ) RETURNING id INTO v_business_already_expired;

  INSERT INTO public.businesses (
    name, slug, country, currency, timezone, subscription_plan, subscription_status
  ) VALUES (
    'Lifecycle transition test', 'lifecycle-transition-' || gen_random_uuid()::text,
    'KE', 'KES', 'Africa/Nairobi', 'growth', 'active'
  ) RETURNING id INTO v_business_transition;

  INSERT INTO public.businesses (
    name, slug, country, currency, timezone, subscription_plan, subscription_status
  ) VALUES (
    'Lifecycle lifetime retention test', 'lifecycle-lifetime-' || gen_random_uuid()::text,
    'KE', 'KES', 'Africa/Nairobi', 'enterprise', 'expired'
  ) RETURNING id INTO v_business_lifetime;

  INSERT INTO public.users (business_id, name, email, global_role, is_active)
  VALUES (
    v_business_already_expired, 'Lifecycle Test Owner',
    'lifecycle-' || gen_random_uuid()::text || '@example.test', 'owner', true
  ) RETURNING id INTO v_owner_already_expired;

  INSERT INTO public.users (business_id, name, email, global_role, is_active)
  VALUES (
    v_business_transition, 'Lifecycle Test Owner',
    'lifecycle-' || gen_random_uuid()::text || '@example.test', 'owner', true
  ) RETURNING id INTO v_owner_transition;

  INSERT INTO public.subscriptions (
    business_id, plan, status, current_period_start, current_period_end,
    monthly_amount, currency, license_type
  ) VALUES (
    v_business_already_expired, 'trial', 'expired', now() - interval '31 days',
    now() - interval '2 days', 0, 'KES', 'subscription'
  ) RETURNING id INTO v_subscription_already_expired;

  INSERT INTO public.subscriptions (
    business_id, plan, status, current_period_start, current_period_end,
    monthly_amount, currency, license_type
  ) VALUES (
    v_business_transition, 'growth', 'active', now() - interval '38 days',
    now() - interval '8 days', 1000, 'KES', 'subscription'
  ) RETURNING id INTO v_subscription_transition;

  INSERT INTO public.subscriptions (
    business_id, plan, status, current_period_start, current_period_end,
    monthly_amount, currency, license_type
  ) VALUES (
    v_business_lifetime, 'enterprise', 'expired', now() - interval '38 days',
    now() - interval '8 days', 0, 'KES', 'lifetime'
  ) RETURNING id INTO v_subscription_lifetime;

  -- Recreate the stale deadline after the existing INSERT trigger has run.
  UPDATE public.businesses
     SET retention_delete_after = now() + interval '1 year'
   WHERE id = v_business_lifetime;

  -- Simulate provider configurations left by the pre-entitlement behavior.
  -- The entitlement guard is disabled only inside this rollback-only test so
  -- that the real lifecycle purge trigger and its catch-up path can be tested.
  ALTER TABLE public.business_payment_provider_settings
    DISABLE TRIGGER business_payment_provider_plan_entitlement;
  INSERT INTO public.business_payment_provider_settings (
    business_id, provider, business_shortcode, callback_url
  ) VALUES
    (v_business_already_expired, 'daraja', 'TEST-OLD', 'https://example.test/callback'),
    (v_business_transition, 'daraja', 'TEST-TRANSITION', 'https://example.test/callback');
  ALTER TABLE public.business_payment_provider_settings
    ENABLE TRIGGER business_payment_provider_plan_entitlement;

  TRUNCATE retivox_lifecycle_test.lifecycle_write_audit;

  v_result := public.process_subscription_lifecycle();
  SELECT count(*)::integer INTO v_expected_expired
    FROM public.subscriptions AS subscription
   WHERE subscription.status IN ('active', 'past_due', 'expired', 'cancelled')
     AND subscription.current_period_end IS NOT NULL
     AND (
       (subscription.current_period_end <= now()
         AND (subscription.plan = 'trial' OR subscription.cancelled_at IS NOT NULL))
       OR (subscription.plan <> 'trial' AND subscription.cancelled_at IS NULL
         AND subscription.current_period_end + interval '7 days' <= now())
     );
  IF (v_result->>'expired')::integer <> v_expected_expired THEN
    RAISE EXCEPTION 'First run changed expired result semantics: expected %, got %',
      v_expected_expired, v_result->>'expired';
  END IF;
  IF (SELECT count(*) FROM retivox_lifecycle_test.lifecycle_write_audit
       WHERE table_name = 'subscriptions'
         AND record_id = v_subscription_already_expired) <> 0 THEN
    RAISE EXCEPTION 'Already-expired subscription received a status write';
  END IF;
  IF (SELECT count(*) FROM retivox_lifecycle_test.lifecycle_write_audit
       WHERE table_name = 'subscriptions'
         AND record_id = v_subscription_transition) <> 1 THEN
    RAISE EXCEPTION 'Genuine subscription transition did not write exactly once';
  END IF;
  IF (SELECT count(*) FROM retivox_lifecycle_test.lifecycle_write_audit
       WHERE table_name = 'subscriptions'
         AND record_id = v_subscription_lifetime) <> 0 THEN
    RAISE EXCEPTION 'Already-expired lifetime subscription received a status write';
  END IF;
  IF (SELECT count(*) FROM retivox_lifecycle_test.lifecycle_write_audit
       WHERE table_name = 'businesses'
         AND business_id = v_business_already_expired) <> 0 THEN
    RAISE EXCEPTION 'Already-expired business received an unchanged status write';
  END IF;
  IF (SELECT count(*) FROM retivox_lifecycle_test.lifecycle_write_audit
       WHERE table_name = 'businesses'
         AND business_id = v_business_transition) <> 1 THEN
    RAISE EXCEPTION 'Genuine business status transition did not write exactly once';
  END IF;
  IF (SELECT subscription_status FROM public.businesses
       WHERE id = v_business_transition) <> 'expired' THEN
    RAISE EXCEPTION 'Business status was not reconciled during expiry transition';
  END IF;
  IF (SELECT retention_delete_after FROM public.businesses
       WHERE id = v_business_lifetime) IS NOT NULL THEN
    RAISE EXCEPTION 'Lifetime retention cleanup side effect was not preserved';
  END IF;
  SELECT count(*)::integer INTO v_provider_setting_count
    FROM public.business_payment_provider_settings
   WHERE business_id IN (v_business_already_expired, v_business_transition);
  IF v_provider_setting_count <> 0 THEN
    RAISE EXCEPTION 'Provider cleanup was skipped for transition or legacy expired settings';
  END IF;

  SELECT count(*)::integer INTO v_notice_count
    FROM public.subscription_lifecycle_notice_log
   WHERE subscription_id IN (v_subscription_already_expired, v_subscription_transition);
  IF v_notice_count <> 2 THEN
    RAISE EXCEPTION 'Expected one initial notice per fixture subscription, got %', v_notice_count;
  END IF;

  -- Reconcile an inconsistent business status while proving repeated
  -- subscription expiry itself remains write-free.
  UPDATE public.businesses SET subscription_status = 'active'
   WHERE id = v_business_already_expired;
  TRUNCATE retivox_lifecycle_test.lifecycle_write_audit;
  v_result := public.process_subscription_lifecycle();
  SELECT count(*)::integer INTO v_expected_expired
    FROM public.subscriptions AS subscription
   WHERE subscription.status IN ('active', 'past_due', 'expired', 'cancelled')
     AND subscription.current_period_end IS NOT NULL
     AND (
       (subscription.current_period_end <= now()
         AND (subscription.plan = 'trial' OR subscription.cancelled_at IS NOT NULL))
       OR (subscription.plan <> 'trial' AND subscription.cancelled_at IS NULL
         AND subscription.current_period_end + interval '7 days' <= now())
     );
  IF (v_result->>'expired')::integer <> v_expected_expired THEN
    RAISE EXCEPTION 'Repeated run changed expired result semantics';
  END IF;
  IF EXISTS (SELECT 1 FROM retivox_lifecycle_test.lifecycle_write_audit
              WHERE table_name = 'subscriptions'
                AND record_id IN (
                  v_subscription_already_expired,
                  v_subscription_transition,
                  v_subscription_lifetime
                )) THEN
    RAISE EXCEPTION 'Repeated lifecycle run rewrote an already-expired subscription';
  END IF;
  IF (SELECT count(*) FROM retivox_lifecycle_test.lifecycle_write_audit
       WHERE table_name = 'businesses'
         AND business_id = v_business_already_expired) <> 1 THEN
    RAISE EXCEPTION 'Inconsistent business status was not repaired exactly once';
  END IF;
  IF (SELECT subscription_status FROM public.businesses
       WHERE id = v_business_already_expired) <> 'expired' THEN
    RAISE EXCEPTION 'Inconsistent business status was not reconciled';
  END IF;
  IF (SELECT count(*) FROM public.subscription_lifecycle_notice_log
       WHERE subscription_id IN (v_subscription_already_expired, v_subscription_transition)) <> 2 THEN
    RAISE EXCEPTION 'Repeated lifecycle run duplicated subscription notices';
  END IF;
  IF (SELECT count(*) FROM public.notifications
       WHERE metadata->>'subscription_id' IN (
         v_subscription_already_expired::text, v_subscription_transition::text
       )) <> 2 THEN
    RAISE EXCEPTION 'Repeated lifecycle run duplicated owner notifications';
  END IF;

  TRUNCATE retivox_lifecycle_test.lifecycle_write_audit;
  v_result := public.process_subscription_lifecycle();
  IF EXISTS (SELECT 1 FROM retivox_lifecycle_test.lifecycle_write_audit
              WHERE table_name = 'subscriptions'
                AND record_id IN (
                  v_subscription_already_expired,
                  v_subscription_transition,
                  v_subscription_lifetime
                )) THEN
    RAISE EXCEPTION 'Stable repeated lifecycle run performed subscription status writes';
  END IF;
  IF EXISTS (SELECT 1 FROM retivox_lifecycle_test.lifecycle_write_audit
              WHERE table_name = 'businesses'
                AND business_id IN (v_business_already_expired, v_business_transition)) THEN
    RAISE EXCEPTION 'Stable repeated lifecycle run performed business status writes';
  END IF;
  IF (SELECT count(*) FROM public.subscription_lifecycle_notice_log
       WHERE subscription_id IN (v_subscription_already_expired, v_subscription_transition)) <> 2 THEN
    RAISE EXCEPTION 'Stable repeated lifecycle run changed notification deduplication';
  END IF;
END;
$$;

ROLLBACK;
