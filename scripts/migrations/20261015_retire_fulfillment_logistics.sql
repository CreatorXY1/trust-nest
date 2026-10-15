BEGIN;

-- Retire the Fulfillment & Logistics admin team. Revoke its active assignments
-- in place so they no longer grant access, while preserving their team value
-- and consumed/revoked enrollment snapshots as historical provenance.
-- Pending F&L enrollment codes and F&L case collaboration records require
-- explicit review; do not silently invalidate or rewrite those records.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM admin_enrollments
              WHERE (target_team = 'FULFILLMENT_AND_LOGISTICS'
                     OR created_by_team = 'FULFILLMENT_AND_LOGISTICS')
                AND consumed_at IS NULL AND revoked_at IS NULL)
     OR EXISTS (SELECT 1 FROM case_rfis
                 WHERE requesting_team = 'FULFILLMENT_AND_LOGISTICS'
                    OR target_team = 'FULFILLMENT_AND_LOGISTICS')
     OR EXISTS (SELECT 1 FROM case_rfi_attachments
                 WHERE uploader_team = 'FULFILLMENT_AND_LOGISTICS') THEN
    RAISE EXCEPTION 'Retirement blocked: Fulfillment & Logistics records require explicit review';
  END IF;
END $$;

-- Existing active assignments are access grants. Revoke them without changing
-- their team, permissions, or original assignment metadata. revoked_by remains
-- NULL because this is a schema migration rather than a user-attributed action.
UPDATE admin_assignments
   SET status = 'REVOKED',
       revoked_at = COALESCE(revoked_at, NOW())
 WHERE team = 'FULFILLMENT_AND_LOGISTICS'
   AND status <> 'REVOKED';

ALTER TABLE admin_enrollments DROP CONSTRAINT IF EXISTS admin_enrollments_target_team_check;
ALTER TABLE admin_enrollments DROP CONSTRAINT IF EXISTS admin_enrollments_created_by_team_check;
ALTER TABLE admin_assignments DROP CONSTRAINT IF EXISTS admin_assignments_team_check;
ALTER TABLE case_rfis DROP CONSTRAINT IF EXISTS case_rfis_requesting_team_check;
ALTER TABLE case_rfis DROP CONSTRAINT IF EXISTS case_rfis_target_team_check;
ALTER TABLE case_rfi_attachments DROP CONSTRAINT IF EXISTS case_rfi_attachments_uploader_team_check;

ALTER TABLE admin_enrollments ADD CONSTRAINT admin_enrollments_target_team_check CHECK (
  target_team IN (
    'TRUST_SAFETY_AND_RESOLUTION','MARKETPLACE_AND_CATALOG',
    'STORE_HUB_AND_ACCOUNT_OPERATIONS','FINANCE_AND_ESCROW','PLATFORM_GOVERNANCE'
  ) OR (
    target_team = 'FULFILLMENT_AND_LOGISTICS'
    AND (consumed_at IS NOT NULL OR revoked_at IS NOT NULL)
  )
);
ALTER TABLE admin_enrollments ADD CONSTRAINT admin_enrollments_created_by_team_check CHECK (
  created_by_team IS NULL OR created_by_team IN (
    'TRUST_SAFETY_AND_RESOLUTION','MARKETPLACE_AND_CATALOG',
    'STORE_HUB_AND_ACCOUNT_OPERATIONS','FINANCE_AND_ESCROW','PLATFORM_GOVERNANCE'
  ) OR (
    created_by_team = 'FULFILLMENT_AND_LOGISTICS'
    AND (consumed_at IS NOT NULL OR revoked_at IS NOT NULL)
  )
);
ALTER TABLE admin_assignments ADD CONSTRAINT admin_assignments_team_check CHECK (
  team IN (
    'TRUST_SAFETY_AND_RESOLUTION','MARKETPLACE_AND_CATALOG',
    'STORE_HUB_AND_ACCOUNT_OPERATIONS','FINANCE_AND_ESCROW','PLATFORM_GOVERNANCE'
  ) OR (team = 'FULFILLMENT_AND_LOGISTICS' AND status = 'REVOKED')
);
ALTER TABLE case_rfis ADD CONSTRAINT case_rfis_requesting_team_check CHECK (requesting_team IN (
  'TRUST_SAFETY_AND_RESOLUTION','MARKETPLACE_AND_CATALOG',
  'STORE_HUB_AND_ACCOUNT_OPERATIONS','FINANCE_AND_ESCROW'
));
ALTER TABLE case_rfis ADD CONSTRAINT case_rfis_target_team_check CHECK (target_team IN (
  'TRUST_SAFETY_AND_RESOLUTION','MARKETPLACE_AND_CATALOG',
  'STORE_HUB_AND_ACCOUNT_OPERATIONS','FINANCE_AND_ESCROW'
));
ALTER TABLE case_rfi_attachments ADD CONSTRAINT case_rfi_attachments_uploader_team_check CHECK (uploader_team IN (
  'TRUST_SAFETY_AND_RESOLUTION','MARKETPLACE_AND_CATALOG',
  'STORE_HUB_AND_ACCOUNT_OPERATIONS','FINANCE_AND_ESCROW','PLATFORM_GOVERNANCE'
));

COMMIT;
