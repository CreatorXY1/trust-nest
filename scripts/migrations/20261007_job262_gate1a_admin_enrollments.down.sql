-- ==============================================================================
-- Rollback: 20261007_job262_gate1a_admin_enrollments.down.sql
-- Job:       2.6.2 — Admin Registration Architecture-to-Repository Implementation
-- Gate:      1a — Rollback (REHEARSAL ONLY)
--
-- WARNING: This file is a rehearsal artifact only.  The apply-release-manifest
-- runner has no rollback/down mode.  In production, recovery is provider
-- restore + redeploy (§11 manifest-runner recovery; §F.8 §7).
--
-- Safe to run only if no admin_enrollments rows exist and no Gate 2+ code
-- referencing this table has been deployed.  Re-running after Gate 2+ without
-- first rolling back those phases will leave a broken state.
-- ==============================================================================

BEGIN;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM admin_enrollments LIMIT 1) THEN
        RAISE EXCEPTION
            'Cannot roll back admin_enrollments: table contains rows. '
            'Empty the table first or restore from backup.';
    END IF;
END $$;

DROP INDEX IF EXISTS idx_admin_enrollments_employee_id;
DROP INDEX IF EXISTS idx_admin_enrollments_created_by;
DROP INDEX IF EXISTS idx_admin_enrollments_lifecycle;
DROP INDEX IF EXISTS idx_admin_enrollments_one_active_per_employee;
DROP TABLE IF EXISTS admin_enrollments;

COMMIT;
