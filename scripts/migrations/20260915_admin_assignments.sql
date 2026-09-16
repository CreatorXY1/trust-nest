-- ==============================================================================
-- Migration: 20260915_admin_assignments.sql
-- Description: Implement Governed Model A Admin Assignment and Authorization Foundation.
--              Creates admin_assignments table, unique partial indexes (INV-A, INV-M),
--              and adds target metadata columns to admin_invites and admin_codes.
-- ==============================================================================

BEGIN;

-- 1. Create admin_assignments table
CREATE TABLE IF NOT EXISTS admin_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    team TEXT NOT NULL CHECK (team IN (
        'FULFILLMENT_AND_LOGISTICS',
        'TRUST_SAFETY_AND_RESOLUTION',
        'MERCHANT_AND_CATALOG',
        'FINANCE_AND_ESCROW',
        'PLATFORM_GOVERNANCE'
    )),
    functional_role TEXT NOT NULL CHECK (functional_role IN (
        'TEAM_MEMBER', 'TEAM_LEADER', 'PLATFORM_ADMINISTRATOR'
    )),
    modules TEXT[] NOT NULL DEFAULT '{}',
    permissions JSONB NOT NULL DEFAULT '[]'::JSONB,
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN (
        'ACTIVE', 'SUSPENDED', 'REVOKED'
    )),
    assigned_by UUID REFERENCES users(id) ON DELETE SET NULL,
    invite_id UUID REFERENCES admin_invites(id) ON DELETE SET NULL,
    code_id UUID REFERENCES admin_codes(id) ON DELETE SET NULL,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    suspended_at TIMESTAMPTZ,
    suspended_by UUID REFERENCES users(id) ON DELETE SET NULL,
    revoked_at TIMESTAMPTZ,
    revoked_by UUID REFERENCES users(id) ON DELETE SET NULL
);

-- 2. Indexes and uniqueness invariants
-- INV-A: At most one ACTIVE assignment per admin
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_per_admin
    ON admin_assignments (user_id) WHERE status = 'ACTIVE';

-- INV-M: At most one ACTIVE Team Leader per functional team
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_team_leader_per_team
    ON admin_assignments (team, functional_role)
    WHERE status = 'ACTIVE' AND functional_role = 'TEAM_LEADER';

CREATE INDEX IF NOT EXISTS idx_admin_assignments_user_active
    ON admin_assignments (user_id) WHERE status = 'ACTIVE';
CREATE INDEX IF NOT EXISTS idx_admin_assignments_team_active
    ON admin_assignments (team) WHERE status = 'ACTIVE';
CREATE INDEX IF NOT EXISTS idx_admin_assignments_team_role_active
    ON admin_assignments (team, functional_role) WHERE status = 'ACTIVE';

-- 3. Alter admin_invites with target delegation metadata
ALTER TABLE admin_invites
    ADD COLUMN IF NOT EXISTS target_team TEXT
        CHECK (target_team IS NULL OR target_team IN (
            'FULFILLMENT_AND_LOGISTICS','TRUST_SAFETY_AND_RESOLUTION',
            'MERCHANT_AND_CATALOG','FINANCE_AND_ESCROW','PLATFORM_GOVERNANCE'
        )),
    ADD COLUMN IF NOT EXISTS target_functional_role TEXT
        CHECK (target_functional_role IS NULL OR target_functional_role IN (
            'TEAM_MEMBER','TEAM_LEADER','PLATFORM_ADMINISTRATOR'
        )),
    ADD COLUMN IF NOT EXISTS target_modules TEXT[] DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS target_permissions JSONB DEFAULT '[]'::JSONB,
    ADD COLUMN IF NOT EXISTS created_by_team TEXT,
    ADD COLUMN IF NOT EXISTS created_by_role TEXT;

-- 4. Alter admin_codes with target delegation metadata and intended_email (INV-P, INV-Q)
ALTER TABLE admin_codes
    ADD COLUMN IF NOT EXISTS target_team TEXT
        CHECK (target_team IS NULL OR target_team IN (
            'FULFILLMENT_AND_LOGISTICS','TRUST_SAFETY_AND_RESOLUTION',
            'MERCHANT_AND_CATALOG','FINANCE_AND_ESCROW','PLATFORM_GOVERNANCE'
        )),
    ADD COLUMN IF NOT EXISTS target_functional_role TEXT
        CHECK (target_functional_role IS NULL OR target_functional_role IN (
            'TEAM_MEMBER','TEAM_LEADER','PLATFORM_ADMINISTRATOR'
        )),
    ADD COLUMN IF NOT EXISTS target_modules TEXT[] DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS target_permissions JSONB DEFAULT '[]'::JSONB,
    ADD COLUMN IF NOT EXISTS intended_email TEXT,
    ADD COLUMN IF NOT EXISTS created_by_team TEXT,
    ADD COLUMN IF NOT EXISTS created_by_role TEXT;

COMMIT;
