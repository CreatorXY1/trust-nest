-- ==============================================================================
-- Rollback: 20261007_job262_gate1e_post_backfill_constraints.down.sql
-- Gate:      1e — Rollback (REHEARSAL ONLY)
--
-- WARNING: This file is a rehearsal artifact only.  Production recovery is
-- provider restore + redeploy (§11; §F.8 §7).
--
-- Safe to run only if:
--  (a) No NULL email rows exist in the users table (re-adding NOT NULL requires it).
--  (b) No NULL admin_employee_id among admins (dropping partial index requires it
--      if you intend to rely on the application for uniqueness).
-- ==============================================================================

BEGIN;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM users WHERE email IS NULL LIMIT 1) THEN
    RAISE EXCEPTION
      'Cannot roll back Gate 1e: users table contains NULL email rows. '
      'Backfill emails before re-adding NOT NULL constraint.';
  END IF;
END $$;

-- Restore global case-sensitive unique constraint
ALTER TABLE users ADD CONSTRAINT users_email_key UNIQUE (email);

-- Drop partial indexes (will be replaced by restored globals above)
DROP INDEX IF EXISTS idx_users_email_unique;
DROP INDEX IF EXISTS idx_users_email_lower_unique;

-- Restore lower-case unique index (global — pre-Gate-1e state from artifact #5)
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower_unique
    ON users (LOWER(email));

-- Re-add NOT NULL on email
ALTER TABLE users ALTER COLUMN email SET NOT NULL;

-- Drop admin_employee_id partial unique index
DROP INDEX IF EXISTS idx_users_admin_employee_id_unique;

COMMIT;
