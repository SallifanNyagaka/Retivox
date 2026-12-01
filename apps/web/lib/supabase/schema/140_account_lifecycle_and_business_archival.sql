-- Securely archive business accounts and revoke staff access without deleting
-- business history or actor foreign keys. Auth Admin deletion is completed by
-- the trusted server after this transaction commits.

ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS closed_at timestamptz,
  ADD COLUMN IF NOT EXISTS closure_reason text;

CREATE TABLE IF NOT EXISTS public.account_lifecycle_operations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL UNIQUE,
  operation_type text NOT NULL CHECK (operation_type IN ('owner_account_deletion', 'staff_removal')),
  actor_user_id uuid,
  subject_user_id uuid,
  business_id uuid REFERENCES public.businesses(id) ON DELETE SET NULL,
  business_name_snapshot text NOT NULL,
  subject_name_snapshot text,
  subject_role_snapshot text,
  reason_code text NOT NULL,
  feedback text,
  business_closed boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'pending_auth_cleanup'
    CHECK (status IN ('pending_auth_cleanup', 'cleanup_failed', 'completed')),
  auth_user_ids uuid[] NOT NULL DEFAULT '{}',
  auth_cleanup_attempts integer NOT NULL DEFAULT 0 CHECK (auth_cleanup_attempts >= 0),
  auth_cleanup_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_account_lifecycle_cleanup_queue
  ON public.account_lifecycle_operations (status, created_at)
  WHERE status <> 'completed';
CREATE INDEX IF NOT EXISTS idx_account_lifecycle_business_history
  ON public.account_lifecycle_operations (business_id, created_at DESC);
ALTER TABLE public.account_lifecycle_operations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.account_lifecycle_operations FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.account_lifecycle_operations TO service_role;

COMMENT ON TABLE public.account_lifecycle_operations IS
  'Minimized audit and retry queue for owner deletion and scoped staff removal. No email, phone, or credentials are stored.';

-- Keep inactive tombstones out of authentication and business authorization.
-- Existing authenticated sessions are stateless JWTs; these live profile and
-- business checks revoke their database access immediately after this commit.
CREATE OR REPLACE FUNCTION public.get_my_business_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT account.business_id
    FROM public.users AS account
    JOIN public.businesses AS business ON business.id = account.business_id
   WHERE account.id = auth.uid()
     AND account.is_active = true
     AND account.deleted_at IS NULL
     AND business.is_active = true
     AND COALESCE(business.platform_status, 'active') NOT IN ('deactivated', 'deletion_scheduled')
     AND business.closed_at IS NULL;
$$;

CREATE OR REPLACE FUNCTION public.get_my_global_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT account.global_role
    FROM public.users AS account
    JOIN public.businesses AS business ON business.id = account.business_id
   WHERE account.id = auth.uid()
     AND account.is_active = true
     AND account.deleted_at IS NULL
     AND business.is_active = true
     AND COALESCE(business.platform_status, 'active') NOT IN ('deactivated', 'deletion_scheduled')
     AND business.closed_at IS NULL;
$$;
REVOKE ALL ON FUNCTION public.get_my_business_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_my_global_role() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_business_id() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_my_global_role() TO authenticated, service_role;

-- Some private tables intentionally use auth.uid() directly. A still-valid
-- JWT must not continue to read or write these rows after the profile has
-- been retired. Platform operators retain their separate platform identity.
CREATE OR REPLACE FUNCTION public.retivox_current_identity_active()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.users AS account
      JOIN public.businesses AS business ON business.id = account.business_id
     WHERE account.id = auth.uid()
       AND account.is_active = true
       AND account.deleted_at IS NULL
       AND business.is_active = true
       AND COALESCE(business.platform_status, 'active') NOT IN ('deactivated', 'deletion_scheduled')
       AND business.closed_at IS NULL
  ) OR EXISTS (
    SELECT 1 FROM public.platform_users AS platform
     WHERE platform.id = auth.uid() AND platform.is_active = true
  );
$$;
REVOKE ALL ON FUNCTION public.retivox_current_identity_active() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.retivox_current_identity_active() TO authenticated, service_role;

DROP POLICY IF EXISTS notifications_select ON public.notifications;
CREATE POLICY notifications_select ON public.notifications
  FOR SELECT USING (recipient_id = auth.uid() AND public.retivox_current_identity_active());
