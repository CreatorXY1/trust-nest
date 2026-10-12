BEGIN;

-- Refuse a lossy rollback once document lifecycle fields have been used. Preserve
-- review/deletion/replacement history and newer lifecycle states for forward repair.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
      FROM store_hub_business_verification_documents
     WHERE status IN ('SUPERSEDED','DELETED')
        OR reviewed_by IS NOT NULL
        OR reviewed_at IS NOT NULL
        OR deleted_at IS NOT NULL
        OR deleted_by IS NOT NULL
        OR deletion_reason IS NOT NULL
        OR superseded_by IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Refusing rollback: Store Hub document lifecycle history exists; use a reviewed forward repair.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM store_hub_manager_recovery_cases
     WHERE previous_manager_user_id IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Refusing rollback: Manager recovery transfer history exists; use a reviewed forward repair.';
  END IF;
END $$;

ALTER TABLE store_hub_manager_recovery_cases
  DROP COLUMN IF EXISTS previous_manager_user_id;

DROP INDEX IF EXISTS idx_store_hub_verification_documents_active;

ALTER TABLE store_hub_business_verification_documents
  DROP CONSTRAINT IF EXISTS store_hub_business_verification_documents_status_check;

ALTER TABLE store_hub_business_verification_documents
  ADD CONSTRAINT store_hub_business_verification_documents_status_check
  CHECK (status IN (
    'SUBMITTED', 'UNDER_REVIEW', 'VERIFIED', 'REJECTED', 'NEEDS_RESUBMISSION', 'SUSPENDED'
  ));

ALTER TABLE store_hub_business_verification_documents
  DROP COLUMN IF EXISTS superseded_by,
  DROP COLUMN IF EXISTS deletion_reason,
  DROP COLUMN IF EXISTS deleted_by,
  DROP COLUMN IF EXISTS deleted_at,
  DROP COLUMN IF EXISTS reviewed_at,
  DROP COLUMN IF EXISTS reviewed_by;

COMMIT;
