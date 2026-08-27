-- TrustNest five-step seller registration for the Davao City, Philippines
-- marketplace. Additive migration: commerce and finance rows remain keyed by
-- seller_id and existing business memberships remain the authorization boundary.

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS first_name TEXT,
  ADD COLUMN IF NOT EXISTS middle_name TEXT,
  ADD COLUMN IF NOT EXISTS last_name TEXT,
  ADD COLUMN IF NOT EXISTS email_verification_status TEXT NOT NULL DEFAULT 'PENDING',
  ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS phone_verification_status TEXT NOT NULL DEFAULT 'UNVERIFIED',
  ADD COLUMN IF NOT EXISTS phone_verified_at TIMESTAMPTZ;

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_seller_onboarding_step_check;
ALTER TABLE users ADD CONSTRAINT users_seller_onboarding_step_check
  CHECK (seller_onboarding_step BETWEEN 1 AND 5);
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_email_verification_status_check;
ALTER TABLE users ADD CONSTRAINT users_email_verification_status_check
  CHECK (email_verification_status IN ('PENDING','VERIFIED','REJECTED'));
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_phone_verification_status_check;
ALTER TABLE users ADD CONSTRAINT users_phone_verification_status_check
  CHECK (phone_verification_status IN ('UNVERIFIED','PENDING','VERIFIED','REJECTED'));

UPDATE users
   SET first_name = COALESCE(NULLIF(first_name, ''), split_part(name, ' ', 1)),
       last_name = COALESCE(NULLIF(last_name, ''), NULLIF(regexp_replace(name, '^.*\\s', ''), name)),
       preferred_currency = CASE WHEN role = 'seller' THEN 'PHP' ELSE preferred_currency END
 WHERE role = 'seller';

ALTER TABLE businesses
  ADD COLUMN IF NOT EXISTS barangay TEXT,
  ADD COLUMN IF NOT EXISTS business_region TEXT,
  ADD COLUMN IF NOT EXISTS postal_code TEXT,
  ADD COLUMN IF NOT EXISTS business_contact_number TEXT,
  ADD COLUMN IF NOT EXISTS business_email TEXT,
  ADD COLUMN IF NOT EXISTS website_social TEXT;

ALTER TABLE products
  ALTER COLUMN seller_currency SET DEFAULT 'PHP';
UPDATE products
   SET seller_currency = 'PHP'
 WHERE seller_currency IS DISTINCT FROM 'PHP';
ALTER TABLE products DROP CONSTRAINT IF EXISTS products_seller_currency_check;
ALTER TABLE products ADD CONSTRAINT products_seller_currency_check CHECK (seller_currency = 'PHP');

ALTER TABLE seller_verifications DROP CONSTRAINT IF EXISTS seller_verifications_status_check;
ALTER TABLE seller_verifications ADD CONSTRAINT seller_verifications_status_check
  CHECK (status IN ('UNVERIFIED','INCOMPLETE','PENDING','SUBMITTED','UNDER_REVIEW',
                    'VERIFIED','REJECTED','NEEDS_RESUBMISSION','SUSPENDED'));

ALTER TABLE verification_documents
  ADD COLUMN IF NOT EXISTS storage_key TEXT;
ALTER TABLE verification_documents DROP CONSTRAINT IF EXISTS verification_documents_document_type_check;
ALTER TABLE verification_documents ADD CONSTRAINT verification_documents_document_type_check
  CHECK (document_type IN ('GOVERNMENT_ID','GOVERNMENT_ID_FRONT','GOVERNMENT_ID_BACK',
                           'SELFIE','SELFIE_LIVENESS','BUSINESS_PERMIT','BUSINESS_REGISTRATION',
                           'TAX_DOCUMENT','PROOF_OF_ADDRESS','AUTHORIZATION_DOCUMENT',
                           'STORE_PHOTO','ADDITIONAL_COMPLIANCE','OTHER'));
ALTER TABLE verification_documents DROP CONSTRAINT IF EXISTS verification_documents_status_check;
ALTER TABLE verification_documents ADD CONSTRAINT verification_documents_status_check
  CHECK (status IN ('PENDING','SUBMITTED','UNDER_REVIEW','APPROVED','VERIFIED',
                    'REJECTED','NEEDS_RESUBMISSION','SUSPENDED'));

ALTER TABLE verification_logs DROP CONSTRAINT IF EXISTS verification_logs_action_check;
ALTER TABLE verification_logs ADD CONSTRAINT verification_logs_action_check
  CHECK (action IN ('SUBMITTED','APPROVED','REJECTED','SUSPENDED','REQUEST_INFO',
                    'RESUBMITTED','EXPIRED','UNSUSPENDED','UNDER_REVIEW',
                    'NEEDS_RESUBMISSION','PAYOUT_REVIEWED'));

