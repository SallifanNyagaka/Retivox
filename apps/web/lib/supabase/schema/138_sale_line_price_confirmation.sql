-- Bind every newly accepted sale to the per-line amount shown and confirmed
-- by the cashier. The existing sale RPC remains authoritative for price,
-- permissions, stock, discounts, payments and idempotency. A mismatch raises
-- inside the same PostgreSQL transaction, rolling back all sale side effects.

-- The PWA must not interpret an RLS-filtered empty table SELECT as proof that
-- an offline sale was never accepted. This RPC bypasses table RLS only after
-- binding the request to the active employee and their business. It returns
-- `not_found` only when the saved branch is still the employee's active branch.
CREATE OR REPLACE FUNCTION public.employee_offline_sale_acceptance_status_v1(
  p_business_id uuid,
  p_branch_id uuid,
  p_local_id text
)
RETURNS TABLE(outcome text, sale jsonb)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_current_branch_id uuid;
  v_sale public.transactions%ROWTYPE;
  v_items jsonb;
BEGIN
  IF v_actor IS NULL OR p_business_id IS NULL OR p_branch_id IS NULL
     OR NULLIF(btrim(COALESCE(p_local_id, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Unable to verify this saved sale' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM public.users AS app_user
     WHERE app_user.id = v_actor
       AND app_user.business_id = p_business_id
       AND app_user.global_role = 'employee'
       AND app_user.is_active = true
       AND app_user.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Unable to verify this saved sale' USING ERRCODE = '42501';
  END IF;

  SELECT transaction_row.*
    INTO v_sale
    FROM public.transactions AS transaction_row
   WHERE transaction_row.business_id = p_business_id
     AND transaction_row.local_id = p_local_id;

  IF FOUND THEN
    IF v_sale.employee_id IS DISTINCT FROM v_actor THEN
      RAISE EXCEPTION 'Unable to verify this saved sale' USING ERRCODE = '42501';
    END IF;

    SELECT COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'id', item.id,
          'product_id', item.product_id,
          'recovery_item_id', item.recovery_item_id,
          'uom_id', item.uom_id,
          'quantity_in_uom', item.quantity_in_uom,
          'base_quantity', item.base_quantity,
          'unit_price_at_sale', item.unit_price_at_sale,
          'line_total', item.line_total,
          'line_discount_amount', item.line_discount_amount,
          'net_line_total', item.net_line_total
        ) ORDER BY item.id
      ), '[]'::jsonb
    )
      INTO v_items
      FROM public.transaction_items AS item
     WHERE item.transaction_id = v_sale.id
       AND item.business_id = p_business_id;

    RETURN QUERY SELECT 'accepted', jsonb_build_object(
      'id', v_sale.id,
      'local_id', v_sale.local_id,
      'business_id', v_sale.business_id,
      'branch_id', v_sale.branch_id,
      'employee_id', v_sale.employee_id,
      'subtotal', v_sale.subtotal,
      'discount_amount', v_sale.discount_amount,
      'total_amount', v_sale.total_amount,
      'recorded_at', v_sale.recorded_at,
      'status', v_sale.status,
      'transaction_items', v_items
    );
    RETURN;
  END IF;

  v_current_branch_id := public.get_employee_branch_id(v_actor);
  IF v_current_branch_id IS DISTINCT FROM p_branch_id THEN
    RAISE EXCEPTION 'The saved sale branch can no longer be verified' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY SELECT 'not_found', NULL::jsonb;
END;
$$;

