'use strict';

/**
 * UNAPPROVED global Store Hub escrow-fee policy migration candidate.
 *
 * Extends the catalog-authoritative candidate with the global fee policy and
 * audit tables. Hosted application requires candidate-bound release evidence
 * and approvals through the release runner.
 */

const base = require('./release-manifest-v5-catalog-authoritative-candidate.cjs');

const tableExists = (name) => `SELECT EXISTS (
  SELECT 1 FROM pg_class rel
  JOIN pg_namespace ns ON ns.oid = rel.relnamespace
  WHERE ns.nspname = 'public' AND rel.relname = '${name}' AND rel.relkind IN ('r', 'p')
) AS ok`;
const columnExists = (table, column) => `SELECT EXISTS (
  SELECT 1 FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = '${table}' AND column_name = '${column}'
) AS ok`;
const columnMatches = (table, column, type, nullable) => `SELECT EXISTS (
  SELECT 1 FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = '${table}' AND column_name = '${column}'
    AND udt_name = '${type}' AND is_nullable = '${nullable ? 'YES' : 'NO'}'
) AS ok`;
const constraintMatches = (table, name, fragments) => `SELECT EXISTS (
  SELECT 1 FROM pg_constraint con
  JOIN pg_class rel ON rel.oid = con.conrelid
  JOIN pg_namespace ns ON ns.oid = rel.relnamespace
  WHERE ns.nspname = 'public' AND rel.relname = '${table}'
    AND con.conname = '${name}' AND con.convalidated
    AND lower(pg_get_constraintdef(con.oid, true)) LIKE ALL(ARRAY[${fragments.map((part) => `'%${part.toLowerCase()}%'`).join(', ')}]::text[])
) AS ok`;
const indexExists = (table, name, fragments = []) => `SELECT EXISTS (
  SELECT 1 FROM pg_index idx
  JOIN pg_class rel ON rel.oid = idx.indrelid
  JOIN pg_class ind ON ind.oid = idx.indexrelid
  JOIN pg_namespace ns ON ns.oid = rel.relnamespace
  WHERE ns.nspname = 'public' AND rel.relname = '${table}' AND ind.relname = '${name}'
    AND idx.indisvalid AND idx.indisready
    AND lower(pg_get_indexdef(ind.oid)) LIKE ALL(ARRAY[${fragments.map((part) => `'%${part.toLowerCase()}%'`).join(', ')}]::text[])
) AS ok`;
const triggerExists = `SELECT EXISTS (
  SELECT 1 FROM pg_trigger trg
  JOIN pg_class rel ON rel.oid = trg.tgrelid
  JOIN pg_namespace ns ON ns.oid = rel.relnamespace
  JOIN pg_proc fn ON fn.oid = trg.tgfoid
  WHERE ns.nspname = 'public' AND rel.relname = 'platform_escrow_fee_audit'
    AND trg.tgname = 'trg_platform_escrow_fee_audit_append_only'
    AND NOT trg.tgisinternal AND trg.tgenabled = 'O' AND fn.proname = 'reject_store_hub_audit_mutation'
    AND lower(pg_get_triggerdef(trg.oid, true)) LIKE ALL(ARRAY['%before%', '%delete%', '%update%']::text[])
) AS ok`;
const auditFunctionExists = `SELECT EXISTS (
  SELECT 1 FROM pg_proc fn
  JOIN pg_namespace ns ON ns.oid = fn.pronamespace
  WHERE ns.nspname = 'public' AND fn.proname = 'reject_store_hub_audit_mutation'
    AND pg_get_function_identity_arguments(fn.oid) = ''
    AND lower(pg_get_functiondef(fn.oid)) LIKE '%raise exception%'
) AS ok`;

const order = base.ARTIFACTS.length + 1;
const check = (id, description, sql) => ({ id: `${order}:${id}`, description, sql });
const policyColumns = [
  ['platform_escrow_fee_policy', 'id', 'int2', false, 'global fee policy id column has the expected shape'],
  ['platform_escrow_fee_policy', 'fee_percent', 'numeric', false, 'global fee percentage column has the expected shape'],
  ['platform_escrow_fee_policy', 'updated_by', 'uuid', true, 'global fee updater column has the expected shape'],
  ['platform_escrow_fee_policy', 'updated_at', 'timestamptz', false, 'global fee update timestamp column has the expected shape'],
  ['platform_escrow_fee_audit', 'id', 'uuid', false, 'fee audit id column has the expected shape'],
  ['platform_escrow_fee_audit', 'actor_user_id', 'uuid', true, 'fee audit actor column has the expected shape'],
  ['platform_escrow_fee_audit', 'previous_fee_percent', 'numeric', false, 'fee audit previous rate column has the expected shape'],
  ['platform_escrow_fee_audit', 'new_fee_percent', 'numeric', false, 'fee audit new rate column has the expected shape'],
  ['platform_escrow_fee_audit', 'created_at', 'timestamptz', false, 'fee audit timestamp column has the expected shape'],
];

