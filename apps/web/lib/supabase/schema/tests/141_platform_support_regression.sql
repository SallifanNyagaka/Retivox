-- Structural regression checks for migration 141. Run after applying migration.
-- No production rows are changed by this script.
DO $$
DECLARE
  required_table text;
  required_function regprocedure;
BEGIN
  FOREACH required_table IN ARRAY ARRAY[
    'customer_support_tickets', 'customer_support_messages', 'platform_notifications'
  ] LOOP
    IF to_regclass('public.' || required_table) IS NULL THEN
      RAISE EXCEPTION 'Missing support table: %', required_table;
    END IF;
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.' || required_table)) THEN
      RAISE EXCEPTION 'RLS is not enabled for %', required_table;
    END IF;
  END LOOP;

  required_function := to_regprocedure('public.customer_create_support_ticket(text,text,text)');
  IF required_function IS NULL THEN
    RAISE EXCEPTION 'Authenticated ticket submission RPC is missing';
  ELSIF NOT has_function_privilege('authenticated', required_function, 'EXECUTE') THEN
    RAISE EXCEPTION 'Authenticated ticket submission RPC is unavailable';
  END IF;
  required_function := to_regprocedure('public.customer_reply_support_ticket(uuid,text)');
  IF required_function IS NULL THEN
    RAISE EXCEPTION 'Authenticated ticket reply RPC is missing';
  ELSIF NOT has_function_privilege('authenticated', required_function, 'EXECUTE') THEN
    RAISE EXCEPTION 'Authenticated ticket reply RPC is unavailable';
  END IF;
  required_function := to_regprocedure('public.owner_request_integration_setup(text,text,text,uuid)');
  IF required_function IS NULL THEN
    RAISE EXCEPTION 'Branch-scoped assisted setup RPC is missing';
  ELSIF NOT has_function_privilege('authenticated', required_function, 'EXECUTE') THEN
    RAISE EXCEPTION 'Branch-scoped assisted setup RPC is unavailable';
  END IF;
  required_function := to_regprocedure('public.platform_update_customer_support_ticket(uuid,uuid,text,text,uuid,text,text)');
  IF required_function IS NULL THEN
    RAISE EXCEPTION 'Platform support management RPC is missing';
  ELSIF NOT has_function_privilege('service_role', required_function, 'EXECUTE') THEN
    RAISE EXCEPTION 'Service-role support management RPC is unavailable';
  END IF;
  IF has_function_privilege('authenticated', required_function, 'EXECUTE') OR has_function_privilege('anon', required_function, 'EXECUTE') THEN
    RAISE EXCEPTION 'Platform support management RPC is exposed to client roles';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policy
     WHERE polrelid = 'public.customer_support_tickets'::regclass
       AND polname = 'customer_support_tickets_read_own'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_policy
     WHERE polrelid = 'public.customer_support_messages'::regclass
       AND polname = 'customer_support_messages_read_own'
  ) THEN
    RAISE EXCEPTION 'Business-scoped support read policies are missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
     WHERE schemaname = 'public' AND indexname = 'idx_integration_setup_requests_one_active_scope'
  ) THEN
    RAISE EXCEPTION 'Active setup-request duplicate protection is missing';
  END IF;
END $$;
