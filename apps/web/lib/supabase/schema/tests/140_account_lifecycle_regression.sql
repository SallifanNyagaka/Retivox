-- Synthetic, rollback-only tests for migration 140. Run only in isolated local
-- PostgreSQL/Supabase after applying numbered patches through 140.
BEGIN;

DO $$
DECLARE
  v_business_shared uuid := '14000000-0000-4000-8000-000000000001';
  v_business_closed uuid := '14000000-0000-4000-8000-000000000002';
  v_business_other uuid := '14000000-0000-4000-8000-000000000003';
  v_owner uuid := '14000000-0000-4000-8000-000000000011';
  v_second_owner uuid := '14000000-0000-4000-8000-000000000012';
  v_closing_owner uuid := '14000000-0000-4000-8000-000000000013';
  v_employee_shared uuid := '14000000-0000-4000-8000-000000000014';
  v_employee_closed uuid := '14000000-0000-4000-8000-000000000015';
  v_employee_standalone uuid := '14000000-0000-4000-8000-000000000017';
  v_branch_shared uuid := '14000000-0000-4000-8000-000000000021';
  v_branch_other uuid := '14000000-0000-4000-8000-000000000022';
  v_branch_closed uuid := '14000000-0000-4000-8000-000000000023';
  v_request_shared uuid := '14000000-0000-4000-8000-000000000031';
  v_request_closed uuid := '14000000-0000-4000-8000-000000000032';
  v_request_owner_shared uuid := '14000000-0000-4000-8000-000000000033';
  v_request_standalone uuid := '14000000-0000-4000-8000-000000000034';
  v_result jsonb;
  v_message text;
  v_operation_id uuid;
  v_status text;
  v_original_email text := 'lifecycle-reuse-140@example.invalid';