REVOKE ALL ON FUNCTION public.employee_offline_sale_acceptance_status_v1(uuid, uuid, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.employee_offline_sale_acceptance_status_v1(uuid, uuid, text)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.assert_sale_line_price_confirmation(
  p_transaction_id uuid,
  p_items jsonb,
  p_allow_offline_correction boolean DEFAULT false
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_business_id uuid := public.get_my_business_id();
  v_transaction public.transactions%ROWTYPE;
  v_mismatch boolean;
  v_correction boolean;
  v_corrected_subtotal numeric;
  v_discountable_subtotal numeric;
  v_original_lines jsonb;
  v_corrected_lines jsonb;
  v_item_count integer;
  v_branch_value_count integer;
  v_expected_branch_id uuid;
  v_branch_count integer;
BEGIN
  IF auth.uid() IS NULL OR v_business_id IS NULL OR p_transaction_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  SELECT sale.*
    INTO v_transaction
    FROM public.transactions AS sale
   WHERE sale.id = p_transaction_id;
  IF NOT FOUND OR v_transaction.business_id IS DISTINCT FROM v_business_id THEN
    RAISE EXCEPTION 'Sale does not belong to the current business' USING ERRCODE = '42501';
  END IF;

  v_correction := COALESCE((p_items->0->>'priceCorrectionConfirmed')::boolean, false);
  IF v_correction AND (
    NOT p_allow_offline_correction
    OR v_transaction.origin IS DISTINCT FROM 'offline'
    OR v_transaction.employee_id IS DISTINCT FROM auth.uid()
  ) THEN
    RAISE EXCEPTION 'Only the original operator may confirm an unaccepted offline sale correction' USING ERRCODE = '42501';
  END IF;

  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Price confirmation is required for every sale line';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM jsonb_array_elements(p_items) AS submitted(item)
     WHERE COALESCE((submitted.item->>'priceCorrectionConfirmed')::boolean, false) IS DISTINCT FROM v_correction
        OR jsonb_typeof(CASE WHEN v_correction
          THEN submitted.item->'confirmedLineTotal'
          ELSE COALESCE(submitted.item->'expectedLineTotal', submitted.item->'previewLineTotal', submitted.item->'confirmedLineTotal')
        END) IS DISTINCT FROM 'number'
        OR COALESCE(
          CASE WHEN v_correction THEN submitted.item->>'confirmedLineTotal' END,
          submitted.item->>'expectedLineTotal',
          submitted.item->>'previewLineTotal',
          submitted.item->>'confirmedLineTotal'
        )::numeric < 0
  ) THEN
    RAISE EXCEPTION 'Price confirmation is required for every sale line';
  END IF;

  WITH submitted AS (
    SELECT
      (item->>'productId')::uuid AS product_id,
      (item->>'uomId')::uuid AS uom_id,
      (item->>'recoveryItemId') IS NOT NULL
        AND NULLIF(item->>'recoveryItemId', '') IS NOT NULL AS is_recovery,
      (item->>'quantity')::numeric AS quantity_in_uom,
      CASE WHEN COALESCE((item->>'priceCorrectionConfirmed')::boolean, false)
        THEN item->>'confirmedLineTotal'
        ELSE COALESCE(item->>'expectedLineTotal', item->>'previewLineTotal', item->>'confirmedLineTotal')
      END::numeric AS expected_line_total
    FROM jsonb_array_elements(p_items) AS source(item)
  ), expected AS (
    SELECT product_id, uom_id, is_recovery,
           SUM(quantity_in_uom) AS quantity_in_uom,
           SUM(expected_line_total) AS line_total
      FROM submitted
     GROUP BY product_id, uom_id, is_recovery
  ), actual AS (
    SELECT item.product_id, item.uom_id,
           item.recovery_item_id IS NOT NULL AS is_recovery,
           SUM(item.quantity_in_uom) AS quantity_in_uom,
           SUM(item.line_total) AS line_total
      FROM public.transaction_items AS item
     WHERE item.transaction_id = p_transaction_id
       AND item.business_id = v_business_id
     GROUP BY item.product_id, item.uom_id, item.recovery_item_id IS NOT NULL
  )
  SELECT EXISTS (
    SELECT 1
      FROM expected
      FULL JOIN actual USING (product_id, uom_id, is_recovery)
     WHERE expected.product_id IS NULL
        OR actual.product_id IS NULL
        OR abs(expected.quantity_in_uom - actual.quantity_in_uom) > 0.0001
        OR (NOT v_correction AND round(expected.line_total, 2) IS DISTINCT FROM round(actual.line_total, 2))
  ) INTO v_mismatch;

  IF v_correction THEN
    SELECT count(*)::integer,
           count(NULLIF(item->>'expectedBranchId', '')::uuid)::integer,
           count(DISTINCT NULLIF(item->>'expectedBranchId', '')::uuid),
           (array_agg(DISTINCT NULLIF(item->>'expectedBranchId', '')::uuid))[1]
      INTO v_item_count, v_branch_value_count, v_branch_count, v_expected_branch_id
      FROM jsonb_array_elements(p_items) AS source(item);
    IF v_branch_count <> 1 OR v_branch_value_count <> v_item_count
       OR v_transaction.branch_id IS DISTINCT FROM v_expected_branch_id
       OR public.get_employee_branch_id(auth.uid()) IS DISTINCT FROM v_expected_branch_id THEN
      RAISE EXCEPTION 'The saved sale branch is no longer available for correction' USING ERRCODE = '42501';
    END IF;

    SELECT round(COALESCE(sum(
      (COALESCE(
        CASE WHEN COALESCE((item->>'priceCorrectionConfirmed')::boolean, false) THEN item->>'confirmedLineTotal' END,
        item->>'expectedLineTotal', item->>'previewLineTotal', item->>'confirmedLineTotal'
      ))::numeric
    ), 0), 2)
      INTO v_corrected_subtotal
      FROM jsonb_array_elements(p_items) AS source(item);
    IF round(v_corrected_subtotal - v_transaction.discount_amount, 2)
       IS DISTINCT FROM round(v_transaction.total_amount, 2) THEN
      RAISE EXCEPTION 'The corrected total differs from the saved sale amount. Keep the payment difference unresolved; no payment or balance was changed.';
    END IF;
    IF v_mismatch THEN RAISE EXCEPTION 'The corrected sale lines do not match the saved items and quantities'; END IF;

    SELECT jsonb_agg(jsonb_build_object(
      'transaction_item_id', item.id, 'product_id', item.product_id,
      'uom_id', item.uom_id, 'quantity_in_uom', item.quantity_in_uom,
      'line_total', item.line_total, 'unit_price_at_sale', item.unit_price_at_sale
    ) ORDER BY item.id)
      INTO v_original_lines
      FROM public.transaction_items AS item
     WHERE item.transaction_id = p_transaction_id AND item.business_id = v_business_id;

    WITH submitted AS (
      SELECT (item->>'productId')::uuid AS product_id,
             (item->>'uomId')::uuid AS uom_id,
             NULLIF(item->>'recoveryItemId', '') IS NOT NULL AS is_recovery,
             (item->>'quantity')::numeric AS quantity_in_uom,
             (item->>'confirmedLineTotal')::numeric AS line_total
        FROM jsonb_array_elements(p_items) AS source(item)
    ), expected AS (
      SELECT product_id, uom_id, is_recovery, sum(quantity_in_uom) AS quantity_in_uom,
             sum(line_total) AS line_total
        FROM submitted GROUP BY product_id, uom_id, is_recovery
    ), grouped_actual AS (
      SELECT item.product_id, item.uom_id, item.recovery_item_id IS NOT NULL AS is_recovery,
             sum(item.quantity_in_uom) AS quantity_in_uom
        FROM public.transaction_items AS item
       WHERE item.transaction_id = p_transaction_id AND item.business_id = v_business_id
       GROUP BY item.product_id, item.uom_id, item.recovery_item_id IS NOT NULL
    ), rounded AS (
      SELECT item.id, item.product_id, item.uom_id,
             item.recovery_item_id IS NOT NULL AS is_recovery,
             expected.line_total AS target_total, item.quantity_in_uom,
             grouped_actual.quantity_in_uom AS group_quantity,
             row_number() OVER (PARTITION BY item.product_id, item.uom_id, (item.recovery_item_id IS NOT NULL) ORDER BY item.id) AS row_number,
             count(*) OVER (PARTITION BY item.product_id, item.uom_id, (item.recovery_item_id IS NOT NULL)) AS row_count,
             round(expected.line_total * item.quantity_in_uom / grouped_actual.quantity_in_uom, 2) AS rounded_line_total
        FROM public.transaction_items AS item
        JOIN expected
          ON expected.product_id = item.product_id
         AND expected.uom_id = item.uom_id
         AND expected.is_recovery = (item.recovery_item_id IS NOT NULL)
        JOIN grouped_actual
          ON grouped_actual.product_id = item.product_id
         AND grouped_actual.uom_id = item.uom_id
         AND grouped_actual.is_recovery = (item.recovery_item_id IS NOT NULL)
       WHERE item.transaction_id = p_transaction_id AND item.business_id = v_business_id
    ), allocated AS (
      SELECT rounded.*,
             CASE WHEN row_number = row_count THEN
               round(target_total - COALESCE(sum(rounded_line_total) OVER (
                 PARTITION BY product_id, uom_id, is_recovery
                 ORDER BY id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
               ), 0), 2)
             ELSE rounded_line_total END AS final_line_total
        FROM rounded
    )
    UPDATE public.transaction_items AS item
       SET line_total = allocated.final_line_total,
           unit_price_at_sale = round(allocated.final_line_total / NULLIF(item.quantity_in_uom, 0), 2)
      FROM allocated
     WHERE item.id = allocated.id;

    SELECT COALESCE(sum(item.line_total), 0)
      INTO v_discountable_subtotal
      FROM public.transaction_items AS item
     WHERE item.transaction_id = p_transaction_id AND item.business_id = v_business_id
       AND item.recovery_item_id IS NULL;
    UPDATE public.transaction_items AS item
       SET line_discount_amount = CASE
             WHEN item.recovery_item_id IS NULL AND v_discountable_subtotal > 0
               THEN round(item.line_total / v_discountable_subtotal * v_transaction.discount_amount, 2)
             ELSE 0
           END,
           net_line_total = CASE
             WHEN item.recovery_item_id IS NULL AND v_discountable_subtotal > 0
               THEN round(item.line_total - item.line_total / v_discountable_subtotal * v_transaction.discount_amount, 2)
             ELSE item.line_total
           END,
           gross_profit = CASE
             WHEN item.recovery_item_id IS NULL AND v_discountable_subtotal > 0
               THEN round(item.line_total - item.line_total / v_discountable_subtotal * v_transaction.discount_amount - item.line_cost, 2)
             ELSE round(item.line_total - item.line_cost, 2)
           END
     WHERE item.transaction_id = p_transaction_id AND item.business_id = v_business_id;

    SELECT jsonb_agg(jsonb_build_object(
      'transaction_item_id', item.id, 'product_id', item.product_id,
      'uom_id', item.uom_id, 'quantity_in_uom', item.quantity_in_uom,
      'line_total', item.line_total, 'unit_price_at_sale', item.unit_price_at_sale
    ) ORDER BY item.id)
      INTO v_corrected_lines
      FROM public.transaction_items AS item
     WHERE item.transaction_id = p_transaction_id AND item.business_id = v_business_id;
    INSERT INTO public.audit_logs(business_id, actor_id, entity_type, entity_id, action, old_value, new_value)
    VALUES (
      v_business_id, auth.uid(), 'transaction', p_transaction_id,
      'offline_sale_price_corrected', v_original_lines,
      jsonb_build_object(
        'confirmed_lines', v_corrected_lines,
        'recorded_total_preserved', v_transaction.total_amount,
        'payment_rows_unchanged', true
      )
    );
  ELSIF v_mismatch THEN
    RAISE EXCEPTION 'A product price changed since checkout. Review and confirm each affected line before retrying.';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.assert_sale_line_price_confirmation(uuid, jsonb, boolean)
  FROM PUBLIC, anon, authenticated;

-- Keep the established RPC implementations intact behind private names. The
-- public wrappers acquire the same idempotency lock before checking whether
-- a transaction already exists. Accepted legacy payloads are replayed by the
-- original implementation unchanged; only a genuinely new sale is checked.
ALTER FUNCTION public.employee_record_transaction_with_payment_method_v1(
  uuid, jsonb, text, numeric, numeric, numeric, text, text, text, text, date, boolean, jsonb, uuid, bigint
) RENAME TO employee_sale_online_orig;
ALTER FUNCTION public.dashboard_record_transaction_with_payment_method_v1(
  uuid, uuid, jsonb, text, numeric, numeric, numeric, text, text, text, text, date, boolean, jsonb, uuid, bigint
) RENAME TO dashboard_sale_online_orig;
ALTER FUNCTION public.employee_record_transaction_offline_with_payment_method_v1(
  jsonb, text, numeric, numeric, numeric, text, text, text, text, date, boolean, timestamptz, text, uuid, bigint
) RENAME TO employee_sale_offline_orig;
ALTER FUNCTION public.dashboard_record_transaction_offline_with_payment_method_v1(
  uuid, jsonb, text, numeric, numeric, numeric, text, text, text, text, date, boolean, timestamptz, text, uuid, bigint
) RENAME TO dashboard_sale_offline_orig;

REVOKE ALL ON FUNCTION public.employee_sale_online_orig(
  uuid, jsonb, text, numeric, numeric, numeric, text, text, text, text, date, boolean, jsonb, uuid, bigint
) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.dashboard_sale_online_orig(
  uuid, uuid, jsonb, text, numeric, numeric, numeric, text, text, text, text, date, boolean, jsonb, uuid, bigint
) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.employee_sale_offline_orig(
  jsonb, text, numeric, numeric, numeric, text, text, text, text, date, boolean, timestamptz, text, uuid, bigint
) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.dashboard_sale_offline_orig(
  uuid, jsonb, text, numeric, numeric, numeric, text, text, text, text, date, boolean, timestamptz, text, uuid, bigint
) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.employee_record_transaction_with_payment_method_v1(
  p_request_id uuid, p_items jsonb, p_payment_method text, p_amount_paid numeric,
  p_amount_tendered numeric DEFAULT NULL, p_discount_amount numeric DEFAULT 0,
  p_customer_name text DEFAULT NULL, p_customer_phone text DEFAULT NULL,
  p_customer_email text DEFAULT NULL, p_reference_code text DEFAULT NULL,
  p_due_date date DEFAULT NULL, p_is_credit boolean DEFAULT false,
  p_split_payments jsonb DEFAULT NULL, p_manual_payment_method_id uuid DEFAULT NULL,
  p_manual_payment_method_version bigint DEFAULT NULL
)
RETURNS TABLE(transaction_id uuid, status text, recorded_at timestamptz, total_amount numeric, replayed boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_business_id uuid := public.get_my_business_id();
  v_existing boolean := false;
  v_result record;
BEGIN
  IF auth.uid() IS NOT NULL AND v_business_id IS NOT NULL AND p_request_id IS NOT NULL THEN
    PERFORM pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(v_business_id::text || ':online:' || p_request_id::text, 0)
    );
    SELECT EXISTS (
      SELECT 1 FROM public.transactions AS sale
       WHERE sale.business_id = v_business_id
         AND sale.idempotency_key = 'online:' || p_request_id::text
    ) INTO v_existing;
  END IF;

  SELECT * INTO v_result
    FROM public.employee_sale_online_orig(
      p_request_id, p_items, p_payment_method, p_amount_paid, p_amount_tendered,
      p_discount_amount, p_customer_name, p_customer_phone, p_customer_email,
      p_reference_code, p_due_date, p_is_credit, p_split_payments,
      p_manual_payment_method_id, p_manual_payment_method_version
    );
  IF NOT v_existing THEN
    PERFORM public.assert_sale_line_price_confirmation(v_result.transaction_id, p_items, false);
  END IF;
  RETURN QUERY SELECT v_result.transaction_id, v_result.status, v_result.recorded_at,
                      v_result.total_amount, v_result.replayed;
END;
$$;

CREATE OR REPLACE FUNCTION public.dashboard_record_transaction_with_payment_method_v1(
  p_request_id uuid, p_branch_id uuid, p_items jsonb, p_payment_method text,
  p_amount_paid numeric, p_amount_tendered numeric DEFAULT NULL,
  p_discount_amount numeric DEFAULT 0, p_customer_name text DEFAULT NULL,
  p_customer_phone text DEFAULT NULL, p_customer_email text DEFAULT NULL,
  p_reference_code text DEFAULT NULL, p_due_date date DEFAULT NULL,
  p_is_credit boolean DEFAULT false, p_split_payments jsonb DEFAULT NULL,
  p_manual_payment_method_id uuid DEFAULT NULL,
  p_manual_payment_method_version bigint DEFAULT NULL
)
RETURNS TABLE(transaction_id uuid, status text, recorded_at timestamptz, total_amount numeric, replayed boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_business_id uuid := public.get_my_business_id();
  v_existing boolean := false;
  v_result record;
BEGIN
  IF auth.uid() IS NOT NULL AND v_business_id IS NOT NULL AND p_request_id IS NOT NULL THEN
    PERFORM pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(v_business_id::text || ':online:' || p_request_id::text, 0)
    );
    SELECT EXISTS (
      SELECT 1 FROM public.transactions AS sale
       WHERE sale.business_id = v_business_id
         AND sale.idempotency_key = 'online:' || p_request_id::text
    ) INTO v_existing;
  END IF;

  SELECT * INTO v_result
    FROM public.dashboard_sale_online_orig(
      p_request_id, p_branch_id, p_items, p_payment_method, p_amount_paid,
      p_amount_tendered, p_discount_amount, p_customer_name, p_customer_phone,
      p_customer_email, p_reference_code, p_due_date, p_is_credit,
      p_split_payments, p_manual_payment_method_id,
      p_manual_payment_method_version
    );
  IF NOT v_existing THEN
    PERFORM public.assert_sale_line_price_confirmation(v_result.transaction_id, p_items, false);
  END IF;
  RETURN QUERY SELECT v_result.transaction_id, v_result.status, v_result.recorded_at,
                      v_result.total_amount, v_result.replayed;
END;
$$;

CREATE OR REPLACE FUNCTION public.employee_record_transaction_offline_with_payment_method_v1(
  p_items jsonb, p_payment_method text, p_amount_paid numeric,
  p_amount_tendered numeric DEFAULT NULL, p_discount_amount numeric DEFAULT 0,
  p_customer_name text DEFAULT NULL, p_customer_phone text DEFAULT NULL,
  p_customer_email text DEFAULT NULL, p_reference_code text DEFAULT NULL,
  p_due_date date DEFAULT NULL, p_is_credit boolean DEFAULT false,
  p_recorded_at timestamptz DEFAULT NULL, p_local_id text DEFAULT NULL,
  p_manual_payment_method_id uuid DEFAULT NULL,
  p_manual_payment_method_version bigint DEFAULT NULL
)
RETURNS TABLE(transaction_id uuid, status text, recorded_at timestamptz, total_amount numeric)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_business_id uuid := public.get_my_business_id();
  v_existing boolean := false;
  v_result record;
BEGIN
  IF auth.uid() IS NOT NULL AND v_business_id IS NOT NULL
     AND NULLIF(btrim(COALESCE(p_local_id, '')), '') IS NOT NULL THEN
    PERFORM pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(v_business_id::text || ':offline:' || p_local_id, 0)
    );
    SELECT EXISTS (
      SELECT 1 FROM public.transactions AS sale
       WHERE sale.business_id = v_business_id AND sale.local_id = p_local_id
    ) INTO v_existing;
  END IF;

  SELECT * INTO v_result
    FROM public.employee_sale_offline_orig(
      p_items, p_payment_method, p_amount_paid, p_amount_tendered,
      p_discount_amount, p_customer_name, p_customer_phone, p_customer_email,
      p_reference_code, p_due_date, p_is_credit, p_recorded_at, p_local_id,
      p_manual_payment_method_id, p_manual_payment_method_version
    );
  IF NOT v_existing THEN
    PERFORM public.assert_sale_line_price_confirmation(v_result.transaction_id, p_items, true);
  END IF;
  RETURN QUERY SELECT v_result.transaction_id, v_result.status, v_result.recorded_at,
                      v_result.total_amount;
