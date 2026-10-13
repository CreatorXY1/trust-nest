'use strict';

/**
 * UNAPPROVED candidate for the Admin team and Store Hub payout authorization reconciliation.
 * This is separate from the active v2 manifest and the already-applied v3 Store Hub candidate.
 * The added migrations change existing Admin assignment data and require a new release-specific
 * approval/evidence package before hosted application.
 */

const base = require('./release-manifest-v3-candidate.cjs');

const tableExists = (name) => `SELECT EXISTS (SELECT 1 FROM pg_class rel JOIN pg_namespace ns ON ns.oid = rel.relnamespace WHERE ns.nspname = 'public' AND rel.relname = '${name}' AND rel.relkind IN ('r', 'p')) AS ok`;
const constraintIncludes = (table, name, value) => `SELECT EXISTS (SELECT 1 FROM pg_constraint con JOIN pg_class rel ON rel.oid = con.conrelid JOIN pg_namespace ns ON ns.oid = rel.relnamespace WHERE ns.nspname = 'public' AND rel.relname = '${table}' AND con.conname = '${name}' AND pg_get_constraintdef(con.oid) LIKE '%${value}%') AS ok`;
const checks = (order, definitions) => definitions.map(([id, description, sql]) => ({ id: `${order}:${id}`, description, sql }));

const ARTIFACTS = [
  ...base.ARTIFACTS,
  {
    order: 17,
    file: '20261011_admin_team_structure.sql',
    version: 2026101401,
    checksum: '1823bfecda08b0eb7075f377289cc29af40c293434ebda68119e746899411f23',
    ledger: 'release',
    handledBy: 'runner',
    allowReconcile: false,
    title: 'Admin team rename, new team boundaries, and team assignment constraint reconciliation',
    checks: checks(17, [
      ['assignment-team-check-marketplace', 'admin_assignments team check accepts Marketplace & Catalog', constraintIncludes('admin_assignments', 'admin_assignments_team_check', 'MARKETPLACE_AND_CATALOG')],
      ['assignment-team-check-store-hub', 'admin_assignments team check accepts Store Hub & Account Operations', constraintIncludes('admin_assignments', 'admin_assignments_team_check', 'STORE_HUB_AND_ACCOUNT_OPERATIONS')],
      ['enrollment-team-check-marketplace', 'admin_enrollments target team check accepts Marketplace & Catalog', constraintIncludes('admin_enrollments', 'admin_enrollments_target_team_check', 'MARKETPLACE_AND_CATALOG')],
      ['rfi-team-check-marketplace', 'case RFI team checks accept Marketplace & Catalog', constraintIncludes('case_rfis', 'case_rfis_requesting_team_check', 'MARKETPLACE_AND_CATALOG')],
      ['rfi-target-team-check-store-hub', 'case RFI target team check accepts Store Hub & Account Operations', constraintIncludes('case_rfis', 'case_rfis_target_team_check', 'STORE_HUB_AND_ACCOUNT_OPERATIONS')],
      ['attachment-team-check-store-hub', 'case RFI attachment team check accepts Store Hub & Account Operations', constraintIncludes('case_rfi_attachments', 'case_rfi_attachments_uploader_team_check', 'STORE_HUB_AND_ACCOUNT_OPERATIONS')],
      ['enrollment-team-check-store-hub', 'admin_enrollments target team check accepts Store Hub & Account Operations', constraintIncludes('admin_enrollments', 'admin_enrollments_target_team_check', 'STORE_HUB_AND_ACCOUNT_OPERATIONS')],
      ['legacy-merchant-assignments-cleared', 'legacy Merchant & Catalog assignment labels are cleared', `SELECT NOT EXISTS (SELECT 1 FROM admin_assignments WHERE team = 'MERCHANT_AND_CATALOG') AS ok`],
      ['legacy-merchant-enrollments-cleared', 'legacy Merchant & Catalog enrollment target labels are cleared', `SELECT NOT EXISTS (SELECT 1 FROM admin_enrollments WHERE target_team = 'MERCHANT_AND_CATALOG' OR created_by_team = 'MERCHANT_AND_CATALOG') AS ok`],
      ['legacy-merchant-rfi-labels-cleared', 'legacy Merchant & Catalog RFI team labels are cleared', `SELECT NOT EXISTS (SELECT 1 FROM case_rfis WHERE requesting_team = 'MERCHANT_AND_CATALOG' OR target_team = 'MERCHANT_AND_CATALOG') AS ok`],
      ['legacy-merchant-attachment-labels-cleared', 'legacy Merchant & Catalog attachment team labels are cleared', `SELECT NOT EXISTS (SELECT 1 FROM case_rfi_attachments WHERE uploader_team = 'MERCHANT_AND_CATALOG') AS ok`],
    ]),
  },
  {
    order: 18,
    file: '20261014_admin_finance_payout_permission_backfill.sql',
    version: 2026101402,
    checksum: '24b18833b0f96103ad8ec6d87a33581be9894e9196b45308d23a39a2c23ad60b',
    ledger: 'release',
    handledBy: 'runner',
    allowReconcile: false,
    title: 'Backfill the canonical Store Hub payout permissions to existing Finance assignments',
    checks: checks(18, [
      ['finance-payout-permissions-present', 'active and suspended Finance members/leaders hold both Store Hub payout permissions', `SELECT NOT EXISTS (SELECT 1 FROM admin_assignments WHERE team = 'FINANCE_AND_ESCROW' AND functional_role IN ('TEAM_MEMBER', 'TEAM_LEADER') AND status IN ('ACTIVE', 'SUSPENDED') AND (NOT COALESCE(permissions, '[]'::jsonb) @> '["store_hub.payout_destinations.view"]'::jsonb OR NOT COALESCE(permissions, '[]'::jsonb) @> '["store_hub.payout_destinations.review"]'::jsonb)) AS ok`],
    ]),
  },
];

module.exports = {
  RELEASE_ID: 'trustnest-admin-team-payout-candidate-20261014',
  ARTIFACTS,
  EXTRA_CHECKS: base.EXTRA_CHECKS,
  MUTATIONS: base.MUTATIONS,
};
