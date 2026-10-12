BEGIN;

-- Admin-only, explicit purge tracking for already soft-deleted evidence files.
-- The document row remains as an audit tombstone after the object is removed.
ALTER TABLE store_hub_business_verification_documents
  ADD COLUMN IF NOT EXISTS purge_status TEXT NOT NULL DEFAULT 'NOT_REQUESTED',
  ADD COLUMN IF NOT EXISTS purge_requested_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS purge_requested_by UUID REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS purge_reason TEXT,
  ADD COLUMN IF NOT EXISTS purged_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS purged_by UUID REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS purge_error_code TEXT;

ALTER TABLE store_hub_business_verification_documents
  DROP CONSTRAINT IF EXISTS store_hub_business_verification_documents_purge_status_check;
ALTER TABLE store_hub_business_verification_documents
  ADD CONSTRAINT store_hub_business_verification_documents_purge_status_check
  CHECK (purge_status IN ('NOT_REQUESTED','PENDING','FAILED','PURGED'));
ALTER TABLE store_hub_business_verification_documents
  DROP CONSTRAINT IF EXISTS store_hub_business_verification_documents_purge_state_check;
ALTER TABLE store_hub_business_verification_documents
  ADD CONSTRAINT store_hub_business_verification_documents_purge_state_check
  CHECK (
    (purge_status='NOT_REQUESTED' AND purge_requested_at IS NULL AND purged_at IS NULL AND purge_error_code IS NULL)
    OR (purge_status='PENDING' AND purge_requested_at IS NOT NULL AND purged_at IS NULL AND purge_error_code IS NULL)
    OR (purge_status='FAILED' AND purge_requested_at IS NOT NULL AND purged_at IS NULL AND purge_error_code IS NOT NULL)
    OR (purge_status='PURGED' AND purge_requested_at IS NOT NULL AND purged_at IS NOT NULL AND purge_error_code IS NULL)
  );

COMMIT;