END;
$$;

CREATE OR REPLACE FUNCTION public.dashboard_record_transaction_offline_with_payment_method_v1(
  p_branch_id uuid, p_items jsonb, p_payment_method text, p_amount_paid numeric,
  p_amount_tendered numeric DEFAULT NULL, p_discount_amount numeric DEFAULT 0,
  p_customer_name text DEFAULT NULL, p_customer_phone text DEFAULT NULL,
  p_customer_email text DEFAULT NULL, p_reference_code text DEFAULT NULL,
  p_due_date date DEFAULT NULL, p_is_credit boolean DEFAULT false,
  p_recorded_at timestamptz DEFAULT NULL, p_local_id text DEFAULT NULL,
  p_manual_payment_method_id uuid DEFAULT NULL,
  p_manual_payment_method_version bigint DEFAULT NULL
)
RETURNS TABLE(transaction_id uuid, status text, recorded_at timestamptz, total_amount numeric)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_business_id uuid := public.get_my_business_id();
  v_existing boolean := false;
  v_result record;
BEGIN
  IF auth.uid() IS NOT NULL AND v_business_id IS NOT NULL
     AND NULLIF(btrim(COALESCE(p_local_id, '')), '') IS NOT NULL THEN
    PERFORM pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(v_business_id::text || ':offline:' || p_local_id, 0)
    );
    SELECT EXISTS (
      SELECT 1 FROM public.transactions AS sale
       WHERE sale.business_id = v_business_id AND sale.local_id = p_local_id
    ) INTO v_existing;
  END IF;

  SELECT * INTO v_result
    FROM public.dashboard_sale_offline_orig(
      p_branch_id, p_items, p_payment_method, p_amount_paid, p_amount_tendered,
      p_discount_amount, p_customer_name, p_customer_phone, p_customer_email,
      p_reference_code, p_due_date, p_is_credit, p_recorded_at, p_local_id,
      p_manual_payment_method_id, p_manual_payment_method_version
    );
  IF NOT v_existing THEN
    PERFORM public.assert_sale_line_price_confirmation(v_result.transaction_id, p_items, true);
  END IF;
  RETURN QUERY SELECT v_result.transaction_id, v_result.status, v_result.recorded_at,
                      v_result.total_amount;
