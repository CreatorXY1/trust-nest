BEGIN;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM store_hub_business_registrations)
    OR EXISTS (
      SELECT 1 FROM store_hub_audit_events
       WHERE target_type = 'BUSINESS_REGISTRATION'
    ) THEN
    RAISE EXCEPTION 'Store Hub registrations exist; destructive rollback is refused.'
      USING ERRCODE = '55000';
  END IF;
END;
$$;

DROP TRIGGER IF EXISTS trg_store_hub_business_registrations_updated_at ON store_hub_business_registrations;
DROP INDEX IF EXISTS idx_store_hub_business_registrations_status;
DROP TABLE store_hub_business_registrations;

COMMIT;
