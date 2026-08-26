-- Seller Portal business/membership boundary
--
-- Safe to rerun. Existing products, orders, wallets, escrow, ledger,
-- settlements, disputes, and conversations continue to use seller_id.
-- seller_account_id identifies the preserved seller resource owner for each
-- business; memberships authorize employees without rewriting those rows.
--
-- Rollback note: this migration is additive. Do not drop these tables while
-- the Seller Portal is active. If rollback is required, disable the new
-- routes after taking a database backup and coordinate table removal with a
-- separate reviewed migration.

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS businesses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_account_id UUID REFERENCES users(id) ON DELETE SET NULL,
  legacy_source_user_id UUID UNIQUE REFERENCES users(id) ON DELETE SET NULL,
  display_name TEXT NOT NULL,
  legal_name TEXT,
  business_type TEXT,
  business_address TEXT,
  business_city TEXT,
  business_country TEXT,
  verification_status TEXT NOT NULL DEFAULT 'UNVERIFIED'
    CHECK (verification_status IN ('UNVERIFIED','PENDING','VERIFIED','REJECTED','SUSPENDED')),
  status TEXT NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE','SUSPENDED','INACTIVE')),
  migration_status TEXT NOT NULL DEFAULT 'READY'
    CHECK (migration_status IN ('READY','REVIEW_REQUIRED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE businesses
  ADD COLUMN IF NOT EXISTS seller_account_id UUID REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS legacy_source_user_id UUID,
  ADD COLUMN IF NOT EXISTS display_name TEXT,
  ADD COLUMN IF NOT EXISTS legal_name TEXT,
  ADD COLUMN IF NOT EXISTS business_type TEXT,
  ADD COLUMN IF NOT EXISTS business_address TEXT,
  ADD COLUMN IF NOT EXISTS business_city TEXT,
  ADD COLUMN IF NOT EXISTS business_country TEXT,
  ADD COLUMN IF NOT EXISTS verification_status TEXT DEFAULT 'UNVERIFIED',
  ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'ACTIVE',
  ADD COLUMN IF NOT EXISTS migration_status TEXT DEFAULT 'READY',
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

UPDATE businesses
   SET display_name = COALESCE(NULLIF(TRIM(display_name), ''), 'TrustNest business'),
       verification_status = COALESCE(NULLIF(TRIM(verification_status), ''), 'UNVERIFIED'),
       status = COALESCE(NULLIF(TRIM(status), ''), 'ACTIVE'),
       migration_status = COALESCE(NULLIF(TRIM(migration_status), ''), 'READY'),
       updated_at = COALESCE(updated_at, NOW())
 WHERE display_name IS NULL
    OR TRIM(display_name) = ''
    OR verification_status IS NULL
    OR status IS NULL
    OR migration_status IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_businesses_legacy_source_user
  ON businesses (legacy_source_user_id)
  WHERE legacy_source_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_businesses_seller_account ON businesses (seller_account_id);
CREATE INDEX IF NOT EXISTS idx_businesses_status ON businesses (status, verification_status);

CREATE TABLE IF NOT EXISTS business_memberships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  company_email TEXT NOT NULL,
  business_role TEXT NOT NULL DEFAULT 'STAFF'
    CHECK (business_role IN ('OWNER','MANAGER','STAFF')),
  status TEXT NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('INVITED','ACTIVE','SUSPENDED','REVOKED')),
  invited_by UUID REFERENCES users(id) ON DELETE SET NULL,
  joined_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (business_id, user_id),
  UNIQUE (business_id, company_email)
);

CREATE INDEX IF NOT EXISTS idx_business_memberships_user_status
  ON business_memberships (user_id, status);
CREATE INDEX IF NOT EXISTS idx_business_memberships_business_status
  ON business_memberships (business_id, status);

CREATE TABLE IF NOT EXISTS seller_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  business_role TEXT NOT NULL DEFAULT 'STAFF'
    CHECK (business_role IN ('MANAGER','STAFF')),
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING','ACCEPTED','EXPIRED','REVOKED')),
  invited_by UUID REFERENCES users(id) ON DELETE SET NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  accepted_at TIMESTAMPTZ,
  accepted_by UUID REFERENCES users(id) ON DELETE SET NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_seller_invitations_email
  ON seller_invitations (email, status, expires_at);
CREATE INDEX IF NOT EXISTS idx_seller_invitations_business
  ON seller_invitations (business_id, status);

INSERT INTO businesses (
  seller_account_id,
  legacy_source_user_id,
  display_name,
  legal_name,
  business_type,
  business_address,
  business_city,
  business_country,
  verification_status,
  status,
  migration_status
)
SELECT
  u.id,
  u.id,
  COALESCE(NULLIF(TRIM(u.store_name), ''), NULLIF(TRIM(u.name), ''), 'TrustNest business'),
  NULLIF(TRIM(u.store_name), ''),
  u.business_type,
  u.business_address,
  u.business_city,
  u.business_country,
  COALESCE(u.verification_status, 'UNVERIFIED'),
  CASE
    WHEN u.deleted_at IS NOT NULL THEN 'INACTIVE'
    WHEN COALESCE(u.verification_status, 'UNVERIFIED') = 'SUSPENDED' THEN 'SUSPENDED'
    ELSE 'ACTIVE'
  END,
  CASE
    WHEN NULLIF(TRIM(u.store_name), '') IS NULL THEN 'REVIEW_REQUIRED'
    ELSE 'READY'
  END
FROM users u
LEFT JOIN businesses existing ON existing.legacy_source_user_id = u.id
WHERE u.role = 'seller'
  AND existing.id IS NULL;

INSERT INTO business_memberships (
  business_id,
  user_id,
  company_email,
  business_role,
  status,
  joined_at
)
SELECT
  b.id,
  u.id,
  LOWER(u.email),
  'OWNER',
  CASE WHEN u.deleted_at IS NULL THEN 'ACTIVE' ELSE 'REVOKED' END,
  NOW()
FROM users u
JOIN businesses b ON b.legacy_source_user_id = u.id
LEFT JOIN business_memberships existing
  ON existing.business_id = b.id
 AND existing.user_id = u.id
WHERE u.role = 'seller'
  AND existing.id IS NULL;

COMMIT;
