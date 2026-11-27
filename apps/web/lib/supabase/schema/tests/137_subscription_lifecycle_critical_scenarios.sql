-- Synthetic, rollback-only checks for the subscription rules affected by the
-- lifecycle function. Run only against the isolated local database.
BEGIN;

CREATE TEMP TABLE retivox_subscription_test_ids (
  fixture text PRIMARY KEY,
  business_id uuid NOT NULL,
  owner_id uuid NOT NULL,
  subscription_id uuid NOT NULL
);
GRANT SELECT ON retivox_subscription_test_ids TO authenticated;

DO $$
DECLARE
  v_business uuid;
  v_owner uuid;
  v_subscription uuid;
  v_payment_request uuid;
BEGIN
  -- A trial expires immediately; it does not receive the paid-plan grace.
  INSERT INTO public.businesses(name, slug, country, currency, timezone, subscription_plan, subscription_status)
  VALUES ('Synthetic expired trial', 'synthetic-trial-' || gen_random_uuid(), 'KE', 'KES', 'Africa/Nairobi', 'trial', 'active')
  RETURNING id INTO v_business;
  INSERT INTO public.users(business_id, name, email, global_role, is_active)
  VALUES (v_business, 'Synthetic Owner', 'trial-' || gen_random_uuid() || '@example.test', 'owner', true)
  RETURNING id INTO v_owner;
  INSERT INTO public.subscriptions(business_id, plan, status, current_period_start, current_period_end, monthly_amount, currency, license_type)
  VALUES (v_business, 'trial', 'active', now() - interval '15 days', now() - interval '1 minute', 0, 'KES', 'subscription')
  RETURNING id INTO v_subscription;
  INSERT INTO retivox_subscription_test_ids VALUES ('trial', v_business, v_owner, v_subscription);

  -- Paid plan inside the grace window transitions to past_due and remains writable.
  INSERT INTO public.businesses(name, slug, country, currency, timezone, subscription_plan, subscription_status)
  VALUES ('Synthetic grace', 'synthetic-grace-' || gen_random_uuid(), 'KE', 'KES', 'Africa/Nairobi', 'growth', 'active')
  RETURNING id INTO v_business;
  INSERT INTO public.users(business_id, name, email, global_role, is_active)
  VALUES (v_business, 'Synthetic Owner', 'grace-' || gen_random_uuid() || '@example.test', 'owner', true)
  RETURNING id INTO v_owner;
  INSERT INTO public.subscriptions(business_id, plan, status, current_period_start, current_period_end, monthly_amount, currency, license_type)
  VALUES (v_business, 'growth', 'active', now() - interval '32 days', now() - interval '2 days', 1000, 'KES', 'subscription')
  RETURNING id INTO v_subscription;
  INSERT INTO retivox_subscription_test_ids VALUES ('grace', v_business, v_owner, v_subscription);

  INSERT INTO public.businesses(name, slug, country, currency, timezone, subscription_plan, subscription_status)
  VALUES ('Synthetic grace ended', 'synthetic-grace-ended-' || gen_random_uuid(), 'KE', 'KES', 'Africa/Nairobi', 'growth', 'active')
  RETURNING id INTO v_business;
  INSERT INTO public.users(business_id, name, email, global_role, is_active)
  VALUES (v_business, 'Synthetic Owner', 'grace-ended-' || gen_random_uuid() || '@example.test', 'owner', true)
  RETURNING id INTO v_owner;
  INSERT INTO public.subscriptions(business_id, plan, status, current_period_start, current_period_end, monthly_amount, currency, license_type)
  VALUES (v_business, 'growth', 'active', now() - interval '40 days', now() - interval '8 days', 1000, 'KES', 'subscription')
  RETURNING id INTO v_subscription;
  INSERT INTO retivox_subscription_test_ids VALUES ('grace_ended', v_business, v_owner, v_subscription);

  -- Cancellation retains access through the paid period, then expires.
  INSERT INTO public.businesses(name, slug, country, currency, timezone, subscription_plan, subscription_status)
  VALUES ('Synthetic cancelled future', 'synthetic-cancel-future-' || gen_random_uuid(), 'KE', 'KES', 'Africa/Nairobi', 'growth', 'cancelled')
  RETURNING id INTO v_business;
  INSERT INTO public.users(business_id, name, email, global_role, is_active)
  VALUES (v_business, 'Synthetic Owner', 'cancel-future-' || gen_random_uuid() || '@example.test', 'owner', true)
  RETURNING id INTO v_owner;
  INSERT INTO public.subscriptions(business_id, plan, status, current_period_start, current_period_end, cancelled_at, monthly_amount, currency, license_type)
  VALUES (v_business, 'growth', 'cancelled', now() - interval '15 days', now() + interval '2 days', now() - interval '1 day', 1000, 'KES', 'subscription')
  RETURNING id INTO v_subscription;
  INSERT INTO retivox_subscription_test_ids VALUES ('cancel_future', v_business, v_owner, v_subscription);

  INSERT INTO public.businesses(name, slug, country, currency, timezone, subscription_plan, subscription_status)
  VALUES ('Synthetic cancelled ended', 'synthetic-cancel-ended-' || gen_random_uuid(), 'KE', 'KES', 'Africa/Nairobi', 'growth', 'cancelled')
  RETURNING id INTO v_business;
  INSERT INTO public.users(business_id, name, email, global_role, is_active)
  VALUES (v_business, 'Synthetic Owner', 'cancel-ended-' || gen_random_uuid() || '@example.test', 'owner', true)
  RETURNING id INTO v_owner;
  INSERT INTO public.subscriptions(business_id, plan, status, current_period_start, current_period_end, cancelled_at, monthly_amount, currency, license_type)
  VALUES (v_business, 'growth', 'cancelled', now() - interval '45 days', now() - interval '1 day', now() - interval '10 days', 1000, 'KES', 'subscription')
  RETURNING id INTO v_subscription;
  INSERT INTO retivox_subscription_test_ids VALUES ('cancel_ended', v_business, v_owner, v_subscription);

  -- Paid monthly and yearly plan changes apply at their scheduled period boundary.
  INSERT INTO public.businesses(name, slug, country, currency, timezone, subscription_plan, subscription_status)
  VALUES ('Synthetic monthly renewal', 'synthetic-monthly-' || gen_random_uuid(), 'KE', 'KES', 'Africa/Nairobi', 'growth', 'active')
  RETURNING id INTO v_business;
  INSERT INTO public.users(business_id, name, email, global_role, is_active)
  VALUES (v_business, 'Synthetic Owner', 'monthly-' || gen_random_uuid() || '@example.test', 'owner', true)
  RETURNING id INTO v_owner;
  INSERT INTO public.subscriptions(business_id, plan, status, current_period_start, current_period_end, monthly_amount, currency, license_type,
    next_plan_key, next_billing_interval, next_monthly_amount, next_currency, next_payment_provider, next_period_start, next_period_amount)
  VALUES (v_business, 'growth', 'active', now() - interval '31 days', now() - interval '1 minute', 1000, 'KES', 'subscription',
    'enterprise', 'monthly', 5000, 'KES', 'manual', now() - interval '1 minute', 5000)
  RETURNING id INTO v_subscription;
  INSERT INTO retivox_subscription_test_ids VALUES ('monthly', v_business, v_owner, v_subscription);

  INSERT INTO public.businesses(name, slug, country, currency, timezone, subscription_plan, subscription_status)
  VALUES ('Synthetic annual renewal', 'synthetic-annual-' || gen_random_uuid(), 'KE', 'KES', 'Africa/Nairobi', 'growth', 'active')
  RETURNING id INTO v_business;
  INSERT INTO public.users(business_id, name, email, global_role, is_active)
  VALUES (v_business, 'Synthetic Owner', 'annual-' || gen_random_uuid() || '@example.test', 'owner', true)
  RETURNING id INTO v_owner;
  INSERT INTO public.subscriptions(business_id, plan, status, current_period_start, current_period_end, monthly_amount, currency, license_type,
    next_plan_key, next_billing_interval, next_monthly_amount, next_currency, next_payment_provider, next_period_start, next_period_amount)
  VALUES (v_business, 'growth', 'active', now() - interval '1 year', now() - interval '1 minute', 1000, 'KES', 'subscription',
    'enterprise', 'yearly', 50000, 'KES', 'pesapal', now() - interval '1 minute', 50000)
  RETURNING id INTO v_subscription;
  INSERT INTO retivox_subscription_test_ids VALUES ('annual', v_business, v_owner, v_subscription);

  -- Lifetime access has no recurring period boundary.
  INSERT INTO public.businesses(name, slug, country, currency, timezone, subscription_plan, subscription_status)
  VALUES ('Synthetic lifetime', 'synthetic-lifetime-' || gen_random_uuid(), 'KE', 'KES', 'Africa/Nairobi', 'enterprise', 'active')
  RETURNING id INTO v_business;
  INSERT INTO public.users(business_id, name, email, global_role, is_active)
  VALUES (v_business, 'Synthetic Owner', 'lifetime-' || gen_random_uuid() || '@example.test', 'owner', true)
  RETURNING id INTO v_owner;
  INSERT INTO public.subscriptions(business_id, plan, status, current_period_start, current_period_end, monthly_amount, currency, license_type, billing_interval)
  VALUES (v_business, 'enterprise', 'active', now() - interval '1 year', NULL, 0, 'KES', 'lifetime', 'lifetime')
  RETURNING id INTO v_subscription;
  INSERT INTO retivox_subscription_test_ids VALUES ('lifetime', v_business, v_owner, v_subscription);

  -- An expired paid subscription is restored by one verified payment; replaying
  -- the same request must not apply a second time.
  INSERT INTO public.businesses(name, slug, country, currency, timezone, subscription_plan, subscription_status)
  VALUES ('Synthetic restore', 'synthetic-restore-' || gen_random_uuid(), 'KE', 'KES', 'Africa/Nairobi', 'growth', 'expired')
  RETURNING id INTO v_business;
  INSERT INTO public.users(business_id, name, email, global_role, is_active)
  VALUES (v_business, 'Synthetic Owner', 'restore-' || gen_random_uuid() || '@example.test', 'owner', true)
  RETURNING id INTO v_owner;
  INSERT INTO public.subscriptions(business_id, plan, status, current_period_start, current_period_end, monthly_amount, currency, license_type)
  VALUES (v_business, 'growth', 'expired', now() - interval '40 days', now() - interval '10 days', 1000, 'KES', 'subscription')
  RETURNING id INTO v_subscription;
  INSERT INTO retivox_subscription_test_ids VALUES ('restore', v_business, v_owner, v_subscription);
  INSERT INTO public.subscription_payment_requests(
    business_id, subscription_id, submitted_by, amount, currency, payment_method,
    reference_code, status, provider, provider_result_code, provider_result_description,
    raw_provider_payload, paid_at, provider_receipt_number, provider_paid_amount,
    plan_key, plan_monthly_amount, billing_interval, purchase_kind,
    plan_price_amount, credit_applied, discount_amount
  ) VALUES (
    v_business, v_subscription, v_owner, 1000, 'KES', 'pesapal',
    'SYNTH-' || gen_random_uuid(), 'verified', 'pesapal', 1, 'Completed',
    '{}'::jsonb, now(), 'SYNTH-RECEIPT-' || gen_random_uuid(), 1000,
    'growth', 1000, 'monthly', 'subscription', 1000, 0, 0
  ) RETURNING id INTO v_payment_request;
  PERFORM set_config('retivox.subscription_test.payment_request', v_payment_request::text, true);