CREATE TABLE IF NOT EXISTS seller_onboarding_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  business_id UUID REFERENCES businesses(id) ON DELETE SET NULL,
  current_step INTEGER NOT NULL DEFAULT 2 CHECK (current_step BETWEEN 2 AND 5),
  account_status TEXT NOT NULL DEFAULT 'ACCOUNT_CREATED'
    CHECK (account_status IN ('ACCOUNT_CREATED','VERIFIED')),
  business_status TEXT NOT NULL DEFAULT 'NOT_STARTED'
    CHECK (business_status IN ('NOT_STARTED','INCOMPLETE','SUBMITTED','UNDER_REVIEW',
                               'VERIFIED','REJECTED','NEEDS_RESUBMISSION','SUSPENDED')),
  ownership_status TEXT NOT NULL DEFAULT 'NOT_STARTED'
    CHECK (ownership_status IN ('NOT_STARTED','INCOMPLETE','SUBMITTED','UNDER_REVIEW',
                               'VERIFIED','REJECTED','NEEDS_RESUBMISSION','SUSPENDED')),
  compliance_status TEXT NOT NULL DEFAULT 'NOT_STARTED'
    CHECK (compliance_status IN ('NOT_STARTED','INCOMPLETE','SUBMITTED','UNDER_REVIEW',
                               'VERIFIED','REJECTED','NEEDS_RESUBMISSION','SUSPENDED')),
  payout_status TEXT NOT NULL DEFAULT 'NOT_STARTED'
    CHECK (payout_status IN ('NOT_STARTED','INCOMPLETE','SUBMITTED','UNDER_REVIEW',
                               'VERIFIED','REJECTED','NEEDS_RESUBMISSION','SUSPENDED')),
  overall_status TEXT NOT NULL DEFAULT 'ACCOUNT_CREATED'
    CHECK (overall_status IN ('ACCOUNT_CREATED','BUSINESS_CREATED','OWNERSHIP_SUBMITTED',
                              'COMPLIANCE_INCOMPLETE','COMPLIANCE_SUBMITTED','COMPLIANCE_APPROVED','PAYOUT_SUBMITTED',
                              'PAYOUT_VERIFIED','PAYOUT_NEEDS_RESUBMISSION','UNDER_REVIEW',
                              'REJECTED','NEEDS_RESUBMISSION','SUSPENDED','SELLER_ACTIVATED')),
  government_id_type TEXT,
  government_id_number_encrypted TEXT,
  registration_type TEXT,
  registration_number TEXT,
  registration_number_encrypted TEXT,
  tax_identification_number TEXT,
  tax_identification_number_encrypted TEXT,
  tax_not_applicable BOOLEAN NOT NULL DEFAULT FALSE,
  proof_of_address_type TEXT,
  rejection_reason TEXT,
  seller_activated BOOLEAN NOT NULL DEFAULT FALSE,
  version INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE seller_onboarding_applications DROP CONSTRAINT IF EXISTS seller_onboarding_applications_overall_status_check;
ALTER TABLE seller_onboarding_applications ADD CONSTRAINT seller_onboarding_applications_overall_status_check
  CHECK (overall_status IN ('ACCOUNT_CREATED','BUSINESS_CREATED','OWNERSHIP_SUBMITTED',
                            'COMPLIANCE_INCOMPLETE','COMPLIANCE_SUBMITTED','COMPLIANCE_APPROVED','PAYOUT_SUBMITTED',
                            'PAYOUT_VERIFIED','PAYOUT_NEEDS_RESUBMISSION','UNDER_REVIEW',
                            'REJECTED','NEEDS_RESUBMISSION','SUSPENDED','SELLER_ACTIVATED'));

CREATE INDEX IF NOT EXISTS idx_seller_onboarding_applications_status
  ON seller_onboarding_applications (overall_status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_seller_onboarding_applications_business
  ON seller_onboarding_applications (business_id);

CREATE TABLE IF NOT EXISTS business_ownership (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL UNIQUE REFERENCES businesses(id) ON DELETE CASCADE,
  registrant_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  is_owner BOOLEAN NOT NULL,
  registrant_role TEXT NOT NULL,
  owner_representative_name TEXT NOT NULL,
  owner_id_number_encrypted TEXT NOT NULL,
  contact_number TEXT NOT NULL,
  authorization_type TEXT,
  authorization_document_id UUID REFERENCES verification_documents(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'INCOMPLETE'
    CHECK (status IN ('NOT_STARTED','INCOMPLETE','SUBMITTED','UNDER_REVIEW',
                      'VERIFIED','REJECTED','NEEDS_RESUBMISSION','SUSPENDED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_business_ownership_registrant
  ON business_ownership (registrant_id, status);

CREATE TABLE IF NOT EXISTS beneficial_owners (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  ownership_percentage NUMERIC(5,2) NOT NULL CHECK (ownership_percentage > 0 AND ownership_percentage <= 100),
  status TEXT NOT NULL DEFAULT 'SUBMITTED'
    CHECK (status IN ('SUBMITTED','UNDER_REVIEW','VERIFIED','REJECTED','NEEDS_RESUBMISSION')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE beneficial_owners DROP CONSTRAINT IF EXISTS beneficial_owners_status_check;
ALTER TABLE beneficial_owners ADD CONSTRAINT beneficial_owners_status_check
  CHECK (status IN ('SUBMITTED','UNDER_REVIEW','VERIFIED','REJECTED','NEEDS_RESUBMISSION','SUSPENDED'));

CREATE INDEX IF NOT EXISTS idx_beneficial_owners_business
  ON beneficial_owners (business_id, status);

CREATE TABLE IF NOT EXISTS seller_payout_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  method TEXT NOT NULL CHECK (method IN ('BANK_ACCOUNT')),
  account_holder_name TEXT NOT NULL,
  provider TEXT,
  account_identifier_encrypted TEXT NOT NULL,
  account_identifier_last4 TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'PHP' CHECK (currency = 'PHP'),
  verification_status TEXT NOT NULL DEFAULT 'SUBMITTED'
    CHECK (verification_status IN ('NOT_STARTED','INCOMPLETE','SUBMITTED','UNDER_REVIEW',
                                   'VERIFIED','REJECTED','NEEDS_RESUBMISSION','SUSPENDED')),
  verification_reason TEXT,
  verified_by UUID REFERENCES users(id) ON DELETE SET NULL,
  verified_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_seller_payout_accounts_active_seller
  ON seller_payout_accounts (seller_id) WHERE is_active = TRUE;
CREATE INDEX IF NOT EXISTS idx_seller_payout_accounts_business
  ON seller_payout_accounts (business_id, verification_status);

COMMIT;
