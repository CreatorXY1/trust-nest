BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Keep existing OWNER/MANAGER/STAFF rows explicitly legacy. A legacy role
-- label must never acquire the new Store Hub meaning by migration default.
ALTER TABLE business_memberships
  ADD COLUMN IF NOT EXISTS authority_model TEXT NOT NULL DEFAULT 'LEGACY';

UPDATE business_memberships
   SET authority_model = 'LEGACY'
 WHERE authority_model IS NULL;
ALTER TABLE business_memberships
  ALTER COLUMN authority_model SET DEFAULT 'LEGACY',
  ALTER COLUMN authority_model SET NOT NULL;

ALTER TABLE business_memberships
  DROP CONSTRAINT IF EXISTS business_memberships_business_role_check;
ALTER TABLE business_memberships
  DROP CONSTRAINT IF EXISTS business_memberships_authority_model_check;
ALTER TABLE business_memberships
  DROP CONSTRAINT IF EXISTS business_memberships_authority_role_check;

ALTER TABLE business_memberships
  ADD CONSTRAINT business_memberships_authority_model_check
    CHECK (authority_model IN ('LEGACY','STORE_HUB')),
  ADD CONSTRAINT business_memberships_authority_role_check
    CHECK (
      (authority_model = 'LEGACY' AND business_role IN ('OWNER','MANAGER','STAFF'))
      OR (authority_model = 'STORE_HUB' AND business_role IN ('MANAGER','SELLER'))
    );

CREATE UNIQUE INDEX IF NOT EXISTS idx_store_hub_one_active_manager_per_business
  ON business_memberships (business_id)
  WHERE authority_model = 'STORE_HUB' AND business_role = 'MANAGER' AND status = 'ACTIVE';
CREATE UNIQUE INDEX IF NOT EXISTS idx_store_hub_membership_email_per_business
  ON business_memberships (business_id, LOWER(company_email))
  WHERE authority_model = 'STORE_HUB' AND status IN ('INVITED','ACTIVE','SUSPENDED');

CREATE TABLE IF NOT EXISTS store_hub_setup_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  account_type TEXT NOT NULL CHECK (account_type IN ('SELLER','DELIVERY_WORKER')),
  email TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING','REDEEMED','EXPIRED','REVOKED')),
  invited_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  redeemed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  redeemed_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT store_hub_setup_invitation_valid_window CHECK (expires_at > created_at),
  CONSTRAINT store_hub_setup_invitation_redemption_consistent CHECK (
    (status = 'REDEEMED' AND redeemed_at IS NOT NULL AND redeemed_by IS NOT NULL)
    OR (status <> 'REDEEMED' AND redeemed_at IS NULL AND redeemed_by IS NULL)
  ),
  CONSTRAINT store_hub_setup_invitation_revocation_consistent CHECK (
    (status = 'REVOKED' AND revoked_at IS NOT NULL)
    OR (status <> 'REVOKED' AND revoked_at IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_store_hub_setup_invitations_email
  ON store_hub_setup_invitations (LOWER(email), status, expires_at);
CREATE INDEX IF NOT EXISTS idx_store_hub_setup_invitations_business
  ON store_hub_setup_invitations (business_id, status, expires_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_store_hub_one_pending_invitation_per_recipient
  ON store_hub_setup_invitations (business_id, account_type, LOWER(email))
  WHERE status = 'PENDING';

CREATE TABLE IF NOT EXISTS delivery_worker_memberships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  contact_phone TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING','ACTIVE','SUSPENDED','REVOKED')),
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  activated_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (business_id, user_id),
  CONSTRAINT delivery_worker_membership_phone_length CHECK (char_length(contact_phone) BETWEEN 5 AND 40)
);

CREATE INDEX IF NOT EXISTS idx_delivery_worker_memberships_user_status
  ON delivery_worker_memberships (user_id, status);
CREATE INDEX IF NOT EXISTS idx_delivery_worker_memberships_business_status
  ON delivery_worker_memberships (business_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_delivery_worker_membership_email_per_business
  ON delivery_worker_memberships (business_id, LOWER(email));

CREATE TABLE IF NOT EXISTS business_manager_recovery_credentials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL UNIQUE,
  code_version INTEGER NOT NULL CHECK (code_version > 0),
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  failed_attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (failed_attempt_count >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT business_manager_recovery_valid_window CHECK (expires_at > created_at)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_business_manager_recovery_one_current_code
  ON business_manager_recovery_credentials (business_id)
  WHERE consumed_at IS NULL AND revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS store_hub_audit_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  target_type TEXT,
  target_id TEXT,
  reason TEXT,
  request_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_store_hub_audit_business_created
  ON store_hub_audit_events (business_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_store_hub_audit_actor_created
  ON store_hub_audit_events (actor_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_store_hub_audit_action_created
  ON store_hub_audit_events (action, created_at DESC);

DROP TRIGGER IF EXISTS trg_business_memberships_updated_at ON business_memberships;
CREATE TRIGGER trg_business_memberships_updated_at
BEFORE UPDATE ON business_memberships
FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS trg_store_hub_setup_invitations_updated_at ON store_hub_setup_invitations;
CREATE TRIGGER trg_store_hub_setup_invitations_updated_at
BEFORE UPDATE ON store_hub_setup_invitations
FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS trg_delivery_worker_memberships_updated_at ON delivery_worker_memberships;
CREATE TRIGGER trg_delivery_worker_memberships_updated_at
BEFORE UPDATE ON delivery_worker_memberships
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE OR REPLACE FUNCTION reject_store_hub_audit_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Store Hub audit records are append-only'
    USING ERRCODE = '23514';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_store_hub_audit_events_append_only ON store_hub_audit_events;
CREATE TRIGGER trg_store_hub_audit_events_append_only
BEFORE UPDATE OR DELETE ON store_hub_audit_events
FOR EACH ROW EXECUTE FUNCTION reject_store_hub_audit_mutation();

COMMIT;
