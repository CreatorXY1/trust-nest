BEGIN;

-- Split Store Hub / account administration from legacy Seller and catalog work.
-- Existing staff are not reassigned: the user must provision explicit new-team
-- assignments after reviewing who should receive this scope.

ALTER TABLE admin_enrollments DROP CONSTRAINT IF EXISTS admin_enrollments_target_team_check;
ALTER TABLE admin_assignments DROP CONSTRAINT IF EXISTS admin_assignments_team_check;
ALTER TABLE case_rfis DROP CONSTRAINT IF EXISTS case_rfis_requesting_team_check;
ALTER TABLE case_rfis DROP CONSTRAINT IF EXISTS case_rfis_target_team_check;
ALTER TABLE case_rfi_attachments DROP CONSTRAINT IF EXISTS case_rfi_attachments_uploader_team_check;

UPDATE admin_assignments SET team='MARKETPLACE_AND_CATALOG' WHERE team='MERCHANT_AND_CATALOG';
UPDATE admin_enrollments SET target_team='MARKETPLACE_AND_CATALOG' WHERE target_team='MERCHANT_AND_CATALOG';
UPDATE admin_enrollments SET created_by_team='MARKETPLACE_AND_CATALOG' WHERE created_by_team='MERCHANT_AND_CATALOG';
UPDATE case_rfis SET requesting_team='MARKETPLACE_AND_CATALOG' WHERE requesting_team='MERCHANT_AND_CATALOG';
UPDATE case_rfis SET target_team='MARKETPLACE_AND_CATALOG' WHERE target_team='MERCHANT_AND_CATALOG';
UPDATE case_rfi_attachments SET uploader_team='MARKETPLACE_AND_CATALOG' WHERE uploader_team='MERCHANT_AND_CATALOG';

ALTER TABLE admin_enrollments ADD CONSTRAINT admin_enrollments_target_team_check CHECK (target_team IN (
  'FULFILLMENT_AND_LOGISTICS','TRUST_SAFETY_AND_RESOLUTION','MARKETPLACE_AND_CATALOG',
  'STORE_HUB_AND_ACCOUNT_OPERATIONS','FINANCE_AND_ESCROW','PLATFORM_GOVERNANCE'
));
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
