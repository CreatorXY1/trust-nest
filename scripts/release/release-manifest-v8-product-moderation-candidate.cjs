'use strict';

/**
 * UNAPPROVED additive Marketplace & Catalog product moderation schema candidate.
 * Hosted application requires candidate-bound release evidence and approvals
 * through the release runner. This manifest does not authorize a hosted write.
 */

const base = require('./release-manifest-v7-store-hub-audit-actor-fk-candidate.cjs');

const tableExists = `SELECT EXISTS (
  SELECT 1 FROM pg_class rel
  JOIN pg_namespace ns ON ns.oid = rel.relnamespace
  WHERE ns.nspname = 'public' AND rel.relname = 'product_moderation_flags'
    AND rel.relkind IN ('r', 'p')
) AS ok`;
const columnExists = (column) => `SELECT EXISTS (
  SELECT 1 FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'product_moderation_flags' AND column_name = '${column}'
) AS ok`;
const constraintExists = (name, type) => `SELECT EXISTS (
  SELECT 1 FROM pg_constraint con
  JOIN pg_class rel ON rel.oid = con.conrelid
  JOIN pg_namespace ns ON ns.oid = rel.relnamespace
  WHERE ns.nspname = 'public' AND rel.relname = 'product_moderation_flags'
    AND con.conname = '${name}' AND con.contype = '${type}' AND con.convalidated
) AS ok`;
const indexExists = `SELECT EXISTS (
  SELECT 1 FROM pg_index idx
  JOIN pg_class rel ON rel.oid = idx.indrelid
  JOIN pg_class ind ON ind.oid = idx.indexrelid
  JOIN pg_namespace ns ON ns.oid = rel.relnamespace
  WHERE ns.nspname = 'public' AND rel.relname = 'product_moderation_flags'
    AND ind.relname = 'idx_product_moderation_flags_open'
    AND idx.indisvalid AND idx.indisready
) AS ok`;

const order = base.ARTIFACTS.length + 1;
const ARTIFACTS = [
  ...base.ARTIFACTS,
  {
    order,
    file: '20261017_marketplace_product_moderation_flags.sql',
    version: 2026101701,
    checksum: 'b111e4ec139574bc2cf08a2012c4c9b3278883a6c781302a2d82bc7410b19f7d',
    ledger: 'release',
    handledBy: 'runner',
    allowReconcile: false,
    title: 'Marketplace & Catalog product moderation flags',
    checks: [
      { id: `${order}:moderation-table`, description: 'product moderation flags table exists', sql: tableExists },
      ...['id', 'product_id', 'actor_id', 'reason', 'status', 'created_at', 'resolved_at'].map((column) => ({
        id: `${order}:moderation-${column}`,
        description: `product moderation flags ${column} column exists`,
        sql: columnExists(column),
      })),
      { id: `${order}:moderation-primary-key`, description: 'moderation flags primary key is valid', sql: constraintExists('product_moderation_flags_pkey', 'p') },
      { id: `${order}:moderation-product-fk`, description: 'moderation product reference is valid', sql: constraintExists('product_moderation_flags_product_id_fkey', 'f') },
      { id: `${order}:moderation-actor-fk`, description: 'moderation actor reference is valid', sql: constraintExists('product_moderation_flags_actor_id_fkey', 'f') },
      { id: `${order}:moderation-reason-check`, description: 'moderation reason constraint is valid', sql: constraintExists('product_moderation_flags_reason_check', 'c') },
      { id: `${order}:moderation-status-check`, description: 'moderation status constraint is valid', sql: constraintExists('product_moderation_flags_status_check', 'c') },
      { id: `${order}:moderation-open-index`, description: 'open moderation lookup index is valid', sql: indexExists },
    ],
  },
];

module.exports = {
  RELEASE_ID: 'trustnest-marketplace-product-moderation-candidate-20261017',
  ARTIFACTS,
  EXTRA_CHECKS: base.EXTRA_CHECKS,
  MUTATIONS: base.MUTATIONS,
};
