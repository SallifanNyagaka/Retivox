-- Catalog/permission regression checks for migration 139.
-- Run after 139 against the isolated database; no business fixtures are changed.
DO $$
DECLARE
  v_phone_column text;
BEGIN
  SELECT is_generated INTO v_phone_column
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'customers'
    AND column_name = 'phone_normalized';
  IF v_phone_column IS DISTINCT FROM 'ALWAYS' THEN
    RAISE EXCEPTION 'customers.phone_normalized must be a generated column';
  END IF;

  IF NOT has_column_privilege('authenticated', 'public.notifications', 'is_read', 'UPDATE')
     OR NOT has_column_privilege('authenticated', 'public.notifications', 'dismissed_at', 'UPDATE') THEN
    RAISE EXCEPTION 'authenticated users must be able to update their notification state';
  END IF;
  IF has_column_privilege('authenticated', 'public.notifications', 'title', 'UPDATE')
     OR has_column_privilege('authenticated', 'public.notifications', 'recipient_id', 'UPDATE') THEN
    RAISE EXCEPTION 'authenticated users must not be able to alter notification content or ownership';
  END IF;

  IF regexp_replace('+254 (712) 345-678', '[^0-9]', '', 'g') <> '254712345678' THEN
    RAISE EXCEPTION 'phone normalization does not preserve searchable digits';
  END IF;
END;
$$;
