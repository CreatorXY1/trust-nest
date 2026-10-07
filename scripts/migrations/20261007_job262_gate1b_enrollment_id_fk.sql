-- ==============================================================================
-- Migration: 20261007_job262_gate1b_enrollment_id_fk.sql
-- Job:       2.6.2 — Admin Registration Architecture-to-Repository Implementation
-- Gate:      1b — Additive DDL (admin_assignments.enrollment_id FK column)
-- Plan ref:  Corrected(5) §F.2, §F.3 step 2, §G Phase 1
--
-- Adds the nullable enrollment_id FK column to admin_assignments.
-- References admin_enrollments (Gate 1a artifact, version 2026100701 — must be
-- applied and ledgered before this file).
-- No existing column, index, or constraint is modified.
-- Legacy invite_id / code_id FK columns are retained until Gate 9 retirement
-- per the §F.7 compatibility window contract.
--
-- Delivery: manifest artifact Job-2.6.2-#12 (version 2026100702).
--           Executed by apply-release-manifest.cjs --apply; ledgered in
--           release_migration_history as APPLIED.
--           allowReconcile: false.
-- Rollback:  20261007_job262_gate1b_enrollment_id_fk.down.sql (rehearsal only).
-- ==============================================================================

BEGIN;

-- Add enrollment_id FK to admin_assignments.
-- NULL = legacy row provisioned before enrollment architecture existed.
-- ON DELETE SET NULL preserves the assignment row if an enrollment is ever
-- cleaned up (matches Job 2.6.1 §21.1 DDL spec).
ALTER TABLE admin_assignments
    ADD COLUMN IF NOT EXISTS enrollment_id UUID
        REFERENCES admin_enrollments(id) ON DELETE SET NULL;

-- Index on enrollment_id for provenance queries (lookup by enrollment).
CREATE INDEX IF NOT EXISTS idx_admin_assignments_enrollment_id
    ON admin_assignments (enrollment_id)
    WHERE enrollment_id IS NOT NULL;

COMMIT;
