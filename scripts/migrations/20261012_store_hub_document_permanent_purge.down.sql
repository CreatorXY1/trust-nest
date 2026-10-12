BEGIN;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM store_hub_business_verification_documents
     WHERE purge_status <> 'NOT_REQUESTED'
  ) THEN
    RAISE EXCEPTION 'Cannot roll back document purge tracking while purge requests or tombstones exist';
  END IF;
END $$;

ALTER TABLE store_hub_business_verification_documents
  DROP CONSTRAINT IF EXISTS store_hub_business_verification_documents_purge_state_check,
  DROP CONSTRAINT IF EXISTS store_hub_business_verification_documents_purge_status_check,
  DROP COLUMN IF EXISTS purge_error_code,
  DROP COLUMN IF EXISTS purged_by,
  DROP COLUMN IF EXISTS purged_at,
  DROP COLUMN IF EXISTS purge_reason,
  DROP COLUMN IF EXISTS purge_requested_by,
  DROP COLUMN IF EXISTS purge_requested_at,
  DROP COLUMN IF EXISTS purge_status;

COMMIT;
