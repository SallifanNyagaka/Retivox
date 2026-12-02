-- Central public support contacts and customer-to-platform support workflow.
-- All support data stays scoped to the authenticated business user; platform
-- operators use the existing trusted server-side console.

ALTER TABLE public.platform_subscription_payment_config
  ADD COLUMN IF NOT EXISTS support_phone_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS support_email_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS support_whatsapp_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS support_website_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS support_hours text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS support_availability_message text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS support_address text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS support_address_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS support_instructions text NOT NULL DEFAULT '';

UPDATE public.platform_subscription_payment_config
   SET support_phone_enabled = support_phone_enabled OR NULLIF(trim(COALESCE(support_phone, '')), '') IS NOT NULL,
       support_email_enabled = support_email_enabled OR NULLIF(trim(COALESCE(support_email, '')), '') IS NOT NULL,
       support_whatsapp_enabled = support_whatsapp_enabled OR NULLIF(trim(COALESCE(support_whatsapp, '')), '') IS NOT NULL,
       support_website_enabled = support_website_enabled OR NULLIF(trim(COALESCE(support_website, '')), '') IS NOT NULL;

COMMENT ON COLUMN public.platform_subscription_payment_config.support_phone_enabled IS 'Explicitly allows this configured public support phone to be shown to customers.';
COMMENT ON COLUMN public.platform_subscription_payment_config.support_email_enabled IS 'Explicitly allows this configured public support email to be shown to customers.';
COMMENT ON COLUMN public.platform_subscription_payment_config.support_whatsapp_enabled IS 'Explicitly allows this configured public WhatsApp number to be shown to customers.';
COMMENT ON COLUMN public.platform_subscription_payment_config.support_website_enabled IS 'Explicitly allows this configured support website to be shown to customers.';

ALTER TABLE public.integration_setup_requests
  ADD COLUMN IF NOT EXISTS branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS merchant_account_type text,
  ADD COLUMN IF NOT EXISTS merchant_shortcode text,
  ADD COLUMN IF NOT EXISTS merchant_number text,
  ADD COLUMN IF NOT EXISTS contact_name text,
  ADD COLUMN IF NOT EXISTS contact_phone text,
  ADD COLUMN IF NOT EXISTS customer_update text NOT NULL DEFAULT '';

ALTER TABLE public.integration_setup_requests
  DROP CONSTRAINT IF EXISTS integration_setup_requests_status_check;
ALTER TABLE public.integration_setup_requests
  ADD CONSTRAINT integration_setup_requests_status_check
  CHECK (status IN ('requested', 'quoted', 'awaiting_information', 'awaiting_payment', 'in_progress', 'verification', 'completed', 'rejected', 'cancelled'));

ALTER TABLE public.integration_setup_requests
  DROP CONSTRAINT IF EXISTS integration_setup_requests_merchant_account_type_check;
ALTER TABLE public.integration_setup_requests
  ADD CONSTRAINT integration_setup_requests_merchant_account_type_check
  CHECK (merchant_account_type IS NULL OR merchant_account_type IN ('buy_goods', 'paybill'));

CREATE UNIQUE INDEX IF NOT EXISTS idx_integration_setup_requests_one_active_scope
  ON public.integration_setup_requests (business_id, provider, COALESCE(branch_id, '00000000-0000-0000-0000-000000000000'::uuid))
  WHERE status IN ('requested', 'quoted', 'awaiting_information', 'awaiting_payment', 'in_progress', 'verification');

