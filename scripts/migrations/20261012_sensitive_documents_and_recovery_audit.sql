BEGIN;

-- 1. Sensitive document review, replacement, and logical-removal lifecycle fields.
-- Physical object retention/purge remains controlled by a separately approved policy.
ALTER TABLE store_hub_business_verification_documents
  ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deleted_by UUID REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS deletion_reason TEXT,
  ADD COLUMN IF NOT EXISTS superseded_by UUID REFERENCES store_hub_business_verification_documents(id) ON DELETE SET NULL;


ALTER TABLE store_hub_business_verification_documents
  DROP CONSTRAINT IF EXISTS store_hub_business_verification_documents_status_check;

ALTER TABLE store_hub_business_verification_documents
  ADD CONSTRAINT store_hub_business_verification_documents_status_check
  CHECK (status IN (
    'SUBMITTED', 'UNDER_REVIEW', 'VERIFIED', 'REJECTED', 'NEEDS_RESUBMISSION', 'SUSPENDED',
    'SUPERSEDED', 'DELETED'
  ));

CREATE INDEX IF NOT EXISTS idx_store_hub_verification_documents_active
  ON store_hub_business_verification_documents (business_id, status)
  WHERE deleted_at IS NULL;

-- 2. Manager recovery case audit fields: track replaced manager
ALTER TABLE store_hub_manager_recovery_cases
  ADD COLUMN IF NOT EXISTS previous_manager_user_id UUID REFERENCES users(id) ON DELETE SET NULL;

COMMIT;