END;
$$;

DO $$
DECLARE
  v_result jsonb;
  v_bool boolean;
  v_id uuid;
  v_business uuid;
  v_plan text;
  v_interval text;
  v_period_end timestamptz;
  v_license text;
BEGIN
  v_result := public.process_subscription_lifecycle();
  IF (v_result->>'renewals_applied')::integer <> 2 THEN
    RAISE EXCEPTION 'Monthly and annual scheduled renewals were not both counted';
  END IF;

  SELECT subscription.id, business.id INTO v_id, v_business
    FROM retivox_subscription_test_ids fixture
    JOIN public.subscriptions subscription ON subscription.id = fixture.subscription_id
    JOIN public.businesses business ON business.id = fixture.business_id
   WHERE fixture.fixture = 'trial';
  IF (SELECT status FROM public.subscriptions WHERE id = v_id) <> 'expired'
     OR (SELECT subscription_status FROM public.businesses WHERE id = v_business) <> 'expired' THEN
    RAISE EXCEPTION 'Expired trial did not immediately expire';
  END IF;

  SELECT subscription.id INTO v_id FROM retivox_subscription_test_ids fixture
    JOIN public.subscriptions subscription ON subscription.id = fixture.subscription_id WHERE fixture.fixture = 'grace';
  IF (SELECT status FROM public.subscriptions WHERE id = v_id) <> 'past_due' THEN
    RAISE EXCEPTION 'Paid subscription inside grace did not move to past_due';
  END IF;

  SELECT subscription.id INTO v_id FROM retivox_subscription_test_ids fixture
    JOIN public.subscriptions subscription ON subscription.id = fixture.subscription_id WHERE fixture.fixture = 'cancel_future';
  IF (SELECT status FROM public.subscriptions WHERE id = v_id) <> 'cancelled' THEN
    RAISE EXCEPTION 'Cancellation removed access before the paid period ended';
  END IF;

  SELECT subscription.id INTO v_id FROM retivox_subscription_test_ids fixture
    JOIN public.subscriptions subscription ON subscription.id = fixture.subscription_id WHERE fixture.fixture = 'cancel_ended';
  IF (SELECT status FROM public.subscriptions WHERE id = v_id) <> 'expired' THEN
    RAISE EXCEPTION 'Cancelled subscription did not expire after its paid period';
  END IF;

  FOR v_id IN SELECT subscription_id FROM retivox_subscription_test_ids WHERE fixture IN ('monthly', 'annual') LOOP
    SELECT plan, billing_interval, current_period_end INTO v_plan, v_interval, v_period_end
      FROM public.subscriptions WHERE id = v_id;
    IF v_plan <> 'enterprise' OR (v_interval = 'monthly' AND v_period_end < now() + interval '29 days')
       OR (v_interval = 'yearly' AND v_period_end < now() + interval '364 days') THEN
      RAISE EXCEPTION 'Scheduled % plan change was not applied correctly', v_interval;
    END IF;
    IF EXISTS (SELECT 1 FROM public.subscriptions WHERE id = v_id AND next_plan_key IS NOT NULL) THEN
      RAISE EXCEPTION 'Scheduled plan fields were not cleared after application';
    END IF;
    IF (SELECT business.subscription_plan FROM retivox_subscription_test_ids fixture
         JOIN public.businesses business ON business.id = fixture.business_id
        WHERE fixture.subscription_id = v_id) <> 'enterprise' THEN
      RAISE EXCEPTION 'Scheduled plan change did not update the associated business';
    END IF;
  END LOOP;

  SELECT subscription.id INTO v_id FROM retivox_subscription_test_ids fixture
    JOIN public.subscriptions subscription ON subscription.id = fixture.subscription_id WHERE fixture.fixture = 'lifetime';
  SELECT license_type, current_period_end, status INTO v_license, v_period_end, v_plan
    FROM public.subscriptions WHERE id = v_id;
  IF v_license <> 'lifetime' OR v_period_end IS NOT NULL OR v_plan <> 'active' THEN
    RAISE EXCEPTION 'Lifetime subscription was incorrectly expired or given a recurring period';
  END IF;

  v_id := current_setting('retivox.subscription_test.payment_request')::uuid;
  v_bool := public.platform_apply_subscription_payment(v_id);
  IF NOT v_bool THEN RAISE EXCEPTION 'Verified renewal payment was not applied'; END IF;
  IF public.platform_apply_subscription_payment(v_id) THEN
    RAISE EXCEPTION 'Verified payment replay was applied twice';
  END IF;
  SELECT fixture.business_id, fixture.subscription_id INTO v_business, v_id
    FROM retivox_subscription_test_ids fixture WHERE fixture.fixture = 'restore';
  IF (SELECT status FROM public.subscriptions WHERE id = v_id) <> 'active'
     OR (SELECT current_period_end FROM public.subscriptions WHERE id = v_id) <= now()
     OR (SELECT subscription_status FROM public.businesses WHERE id = v_business) <> 'active' THEN
    RAISE EXCEPTION 'Successful payment failed to restore subscription access';
  END IF;
  IF (SELECT count(*) FROM public.subscription_license_events
       WHERE payment_request_id = current_setting('retivox.subscription_test.payment_request')::uuid) <> 1 THEN
    RAISE EXCEPTION 'Payment replay created duplicate license events';
  END IF;

  -- Isolate fixture IDs for authorization checks under the authenticated role.
  PERFORM set_config('retivox.subscription_test.trial_owner', (SELECT owner_id::text FROM retivox_subscription_test_ids WHERE fixture='trial'), true);
  PERFORM set_config('retivox.subscription_test.trial_business', (SELECT business_id::text FROM retivox_subscription_test_ids WHERE fixture='trial'), true);
  PERFORM set_config('retivox.subscription_test.grace_owner', (SELECT owner_id::text FROM retivox_subscription_test_ids WHERE fixture='grace'), true);
  PERFORM set_config('retivox.subscription_test.grace_business', (SELECT business_id::text FROM retivox_subscription_test_ids WHERE fixture='grace'), true);
  PERFORM set_config('retivox.subscription_test.grace_ended_owner', (SELECT owner_id::text FROM retivox_subscription_test_ids WHERE fixture='grace_ended'), true);
  PERFORM set_config('retivox.subscription_test.grace_ended_business', (SELECT business_id::text FROM retivox_subscription_test_ids WHERE fixture='grace_ended'), true);
  PERFORM set_config('retivox.subscription_test.restore_owner', (SELECT owner_id::text FROM retivox_subscription_test_ids WHERE fixture='restore'), true);
  PERFORM set_config('retivox.subscription_test.restore_business', (SELECT business_id::text FROM retivox_subscription_test_ids WHERE fixture='restore'), true);
  PERFORM set_config('retivox.subscription_test.other_business', (SELECT business_id::text FROM retivox_subscription_test_ids WHERE fixture='lifetime'), true);
