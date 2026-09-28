BEGIN;

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS auth_token_version INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users
  DROP CONSTRAINT IF EXISTS users_auth_token_version_check;
ALTER TABLE users
  ADD CONSTRAINT users_auth_token_version_check CHECK (auth_token_version >= 0);

ALTER TABLE store_hub_business_registrations
  DROP CONSTRAINT IF EXISTS store_hub_business_registrations_status_check,
  DROP CONSTRAINT IF EXISTS store_hub_registration_review_consistent;
ALTER TABLE store_hub_business_registrations
  ADD CONSTRAINT store_hub_business_registrations_status_check
    CHECK (status IN ('PENDING','SUBMITTED','UNDER_REVIEW','VERIFIED','REJECTED','NEEDS_RESUBMISSION','SUSPENDED')),
  ADD CONSTRAINT store_hub_registration_review_consistent CHECK (
    (status IN ('PENDING','SUBMITTED') AND reviewed_at IS NULL AND reviewed_by IS NULL)
    OR (status IN ('UNDER_REVIEW','VERIFIED','REJECTED','NEEDS_RESUBMISSION','SUSPENDED') AND reviewed_at IS NOT NULL AND reviewed_by IS NOT NULL)
  );

CREATE TABLE IF NOT EXISTS store_hub_business_verification_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  uploaded_by UUID REFERENCES users(id) ON DELETE SET NULL,
  document_type TEXT NOT NULL CHECK (document_type IN (
    'GOVERNMENT_ID_FRONT','GOVERNMENT_ID_BACK','SELFIE_LIVENESS',
    'BUSINESS_REGISTRATION','TAX_DOCUMENT','PROOF_OF_ADDRESS',
    'AUTHORIZATION_DOCUMENT','ADDITIONAL_COMPLIANCE'
  )),
  storage_key TEXT NOT NULL UNIQUE,
  file_name TEXT NOT NULL,
  file_size INTEGER NOT NULL CHECK (file_size BETWEEN 1 AND 12582912),
  mime_type TEXT NOT NULL CHECK (mime_type IN ('application/pdf','image/jpeg','image/png','image/webp')),
  status TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK (status IN (
    'SUBMITTED','UNDER_REVIEW','VERIFIED','REJECTED','NEEDS_RESUBMISSION','SUSPENDED'
  )),
  rejection_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_store_hub_verification_documents_business
  ON store_hub_business_verification_documents (business_id, created_at);

CREATE TABLE IF NOT EXISTS store_hub_owner_email_verification_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT store_hub_owner_email_token_valid_window CHECK (expires_at > created_at),
  CONSTRAINT store_hub_owner_email_token_terminal CHECK (consumed_at IS NULL OR revoked_at IS NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_store_hub_owner_email_one_current_token
  ON store_hub_owner_email_verification_tokens (business_id)
  WHERE consumed_at IS NULL AND revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_store_hub_owner_email_tokens_expiry
  ON store_hub_owner_email_verification_tokens (expires_at);

CREATE TABLE IF NOT EXISTS store_hub_manager_recovery_cases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  requested_manager_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  authorization_path TEXT NOT NULL CHECK (authorization_path IN ('OWNER_CODE','ADMIN_VERIFIED_OWNER')),
  recovery_credential_id UUID REFERENCES business_manager_recovery_credentials(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','APPROVED','REJECTED','CANCELLED')),
  proof_reference TEXT,
  opened_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  decided_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  decision_reason TEXT,
  decided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT store_hub_recovery_case_path_consistent CHECK (
    (authorization_path = 'OWNER_CODE' AND recovery_credential_id IS NOT NULL AND proof_reference IS NULL)
    OR (authorization_path = 'ADMIN_VERIFIED_OWNER' AND recovery_credential_id IS NULL AND proof_reference IS NOT NULL)
  ),
  CONSTRAINT store_hub_recovery_case_decision_consistent CHECK (
    (status = 'OPEN' AND decided_by IS NULL AND decided_at IS NULL)
    OR (status <> 'OPEN' AND decided_by IS NOT NULL AND decided_at IS NOT NULL)
  )
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_store_hub_one_open_recovery_case
  ON store_hub_manager_recovery_cases (business_id) WHERE status = 'OPEN';
CREATE INDEX IF NOT EXISTS idx_store_hub_recovery_cases_status
  ON store_hub_manager_recovery_cases (status, created_at);
DROP TRIGGER IF EXISTS trg_store_hub_recovery_cases_updated_at ON store_hub_manager_recovery_cases;
CREATE TRIGGER trg_store_hub_recovery_cases_updated_at
BEFORE UPDATE ON store_hub_manager_recovery_cases
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

COMMIT;
