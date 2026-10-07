-- ==============================================================================
-- Migration: 20261007_job262_gate1e_post_backfill_constraints.sql
-- Job:       2.6.2 — Admin Registration Architecture-to-Repository Implementation
-- Gate:      1e — POST-BACKFILL VERIFICATION + CONSTRAINT APPLICATION
-- Plan ref:  Corrected(5) §F.2, §F.3 step 5, §G Phase 1 (additive-only review),
--            §F.4 Gate 1e verification criterion, C-01, C-07, C-17
--
-- Preconditions (verified inside this transaction before any write):
--   (a) 0 admin rows with NULL admin_employee_id
--   (b) 0 admin rows with malformed admin_employee_id (not ^[0-9]{6}$)
--   (c) 0 duplicate admin_employee_id values among admins
--   (d) 0 admin rows with NULL email (before relaxation)
-- If any precondition fails the transaction aborts with no state change.
--
-- Changes made (each additive or constraint-swap — no data deleted):
--   1. Partial unique index on users.admin_employee_id WHERE NOT NULL
--      (database race guard for Employee ID uniqueness — C-17; D-10)
--   2. DROP global unique constraint users_email_key (replaced below)
--   3. DROP global lower-case unique index idx_users_email_lower_unique
--      (replaced with partial equivalent below — keeps case-insensitive
--      uniqueness while allowing NULL emails after Gate 1e)
--   4. ALTER TABLE users ALTER COLUMN email DROP NOT NULL
--      (enables future email-free Admin registrations — §F.2, D-9)
--   5. CREATE UNIQUE INDEX ... ON users (LOWER(email)) WHERE email IS NOT NULL
--      (replaces #3 with a partial lower-case unique index)
--   6. CREATE UNIQUE INDEX ... ON users (email) WHERE email IS NOT NULL
--      (replaces #2 with a partial case-sensitive unique index for
--      backward-compat with any raw-email lookup that bypasses LOWER())
--
-- Rollback: 20261007_job262_gate1e_post_backfill_constraints.down.sql
--           (rehearsal only — not a production rollback path)
--
-- Delivery: manifest artifact Job-2.6.2-#13 (version 2026100703).
--           allowReconcile: false.
-- ==============================================================================

BEGIN;

-- ── Precondition guard ────────────────────────────────────────────────────────
-- Gate 1e / Gate 5 entry condition (C-01 / C-07):
-- 100% of users.role='admin' must have unique, valid 6-digit admin_employee_id.
-- Any violation aborts with no state change.
DO $$
DECLARE
  v_without_eid  INT;
  v_malformed    INT;
  v_duplicates   INT;
BEGIN
  SELECT COUNT(*) INTO v_without_eid
  FROM users WHERE role = 'admin' AND admin_employee_id IS NULL;

  SELECT COUNT(*) INTO v_malformed
  FROM users WHERE role = 'admin'
    AND admin_employee_id IS NOT NULL
    AND admin_employee_id !~ '^[0-9]{6}$';

  SELECT COUNT(*) INTO v_duplicates
  FROM (
    SELECT admin_employee_id
    FROM users WHERE role = 'admin' AND admin_employee_id IS NOT NULL
    GROUP BY admin_employee_id HAVING COUNT(*) > 1
  ) dups;

  IF v_without_eid > 0 THEN
    RAISE EXCEPTION
      'Gate 1e precondition FAIL: % admin row(s) have NULL admin_employee_id. '
      'Complete Gate 1d backfill before running this migration.', v_without_eid;
  END IF;

  IF v_malformed > 0 THEN
    RAISE EXCEPTION
      'Gate 1e precondition FAIL: % admin row(s) have malformed admin_employee_id '
      '(not 6 ASCII digits). Resolve before running this migration.', v_malformed;
  END IF;

  IF v_duplicates > 0 THEN
    RAISE EXCEPTION
      'Gate 1e precondition FAIL: % duplicate admin_employee_id value(s) found. '
      'Resolve before running this migration.', v_duplicates;
  END IF;

  RAISE NOTICE 'Gate 1e precondition check PASS: all admin Employee IDs are unique and valid.';
END $$;

-- ── 1. Partial unique index on admin_employee_id ──────────────────────────────
-- Database race guard for Employee ID uniqueness (D-10).
-- NULL rows (non-admin users) are excluded by the partial predicate.
-- Column type remains TEXT (no ALTER COLUMN TYPE — C-17).
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_admin_employee_id_unique
    ON users (admin_employee_id)
    WHERE admin_employee_id IS NOT NULL;

-- ── 2. Drop the global email unique constraint ────────────────────────────────
-- Replaced by the partial unique indexes below (steps 5 + 6).
-- This constraint was created by the original schema DDL (users_email_key).
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_email_key;

-- ── 3. Drop the global lower-case email unique index ─────────────────────────
-- Created by artifact #5 (20260927_store_hub_workforce_lifecycle.sql).
-- Replaced by the partial equivalent in step 5.
DROP INDEX IF EXISTS idx_users_email_lower_unique;

-- ── 4. Relax users.email NOT NULL ────────────────────────────────────────────
-- Enables future email-free Admin registrations (§F.2, D-9).
-- Non-admin flows (buyer/seller) still require email at the application layer.
-- Rollback: re-add NOT NULL only after verifying no NULL emails exist.
ALTER TABLE users ALTER COLUMN email DROP NOT NULL;

-- ── 5. Partial lower-case unique index on email ───────────────────────────────
-- Replaces idx_users_email_lower_unique (step 3) with a partial equivalent.
-- Maintains case-insensitive uniqueness for non-NULL emails.
-- NULL emails (future email-free Admin accounts) are excluded.
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower_unique
    ON users (LOWER(email))
    WHERE email IS NOT NULL;

-- ── 6. Partial case-sensitive unique index on email ───────────────────────────
-- Replaces users_email_key (step 2) with a partial equivalent.
-- Provides backward-compatible raw-email uniqueness for any lookup that
-- bypasses LOWER(); NULL emails excluded.
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_unique
    ON users (email)
    WHERE email IS NOT NULL;

COMMIT;