DROP POLICY IF EXISTS notifications_update ON public.notifications;
CREATE POLICY notifications_update ON public.notifications
  FOR UPDATE USING (recipient_id = auth.uid() AND public.retivox_current_identity_active())
  WITH CHECK (recipient_id = auth.uid() AND public.retivox_current_identity_active());

DROP POLICY IF EXISTS sync_queue_select ON public.sync_queue;
CREATE POLICY sync_queue_select ON public.sync_queue
  FOR SELECT USING (user_id = auth.uid() AND public.retivox_current_identity_active());
DROP POLICY IF EXISTS sync_queue_insert ON public.sync_queue;
CREATE POLICY sync_queue_insert ON public.sync_queue
  FOR INSERT WITH CHECK (user_id = auth.uid() AND public.retivox_current_identity_active());
DROP POLICY IF EXISTS sync_queue_update ON public.sync_queue;
CREATE POLICY sync_queue_update ON public.sync_queue
  FOR UPDATE USING (user_id = auth.uid() AND public.retivox_current_identity_active())
  WITH CHECK (user_id = auth.uid() AND public.retivox_current_identity_active());

-- Deactivated profiles are tombstones, so their old contact address can be
-- reused without removing historical actor rows.
DROP INDEX IF EXISTS public.idx_users_global_normalized_email_unique;
CREATE UNIQUE INDEX idx_users_global_normalized_email_unique
  ON public.users (lower(trim(email)))
  WHERE is_active = true AND deleted_at IS NULL;

CREATE OR REPLACE FUNCTION public.retivox_account_email_in_use(p_email text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users AS account
     WHERE account.is_active = true
       AND account.deleted_at IS NULL
       AND lower(trim(account.email)) = lower(trim(p_email))
  );