END;
$$;

SET LOCAL ROLE authenticated;
DO $$
DECLARE
  v_rows integer;
  v_visible integer;
  v_blocked boolean := false;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', current_setting('retivox.subscription_test.trial_owner'), true);
  BEGIN
    UPDATE public.businesses SET name = name || ' should-not-write'
     WHERE id = current_setting('retivox.subscription_test.trial_business')::uuid;
  EXCEPTION WHEN SQLSTATE '55000' THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'Expired trial still allowed business writes'; END IF;

  PERFORM set_config('request.jwt.claim.sub', current_setting('retivox.subscription_test.grace_owner'), true);
  UPDATE public.businesses SET name = name || ' grace-write'
   WHERE id = current_setting('retivox.subscription_test.grace_business')::uuid;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 1 THEN RAISE EXCEPTION 'Paid grace period did not preserve business write access'; END IF;

  PERFORM set_config('request.jwt.claim.sub', current_setting('retivox.subscription_test.grace_ended_owner'), true);
  v_blocked := false;
  BEGIN
    UPDATE public.businesses SET name = name || ' should-not-write'
     WHERE id = current_setting('retivox.subscription_test.grace_ended_business')::uuid;
  EXCEPTION WHEN SQLSTATE '55000' THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'Business writes continued after the paid grace period ended'; END IF;

  PERFORM set_config('request.jwt.claim.sub', current_setting('retivox.subscription_test.restore_owner'), true);
  UPDATE public.businesses SET name = name || ' restored-write'
   WHERE id = current_setting('retivox.subscription_test.restore_business')::uuid;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 1 THEN RAISE EXCEPTION 'Verified renewal did not restore business write access'; END IF;

  SELECT count(*) INTO v_visible FROM public.businesses
   WHERE id IN (
     current_setting('retivox.subscription_test.restore_business')::uuid,
     current_setting('retivox.subscription_test.other_business')::uuid
   );
  IF v_visible <> 1 THEN RAISE EXCEPTION 'Business access crossed tenant boundaries'; END IF;
END;
$$;

ROLLBACK;
