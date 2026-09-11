-- ==============================================================================
-- Migration: 20260907_model_a_unified_admin.sql
-- Description: Consolidate specialized admin roles and departments into Model A
--              (Unified ADMIN Authorization + Department Removal).
-- Canonical Identity: users.role = 'admin', with admin_role = 'ADMIN'.
-- ==============================================================================

BEGIN;

-- 1. Users: Consolidate active admin roles to 'ADMIN', nullify department
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_admin_role_check;

UPDATE users
   SET admin_role = 'ADMIN',
       admin_department = NULL
 WHERE role = 'admin';

ALTER TABLE users
  ADD CONSTRAINT users_admin_role_check
  CHECK (admin_role IS NULL OR admin_role = 'ADMIN');

-- 2. Admin Codes: Update to 'ADMIN', remove department requirement
ALTER TABLE admin_codes DROP CONSTRAINT IF EXISTS admin_codes_admin_role_check;
ALTER TABLE admin_codes DROP CONSTRAINT IF EXISTS admin_codes_code_department_check;

ALTER TABLE admin_codes ALTER COLUMN code_department DROP NOT NULL;

UPDATE admin_codes
   SET admin_role = 'ADMIN',
       code_department = NULL;

ALTER TABLE admin_codes
  ADD CONSTRAINT admin_codes_admin_role_check
  CHECK (admin_role IS NULL OR admin_role = 'ADMIN');

-- 3. Admin Invites: Update to 'ADMIN', remove department requirement
ALTER TABLE admin_invites DROP CONSTRAINT IF EXISTS admin_invites_admin_role_check;
ALTER TABLE admin_invites DROP CONSTRAINT IF EXISTS admin_invites_department_check;
ALTER TABLE admin_invites DROP CONSTRAINT IF EXISTS admin_invites_invite_department_check;

ALTER TABLE admin_invites ALTER COLUMN invite_department DROP NOT NULL;

UPDATE admin_invites
   SET admin_role = 'ADMIN',
       invite_department = NULL;

ALTER TABLE admin_invites
  ADD CONSTRAINT admin_invites_admin_role_check
  CHECK (admin_role IS NULL OR admin_role = 'ADMIN');

COMMIT;
