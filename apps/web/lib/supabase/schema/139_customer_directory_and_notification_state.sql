-- Customer directory search and per-recipient notification dismissal.
-- Additive only: customer records, sales, and notification event rows remain intact.

ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS phone_normalized text
  GENERATED ALWAYS AS (
    NULLIF(regexp_replace(COALESCE(phone, ''), '[^0-9]', '', 'g'), '')
  ) STORED;

CREATE INDEX IF NOT EXISTS idx_customers_business_phone_normalized
  ON public.customers (business_id, phone_normalized)
  WHERE phone_normalized IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_customers_business_name_search
  ON public.customers (business_id, lower(name) text_pattern_ops);

ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS dismissed_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_notifications_recipient_active
  ON public.notifications (recipient_id, created_at DESC)
  WHERE dismissed_at IS NULL;

-- User notification controls may change read/dismissal state only. RLS continues
-- to restrict each row to its authenticated recipient.
REVOKE UPDATE ON public.notifications FROM anon, authenticated;
GRANT UPDATE (is_read, dismissed_at) ON public.notifications TO authenticated;

CREATE OR REPLACE FUNCTION public.customer_purchase_rankings_v1(
  p_from date DEFAULT NULL,
  p_to date DEFAULT NULL,
  p_branch_id uuid DEFAULT NULL,
  p_customer_id uuid DEFAULT NULL
)
RETURNS TABLE (
  customer_id uuid,
  customer_name text,
  customer_phone text,
  purchase_value numeric,
  purchase_count bigint,
  last_purchase_at timestamptz
)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH scope AS (
    SELECT b.id, CASE WHEN EXISTS (
      SELECT 1 FROM pg_timezone_names tz WHERE tz.name = b.timezone
    ) THEN b.timezone ELSE 'Africa/Nairobi' END AS timezone_name
    FROM public.businesses b
    WHERE b.id = public.get_my_business_id()
  )
  SELECT c.id, c.name, c.phone,
         COALESCE(SUM(t.total_amount), 0)::numeric,
         COUNT(t.id), MAX(t.recorded_at)
  FROM scope s
  JOIN public.customers c ON c.business_id = s.id
    AND (p_customer_id IS NULL OR c.id = p_customer_id)
  LEFT JOIN public.transactions t ON t.customer_id = c.id
    AND t.business_id = c.business_id
    AND t.status NOT IN ('voided', 'rejected', 'cancelled')
    AND (p_branch_id IS NULL OR t.branch_id = p_branch_id)
    AND (p_from IS NULL OR t.recorded_at >= (p_from::timestamp AT TIME ZONE s.timezone_name))
    AND (p_to IS NULL OR t.recorded_at < ((p_to + 1)::timestamp AT TIME ZONE s.timezone_name))
  GROUP BY c.id
  ORDER BY COALESCE(SUM(t.total_amount), 0) DESC, COUNT(t.id) DESC, c.name
  LIMIT CASE WHEN p_customer_id IS NULL THEN 10 ELSE 1 END
$$;

REVOKE ALL ON FUNCTION public.customer_purchase_rankings_v1(date, date, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.customer_purchase_rankings_v1(date, date, uuid, uuid) TO authenticated;
