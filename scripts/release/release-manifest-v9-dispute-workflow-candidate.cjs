'use strict';

/**
 * UNAPPROVED additive dispute-workflow schema candidate.
 * Local/disposable rehearsal only. This manifest does not authorize hosted writes.
 */

const base = require('./release-manifest-v8-product-moderation-candidate.cjs');

const tableExists = (name) => `SELECT EXISTS (
  SELECT 1 FROM pg_class rel JOIN pg_namespace ns ON ns.oid = rel.relnamespace
  WHERE ns.nspname = 'public' AND rel.relname = '${name}' AND rel.relkind IN ('r', 'p')
) AS ok`;
const columnExists = (table, column) => `SELECT EXISTS (
  SELECT 1 FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = '${table}' AND column_name = '${column}'
) AS ok`;
const constraintExists = (table, name, type) => `SELECT EXISTS (
  SELECT 1 FROM pg_constraint con JOIN pg_class rel ON rel.oid = con.conrelid
  JOIN pg_namespace ns ON ns.oid = rel.relnamespace
  WHERE ns.nspname = 'public' AND rel.relname = '${table}' AND con.conname = '${name}'
    AND con.contype = '${type}' AND con.convalidated
) AS ok`;
const indexExists = (name) => `SELECT EXISTS (
  SELECT 1 FROM pg_index idx JOIN pg_class ind ON ind.oid = idx.indexrelid
  JOIN pg_namespace ns ON ns.oid = ind.relnamespace
  WHERE ns.nspname = 'public' AND ind.relname = '${name}' AND idx.indisvalid AND idx.indisready
) AS ok`;
const order = base.ARTIFACTS.length;
const verifiedBaseArtifacts = base.ARTIFACTS.map((entry) => entry.file === '20261016_store_hub_audit_actor_user_fk.sql'
  // The inherited v7 candidate checksum was stale. This immutable, tracked SQL
  // file was verified against HEAD before using its actual SHA-256 here.
  ? { ...entry, checksum: 'f7f98dbaa19408670249955e66ee43c26ba90da9c126c63cdb86c17e67f5dd2e' }
  : entry);

const ARTIFACTS = [
  ...verifiedBaseArtifacts,
  {
    order: order + 1,
    file: '20261018_enable_shao_case_dockets.sql',
    version: 2026101801,
    checksum: '2f208ae532bdd0e66f8a0a521b08f461964b1a6027856913f07cc5e4accafc87',
    ledger: 'release',
    handledBy: 'runner',
    allowReconcile: false,
    title: 'Grant active Store Hub & Account Operations assignments case docket and RFI access',
    checks: [
      {
        id: `${order + 1}:active-shao-case-permissions`,
        description: 'active SHAO assignments have case docket and RFI permissions',
        sql: `SELECT NOT EXISTS (
          SELECT 1 FROM admin_assignments a
          WHERE a.team = 'STORE_HUB_AND_ACCOUNT_OPERATIONS' AND a.status = 'ACTIVE'
            AND (NOT ('cases' = ANY(COALESCE(a.modules, ARRAY[]::text[])))
              OR NOT (COALESCE(a.permissions, '[]'::jsonb) ?& ARRAY[
                'cases.docket.view', 'cases.rfi.create', 'cases.rfi.view',
                'cases.rfi.respond', 'cases.rfi.resolve'
              ]))
        ) AS ok`,
      },
    ],
  },
  {
    order: order + 2,
    file: '20261018_product_flag_dispute_context.sql',
    version: 2026101802,
    checksum: 'e24e2f268c8fcfd0dfec1d73231c0daa4795d3add2da0fbb7ba83724270d512a',
    ledger: 'release',
    handledBy: 'runner',
    allowReconcile: false,
    title: 'Link Marketplace product flags to disputes and classify the issue',
    checks: [
      { id: `${order + 2}:flag-dispute-column`, description: 'product moderation flags dispute_id exists', sql: columnExists('product_moderation_flags', 'dispute_id') },
      { id: `${order + 2}:flag-category-column`, description: 'product moderation flags category exists', sql: columnExists('product_moderation_flags', 'category') },
      { id: `${order + 2}:flag-category-check`, description: 'product moderation category check is validated', sql: constraintExists('product_moderation_flags', 'product_moderation_flags_category_check', 'c') },
      { id: `${order + 2}:flag-dispute-index`, description: 'product moderation dispute index is valid', sql: indexExists('idx_product_moderation_flags_dispute') },
    ],
  },
  {
    order: order + 3,
    file: '20261018_escrow_review_timer_pause_resume.sql',
    version: 2026101803,
    ledger: 'release',
    checksum: '8906f4474a74c8cc2e7b605596ea84af3da135bf708bc930183edfea59b7ffec',
    handledBy: 'runner',
    allowReconcile: false,
    title: 'Persist pause and resume state for order escrow review timers',
    checks: [
      { id: `${order + 3}:timer-table`, description: 'escrow review timers table exists', sql: tableExists('escrow_review_timers') },
      ...['order_id', 'remaining_seconds', 'running_since', 'paused_at', 'completed_at', 'updated_at'].map((column) => ({
        id: `${order + 3}:timer-${column}`,
        description: `escrow review timer ${column} exists`,
        sql: columnExists('escrow_review_timers', column),
      })),
      { id: `${order + 3}:timer-state-check`, description: 'escrow timer state constraint is validated', sql: constraintExists('escrow_review_timers', 'escrow_review_timer_one_state', 'c') },
      { id: `${order + 3}:timer-running-index`, description: 'escrow timer running index is valid', sql: indexExists('idx_escrow_review_timers_running') },
    ],
  },
];

module.exports = {
  RELEASE_ID: 'trustnest-dispute-workflow-candidate-20261018',
  ARTIFACTS,
  EXTRA_CHECKS: base.EXTRA_CHECKS,
  MUTATIONS: base.MUTATIONS,
};