CREATE TABLE IF NOT EXISTS public.customer_support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid REFERENCES public.businesses(id) ON DELETE SET NULL,
  business_name_snapshot text NOT NULL DEFAULT '',
  requester_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  subject text NOT NULL CHECK (length(trim(subject)) BETWEEN 3 AND 150),
  category text NOT NULL CHECK (category IN ('technical', 'account_subscription', 'payment', 'mpesa_configuration', 'feature_request', 'general')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'awaiting_customer', 'resolved', 'closed')),
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  assigned_to uuid REFERENCES public.platform_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  last_message_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_customer_support_tickets_requester_recent
  ON public.customer_support_tickets (requester_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_customer_support_tickets_queue
  ON public.customer_support_tickets (status, priority, last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_customer_support_tickets_business_recent
  ON public.customer_support_tickets (business_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.customer_support_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES public.customer_support_tickets(id) ON DELETE CASCADE,
  author_type text NOT NULL CHECK (author_type IN ('customer', 'platform')),
  author_user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  author_platform_user_id uuid REFERENCES public.platform_users(id) ON DELETE SET NULL,
  is_internal boolean NOT NULL DEFAULT false,
  body text NOT NULL CHECK (length(trim(body)) BETWEEN 1 AND 10000),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT customer_support_messages_author_check CHECK (
    (author_type = 'customer' AND author_user_id IS NOT NULL AND author_platform_user_id IS NULL AND is_internal = false)
    OR (author_type = 'platform' AND author_platform_user_id IS NOT NULL AND author_user_id IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_customer_support_messages_ticket_recent
  ON public.customer_support_messages (ticket_id, created_at);

CREATE TABLE IF NOT EXISTS public.platform_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_platform_user_id uuid NOT NULL REFERENCES public.platform_users(id) ON DELETE CASCADE,
  notification_key text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('support_ticket', 'service_request')),
  title text NOT NULL,
  body text NOT NULL,
  href text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  UNIQUE (recipient_platform_user_id, notification_key)
);

CREATE INDEX IF NOT EXISTS idx_platform_notifications_unread
  ON public.platform_notifications (recipient_platform_user_id, created_at DESC)
  WHERE read_at IS NULL;

ALTER TABLE public.customer_support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_support_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.customer_support_tickets, public.customer_support_messages, public.platform_notifications FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.customer_support_tickets, public.customer_support_messages TO authenticated;
GRANT ALL ON public.customer_support_tickets, public.customer_support_messages, public.platform_notifications TO service_role;

CREATE POLICY customer_support_tickets_read_own ON public.customer_support_tickets
  FOR SELECT TO authenticated
  USING (requester_id = (SELECT auth.uid()) AND business_id = public.get_my_business_id());

CREATE POLICY customer_support_messages_read_own ON public.customer_support_messages
  FOR SELECT TO authenticated
  USING (
    is_internal = false
    AND EXISTS (
      SELECT 1 FROM public.customer_support_tickets ticket
       WHERE ticket.id = customer_support_messages.ticket_id
         AND ticket.requester_id = (SELECT auth.uid())
         AND ticket.business_id = public.get_my_business_id()
    )
  );

CREATE OR REPLACE FUNCTION public.customer_create_support_ticket(
  p_subject text,
  p_category text,
  p_message text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_business uuid := public.get_my_business_id();
  v_business_name text;
  v_ticket uuid;
BEGIN
  IF v_actor IS NULL OR v_business IS NULL OR public.get_my_global_role() NOT IN ('owner', 'admin', 'employee') THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;
  SELECT name INTO v_business_name FROM public.businesses WHERE id = v_business;
  IF v_business_name IS NULL THEN RAISE EXCEPTION 'Business account could not be verified' USING ERRCODE = '42501'; END IF;
  IF length(trim(COALESCE(p_subject, ''))) NOT BETWEEN 3 AND 150
     OR length(trim(COALESCE(p_message, ''))) NOT BETWEEN 1 AND 10000
     OR p_category NOT IN ('technical', 'account_subscription', 'payment', 'mpesa_configuration', 'feature_request', 'general') THEN
    RAISE EXCEPTION 'Enter a valid subject, category, and message';
  END IF;

  INSERT INTO public.customer_support_tickets (business_id, business_name_snapshot, requester_id, subject, category)
  VALUES (v_business, v_business_name, v_actor, trim(p_subject), p_category)
  RETURNING id INTO v_ticket;

  INSERT INTO public.customer_support_messages (ticket_id, author_type, author_user_id, body)
  VALUES (v_ticket, 'customer', v_actor, trim(p_message));
  RETURN v_ticket;
END;
$$;
REVOKE ALL ON FUNCTION public.customer_create_support_ticket(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.customer_create_support_ticket(text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.customer_reply_support_ticket(p_ticket_id uuid, p_message text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_business uuid := public.get_my_business_id();
  v_ticket public.customer_support_tickets%ROWTYPE;
BEGIN
  IF v_actor IS NULL OR v_business IS NULL THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;
  IF length(trim(COALESCE(p_message, ''))) NOT BETWEEN 1 AND 10000 THEN
    RAISE EXCEPTION 'Enter a support reply';
  END IF;
  SELECT * INTO v_ticket
    FROM public.customer_support_tickets
   WHERE id = p_ticket_id
     AND requester_id = v_actor
     AND business_id = v_business
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Support request was not found' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.customer_support_messages (ticket_id, author_type, author_user_id, body)
  VALUES (p_ticket_id, 'customer', v_actor, trim(p_message));
  UPDATE public.customer_support_tickets
     SET status = CASE WHEN status IN ('resolved', 'closed') THEN 'open' ELSE 'in_progress' END,
         last_message_at = now(), updated_at = now()
   WHERE id = p_ticket_id;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.customer_reply_support_ticket(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.customer_reply_support_ticket(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.platform_update_customer_support_ticket(
  p_actor_id uuid,
  p_ticket_id uuid,
  p_status text,
  p_priority text,
  p_assigned_to uuid DEFAULT NULL,
  p_reply text DEFAULT '',
  p_internal_note text DEFAULT ''
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_current public.customer_support_tickets%ROWTYPE;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.platform_users WHERE id = p_actor_id AND is_active = true) THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;
  IF p_status NOT IN ('open','in_progress','awaiting_customer','resolved','closed')
     OR p_priority NOT IN ('low','normal','high','urgent')
     OR length(COALESCE(p_reply,'')) > 10000 OR length(COALESCE(p_internal_note,'')) > 10000 THEN
    RAISE EXCEPTION 'Invalid support update';
  END IF;
  IF p_assigned_to IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.platform_users WHERE id = p_assigned_to AND is_active = true) THEN
    RAISE EXCEPTION 'Assignee is not active';
  END IF;
  SELECT * INTO v_current FROM public.customer_support_tickets WHERE id = p_ticket_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Support request not found'; END IF;

  UPDATE public.customer_support_tickets
     SET status = p_status, priority = p_priority, assigned_to = p_assigned_to, updated_at = now()
   WHERE id = p_ticket_id;

  IF length(trim(COALESCE(p_reply,''))) > 0 THEN
    INSERT INTO public.customer_support_messages(ticket_id,author_type,author_platform_user_id,is_internal,body)
    VALUES (p_ticket_id,'platform',p_actor_id,false,trim(p_reply));
  END IF;
  IF length(trim(COALESCE(p_internal_note,''))) > 0 THEN
    INSERT INTO public.customer_support_messages(ticket_id,author_type,author_platform_user_id,is_internal,body)
    VALUES (p_ticket_id,'platform',p_actor_id,true,trim(p_internal_note));
  END IF;
  INSERT INTO public.platform_audit_logs(platform_user_id,entity_type,entity_id,action,old_value,new_value)
  VALUES (p_actor_id,'customer_support_ticket',p_ticket_id,'updated',
    jsonb_build_object('status',v_current.status,'priority',v_current.priority,'assigned_to',v_current.assigned_to),
    jsonb_build_object('status',p_status,'priority',p_priority,'assigned_to',p_assigned_to,
      'customer_replied',length(trim(COALESCE(p_reply,''))) > 0,
      'internal_note_added',length(trim(COALESCE(p_internal_note,''))) > 0));
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.platform_update_customer_support_ticket(uuid,uuid,text,text,uuid,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.platform_update_customer_support_ticket(uuid,uuid,text,text,uuid,text,text) TO service_role;

CREATE OR REPLACE FUNCTION public.notify_platform_of_support_activity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_ticket public.customer_support_tickets%ROWTYPE;
  v_key text;
  v_title text;
  v_body text;
  v_href text;
BEGIN
  IF TG_TABLE_NAME = 'customer_support_tickets' THEN
    v_ticket := NEW;
    v_key := 'support-opened:' || v_ticket.id::text;
    v_title := 'New customer support request';
    v_body := left(v_ticket.subject, 180);
    v_href := '/platform/support?ticket=' || v_ticket.id::text;
  ELSE
    IF NEW.author_type <> 'customer' OR NEW.is_internal THEN RETURN NEW; END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.customer_support_messages previous_message
       WHERE previous_message.ticket_id = NEW.ticket_id
         AND previous_message.id <> NEW.id
    ) THEN
      RETURN NEW;
    END IF;
    SELECT * INTO v_ticket FROM public.customer_support_tickets WHERE id = NEW.ticket_id;
    IF NOT FOUND THEN RETURN NEW; END IF;
    v_key := 'support-reply:' || NEW.id::text;
    v_title := 'Customer replied to a support request';
    v_body := left(NEW.body, 180);
    v_href := '/platform/support?ticket=' || v_ticket.id::text;
  END IF;

  INSERT INTO public.platform_notifications (recipient_platform_user_id, notification_key, kind, title, body, href)
  SELECT platform_user.id, v_key, 'support_ticket', v_title, v_body, v_href
    FROM public.platform_users platform_user
   WHERE platform_user.is_active = true
  ON CONFLICT (recipient_platform_user_id, notification_key) DO NOTHING;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.notify_platform_of_support_activity() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS notify_platform_of_support_ticket ON public.customer_support_tickets;
CREATE TRIGGER notify_platform_of_support_ticket
AFTER INSERT ON public.customer_support_tickets
FOR EACH ROW EXECUTE FUNCTION public.notify_platform_of_support_activity();

DROP TRIGGER IF EXISTS notify_platform_of_customer_support_reply ON public.customer_support_messages;
CREATE TRIGGER notify_platform_of_customer_support_reply
AFTER INSERT ON public.customer_support_messages
FOR EACH ROW EXECUTE FUNCTION public.notify_platform_of_support_activity();

CREATE OR REPLACE FUNCTION public.notify_customer_of_platform_support_message()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_ticket public.customer_support_tickets%ROWTYPE;
BEGIN
  IF NEW.author_type <> 'platform' OR NEW.is_internal THEN RETURN NEW; END IF;
  SELECT * INTO v_ticket FROM public.customer_support_tickets WHERE id = NEW.ticket_id;
  IF NOT FOUND OR v_ticket.requester_id IS NULL THEN RETURN NEW; END IF;
  INSERT INTO public.notifications (business_id, recipient_id, type, title, body, metadata)
  VALUES (
    v_ticket.business_id, v_ticket.requester_id, 'support_response',
    'Support replied to your request', left(NEW.body, 220),
    jsonb_build_object('support_ticket_id', v_ticket.id, 'support_message_id', NEW.id)
  );
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.notify_customer_of_platform_support_message() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS notify_customer_of_platform_support_message ON public.customer_support_messages;
CREATE TRIGGER notify_customer_of_platform_support_message
AFTER INSERT ON public.customer_support_messages
FOR EACH ROW EXECUTE FUNCTION public.notify_customer_of_platform_support_message();

CREATE OR REPLACE FUNCTION public.notify_platform_of_integration_setup()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  INSERT INTO public.platform_notifications (recipient_platform_user_id, notification_key, kind, title, body, href)
  SELECT platform_user.id, 'integration-setup:' || NEW.id::text, 'service_request',
         'New assisted setup request', upper(replace(NEW.provider, '_', ' ')),
         '/platform/integrations?request=' || NEW.id::text
    FROM public.platform_users platform_user
   WHERE platform_user.is_active = true
  ON CONFLICT (recipient_platform_user_id, notification_key) DO NOTHING;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.notify_platform_of_integration_setup() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS notify_platform_of_integration_setup ON public.integration_setup_requests;
CREATE TRIGGER notify_platform_of_integration_setup
AFTER INSERT ON public.integration_setup_requests
FOR EACH ROW EXECUTE FUNCTION public.notify_platform_of_integration_setup();

CREATE OR REPLACE FUNCTION public.notify_customer_of_support_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_message text;
BEGIN
  IF NEW.requester_id IS NULL OR (NEW.status IS NOT DISTINCT FROM OLD.status AND NEW.customer_update IS NOT DISTINCT FROM OLD.customer_update) THEN
    RETURN NEW;
  END IF;
  v_message := NULLIF(trim(COALESCE(NEW.customer_update, '')), '');
  INSERT INTO public.notifications (business_id, recipient_id, type, title, body, metadata)
  VALUES (
    NEW.business_id, NEW.requester_id, 'support_request_update',
    CASE WHEN NEW.status IS DISTINCT FROM OLD.status THEN 'M-Pesa setup request updated' ELSE 'Update from Retivox support' END,
    left(COALESCE(v_message, 'Your M-Pesa setup request status changed to ' || replace(NEW.status, '_', ' ') || '.'), 220),
    jsonb_build_object('integration_setup_request_id', NEW.id, 'status', NEW.status)
  );
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.notify_customer_of_support_update() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS notify_customer_of_support_update ON public.integration_setup_requests;
CREATE TRIGGER notify_customer_of_support_update
AFTER UPDATE OF status, customer_update ON public.integration_setup_requests
FOR EACH ROW EXECUTE FUNCTION public.notify_customer_of_support_update();

CREATE OR REPLACE FUNCTION public.notify_customer_of_support_ticket_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NEW.requester_id IS NULL OR NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;
  INSERT INTO public.notifications (business_id, recipient_id, type, title, body, metadata)
  VALUES (
    NEW.business_id, NEW.requester_id, 'support_status_update',
    'Support request status updated',
    'Your support request is now ' || replace(NEW.status, '_', ' ') || '.',
    jsonb_build_object('support_ticket_id', NEW.id, 'status', NEW.status)
  );
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.notify_customer_of_support_ticket_status() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS notify_customer_of_support_ticket_status ON public.customer_support_tickets;
CREATE TRIGGER notify_customer_of_support_ticket_status
AFTER UPDATE OF status ON public.customer_support_tickets
FOR EACH ROW EXECUTE FUNCTION public.notify_customer_of_support_ticket_status();


-- Let active tenant administrators request assisted configuration while keeping the
-- existing pricing, promotion, idempotency, audit, and entitlement flow intact.
DROP POLICY IF EXISTS integration_setup_requests_owner_read ON public.integration_setup_requests;
DROP POLICY IF EXISTS integration_setup_requests_owner_insert ON public.integration_setup_requests;
CREATE POLICY integration_setup_requests_owner_read ON public.integration_setup_requests
  FOR SELECT TO authenticated
  USING (business_id = public.get_my_business_id() AND public.get_my_global_role() IN ('owner','admin'));
CREATE POLICY integration_setup_requests_owner_insert ON public.integration_setup_requests
  FOR INSERT TO authenticated
  WITH CHECK (business_id = public.get_my_business_id() AND requested_by = auth.uid() AND public.get_my_global_role() IN ('owner','admin'));
CREATE OR REPLACE FUNCTION public.owner_request_integration_setup(
  p_provider text,
  p_request_notes text,
  p_promotion_code text,
  p_branch_id uuid
)
RETURNS TABLE(request_id uuid, quoted_fee numeric, currency text, setup_payment_status text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_business uuid := public.get_my_business_id();
  v_role text := public.get_my_global_role();
  v_branch uuid;
  v_fee numeric(10,2);
  v_original_fee numeric(10,2);
  v_currency text;
  v_override_fee numeric(10,2);
  v_override_currency text;
  v_promotion public.subscription_promotions%ROWTYPE;
  v_discount numeric(10,2) := 0;
  v_promotion_id uuid;
  v_request_id uuid;
  v_payment_status text;
  v_credit public.integration_setup_fee_credits%ROWTYPE;
BEGIN
  IF v_actor IS NULL OR v_business IS NULL OR (v_role IS DISTINCT FROM 'owner' AND v_role IS DISTINCT FROM 'admin') THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;
  IF v_role = 'admin' AND p_branch_id IS NULL THEN
    RAISE EXCEPTION 'Administrators must select a branch they manage.' USING ERRCODE = '42501';
  END IF;
  IF p_branch_id IS NOT NULL THEN
    SELECT branch.id INTO v_branch FROM public.branches branch
     WHERE branch.id = p_branch_id AND branch.business_id = v_business AND branch.is_active = true;
    IF v_branch IS NULL THEN RAISE EXCEPTION 'Branch is unavailable for setup requests' USING ERRCODE = '42501'; END IF;
    IF v_role = 'admin' AND NOT EXISTS (
      SELECT 1 FROM public.user_branch_roles access
       WHERE access.user_id = v_actor AND access.business_id = v_business AND access.branch_id = v_branch
    ) THEN
      RAISE EXCEPTION 'Administrator is not assigned to this branch' USING ERRCODE = '42501';
    END IF;
  END IF;
  IF p_provider IS NULL OR p_provider NOT IN ('daraja','pesapal','card_gateway','bank_transfer') THEN
    RAISE EXCEPTION 'Select a supported integration provider';
  END IF;
  IF length(COALESCE(p_request_notes,'')) > 2000 THEN
    RAISE EXCEPTION 'Setup request notes are too long';
  END IF;

  SELECT config.default_setup_fee, upper(config.currency)
    INTO v_fee, v_currency
    FROM public.platform_integration_setup_config config
   WHERE config.id = true;
  IF NOT FOUND THEN
    v_fee := 0;
    v_currency := 'KES';
  END IF;
  SELECT override.fee, upper(override.currency)
    INTO v_override_fee, v_override_currency
    FROM public.platform_business_setup_fee_overrides override
   WHERE override.business_id = v_business;
  IF FOUND THEN
    v_fee := v_override_fee;
    v_currency := v_override_currency;
  END IF;
  v_original_fee := v_fee;

  IF NULLIF(trim(COALESCE(p_promotion_code,'')), '') IS NULL THEN
    SELECT * INTO v_credit
      FROM public.integration_setup_fee_credits credit
     WHERE credit.business_id = v_business
       AND credit.redeemed_by_setup_request_id IS NULL
       AND (credit.expires_at IS NULL OR credit.expires_at > now())
       AND upper(credit.currency) = upper(v_currency)
     ORDER BY credit.created_at, credit.id
     LIMIT 1
     FOR UPDATE;
    IF FOUND THEN
      v_discount := least(v_fee, v_credit.amount);
      v_fee := greatest(0, v_fee - v_discount);
      v_promotion_id := v_credit.promotion_id;
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM public.integration_setup_fee_credits credit
       WHERE credit.business_id = v_business
         AND credit.redeemed_by_setup_request_id IS NULL
         AND (credit.expires_at IS NULL OR credit.expires_at > now())
         AND upper(credit.currency) = upper(v_currency)
    ) THEN
      RAISE EXCEPTION 'A setup discount from your eligible subscription purchase will be applied automatically. Remove the promotion code to use it.';
    END IF;
    SELECT promotion.* INTO v_promotion
      FROM public.subscription_promotions promotion
     WHERE upper(trim(promotion.code)) = upper(trim(p_promotion_code))
     FOR UPDATE;
    IF NOT FOUND OR NOT v_promotion.is_active
       OR v_promotion.starts_at > now()
       OR (v_promotion.expires_at IS NOT NULL AND v_promotion.expires_at <= now())
       OR (v_promotion.usage_limit IS NOT NULL AND v_promotion.usage_count >= v_promotion.usage_limit)
       OR (v_promotion.business_id IS NOT NULL AND v_promotion.business_id <> v_business)
       OR cardinality(v_promotion.eligible_plan_keys) > 0
       OR cardinality(v_promotion.eligible_intervals) > 0
       OR v_promotion.setup_fee_discount <= 0 THEN
      RAISE EXCEPTION 'This promotion is invalid or not eligible for assisted setup';
    END IF;
    v_discount := least(v_fee, v_promotion.setup_fee_discount);
    v_fee := greatest(0, v_fee - v_discount);
    v_promotion_id := v_promotion.id;
  END IF;

  v_payment_status := CASE WHEN v_fee = 0 THEN 'waived' ELSE 'unpaid' END;
  INSERT INTO public.integration_setup_requests (
    business_id, requested_by, branch_id, provider, status, quoted_fee, currency,
    promotion_id, request_notes, setup_payment_status
  ) VALUES (
    v_business, v_actor, v_branch, p_provider, 'requested', v_fee, v_currency,
    v_promotion_id, trim(COALESCE(p_request_notes,'')), v_payment_status
  ) RETURNING id INTO v_request_id;

  IF v_credit.id IS NOT NULL THEN
    UPDATE public.integration_setup_fee_credits
       SET redeemed_by_setup_request_id = v_request_id
     WHERE id = v_credit.id;
  ELSIF v_promotion_id IS NOT NULL THEN
    INSERT INTO public.integration_setup_promotion_redemptions (
      promotion_id, business_id, setup_request_id, original_amount, discount_amount
    ) VALUES (v_promotion_id, v_business, v_request_id, v_original_fee, v_discount);
    UPDATE public.subscription_promotions
       SET usage_count = usage_count + 1, updated_at = now()
     WHERE id = v_promotion_id;
  END IF;

  INSERT INTO public.audit_logs (
    business_id, actor_id, entity_type, entity_id, action, old_value, new_value
  ) VALUES (
    v_business, v_actor, 'integration_setup_request', v_request_id, 'requested', NULL,
    jsonb_build_object('provider',p_provider,'quoted_fee',v_fee,'currency',v_currency,
      'promotion_id',v_promotion_id,'discount_amount',v_discount)
  );
  RETURN QUERY SELECT v_request_id, v_fee, v_currency, v_payment_status;
END;
$$;

REVOKE ALL ON FUNCTION public.owner_request_integration_setup(text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_request_integration_setup(text,text,text) TO authenticated;
REVOKE ALL ON FUNCTION public.owner_request_integration_setup(text,text,text,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_request_integration_setup(text,text,text,uuid) TO authenticated;