const ARTIFACTS = [
  ...base.ARTIFACTS,
  {
    order,
    file: '20261015_platform_escrow_fee_policy.sql',
    version: 2026101501,
    checksum: '9eb5dfd98975da797bcb61d29267560f4cfce6eef6af5dc89251d85543e2514b',
    ledger: 'release',
    handledBy: 'runner',
    allowReconcile: false,
    title: 'Global Store Hub escrow fee policy and audit trail',
    checks: [
      ...policyColumns.map(([table, column, type, nullable, description]) => check(
        `${table}-${column}`,
        description,
        columnMatches(table, column, type, nullable),
      )),
      check('policy-table', 'global fee policy table exists', tableExists('platform_escrow_fee_policy')),
      check('audit-table', 'global fee audit table exists', tableExists('platform_escrow_fee_audit')),
      check('policy-primary-key', 'global fee policy primary key exists',
        constraintMatches('platform_escrow_fee_policy', 'platform_escrow_fee_policy_pkey', ['primary key', '(id)'])),
      check('policy-singleton-check', 'global fee policy is constrained to singleton id 1',
        constraintMatches('platform_escrow_fee_policy', 'platform_escrow_fee_policy_id_check', ['id = 1'])),
      check('policy-rate-check', 'global fee percentage is constrained to 0 through 100',
        constraintMatches('platform_escrow_fee_policy', 'platform_escrow_fee_policy_fee_percent_check', ['fee_percent >= 0', 'fee_percent <= 100'])),
      check('audit-primary-key', 'global fee audit primary key exists',
        constraintMatches('platform_escrow_fee_audit', 'platform_escrow_fee_audit_pkey', ['primary key', '(id)'])),
      check('audit-actor-foreign-key', 'global fee audit actor references users',
        constraintMatches('platform_escrow_fee_audit', 'platform_escrow_fee_audit_actor_user_id_fkey', ['foreign key', 'actor_user_id', 'references users(id)', 'on delete set null'])),
      check('policy-updater-foreign-key', 'global fee updater references users',
        constraintMatches('platform_escrow_fee_policy', 'platform_escrow_fee_policy_updated_by_fkey', ['foreign key', 'updated_by', 'references users(id)', 'on delete set null'])),
      check('audit-created-index', 'global fee audit time index is valid',
        indexExists('platform_escrow_fee_audit', 'idx_platform_escrow_fee_audit_created', ['created_at desc'])),
      check('audit-function', 'global fee audit mutation guard rejects changes', auditFunctionExists),
      check('audit-append-only-trigger', 'global fee audit is protected by enabled append-only trigger', triggerExists),
      check('initial-global-rate', 'global fee policy contains exactly one initial 2.50 percent rate',
        `SELECT (SELECT COUNT(*) FROM platform_escrow_fee_policy) = 1 AND EXISTS (
  SELECT 1 FROM platform_escrow_fee_policy WHERE id = 1 AND fee_percent = 2.50
) AS ok`),
      check('catalog-fees-synchronized', 'all catalog fee percentages match the global policy',
        `SELECT NOT EXISTS (
  SELECT 1 FROM store_hub_product_catalog catalog
  CROSS JOIN platform_escrow_fee_policy policy
  WHERE catalog.escrow_fee_percent IS DISTINCT FROM policy.fee_percent
) AS ok`),
      check('linked-listing-fees-synchronized', 'all Store Hub linked listing fees match the global policy',
        `SELECT NOT EXISTS (
  SELECT 1 FROM products product
  CROSS JOIN platform_escrow_fee_policy policy
  WHERE product.product_origin = 'STORE_HUB_BUSINESS'
    AND product.catalog_product_id IS NOT NULL
    AND product.escrow_fee IS DISTINCT FROM policy.fee_percent
) AS ok`),
    ],
  },
];

module.exports = {
  RELEASE_ID: 'trustnest-store-hub-global-escrow-fee-candidate-20261015',
  ARTIFACTS,
  EXTRA_CHECKS: base.EXTRA_CHECKS,
  MUTATIONS: base.MUTATIONS,
};
