BEGIN;

-- Restores F&L compatibility in the schema only. It intentionally does not
-- reactivate assignments revoked by the forward migration or un-revoke any
-- enrollment; those access changes require separate review.

ALTER TABLE admin_enrollments DROP CONSTRAINT IF EXISTS admin_enrollments_target_team_check;
ALTER TABLE admin_enrollments DROP CONSTRAINT IF EXISTS admin_enrollments_created_by_team_check;
ALTER TABLE admin_assignments DROP CONSTRAINT IF EXISTS admin_assignments_team_check;
ALTER TABLE case_rfis DROP CONSTRAINT IF EXISTS case_rfis_requesting_team_check;
ALTER TABLE case_rfis DROP CONSTRAINT IF EXISTS case_rfis_target_team_check;
ALTER TABLE case_rfi_attachments DROP CONSTRAINT IF EXISTS case_rfi_attachments_uploader_team_check;

ALTER TABLE admin_enrollments ADD CONSTRAINT admin_enrollments_target_team_check CHECK (target_team IN (
  'FULFILLMENT_AND_LOGISTICS','TRUST_SAFETY_AND_RESOLUTION','MARKETPLACE_AND_CATALOG',
  'STORE_HUB_AND_ACCOUNT_OPERATIONS','FINANCE_AND_ESCROW','PLATFORM_GOVERNANCE'
));
ALTER TABLE admin_enrollments ADD CONSTRAINT admin_enrollments_created_by_team_check CHECK (
  created_by_team IS NULL OR created_by_team IN (
    'FULFILLMENT_AND_LOGISTICS','TRUST_SAFETY_AND_RESOLUTION','MARKETPLACE_AND_CATALOG',
    'STORE_HUB_AND_ACCOUNT_OPERATIONS','FINANCE_AND_ESCROW','PLATFORM_GOVERNANCE'
  )
);
ALTER TABLE admin_assignments ADD CONSTRAINT admin_assignments_team_check CHECK (team IN (
  'FULFILLMENT_AND_LOGISTICS','TRUST_SAFETY_AND_RESOLUTION','MARKETPLACE_AND_CATALOG',
  'STORE_HUB_AND_ACCOUNT_OPERATIONS','FINANCE_AND_ESCROW','PLATFORM_GOVERNANCE'
));
ALTER TABLE case_rfis ADD CONSTRAINT case_rfis_requesting_team_check CHECK (requesting_team IN (
  'FULFILLMENT_AND_LOGISTICS','TRUST_SAFETY_AND_RESOLUTION','MARKETPLACE_AND_CATALOG',
  'STORE_HUB_AND_ACCOUNT_OPERATIONS','FINANCE_AND_ESCROW'
));
ALTER TABLE case_rfis ADD CONSTRAINT case_rfis_target_team_check CHECK (target_team IN (
  'FULFILLMENT_AND_LOGISTICS','TRUST_SAFETY_AND_RESOLUTION','MARKETPLACE_AND_CATALOG',
  'STORE_HUB_AND_ACCOUNT_OPERATIONS','FINANCE_AND_ESCROW'
));
ALTER TABLE case_rfi_attachments ADD CONSTRAINT case_rfi_attachments_uploader_team_check CHECK (uploader_team IN (
  'FULFILLMENT_AND_LOGISTICS','TRUST_SAFETY_AND_RESOLUTION','MARKETPLACE_AND_CATALOG',
  'STORE_HUB_AND_ACCOUNT_OPERATIONS','FINANCE_AND_ESCROW','PLATFORM_GOVERNANCE'
));

COMMIT;
