BEGIN;

ALTER TABLE store_hub_business_registrations
  DROP CONSTRAINT IF EXISTS store_hub_business_registrations_status_check,
  DROP CONSTRAINT IF EXISTS store_hub_registration_review_consistent;
ALTER TABLE store_hub_business_registrations
  ADD CONSTRAINT store_hub_business_registrations_status_check
    CHECK (status IN ('PENDING','SUBMITTED','UNDER_REVIEW','VERIFIED','REJECTED','NEEDS_RESUBMISSION','SUSPENDED')),
  ADD COLUMN IF NOT EXISTS legal_owner_name TEXT,
  ADD COLUMN IF NOT EXISTS legal_owner_email TEXT,
  ADD COLUMN IF NOT EXISTS legal_owner_phone TEXT,
  ADD COLUMN IF NOT EXISTS legal_owner_email_verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS government_id_type TEXT,
  ADD COLUMN IF NOT EXISTS government_id_number_encrypted TEXT,
  ADD COLUMN IF NOT EXISTS registration_type TEXT,
  ADD COLUMN IF NOT EXISTS registration_number_encrypted TEXT,
  ADD COLUMN IF NOT EXISTS tax_identification_number_encrypted TEXT,
  ADD COLUMN IF NOT EXISTS tax_not_applicable BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS proof_of_address_type TEXT,
  ADD CONSTRAINT store_hub_registration_review_consistent CHECK (
    (status IN ('PENDING','SUBMITTED','NEEDS_RESUBMISSION') AND reviewed_at IS NULL AND reviewed_by IS NULL)
    OR (status IN ('UNDER_REVIEW','VERIFIED','REJECTED','SUSPENDED') AND reviewed_at IS NOT NULL AND reviewed_by IS NOT NULL)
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

COMMIT;
