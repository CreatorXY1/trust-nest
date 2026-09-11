-- ==============================================================================
-- Rollback Migration: 20260907_model_a_unified_admin_rollback.sql
-- Description: Revert Model A schema back to specialized roles and departments.
-- NOTE: Prior to applying Model A in hosted environments, take a full database
-- snapshot or pg_dump of users, admin_codes, and admin_invites. Nullified
-- department assignments cannot be restored without a pre-migration backup.
-- ==============================================================================

BEGIN;

-- 1. Revert users table constraints
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_admin_role_check;

UPDATE users
   SET admin_role = 'ACCESS_CONTROL_ADMIN',
       admin_department = 'TECHNOLOGY_AND_DEVELOPMENT'
 WHERE role = 'admin' AND (admin_role = 'ADMIN' OR admin_role IS NULL);

ALTER TABLE users
  ADD CONSTRAINT users_admin_role_check CHECK (
    admin_role IS NULL OR admin_role IN (
      'ACCESS_CONTROL_ADMIN',
      'PAYMENT_SETTLEMENT_OFFICER',
      'ESCROW_RELEASE_OFFICER',
      'DISPUTE_RESOLUTION_SPECIALIST',
      'TRUST_AND_SAFETY_ANALYST',
      'SELLER_VERIFICATION_SPECIALIST',
      'CUSTOMER_SUPPORT_SPECIALIST',
      'COMPLIANCE_AUDITOR',
      'AUDIT_VIEWER'
    )
  );

-- 2. Revert admin_codes table constraints
ALTER TABLE admin_codes DROP CONSTRAINT IF EXISTS admin_codes_admin_role_check;
ALTER TABLE admin_codes DROP CONSTRAINT IF EXISTS admin_codes_code_department_check;

UPDATE admin_codes
   SET admin_role = 'ACCESS_CONTROL_ADMIN',
       code_department = 'TECHNOLOGY_AND_DEVELOPMENT'
 WHERE admin_role = 'ADMIN' OR code_department IS NULL;

ALTER TABLE admin_codes
  ALTER COLUMN code_department SET NOT NULL;

ALTER TABLE admin_codes
  ADD CONSTRAINT admin_codes_admin_role_check CHECK (
    admin_role IN (
      'ACCESS_CONTROL_ADMIN',
      'PAYMENT_SETTLEMENT_OFFICER',
      'ESCROW_RELEASE_OFFICER',
      'DISPUTE_RESOLUTION_SPECIALIST',
      'TRUST_AND_SAFETY_ANALYST',
      'SELLER_VERIFICATION_SPECIALIST',
      'CUSTOMER_SUPPORT_SPECIALIST',
      'COMPLIANCE_AUDITOR',
      'AUDIT_VIEWER'
    )
  );

ALTER TABLE admin_codes
  ADD CONSTRAINT admin_codes_code_department_check CHECK (
    code_department IN (
      'PRODUCT_AND_CATEGORY_MANAGEMENT',
      'SELLER_MANAGEMENT_AND_VENDOR_RELATIONS',
      'BUYER_SUPPORT_AND_CUSTOMER_SERVICE',
      'TECHNOLOGY_AND_DEVELOPMENT',
      'PAYMENTS_AND_FINANCE',
      'LOGISTICS_AND_FULFILLMENT',
      'MARKETING_AND_GROWTH',
      'LEGAL_AND_COMPLIANCE'
    )
  );

-- 3. Revert admin_invites table constraints
ALTER TABLE admin_invites DROP CONSTRAINT IF EXISTS admin_invites_admin_role_check;
ALTER TABLE admin_invites DROP CONSTRAINT IF EXISTS admin_invites_department_check;

UPDATE admin_invites
   SET admin_role = 'ACCESS_CONTROL_ADMIN',
       invite_department = 'TECHNOLOGY_AND_DEVELOPMENT'
 WHERE admin_role = 'ADMIN' OR invite_department IS NULL;

ALTER TABLE admin_invites
  ALTER COLUMN invite_department SET NOT NULL;

ALTER TABLE admin_invites
  ADD CONSTRAINT admin_invites_admin_role_check CHECK (
    admin_role IN (
      'ACCESS_CONTROL_ADMIN',
      'PAYMENT_SETTLEMENT_OFFICER',
      'ESCROW_RELEASE_OFFICER',
      'DISPUTE_RESOLUTION_SPECIALIST',
      'TRUST_AND_SAFETY_ANALYST',
      'SELLER_VERIFICATION_SPECIALIST',
      'CUSTOMER_SUPPORT_SPECIALIST',
      'COMPLIANCE_AUDITOR',
      'AUDIT_VIEWER'
    )
  );

ALTER TABLE admin_invites
  ADD CONSTRAINT admin_invites_department_check CHECK (
    invite_department IN (
      'PRODUCT_AND_CATEGORY_MANAGEMENT',
      'SELLER_MANAGEMENT_AND_VENDOR_RELATIONS',
      'BUYER_SUPPORT_AND_CUSTOMER_SERVICE',
      'TECHNOLOGY_AND_DEVELOPMENT',
      'PAYMENTS_AND_FINANCE',
      'LOGISTICS_AND_FULFILLMENT',
      'MARKETING_AND_GROWTH',
      'LEGAL_AND_COMPLIANCE'
    )
  );

COMMIT;
