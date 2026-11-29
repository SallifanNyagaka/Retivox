-- Synthetic, rollback-only integration checks for migration 138.
-- Run against the isolated local Supabase/PostgreSQL database as postgres.
BEGIN;

DO $$
DECLARE
  v_business uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  v_business_other uuid := 'abababab-abab-4bab-8bab-abababababab';
  v_employee uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  v_owner uuid := 'bcbcbcbc-bcbc-4bcb-8bcb-bcbcbcbcbcbc';
  v_branch uuid := 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  v_branch_other uuid := 'cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcdcd';
  v_uom uuid := 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
  v_product_a uuid := 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  v_product_b uuid := 'dededede-dede-4ded-8ded-dededededede';
  v_record record;
  v_again record;
  v_message text;
  v_stock_before numeric;
  v_stock_after numeric;
  v_status text;
  v_snapshot jsonb;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', v_employee::text, true);

  INSERT INTO public.businesses(id, name, slug, country, currency, timezone)
  VALUES (v_business, 'Synthetic Checkout', 'synthetic-checkout-138', 'KE', 'KES', 'Africa/Nairobi');
  INSERT INTO public.businesses(id, name, slug, country, currency, timezone)
  VALUES (v_business_other, 'Synthetic Other Business', 'synthetic-checkout-other-138', 'KE', 'KES', 'Africa/Nairobi');
  INSERT INTO public.users(id, business_id, name, email, global_role, is_active)
  VALUES
    (v_employee, v_business, 'Synthetic Employee', 'checkout-employee-138@example.invalid', 'employee', true),
    (v_owner, v_business, 'Synthetic Owner', 'checkout-owner-138@example.invalid', 'owner', true);
  INSERT INTO public.branches(id, business_id, name, location, branch_type, is_active)
  VALUES
    (v_branch, v_business, 'Synthetic Branch', 'Test', 'retail', true),
    (v_branch_other, v_business_other, 'Other Business Branch', 'Test', 'retail', true);
  INSERT INTO public.user_branch_roles(user_id, branch_id, business_id, role, is_active)
  VALUES (v_employee, v_branch, v_business, 'employee', true);
  INSERT INTO public.units_of_measure(id, business_id, name, abbreviation, conversion_factor, is_base_unit, is_active, created_by)
  VALUES (v_uom, v_business, 'Each', 'ea', 1, true, true, v_employee);
  INSERT INTO public.products(id, business_id, name, sku, category, unit, is_active)
  VALUES
    (v_product_a, v_business, 'Synthetic Product A', 'SYNTH-138-A', 'Other', 'Each', true),
    (v_product_b, v_business, 'Synthetic Product B', 'SYNTH-138-B', 'Other', 'Each', true);
  INSERT INTO public.product_uom_links(product_id, uom_id, business_id, is_base_uom, is_default_purchase_uom, is_default_sale_uom, is_purchase_uom, is_sale_uom)
  VALUES
    (v_product_a, v_uom, v_business, true, true, true, true, true),
    (v_product_b, v_uom, v_business, true, true, true, true, true);
  INSERT INTO public.product_pricing(product_id, business_id, base_price, min_price, max_price, set_by)
  VALUES
    (v_product_a, v_business, 10, 1, 100, v_owner),
    (v_product_b, v_business, 20, 1, 100, v_owner);
  INSERT INTO public.branch_stock(branch_id, product_id, business_id, quantity_on_hand, quantity_reserved, low_stock_threshold, base_quantity_on_hand, base_quantity_reserved, average_base_unit_cost)
  VALUES
    (v_branch, v_product_a, v_business, 20, 0, 1, 20, 0, 2),
    (v_branch, v_product_b, v_business, 20, 0, 1, 20, 0, 5);

  -- Unchanged-price cash checkout records the same line, transaction and
  -- payment totals. Replaying its stable local ID does not deduct stock twice.
  SELECT * INTO v_record
    FROM public.employee_record_transaction_offline_with_payment_method_v1(
      p_items := jsonb_build_array(jsonb_build_object(
        'productId', v_product_a, 'uomId', v_uom, 'quantity', 1,
        'expectedLineTotal', 10
      )),
      p_payment_method := 'cash', p_amount_paid := NULL, p_amount_tendered := NULL,
      p_discount_amount := 0, p_recorded_at := now(), p_local_id := '138-unchanged-cash'
    );
  IF v_record.total_amount <> 10 THEN RAISE EXCEPTION 'unchanged price total mismatch'; END IF;
  SELECT * INTO v_again
    FROM public.employee_record_transaction_offline_with_payment_method_v1(
      p_items := jsonb_build_array(jsonb_build_object(
        'productId', v_product_a, 'uomId', v_uom, 'quantity', 1,
        'expectedLineTotal', 10
      )),
      p_payment_method := 'cash', p_amount_paid := NULL, p_amount_tendered := NULL,
      p_discount_amount := 0, p_recorded_at := now(), p_local_id := '138-unchanged-cash'
    );
  IF v_again.transaction_id IS DISTINCT FROM v_record.transaction_id THEN RAISE EXCEPTION 'stable local ID replay returned another transaction'; END IF;
  IF (SELECT count(*) FROM public.transactions WHERE local_id = '138-unchanged-cash') <> 1 THEN RAISE EXCEPTION 'idempotent replay duplicated a sale'; END IF;
  IF (SELECT base_quantity_on_hand FROM public.branch_stock WHERE branch_id = v_branch AND product_id = v_product_a) <> 19 THEN RAISE EXCEPTION 'idempotent replay deducted stock twice'; END IF;
  IF (SELECT amount FROM public.payments WHERE transaction_id = v_record.transaction_id) <> 10 THEN RAISE EXCEPTION 'cash payment evidence does not match the accepted total'; END IF;
  IF (SELECT line_total FROM public.transaction_items WHERE transaction_id = v_record.transaction_id) <> 10 THEN RAISE EXCEPTION 'receipt line differs from the confirmed line'; END IF;

  SELECT result.outcome, result.sale INTO v_status, v_snapshot
    FROM public.employee_offline_sale_acceptance_status_v1(v_business, v_branch, '138-unchanged-cash') AS result;
  IF v_status <> 'accepted' OR v_snapshot->>'id' IS DISTINCT FROM v_record.transaction_id::text
     OR jsonb_array_length(v_snapshot->'transaction_items') <> 1 THEN
    RAISE EXCEPTION 'acceptance verification did not return the authoritative sale snapshot';
  END IF;
  SELECT result.outcome INTO v_status
    FROM public.employee_offline_sale_acceptance_status_v1(v_business, v_branch, '138-confirmed-not-found') AS result;
  IF v_status <> 'not_found' THEN RAISE EXCEPTION 'authorized absence was not reported'; END IF;
  BEGIN
    PERFORM * FROM public.employee_offline_sale_acceptance_status_v1(v_business, v_branch_other, '138-confirmed-not-found');
    RAISE EXCEPTION 'test assertion: a different branch scope was accepted as proof of absence';
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_message = MESSAGE_TEXT;
    IF v_message NOT LIKE 'The saved sale branch can no longer be verified%' THEN RAISE; END IF;
  END;
  BEGIN
    PERFORM * FROM public.employee_offline_sale_acceptance_status_v1(v_business_other, v_branch_other, '138-unchanged-cash');
    RAISE EXCEPTION 'test assertion: another business scope was accepted';
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_message = MESSAGE_TEXT;
    IF v_message NOT LIKE 'Unable to verify this saved sale%' THEN RAISE; END IF;
  END;

  -- A sale accepted by an older application can still be replayed with its
  -- original ID and payload even though that historical payload has no price
  -- confirmation field. This bypass is limited to an already-existing row.
  SELECT * INTO v_record FROM public.employee_record_transaction_offline_v2(
    jsonb_build_array(jsonb_build_object('productId', v_product_a, 'uomId', v_uom, 'quantity', 1)),
    'cash', 10, 10, 0, NULL, NULL, NULL, NULL, NULL, false, now(), '138-legacy-accepted'
  );
  SELECT * INTO v_again
    FROM public.employee_record_transaction_offline_with_payment_method_v1(
      p_items := jsonb_build_array(jsonb_build_object('productId', v_product_a, 'uomId', v_uom, 'quantity', 1)),
      p_payment_method := 'cash', p_amount_paid := 10, p_amount_tendered := 10,
      p_discount_amount := 0, p_recorded_at := now(), p_local_id := '138-legacy-accepted'
    );
  IF v_again.transaction_id IS DISTINCT FROM v_record.transaction_id THEN RAISE EXCEPTION 'legacy accepted replay changed transaction ID'; END IF;
  IF (SELECT count(*) FROM public.transactions WHERE local_id = '138-legacy-accepted') <> 1 THEN RAISE EXCEPTION 'legacy replay duplicated a sale'; END IF;

  -- Online cash and split-payment paths use the same price guard and retain
  -- existing idempotency and payment-method behavior.
  SELECT * INTO v_record
    FROM public.employee_record_transaction_with_payment_method_v1(
      p_request_id := '11111111-1111-4111-8111-111111111111',
      p_items := jsonb_build_array(jsonb_build_object('productId', v_product_a, 'uomId', v_uom, 'quantity', 1, 'expectedLineTotal', 10)),
      p_payment_method := 'cash', p_amount_paid := NULL, p_amount_tendered := NULL,
      p_discount_amount := 0
    );
  SELECT * INTO v_again
    FROM public.employee_record_transaction_with_payment_method_v1(
      p_request_id := '11111111-1111-4111-8111-111111111111',
      p_items := jsonb_build_array(jsonb_build_object('productId', v_product_a, 'uomId', v_uom, 'quantity', 1, 'expectedLineTotal', 10)),
      p_payment_method := 'cash', p_amount_paid := NULL, p_amount_tendered := NULL,
      p_discount_amount := 0
    );
  IF v_again.transaction_id IS DISTINCT FROM v_record.transaction_id OR NOT v_again.replayed THEN RAISE EXCEPTION 'online cash replay lost its idempotency result'; END IF;
  IF (SELECT amount FROM public.payments WHERE transaction_id = v_record.transaction_id) <> 10 THEN RAISE EXCEPTION 'online cash payment amount changed'; END IF;

  SELECT * INTO v_record
    FROM public.employee_record_transaction_with_payment_method_v1(
      p_request_id := '22222222-2222-4222-8222-222222222222',
      p_items := jsonb_build_array(jsonb_build_object('productId', v_product_a, 'uomId', v_uom, 'quantity', 1, 'expectedLineTotal', 10)),
      p_payment_method := 'cash', p_amount_paid := 10, p_amount_tendered := 10,
      p_discount_amount := 0,
      p_split_payments := jsonb_build_array(
        jsonb_build_object('paymentMethod', 'cash', 'amount', 5, 'amountTendered', 5),
        jsonb_build_object('paymentMethod', 'mpesa_manual', 'amount', 5, 'referenceCode', 'SYNTHSPLIT138')
      )
    );
  IF (SELECT COALESCE(sum(payment.amount), 0) FROM public.payments AS payment WHERE payment.transaction_id = v_record.transaction_id) <> 10 THEN RAISE EXCEPTION 'split payment amount does not match transaction total'; END IF;
  IF (SELECT count(*) FROM public.payments WHERE transaction_id = v_record.transaction_id) <> 2 THEN RAISE EXCEPTION 'split payment rows were not preserved'; END IF;

  -- Credit collection retains its partial payment and does not use price
  -- validation to invent a debt or alter the amount paid.
  SELECT * INTO v_record
    FROM public.employee_record_transaction_offline_with_payment_method_v1(
      p_items := jsonb_build_array(jsonb_build_object('productId', v_product_a, 'uomId', v_uom, 'quantity', 1, 'expectedLineTotal', 10)),
      p_payment_method := 'cash', p_amount_paid := 4, p_amount_tendered := 4,
      p_discount_amount := 0, p_customer_name := 'Synthetic Credit Customer',
      p_customer_phone := '254700000138', p_customer_email := 'credit-138@example.invalid',
      p_due_date := current_date + 7, p_is_credit := true,
      p_recorded_at := now(), p_local_id := '138-credit-partial'
    );
  IF (SELECT amount FROM public.payments WHERE transaction_id = v_record.transaction_id) <> 4 THEN RAISE EXCEPTION 'partial credit payment amount changed'; END IF;
  IF (SELECT total_amount FROM public.transactions WHERE id = v_record.transaction_id) <> 10 THEN RAISE EXCEPTION 'credit transaction total changed'; END IF;

  -- A pending electronic-payment marker does not verify the payment or call
  -- a live provider during tests.
  SELECT * INTO v_record
    FROM public.employee_record_transaction_offline_with_payment_method_v1(
      p_items := jsonb_build_array(jsonb_build_object('productId', v_product_a, 'uomId', v_uom, 'quantity', 1, 'expectedLineTotal', 10)),
      p_payment_method := 'mpesa_manual', p_amount_paid := 10, p_amount_tendered := 10,
      p_discount_amount := 0, p_reference_code := 'STK-PENDING:138-synthetic',
      p_recorded_at := now(), p_local_id := '138-pending-electronic'
    );
  IF (SELECT status FROM public.payments WHERE transaction_id = v_record.transaction_id) = 'verified' THEN RAISE EXCEPTION 'pending electronic payment was marked verified'; END IF;

  -- A changed individual price is rejected even when another line's change
  -- offsets it and preserves the same aggregate total.
  UPDATE public.product_pricing SET base_price = 12 WHERE business_id = v_business AND product_id = v_product_a;
  SELECT base_quantity_on_hand INTO v_stock_before FROM public.branch_stock WHERE branch_id = v_branch AND product_id = v_product_a;
  BEGIN
    PERFORM * FROM public.employee_record_transaction_offline_with_payment_method_v1(
      p_items := jsonb_build_array(jsonb_build_object('productId', v_product_a, 'uomId', v_uom, 'quantity', 1, 'expectedLineTotal', 10)),
      p_payment_method := 'cash', p_amount_paid := NULL, p_amount_tendered := NULL,
      p_discount_amount := 0, p_recorded_at := now(), p_local_id := '138-individual-price-change'
    );
    RAISE EXCEPTION 'test assertion: changed individual price was accepted';
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_message = MESSAGE_TEXT;
    IF v_message NOT LIKE 'A product price changed since checkout%' THEN RAISE; END IF;
  END;
  SELECT base_quantity_on_hand INTO v_stock_after FROM public.branch_stock WHERE branch_id = v_branch AND product_id = v_product_a;
  IF v_stock_after IS DISTINCT FROM v_stock_before OR EXISTS (SELECT 1 FROM public.transactions WHERE local_id = '138-individual-price-change') THEN
    RAISE EXCEPTION 'individual price rejection left partial sale effects';
  END IF;

  UPDATE public.product_pricing SET base_price = 18 WHERE business_id = v_business AND product_id = v_product_b;
  SELECT base_quantity_on_hand INTO v_stock_before FROM public.branch_stock WHERE branch_id = v_branch AND product_id = v_product_a;
  BEGIN
    PERFORM * FROM public.employee_record_transaction_offline_with_payment_method_v1(
      p_items := jsonb_build_array(
        jsonb_build_object('productId', v_product_a, 'uomId', v_uom, 'quantity', 1, 'expectedLineTotal', 10),
        jsonb_build_object('productId', v_product_b, 'uomId', v_uom, 'quantity', 1, 'expectedLineTotal', 20)
      ),
      p_payment_method := 'cash', p_amount_paid := 30, p_amount_tendered := 30,
      p_discount_amount := 0, p_recorded_at := now(), p_local_id := '138-offsetting-price-change'
    );
    RAISE EXCEPTION 'test assertion: offsetting per-line price changes were accepted';
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_message = MESSAGE_TEXT;
    IF v_message NOT LIKE 'A product price changed since checkout%' THEN RAISE; END IF;
  END;
  SELECT base_quantity_on_hand INTO v_stock_after FROM public.branch_stock WHERE branch_id = v_branch AND product_id = v_product_a;
  IF v_stock_after IS DISTINCT FROM v_stock_before THEN RAISE EXCEPTION 'price rejection partially deducted stock'; END IF;
  IF EXISTS (SELECT 1 FROM public.transactions WHERE local_id = '138-offsetting-price-change') THEN RAISE EXCEPTION 'price rejection left a transaction behind'; END IF;
  IF EXISTS (SELECT 1 FROM public.payments WHERE local_id = '138-offsetting-price-change') THEN RAISE EXCEPTION 'price rejection left a payment behind'; END IF;

  -- If a normal sync accepts the sale after the status check but before the
  -- correction retry, the stable local ID and original fingerprint reject the
  -- changed correction payload without another stock or payment mutation.
  SELECT result.outcome INTO v_status
    FROM public.employee_offline_sale_acceptance_status_v1(v_business, v_branch, '138-status-race') AS result;
  IF v_status <> 'not_found' THEN RAISE EXCEPTION 'fresh race fixture was not reported as absent'; END IF;
  SELECT * INTO v_record FROM public.employee_record_transaction_offline_with_payment_method_v1(
    p_items := jsonb_build_array(
      jsonb_build_object('productId', v_product_a, 'uomId', v_uom, 'quantity', 1, 'expectedLineTotal', 12, 'expectedBranchId', v_branch),
      jsonb_build_object('productId', v_product_b, 'uomId', v_uom, 'quantity', 1, 'expectedLineTotal', 18, 'expectedBranchId', v_branch)
    ),
    p_payment_method := 'cash', p_amount_paid := 30, p_amount_tendered := 30,
    p_discount_amount := 0, p_recorded_at := now(), p_local_id := '138-status-race'
  );
  SELECT base_quantity_on_hand INTO v_stock_before FROM public.branch_stock WHERE branch_id = v_branch AND product_id = v_product_a;
  BEGIN
    PERFORM * FROM public.employee_record_transaction_offline_with_payment_method_v1(
      p_items := jsonb_build_array(
        jsonb_build_object('productId', v_product_a, 'uomId', v_uom, 'quantity', 1,
          'expectedLineTotal', 12, 'expectedBranchId', v_branch, 'confirmedLineTotal', 13, 'priceCorrectionConfirmed', true),
        jsonb_build_object('productId', v_product_b, 'uomId', v_uom, 'quantity', 1,
          'expectedLineTotal', 18, 'expectedBranchId', v_branch, 'confirmedLineTotal', 17, 'priceCorrectionConfirmed', true)
      ),
      p_payment_method := 'cash', p_amount_paid := 30, p_amount_tendered := 30,
      p_discount_amount := 0, p_recorded_at := now(), p_local_id := '138-status-race'
    );
    RAISE EXCEPTION 'test assertion: a corrected payload replaced an already accepted sale';
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_message = MESSAGE_TEXT;
    IF v_message NOT LIKE 'Local sale ID was already used with different sale details%' THEN RAISE; END IF;
  END;
  SELECT base_quantity_on_hand INTO v_stock_after FROM public.branch_stock WHERE branch_id = v_branch AND product_id = v_product_a;
  IF v_stock_after IS DISTINCT FROM v_stock_before
     OR (SELECT count(*) FROM public.transactions WHERE local_id = '138-status-race') <> 1
     OR (SELECT count(*) FROM public.payments WHERE transaction_id = v_record.transaction_id) <> 1 THEN
    RAISE EXCEPTION 'race rejection duplicated or mutated the accepted sale';
  END IF;

  -- An explicitly reviewed offline correction can restore the receipt line
  -- values when their net sale total equals the existing payment-backed total.
  -- This does not change payment rows, total, stable local ID, or stock count.
  SELECT * INTO v_record
    FROM public.employee_record_transaction_offline_with_payment_method_v1(
      p_items := jsonb_build_array(
        jsonb_build_object('productId', v_product_a, 'uomId', v_uom, 'quantity', 1,
          'expectedLineTotal', 10, 'expectedBranchId', v_branch, 'confirmedLineTotal', 10, 'priceCorrectionConfirmed', true),
        jsonb_build_object('productId', v_product_b, 'uomId', v_uom, 'quantity', 1,
          'expectedLineTotal', 20, 'expectedBranchId', v_branch, 'confirmedLineTotal', 20, 'priceCorrectionConfirmed', true)
      ),
      p_payment_method := 'cash', p_amount_paid := 30, p_amount_tendered := 30,
      p_discount_amount := 0, p_recorded_at := now(), p_local_id := '138-corrected-same-total'
    );
  IF v_record.total_amount <> 30 THEN RAISE EXCEPTION 'confirmed correction changed the recorded sale total'; END IF;
  IF (SELECT line_total FROM public.transaction_items WHERE transaction_id = v_record.transaction_id AND product_id = v_product_a) <> 10
     OR (SELECT line_total FROM public.transaction_items WHERE transaction_id = v_record.transaction_id AND product_id = v_product_b) <> 20 THEN
    RAISE EXCEPTION 'confirmed historical receipt lines were not restored';
  END IF;
  IF (SELECT amount FROM public.payments WHERE transaction_id = v_record.transaction_id) <> 30 THEN RAISE EXCEPTION 'confirmed correction changed payment evidence'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.audit_logs WHERE entity_id = v_record.transaction_id
      AND action = 'offline_sale_price_corrected'
  ) THEN RAISE EXCEPTION 'confirmed correction was not audited'; END IF;

  -- A correction with a different total remains unresolved and cannot create
  -- a receivable, overpayment, refund or altered payment.
  SELECT base_quantity_on_hand INTO v_stock_before FROM public.branch_stock WHERE branch_id = v_branch AND product_id = v_product_a;
  BEGIN
    PERFORM * FROM public.employee_record_transaction_offline_with_payment_method_v1(
      p_items := jsonb_build_array(
        jsonb_build_object('productId', v_product_a, 'uomId', v_uom, 'quantity', 1,
          'expectedLineTotal', 11, 'expectedBranchId', v_branch, 'confirmedLineTotal', 11, 'priceCorrectionConfirmed', true),
        jsonb_build_object('productId', v_product_b, 'uomId', v_uom, 'quantity', 1,
          'expectedLineTotal', 20, 'expectedBranchId', v_branch, 'confirmedLineTotal', 20, 'priceCorrectionConfirmed', true)
      ),
      p_payment_method := 'cash', p_amount_paid := 30, p_amount_tendered := 30,
      p_discount_amount := 0, p_recorded_at := now(), p_local_id := '138-correction-financial-difference'
    );
    RAISE EXCEPTION 'test assertion: financially different correction was accepted';
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_message = MESSAGE_TEXT;
    IF v_message NOT LIKE 'The corrected total differs from the saved sale amount%' THEN RAISE; END IF;
  END;
  SELECT base_quantity_on_hand INTO v_stock_after FROM public.branch_stock WHERE branch_id = v_branch AND product_id = v_product_a;
  IF v_stock_after IS DISTINCT FROM v_stock_before OR EXISTS (SELECT 1 FROM public.transactions WHERE local_id = '138-correction-financial-difference') THEN
    RAISE EXCEPTION 'financially different correction left partial sale effects';
  END IF;

  -- New sales cannot bypass price checks by omitting line confirmations.
  BEGIN
    PERFORM * FROM public.employee_record_transaction_offline_with_payment_method_v1(
      p_items := jsonb_build_array(jsonb_build_object('productId', v_product_a, 'uomId', v_uom, 'quantity', 1)),
      p_payment_method := 'cash', p_amount_paid := 12, p_amount_tendered := 12,
      p_discount_amount := 0, p_recorded_at := now(), p_local_id := '138-missing-confirmation'
    );
    RAISE EXCEPTION 'test assertion: sale without line confirmation was accepted';
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_message = MESSAGE_TEXT;
    IF v_message NOT LIKE 'Price confirmation is required%' THEN RAISE; END IF;
  END;
  IF EXISTS (SELECT 1 FROM public.transactions WHERE local_id = '138-missing-confirmation') THEN RAISE EXCEPTION 'missing confirmation left a transaction behind'; END IF;

  -- Once the cashier confirms the current per-line prices, the receipt and
  -- payment stay aligned. The existing credit amount remains unchanged.
  SELECT * INTO v_record
    FROM public.employee_record_transaction_offline_with_payment_method_v1(
      p_items := jsonb_build_array(
        jsonb_build_object('productId', v_product_a, 'uomId', v_uom, 'quantity', 1, 'expectedLineTotal', 12),
        jsonb_build_object('productId', v_product_b, 'uomId', v_uom, 'quantity', 1, 'expectedLineTotal', 18)
      ),
      p_payment_method := 'cash', p_amount_paid := 30, p_amount_tendered := 30,
      p_discount_amount := 0, p_recorded_at := now(), p_local_id := '138-confirmed-current-prices'
    );
  IF v_record.total_amount <> 30 THEN RAISE EXCEPTION 'confirmed per-line sale total mismatch'; END IF;
  IF (SELECT COALESCE(sum(item.line_total), 0) FROM public.transaction_items AS item WHERE item.transaction_id = v_record.transaction_id) <> v_record.total_amount THEN RAISE EXCEPTION 'receipt lines do not sum to transaction total'; END IF;
  IF (SELECT COALESCE(sum(payment.amount), 0) FROM public.payments AS payment WHERE payment.transaction_id = v_record.transaction_id) <> v_record.total_amount THEN RAISE EXCEPTION 'cash payment does not equal the accepted total'; END IF;

  -- A genuinely insufficient-stock rejection leaves no transaction or
  -- payment row and does not make stock negative.
  SELECT base_quantity_on_hand INTO v_stock_before FROM public.branch_stock WHERE branch_id = v_branch AND product_id = v_product_a;
  BEGIN
    PERFORM * FROM public.employee_record_transaction_offline_with_payment_method_v1(
      p_items := jsonb_build_array(jsonb_build_object('productId', v_product_a, 'uomId', v_uom, 'quantity', 100, 'expectedLineTotal', 1200)),
      p_payment_method := 'cash', p_amount_paid := 1200, p_amount_tendered := 1200,
      p_discount_amount := 0, p_recorded_at := now(), p_local_id := '138-insufficient-stock'
    );
    RAISE EXCEPTION 'test assertion: insufficient stock sale was accepted';
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_message = MESSAGE_TEXT;
    IF v_message NOT LIKE 'Insufficient stock%' THEN RAISE; END IF;
  END;
  SELECT base_quantity_on_hand INTO v_stock_after FROM public.branch_stock WHERE branch_id = v_branch AND product_id = v_product_a;
  IF v_stock_after IS DISTINCT FROM v_stock_before THEN RAISE EXCEPTION 'stock rejection changed stock'; END IF;
  IF EXISTS (SELECT 1 FROM public.transactions WHERE local_id = '138-insufficient-stock') THEN RAISE EXCEPTION 'stock rejection left a transaction behind'; END IF;

  -- A valid manual M-Pesa sale remains pending verification and is not
  -- represented as settled electronic payment.
  SELECT * INTO v_record
    FROM public.employee_record_transaction_offline_with_payment_method_v1(
      p_items := jsonb_build_array(jsonb_build_object('productId', v_product_a, 'uomId', v_uom, 'quantity', 1, 'expectedLineTotal', 12)),
      p_payment_method := 'mpesa_manual', p_amount_paid := 12, p_amount_tendered := 12,
      p_discount_amount := 0, p_reference_code := 'SYNTH138MPESA', p_recorded_at := now(), p_local_id := '138-manual-mpesa'
    );
  IF (SELECT status FROM public.payments WHERE transaction_id = v_record.transaction_id) <> 'pending_verify' THEN RAISE EXCEPTION 'manual M-Pesa was incorrectly treated as verified'; END IF;
  IF (SELECT amount FROM public.payments WHERE transaction_id = v_record.transaction_id) <> 12 THEN RAISE EXCEPTION 'manual M-Pesa recorded amount changed'; END IF;

  -- A user cannot use the owner RPC to sell from a branch belonging to a
  -- different business.
  PERFORM set_config('request.jwt.claim.sub', v_owner::text, true);
  BEGIN
    PERFORM * FROM public.dashboard_record_transaction_offline_with_payment_method_v1(
      p_branch_id := v_branch_other,
      p_items := jsonb_build_array(jsonb_build_object('productId', v_product_a, 'uomId', v_uom, 'quantity', 1, 'expectedLineTotal', 12)),
      p_payment_method := 'cash', p_amount_paid := 12, p_amount_tendered := 12,
      p_discount_amount := 0, p_recorded_at := now(), p_local_id := '138-cross-business-branch'
    );
    RAISE EXCEPTION 'test assertion: cross-business branch sale was accepted';
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_message = MESSAGE_TEXT;
    IF v_message NOT LIKE 'Branch not found%' AND v_message NOT LIKE 'Unauthorized%' THEN RAISE; END IF;
  END;
  IF EXISTS (SELECT 1 FROM public.transactions WHERE local_id = '138-cross-business-branch') THEN RAISE EXCEPTION 'cross-business branch check left a transaction behind'; END IF;

  -- An inactive employee branch is also rejected before any sale mutation.
  PERFORM set_config('request.jwt.claim.sub', v_employee::text, true);
  UPDATE public.branches SET is_active = false WHERE id = v_branch;
  BEGIN
    PERFORM * FROM public.employee_record_transaction_offline_with_payment_method_v1(
      p_items := jsonb_build_array(jsonb_build_object('productId', v_product_a, 'uomId', v_uom, 'quantity', 1, 'expectedLineTotal', 12)),
      p_payment_method := 'cash', p_amount_paid := 12, p_amount_tendered := 12,
      p_discount_amount := 0, p_recorded_at := now(), p_local_id := '138-inactive-branch'
    );
    RAISE EXCEPTION 'test assertion: sale from an inactive branch was accepted';
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_message = MESSAGE_TEXT;
    IF v_message NOT LIKE 'Branch not found%' AND v_message NOT LIKE 'Unauthorized%' THEN RAISE; END IF;
  END;
  IF EXISTS (SELECT 1 FROM public.transactions WHERE local_id = '138-inactive-branch') THEN RAISE EXCEPTION 'inactive branch check left a transaction behind'; END IF;
END;
$$;

ROLLBACK;