END;
$$;

REVOKE ALL ON FUNCTION public.employee_record_transaction_with_payment_method_v1(
  uuid, jsonb, text, numeric, numeric, numeric, text, text, text, text, date, boolean, jsonb, uuid, bigint
) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.dashboard_record_transaction_with_payment_method_v1(
  uuid, uuid, jsonb, text, numeric, numeric, numeric, text, text, text, text, date, boolean, jsonb, uuid, bigint
) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.employee_record_transaction_offline_with_payment_method_v1(
  jsonb, text, numeric, numeric, numeric, text, text, text, text, date, boolean, timestamptz, text, uuid, bigint
) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.dashboard_record_transaction_offline_with_payment_method_v1(
  uuid, jsonb, text, numeric, numeric, numeric, text, text, text, text, date, boolean, timestamptz, text, uuid, bigint
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.employee_record_transaction_with_payment_method_v1(
  uuid, jsonb, text, numeric, numeric, numeric, text, text, text, text, date, boolean, jsonb, uuid, bigint
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.dashboard_record_transaction_with_payment_method_v1(
  uuid, uuid, jsonb, text, numeric, numeric, numeric, text, text, text, text, date, boolean, jsonb, uuid, bigint
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.employee_record_transaction_offline_with_payment_method_v1(
  jsonb, text, numeric, numeric, numeric, text, text, text, text, date, boolean, timestamptz, text, uuid, bigint
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.dashboard_record_transaction_offline_with_payment_method_v1(
  uuid, jsonb, text, numeric, numeric, numeric, text, text, text, text, date, boolean, timestamptz, text, uuid, bigint
) TO authenticated;
