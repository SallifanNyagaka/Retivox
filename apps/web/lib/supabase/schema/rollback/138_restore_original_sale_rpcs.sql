-- Targeted rollback for migration 138 after it has completed successfully.
-- This restores the original RPC implementations retained under *_orig names.
-- It removes mandatory server-side per-line price confirmation; use only as an
-- emergency rollback while sales are paused and after confirming current state.
BEGIN;

DROP FUNCTION public.employee_record_transaction_with_payment_method_v1(
  uuid, jsonb, text, numeric, numeric, numeric, text, text, text, text,
  date, boolean, jsonb, uuid, bigint
);
DROP FUNCTION public.dashboard_record_transaction_with_payment_method_v1(
  uuid, uuid, jsonb, text, numeric, numeric, numeric, text, text, text, text,
  date, boolean, jsonb, uuid, bigint
);
DROP FUNCTION public.employee_record_transaction_offline_with_payment_method_v1(
  jsonb, text, numeric, numeric, numeric, text, text, text, text, date,
  boolean, timestamptz, text, uuid, bigint
);
DROP FUNCTION public.dashboard_record_transaction_offline_with_payment_method_v1(
  uuid, jsonb, text, numeric, numeric, numeric, text, text, text, text, date,
  boolean, timestamptz, text, uuid, bigint
);

ALTER FUNCTION public.employee_sale_online_orig(
  uuid, jsonb, text, numeric, numeric, numeric, text, text, text, text,
  date, boolean, jsonb, uuid, bigint
) RENAME TO employee_record_transaction_with_payment_method_v1;
ALTER FUNCTION public.dashboard_sale_online_orig(
  uuid, uuid, jsonb, text, numeric, numeric, numeric, text, text, text, text,
  date, boolean, jsonb, uuid, bigint
) RENAME TO dashboard_record_transaction_with_payment_method_v1;
ALTER FUNCTION public.employee_sale_offline_orig(
  jsonb, text, numeric, numeric, numeric, text, text, text, text, date,
  boolean, timestamptz, text, uuid, bigint
) RENAME TO employee_record_transaction_offline_with_payment_method_v1;
ALTER FUNCTION public.dashboard_sale_offline_orig(
  uuid, jsonb, text, numeric, numeric, numeric, text, text, text, text, date,
  boolean, timestamptz, text, uuid, bigint
) RENAME TO dashboard_record_transaction_offline_with_payment_method_v1;

DROP FUNCTION public.assert_sale_line_price_confirmation(uuid, jsonb, boolean);
DROP FUNCTION public.employee_offline_sale_acceptance_status_v1(uuid, uuid, text);

GRANT EXECUTE ON FUNCTION public.employee_record_transaction_with_payment_method_v1(
  uuid, jsonb, text, numeric, numeric, numeric, text, text, text, text,
  date, boolean, jsonb, uuid, bigint
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.dashboard_record_transaction_with_payment_method_v1(
  uuid, uuid, jsonb, text, numeric, numeric, numeric, text, text, text, text,
  date, boolean, jsonb, uuid, bigint
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.employee_record_transaction_offline_with_payment_method_v1(
  jsonb, text, numeric, numeric, numeric, text, text, text, text, date,
  boolean, timestamptz, text, uuid, bigint
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.dashboard_record_transaction_offline_with_payment_method_v1(
  uuid, jsonb, text, numeric, numeric, numeric, text, text, text, text, date,
  boolean, timestamptz, text, uuid, bigint
) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