$$;
REVOKE ALL ON FUNCTION public.retivox_account_email_in_use(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.retivox_account_email_in_use(text) TO service_role;

CREATE OR REPLACE FUNCTION public.retivox_employee_email_in_use(p_email text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users AS account
     WHERE account.global_role = 'employee'
       AND account.is_active = true
       AND account.deleted_at IS NULL
       AND lower(trim(account.email)) = lower(trim(p_email))
  );
$$;
REVOKE ALL ON FUNCTION public.retivox_employee_email_in_use(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.retivox_employee_email_in_use(text) TO service_role;

CREATE OR REPLACE FUNCTION public.retivox_account_lifecycle_request_owner_delete(
  p_actor_user_id uuid,
  p_request_id uuid,
  p_reason_code text,
  p_feedback text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor public.users%ROWTYPE;
  v_business public.businesses%ROWTYPE;
  v_operation public.account_lifecycle_operations%ROWTYPE;
  v_other_owner boolean;
  v_closes_business boolean;
  v_auth_ids uuid[] := '{}';
  v_name text;
BEGIN
  IF p_actor_user_id IS NULL OR p_request_id IS NULL THEN
    RAISE EXCEPTION 'Account deletion request is invalid';
  END IF;
  IF p_reason_code NOT IN (
    'business_closed', 'subscription_cost', 'missing_functionality',
    'performance', 'difficult_to_use', 'switching_system', 'no_longer_needed',
    'other', 'prefer_not_to_say'
  ) THEN
    RAISE EXCEPTION 'Choose a valid account deletion reason';
  END IF;
  IF length(COALESCE(p_feedback, '')) > 1000 THEN
    RAISE EXCEPTION 'Additional feedback is too long';
  END IF;

  SELECT * INTO v_operation
    FROM public.account_lifecycle_operations
   WHERE request_id = p_request_id
   FOR UPDATE;
  IF FOUND THEN
    IF v_operation.actor_user_id IS DISTINCT FROM p_actor_user_id
       OR v_operation.operation_type <> 'owner_account_deletion' THEN
      RAISE EXCEPTION 'This deletion request identifier is already in use';
    END IF;
    RETURN jsonb_build_object(
      'operation_id', v_operation.id,
      'status', v_operation.status,
      'business_closed', v_operation.business_closed,
      'auth_user_ids', to_jsonb(v_operation.auth_user_ids)
    );
  END IF;

  SELECT * INTO v_actor FROM public.users
   WHERE id = p_actor_user_id FOR UPDATE;
  IF NOT FOUND OR v_actor.global_role <> 'owner' OR v_actor.is_active IS DISTINCT FROM true
     OR v_actor.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Only an active business owner can request account deletion';
  END IF;
  SELECT * INTO v_business FROM public.businesses
   WHERE id = v_actor.business_id FOR UPDATE;
  IF NOT FOUND OR v_business.is_active IS DISTINCT FROM true OR v_business.closed_at IS NOT NULL THEN
    RAISE EXCEPTION 'This business is already closed or unavailable';
  END IF;

  -- The current user schema has one profile business. Do not silently revoke
  -- other active business roles that the current schema cannot represent.
  IF EXISTS (
    SELECT 1 FROM public.user_branch_roles role
     WHERE role.user_id = p_actor_user_id
       AND role.business_id <> v_business.id
       AND role.is_active = true
  ) THEN
    RAISE EXCEPTION 'This login has another active business assignment. Resolve that assignment before deleting the account';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.users owner_profile
     WHERE owner_profile.business_id = v_business.id
       AND owner_profile.global_role = 'owner'
       AND owner_profile.is_active = true
       AND owner_profile.deleted_at IS NULL
       AND owner_profile.id <> p_actor_user_id
  ) INTO v_other_owner;
  v_closes_business := NOT v_other_owner;

  IF v_closes_business AND EXISTS (
    SELECT 1 FROM public.user_branch_roles role
     JOIN public.users account ON account.id = role.user_id
     WHERE account.business_id = v_business.id
       AND role.business_id <> v_business.id
       AND role.is_active = true
  ) THEN
    RAISE EXCEPTION 'A business member has another active business assignment; resolve that assignment before closing this business';
  END IF;

  IF v_closes_business THEN
    SELECT COALESCE(array_agg(account.id), '{}') INTO v_auth_ids
      FROM public.users account
     WHERE account.business_id = v_business.id
       AND NOT EXISTS (SELECT 1 FROM public.platform_users platform WHERE platform.id = account.id);

    UPDATE public.user_branch_roles
       SET is_active = false,
           deactivated_at = COALESCE(deactivated_at, now()),
           deactivated_by = p_actor_user_id
     WHERE business_id = v_business.id AND is_active = true;

    UPDATE public.branches
       SET is_active = false
     WHERE business_id = v_business.id AND is_active = true;

    UPDATE public.users AS account
       SET is_active = false,
           deleted_at = COALESCE(account.deleted_at, now()),
           deleted_by = p_actor_user_id,
           delete_reason = 'business_closed',
           name = CASE WHEN account.global_role = 'owner' THEN 'Former owner' ELSE 'Former staff member' END,
           email = 'retired+' || account.id::text || '@retivox.invalid',
           phone = NULL
     WHERE account.business_id = v_business.id
       AND account.deleted_at IS NULL;

    UPDATE public.businesses
       SET is_active = false,
           platform_status = 'deactivated',
           platform_status_note = 'Closed at the owner’s request',
           deactivated_at = COALESCE(deactivated_at, now()),
           closed_at = now(),
           closure_reason = p_reason_code,
           retention_legal_hold = COALESCE(retention_legal_hold, false)
     WHERE id = v_business.id;

    -- Ending renewal here is local and authoritative. It preserves payment
    -- history and causes existing status triggers to remove unentitled secret
    -- provider configuration. No refund or payment reversal is made.
    UPDATE public.subscriptions
       SET auto_renew_enabled = false,
           auto_renew_status = 'cancelled',
           cancelled_at = COALESCE(cancelled_at, now()),
           status = 'cancelled',
           next_plan_key = NULL,
           next_billing_interval = NULL,
           next_monthly_amount = NULL,
           next_currency = NULL,
           next_payment_provider = NULL,
           next_period_start = NULL,
           next_period_amount = NULL
     WHERE business_id = v_business.id
       AND (auto_renew_enabled OR auto_renew_status <> 'cancelled'
            OR status <> 'cancelled' OR next_plan_key IS NOT NULL);
  ELSE
    SELECT name INTO v_name FROM public.users WHERE id = p_actor_user_id;
    IF NOT EXISTS (SELECT 1 FROM public.platform_users WHERE id = p_actor_user_id) THEN
      v_auth_ids := ARRAY[p_actor_user_id];
    END IF;
    UPDATE public.user_branch_roles
       SET is_active = false,
           deactivated_at = COALESCE(deactivated_at, now()),
           deactivated_by = p_actor_user_id
     WHERE business_id = v_business.id AND user_id = p_actor_user_id AND is_active = true;
    UPDATE public.users
       SET is_active = false,
           deleted_at = COALESCE(deleted_at, now()),
           deleted_by = p_actor_user_id,
           delete_reason = 'owner_account_deleted',
           name = 'Former owner',
           email = 'retired+' || p_actor_user_id::text || '@retivox.invalid',
           phone = NULL
     WHERE id = p_actor_user_id;
  END IF;

  INSERT INTO public.account_lifecycle_operations (
    request_id, operation_type, actor_user_id, subject_user_id, business_id,
    business_name_snapshot, subject_name_snapshot, subject_role_snapshot,
    reason_code, feedback, business_closed, auth_user_ids, status
  ) VALUES (
    p_request_id, 'owner_account_deletion', p_actor_user_id, p_actor_user_id, v_business.id,
    v_business.name, v_actor.name, 'owner', p_reason_code,
    NULLIF(trim(COALESCE(p_feedback, '')), ''), v_closes_business, v_auth_ids,
    CASE WHEN cardinality(v_auth_ids) = 0 THEN 'completed' ELSE 'pending_auth_cleanup' END
  ) RETURNING * INTO v_operation;

  INSERT INTO public.audit_logs (
    business_id, actor_id, entity_type, entity_id, action, old_value, new_value
  ) VALUES (
    v_business.id, p_actor_user_id, 'business', v_business.id,
    CASE WHEN v_closes_business THEN 'account_closed' ELSE 'owner_account_removed' END,
    jsonb_build_object('is_active', true, 'platform_status', v_business.platform_status),
    jsonb_build_object('closed', v_closes_business, 'operation_id', v_operation.id,
                       'reason_code', p_reason_code)
  );

  IF v_closes_business THEN
    INSERT INTO public.platform_business_lifecycle_events (
      business_id, event_type, owner_email, note, metadata
    ) VALUES (
      v_business.id, 'deleted', NULL, 'Owner requested account deletion',
      jsonb_build_object('operation_id', v_operation.id, 'reason_code', p_reason_code)
    );
  END IF;

  RETURN jsonb_build_object(
    'operation_id', v_operation.id,
    'status', v_operation.status,
    'business_closed', v_operation.business_closed,
    'auth_user_ids', to_jsonb(v_operation.auth_user_ids)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.retivox_account_lifecycle_remove_staff(
  p_actor_user_id uuid,
  p_business_id uuid,
  p_target_user_id uuid,
  p_request_id uuid,
  p_reason_code text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor public.users%ROWTYPE;
  v_target public.users%ROWTYPE;
  v_business public.businesses%ROWTYPE;
  v_operation public.account_lifecycle_operations%ROWTYPE;
  v_other_business uuid;
  v_other_business_count integer;
  v_other_role text;
  v_auth_ids uuid[] := '{}';
BEGIN
  IF p_actor_user_id IS NULL OR p_business_id IS NULL OR p_target_user_id IS NULL OR p_request_id IS NULL THEN
    RAISE EXCEPTION 'Staff removal request is invalid';
  END IF;
  IF p_reason_code NOT IN ('role_change', 'performance', 'security', 'left_business', 'other', 'prefer_not_to_say') THEN
    RAISE EXCEPTION 'Choose a valid staff removal reason';
  END IF;

  SELECT * INTO v_operation FROM public.account_lifecycle_operations
   WHERE request_id = p_request_id FOR UPDATE;
  IF FOUND THEN
    IF v_operation.actor_user_id IS DISTINCT FROM p_actor_user_id
       OR v_operation.subject_user_id IS DISTINCT FROM p_target_user_id
       OR v_operation.operation_type <> 'staff_removal' THEN
      RAISE EXCEPTION 'This staff removal request identifier is already in use';
    END IF;
    RETURN jsonb_build_object('operation_id', v_operation.id, 'status', v_operation.status,
                              'auth_user_ids', to_jsonb(v_operation.auth_user_ids));
  END IF;

  SELECT * INTO v_actor FROM public.users WHERE id = p_actor_user_id FOR UPDATE;
  SELECT * INTO v_business FROM public.businesses WHERE id = p_business_id FOR UPDATE;
  SELECT * INTO v_target FROM public.users
   WHERE id = p_target_user_id AND business_id = p_business_id FOR UPDATE;
  IF NOT FOUND OR v_target.deleted_at IS NOT NULL OR v_target.is_active IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'The selected staff account is no longer active';
  END IF;
  IF v_actor.business_id IS DISTINCT FROM p_business_id OR v_actor.is_active IS DISTINCT FROM true
     OR v_actor.deleted_at IS NOT NULL OR v_actor.global_role NOT IN ('owner', 'admin')
     OR v_business.is_active IS DISTINCT FROM true OR v_business.closed_at IS NOT NULL THEN
    RAISE EXCEPTION 'The actor is not authorized to remove staff from this business';
  END IF;
  IF v_target.global_role NOT IN ('employee', 'admin') THEN
    RAISE EXCEPTION 'Only employees and administrators can be removed here';
  END IF;
  IF v_actor.global_role = 'admin' AND v_target.global_role <> 'employee' THEN
    RAISE EXCEPTION 'Administrators may remove employees only';
  END IF;
  IF v_actor.global_role = 'admin' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.user_branch_roles target_role
      JOIN public.user_branch_roles manager_role
        ON manager_role.business_id = target_role.business_id
       AND manager_role.branch_id = target_role.branch_id
       AND manager_role.user_id = p_actor_user_id
       AND manager_role.role = 'admin'
       AND manager_role.is_active = true
     WHERE target_role.user_id = p_target_user_id
       AND target_role.business_id = p_business_id
       AND target_role.role = 'employee'
       AND target_role.is_active = true
    ) OR EXISTS (
      SELECT 1 FROM public.user_branch_roles target_role
       WHERE target_role.user_id = p_target_user_id
         AND target_role.business_id = p_business_id
         AND target_role.role = 'employee'
         AND target_role.is_active = true
         AND NOT EXISTS (
           SELECT 1 FROM public.user_branch_roles manager_role
            WHERE manager_role.user_id = p_actor_user_id
              AND manager_role.business_id = p_business_id
              AND manager_role.branch_id = target_role.branch_id
              AND manager_role.role = 'admin' AND manager_role.is_active = true
         )
    ) THEN
      RAISE EXCEPTION 'This employee has access to branches you do not manage';
    END IF;
  END IF;

  SELECT count(DISTINCT business_id)::integer,
         (array_agg(DISTINCT business_id ORDER BY business_id))[1]
    INTO v_other_business_count, v_other_business
    FROM public.user_branch_roles
   WHERE user_id = p_target_user_id
     AND business_id <> p_business_id
     AND is_active = true;
  IF v_other_business_count > 1 THEN
    RAISE EXCEPTION 'This login has active access to multiple other businesses which this account model cannot represent safely';
  END IF;

  SELECT role INTO v_other_role
    FROM public.user_branch_roles
   WHERE user_id = p_target_user_id
     AND business_id = v_other_business
     AND is_active = true
   ORDER BY CASE role WHEN 'owner' THEN 3 WHEN 'admin' THEN 2 ELSE 1 END DESC
   LIMIT 1;

  UPDATE public.user_branch_roles
     SET is_active = false,
         deactivated_at = COALESCE(deactivated_at, now()),
         deactivated_by = p_actor_user_id
   WHERE user_id = p_target_user_id AND business_id = p_business_id AND is_active = true;

  IF v_other_business_count = 1 THEN
    UPDATE public.users SET business_id = v_other_business,
                            global_role = COALESCE(v_other_role, global_role)
     WHERE id = p_target_user_id;
  ELSE
    IF NOT EXISTS (SELECT 1 FROM public.platform_users WHERE id = p_target_user_id) THEN
      v_auth_ids := ARRAY[p_target_user_id];
    END IF;
    UPDATE public.users
       SET is_active = false,
           deleted_at = COALESCE(deleted_at, now()),
           deleted_by = p_actor_user_id,
           delete_reason = p_reason_code,
           name = CASE WHEN v_target.global_role = 'admin' THEN 'Former administrator' ELSE 'Former employee' END,
           email = 'retired+' || p_target_user_id::text || '@retivox.invalid',
           phone = NULL
     WHERE id = p_target_user_id;
  END IF;

  INSERT INTO public.account_lifecycle_operations (
    request_id, operation_type, actor_user_id, subject_user_id, business_id,
    business_name_snapshot, subject_name_snapshot, subject_role_snapshot,
    reason_code, business_closed, auth_user_ids, status
  ) VALUES (
    p_request_id, 'staff_removal', p_actor_user_id, p_target_user_id, p_business_id,
    v_business.name, v_target.name, v_target.global_role, p_reason_code, false, v_auth_ids,
    CASE WHEN cardinality(v_auth_ids) = 0 THEN 'completed' ELSE 'pending_auth_cleanup' END
  ) RETURNING * INTO v_operation;

  INSERT INTO public.audit_logs (
    business_id, actor_id, entity_type, entity_id, action, old_value, new_value
  ) VALUES (
    p_business_id, p_actor_user_id, 'user', p_target_user_id, 'staff_membership_removed',
    jsonb_build_object('global_role', v_target.global_role),
    jsonb_build_object('operation_id', v_operation.id, 'reason_code', p_reason_code,
                       'other_business_membership_preserved', v_other_business_count = 1)
  );

  RETURN jsonb_build_object('operation_id', v_operation.id, 'status', v_operation.status,
                            'auth_user_ids', to_jsonb(v_operation.auth_user_ids));
END;
$$;

CREATE OR REPLACE FUNCTION public.retivox_account_lifecycle_record_auth_cleanup(
  p_operation_id uuid,
  p_deleted_user_ids uuid[],
  p_error text DEFAULT NULL
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_operation public.account_lifecycle_operations%ROWTYPE;
  v_remaining uuid[];
BEGIN
  SELECT * INTO v_operation FROM public.account_lifecycle_operations
   WHERE id = p_operation_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Account lifecycle operation not found'; END IF;
  SELECT COALESCE(array_agg(user_id), '{}') INTO v_remaining
    FROM unnest(v_operation.auth_user_ids) AS user_id
   WHERE NOT (user_id = ANY(COALESCE(p_deleted_user_ids, '{}')));
  UPDATE public.account_lifecycle_operations
     SET auth_user_ids = v_remaining,
         auth_cleanup_attempts = auth_cleanup_attempts + 1,
         auth_cleanup_error = CASE WHEN cardinality(v_remaining) = 0 THEN NULL
                                   ELSE left(COALESCE(p_error, 'Auth identity cleanup is pending'), 240) END,
         status = CASE WHEN cardinality(v_remaining) = 0 THEN 'completed' ELSE 'cleanup_failed' END,
         completed_at = CASE WHEN cardinality(v_remaining) = 0 THEN COALESCE(completed_at, now()) ELSE NULL END
   WHERE id = p_operation_id;
  RETURN CASE WHEN cardinality(v_remaining) = 0 THEN 'completed' ELSE 'cleanup_failed' END;
END;
$$;

-- Closed tenants cannot be revived by a delayed payment callback or scheduled
-- lifecycle transition. Existing payment history remains untouched.
CREATE OR REPLACE FUNCTION public.retivox_keep_closed_business_subscription_closed()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.businesses business
     WHERE business.id = NEW.business_id AND business.closed_at IS NOT NULL
  ) THEN
    NEW.status := 'cancelled';
    NEW.cancelled_at := COALESCE(NEW.cancelled_at, now());
    NEW.auto_renew_enabled := false;
    NEW.auto_renew_status := 'cancelled';
    NEW.next_plan_key := NULL;
    NEW.next_billing_interval := NULL;
    NEW.next_monthly_amount := NULL;
    NEW.next_currency := NULL;
    NEW.next_payment_provider := NULL;
    NEW.next_period_start := NULL;
    NEW.next_period_amount := NULL;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS zz_retivox_keep_closed_business_subscription_closed ON public.subscriptions;
CREATE TRIGGER zz_retivox_keep_closed_business_subscription_closed
BEFORE INSERT OR UPDATE ON public.subscriptions
FOR EACH ROW EXECUTE FUNCTION public.retivox_keep_closed_business_subscription_closed();

-- Legacy client-callable deletion RPCs are no longer permitted. All destructive
-- requests must pass through the authenticated server path and fresh reauth.
REVOKE ALL ON FUNCTION public.manager_close_staff_account(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.owner_hard_delete_staff_user(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.retivox_account_lifecycle_request_owner_delete(uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.retivox_account_lifecycle_remove_staff(uuid, uuid, uuid, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.retivox_account_lifecycle_record_auth_cleanup(uuid, uuid[], text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.retivox_keep_closed_business_subscription_closed() FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
  v_job_id bigint;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    SELECT jobid INTO v_job_id FROM cron.job WHERE jobname = 'retivox-account-lifecycle-retention';
    IF v_job_id IS NOT NULL THEN PERFORM cron.unschedule(v_job_id); END IF;
  END IF;
END;
$$;

DROP FUNCTION IF EXISTS public.retivox_process_account_lifecycle_retention();
GRANT EXECUTE ON FUNCTION public.retivox_account_lifecycle_request_owner_delete(uuid, uuid, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.retivox_account_lifecycle_remove_staff(uuid, uuid, uuid, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.retivox_account_lifecycle_record_auth_cleanup(uuid, uuid[], text) TO service_role;

-- This migration does not install an automatic anonymization or purge job.
