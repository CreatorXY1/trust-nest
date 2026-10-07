-- ==============================================================================
-- Rollback: 20261007_job262_gate1b_enrollment_id_fk.down.sql
-- Job:       2.6.2 — Admin Registration Architecture-to-Repository Implementation
-- Gate:      1b — Rollback (REHEARSAL ONLY)
--
-- WARNING: This file is a rehearsal artifact only.  Production recovery is
-- provider restore + redeploy (§11; §F.8 §7).
--
-- Safe to run only if no admin_assignments rows have a non-NULL enrollment_id
-- (i.e. no Gate 2+ code has written provenance rows) and Gate 1a is still intact.
-- ==============================================================================

BEGIN;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM admin_assignments WHERE enrollment_id IS NOT NULL LIMIT 1
    ) THEN
        RAISE EXCEPTION
            'Cannot roll back enrollment_id column: existing admin_assignments rows '
            'reference admin_enrollments. Clear enrollment_id references first or '
            'restore from backup.';
    END IF;
END $$;

DROP INDEX IF EXISTS idx_admin_assignments_enrollment_id;

ALTER TABLE admin_assignments
    DROP COLUMN IF EXISTS enrollment_id;

COMMIT;