BEGIN
  INSERT INTO public.businesses(id, name, slug, country, currency, timezone)
  VALUES
    (v_business_shared, 'Synthetic Shared-owner Business', 'lifecycle-shared-140', 'KE', 'KES', 'Africa/Nairobi'),
    (v_business_closed, 'Synthetic Closed Business', 'lifecycle-closed-140', 'KE', 'KES', 'Africa/Nairobi'),
    (v_business_other, 'Synthetic Other Business', 'lifecycle-other-140', 'KE', 'KES', 'Africa/Nairobi');

  INSERT INTO public.users(id, business_id, name, email, global_role, is_active)
  VALUES
    (v_owner, v_business_shared, 'Synthetic Owner', v_original_email, 'owner', true),
    (v_second_owner, v_business_shared, 'Synthetic Second Owner', 'second-owner-140@example.invalid', 'owner', true),
    (v_closing_owner, v_business_closed, 'Synthetic Closing Owner', 'closing-owner-140@example.invalid', 'owner', true),
    (v_employee_shared, v_business_shared, 'Synthetic Shared Employee', 'shared-employee-140@example.invalid', 'employee', true),
    (v_employee_closed, v_business_closed, 'Synthetic Closing Employee', 'closing-employee-140@example.invalid', 'employee', true);

  INSERT INTO public.branches(id, business_id, name, location, branch_type)
  VALUES
    (v_branch_shared, v_business_shared, 'Synthetic Shared Branch', 'Test', 'retail'),
    (v_branch_other, v_business_other, 'Synthetic Other Branch', 'Test', 'retail'),
    (v_branch_closed, v_business_closed, 'Synthetic Closing Branch', 'Test', 'retail');

  INSERT INTO public.user_branch_roles(user_id, branch_id, business_id, role, is_active)
  VALUES
    (v_employee_shared, v_branch_shared, v_business_shared, 'employee', true),
    (v_employee_shared, v_branch_other, v_business_other, 'employee', true),
    (v_employee_closed, v_branch_closed, v_business_closed, 'employee', true);

  INSERT INTO public.subscriptions(
    business_id, plan, status, monthly_amount, auto_renew_enabled,
    auto_renew_status, next_plan_key, next_billing_interval, next_period_amount,
    current_period_start, current_period_end
  ) VALUES (
    v_business_closed, 'growth', 'active', 5000, true,
    'active', 'enterprise', 'yearly', 54000, now() - interval '1 day', now() + interval '30 days'
  );
  INSERT INTO public.business_payment_provider_settings(
    business_id, provider, environment, business_shortcode, account_reference,
    transaction_type, callback_url
  ) VALUES (
    v_business_closed, 'daraja', 'production', 'synthetic-api-shortcode',
    'synthetic-account', 'CustomerBuyGoodsOnline', 'https://example.invalid/callback'
  );

  -- Staff removal is business-scoped. An independent active business
  -- association is retained and becomes the account's active profile scope.
  v_result := public.retivox_account_lifecycle_remove_staff(
    v_owner, v_business_shared, v_employee_shared, v_request_shared, 'left_business'
  );
  IF v_result->>'status' <> 'completed'
     OR jsonb_array_length(v_result->'auth_user_ids') <> 0 THEN
    RAISE EXCEPTION 'shared staff identity should remain active: %', v_result;
  END IF;
  IF (SELECT business_id FROM public.users WHERE id = v_employee_shared) <> v_business_other
     OR (SELECT is_active FROM public.users WHERE id = v_employee_shared) IS DISTINCT FROM true
     OR NOT EXISTS (SELECT 1 FROM public.user_branch_roles WHERE user_id = v_employee_shared AND business_id = v_business_other AND is_active)
     OR EXISTS (SELECT 1 FROM public.user_branch_roles WHERE user_id = v_employee_shared AND business_id = v_business_shared AND is_active) THEN
    RAISE EXCEPTION 'staff removal did not preserve only the independent membership';
  END IF;

  -- A single-business employee is retained as an inactive tombstone and its
  -- Auth identity is returned for post-commit cleanup, never deleted in SQL.
  INSERT INTO public.users(id, business_id, name, email, global_role, is_active)
  VALUES (v_employee_standalone, v_business_shared, 'Synthetic Standalone Employee',
          'standalone-employee-140@example.invalid', 'employee', true);
  INSERT INTO public.user_branch_roles(user_id, branch_id, business_id, role, is_active)
  VALUES (v_employee_standalone, v_branch_shared, v_business_shared, 'employee', true);
  v_result := public.retivox_account_lifecycle_remove_staff(
    v_owner, v_business_shared, v_employee_standalone, v_request_standalone, 'left_business'
  );
  IF v_employee_standalone::text <> ALL (ARRAY(SELECT jsonb_array_elements_text(v_result->'auth_user_ids')))
     OR (SELECT is_active FROM public.users WHERE id = v_employee_standalone)
     OR EXISTS (SELECT 1 FROM public.user_branch_roles WHERE user_id = v_employee_standalone AND is_active)
     OR (SELECT email FROM public.users WHERE id = v_employee_standalone) = 'standalone-employee-140@example.invalid' THEN
    RAISE EXCEPTION 'standalone staff removal did not revoke access and retain an anonymized profile';
  END IF;
  v_operation_id := (v_result->>'operation_id')::uuid;
  IF public.retivox_account_lifecycle_record_auth_cleanup(v_operation_id, ARRAY[v_employee_standalone], NULL) <> 'completed' THEN
    RAISE EXCEPTION 'standalone staff Auth cleanup did not complete';
  END IF;

  IF has_function_privilege('authenticated', 'public.retivox_account_lifecycle_request_owner_delete(uuid,uuid,text,text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.retivox_account_lifecycle_remove_staff(uuid,uuid,uuid,uuid,text)', 'EXECUTE')
     OR has_table_privilege('authenticated', 'public.account_lifecycle_operations', 'SELECT') THEN
    RAISE EXCEPTION 'account lifecycle service-only boundary is too broad';
  END IF;
  IF to_regprocedure('public.retivox_process_account_lifecycle_retention()') IS NOT NULL THEN
    RAISE EXCEPTION 'unverified automatic lifecycle anonymization remains executable';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     AND EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'retivox-account-lifecycle-retention') THEN
    RAISE EXCEPTION 'unverified automatic lifecycle anonymization remains scheduled';
  END IF;

  -- An owner can remove their own owner profile when another owner remains;
  -- the business and the other owner's access stay active.
  v_result := public.retivox_account_lifecycle_request_owner_delete(
    v_owner, v_request_owner_shared, 'no_longer_needed', NULL
  );
  IF (v_result->>'business_closed')::boolean IS DISTINCT FROM false
     OR (SELECT is_active FROM public.businesses WHERE id = v_business_shared) IS DISTINCT FROM true
     OR (SELECT is_active FROM public.users WHERE id = v_second_owner) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'deleting one of multiple owners closed or altered the remaining owner';
  END IF;
  IF (SELECT email FROM public.users WHERE id = v_owner) = v_original_email
     OR (SELECT deleted_at FROM public.users WHERE id = v_owner) IS NULL THEN
    RAISE EXCEPTION 'owner tombstone did not scrub the old email';
  END IF;
  PERFORM set_config('request.jwt.claim.sub', v_owner::text, true);
  IF public.retivox_current_identity_active()
     OR public.get_my_business_id() IS NOT NULL
     OR public.get_my_global_role() IS NOT NULL THEN
    RAISE EXCEPTION 'a previously issued owner JWT retained active business access';
  END IF;
  PERFORM set_config('request.jwt.claim.sub', v_second_owner::text, true);
  IF NOT public.retivox_current_identity_active()
     OR public.get_my_business_id() IS DISTINCT FROM v_business_shared THEN
    RAISE EXCEPTION 'remaining owner access was incorrectly revoked';
  END IF;
  -- The same request is idempotent and does not create a second audit record.
  v_operation_id := (v_result->>'operation_id')::uuid;
  v_result := public.retivox_account_lifecycle_request_owner_delete(
    v_owner, v_request_owner_shared, 'no_longer_needed', NULL
  );
  IF (v_result->>'operation_id')::uuid <> v_operation_id
     OR (SELECT count(*) FROM public.account_lifecycle_operations WHERE request_id = v_request_owner_shared) <> 1 THEN
    RAISE EXCEPTION 'repeated owner deletion was not idempotent';
  END IF;
  IF (SELECT public.retivox_account_lifecycle_record_auth_cleanup(v_operation_id, ARRAY[v_owner], NULL)) <> 'completed' THEN
    RAISE EXCEPTION 'successful Auth cleanup did not complete its lifecycle operation';
  END IF;

  -- Closing the last-owner business leaves profile/branch/history rows in
  -- place, disables access and cancels renewal. A delayed callback cannot
  -- reactivate the subscription.
  v_result := public.retivox_account_lifecycle_request_owner_delete(
    v_closing_owner, v_request_closed, 'business_closed', 'Synthetic test only'
  );
  IF (v_result->>'business_closed')::boolean IS DISTINCT FROM true
     OR (SELECT is_active FROM public.businesses WHERE id = v_business_closed) IS DISTINCT FROM false
     OR (SELECT closed_at FROM public.businesses WHERE id = v_business_closed) IS NULL
     OR (SELECT is_active FROM public.branches WHERE id = v_branch_closed) IS DISTINCT FROM false
     OR (SELECT is_active FROM public.users WHERE id = v_employee_closed) IS DISTINCT FROM false
     OR (SELECT deleted_at FROM public.users WHERE id = v_employee_closed) IS NULL THEN
    RAISE EXCEPTION 'last-owner closure did not archive and revoke the business';
  END IF;
  IF (SELECT status FROM public.subscriptions WHERE business_id = v_business_closed) <> 'cancelled'
     OR (SELECT auto_renew_enabled FROM public.subscriptions WHERE business_id = v_business_closed)
     OR (SELECT next_plan_key FROM public.subscriptions WHERE business_id = v_business_closed) IS NOT NULL THEN
    RAISE EXCEPTION 'closure did not stop renewals or scheduled plan changes';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.business_payment_provider_settings WHERE business_id = v_business_closed) THEN
    RAISE EXCEPTION 'closure erased provider configuration before the already-paid period ended';
  END IF;
  -- Model the trusted subscription lifecycle worker, not the revoked owner.
  PERFORM set_config('request.jwt.claim.sub', '', true);
  UPDATE public.subscriptions SET current_period_end = now() - interval '1 minute'
   WHERE business_id = v_business_closed;
  IF EXISTS (SELECT 1 FROM public.business_payment_provider_settings WHERE business_id = v_business_closed) THEN
    RAISE EXCEPTION 'the existing provider-cleanup trigger no longer runs when the paid entitlement ends';
  END IF;
  UPDATE public.subscriptions SET status = 'active', auto_renew_enabled = true
   WHERE business_id = v_business_closed;
  IF (SELECT status FROM public.subscriptions WHERE business_id = v_business_closed) <> 'cancelled'
     OR (SELECT auto_renew_enabled FROM public.subscriptions WHERE business_id = v_business_closed) THEN
    RAISE EXCEPTION 'delayed subscription update reactivated a closed business';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = v_employee_closed)
     OR NOT EXISTS (SELECT 1 FROM public.user_branch_roles WHERE user_id = v_employee_closed)
     OR NOT EXISTS (SELECT 1 FROM public.subscriptions WHERE business_id = v_business_closed)
     OR NOT EXISTS (SELECT 1 FROM public.audit_logs WHERE entity_id = v_business_closed AND action = 'account_closed') THEN
    RAISE EXCEPTION 'closure deleted historical account, membership, subscription, or audit rows';
  END IF;
  PERFORM set_config('request.jwt.claim.sub', v_closing_owner::text, true);
  IF public.retivox_current_identity_active()
     OR public.get_my_business_id() IS NOT NULL
     OR public.get_my_global_role() IS NOT NULL THEN
    RAISE EXCEPTION 'a previously issued closed-owner JWT retained access';
  END IF;

  -- Reuse of the former email is possible while the tombstone remains for
  -- historical foreign keys.
  INSERT INTO public.users(id, business_id, name, email, global_role, is_active)
  VALUES ('14000000-0000-4000-8000-000000000016', v_business_other,
          'Synthetic New Owner', v_original_email, 'owner', true);
EXCEPTION WHEN OTHERS THEN
  GET STACKED DIAGNOSTICS v_message = MESSAGE_TEXT;
  IF v_message LIKE 'test assertion:%' THEN RAISE; END IF;
  RAISE;
END;
$$;

ROLLBACK;
