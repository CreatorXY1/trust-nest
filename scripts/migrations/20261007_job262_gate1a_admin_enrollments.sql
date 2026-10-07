-- ==============================================================================
-- Migration: 20261007_job262_gate1a_admin_enrollments.sql
-- Job:       2.6.2 — Admin Registration Architecture-to-Repository Implementation
-- Gate:      1a — Additive DDL (admin_enrollments table + indexes)
-- Plan ref:  Corrected(5) §F.1, §F.3 step 1, §G Phase 1
--
-- Creates the admin_enrollments table (the canonical registration authorization
-- record replacing the legacy admin_invites/admin_codes mechanism) and all
-- required indexes.  No existing column, index, or constraint is modified.
-- No application consumer exists at this gate — the table is dark until
-- Gate 2 (EnrollmentService) and Gate 3 (provisioning API).
--
-- Delivery: manifest artifact Job-2.6.2-#11 (version 2026100701).
--           Executed by apply-release-manifest.cjs --apply; ledgered in
--           release_migration_history as APPLIED.
--           allowReconcile: false — this file must never be applied out-of-band.
-- Rollback:  20261007_job262_gate1a_admin_enrollments.down.sql (rehearsal only;
--            not a production rollback path — see §11 manifest-runner recovery).
-- ==============================================================================

BEGIN;

-- ── 1. admin_enrollments table ──────────────────────────────────────────────
-- The sole canonical registration-authorization record for the Admin portal.
-- Status is derived at query time (never a stored enum) per Job 2.6.1 §16.3:
--   REDEEMABLE         = unconsumed AND unrevoked AND expires_at > NOW()
--   PROVISIONING_CONFLICT = unconsumed AND unrevoked (regardless of expiry)
--   EXPIRED            = unconsumed AND unrevoked AND expires_at <= NOW()
--   REVOKED            = revoked_at IS NOT NULL
--   CONSUMED           = consumed_at IS NOT NULL
CREATE TABLE IF NOT EXISTS admin_enrollments (
    id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),

    -- Intended Admin identity key.  TEXT NOT NULL per Job 2.6.1 §21.2 DDL.
    -- Six-ASCII-digit invariant enforced by service validation and the Gate 1e
    -- 100%-coverage requirement — not by a length-limited column type (C-17).
    employee_id      TEXT        NOT NULL,

    -- SHA-256 hex of the 10-digit one-time credential.  Plaintext never stored.
    -- UNIQUE prevents two rows sharing the same credential hash.
    credential_hash  TEXT        NOT NULL UNIQUE,

    -- Authoritative target data (written at provision time; never overrideable
    -- by the registration request).
    target_team TEXT NOT NULL CHECK (target_team IN (
        'FULFILLMENT_AND_LOGISTICS',
        'TRUST_SAFETY_AND_RESOLUTION',
        'MERCHANT_AND_CATALOG',
        'FINANCE_AND_ESCROW',
        'PLATFORM_GOVERNANCE'
    )),
    target_functional_role TEXT NOT NULL CHECK (target_functional_role IN (
        'TEAM_MEMBER', 'TEAM_LEADER', 'PLATFORM_ADMINISTRATOR'
    )),
    -- TEXT[] per Job 2.6.1 §21.2 DDL and the admin_codes/admin_invites/
    -- admin_assignments.modules TEXT[] convention (C-20).
    target_modules      TEXT[]  NOT NULL DEFAULT '{}',
    target_permissions  JSONB   NOT NULL DEFAULT '[]'::JSONB,

    -- Creator provenance.  NULL only for operator-originated bootstrap rows
    -- (provision-pa-enrollment.cjs; created_by_team = 'PLATFORM_GOVERNANCE').
    created_by          UUID    REFERENCES users(id) ON DELETE SET NULL,
    created_by_team     TEXT,
    created_by_role     TEXT,

    -- Lifecycle timestamps.  Column name 'created_at' per Job 2.6.1 §21.2
    -- (C-21; the superseded name 'issued_at' is removed from the plan).
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at          TIMESTAMPTZ NOT NULL,
    consumed_at         TIMESTAMPTZ,
    consumed_by         UUID        REFERENCES users(id) ON DELETE SET NULL,
    revoked_at          TIMESTAMPTZ,
    revoked_by          UUID        REFERENCES users(id) ON DELETE SET NULL
);

-- ── 2. Indexes ───────────────────────────────────────────────────────────────

-- PROVISIONING_CONFLICT guard (C-03 default-reject rule backstop).
-- At most one unconsumed AND unrevoked enrollment per employee_id.
-- Note: expired-but-unrevoked rows still satisfy this predicate, so an expired
-- row is a PROVISIONING_CONFLICT for new provisioning and may only be cleared
-- by authorized supersession (C-18, D-16) — never implicitly.
CREATE UNIQUE INDEX IF NOT EXISTS idx_admin_enrollments_one_active_per_employee
    ON admin_enrollments (employee_id)
    WHERE consumed_at IS NULL AND revoked_at IS NULL;

-- Composite lifecycle index for list/expiry queries and the D-15 in-transaction
-- classification (status derivation walk).
CREATE INDEX IF NOT EXISTS idx_admin_enrollments_lifecycle
    ON admin_enrollments (consumed_at, revoked_at, expires_at);

-- Provenance index for creator-scoped list queries (TL sees own rows; PA sees all).
CREATE INDEX IF NOT EXISTS idx_admin_enrollments_created_by
    ON admin_enrollments (created_by);

-- Employee-ID lookup index (registration redemption hot path).
CREATE INDEX IF NOT EXISTS idx_admin_enrollments_employee_id
    ON admin_enrollments (employee_id);

COMMIT;
