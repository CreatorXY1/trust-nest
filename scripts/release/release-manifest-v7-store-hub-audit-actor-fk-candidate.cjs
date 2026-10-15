'use strict';

/**
 * UNAPPROVED Store Hub audit actor foreign-key repair candidate.
 *
 * Extends the current global escrow-fee candidate with the additive repair for
 * the SELLER_CATALOG readiness prerequisite. Hosted application requires the
 * exact candidate-bound approval and recovery evidence through the release
 * runner; this manifest does not authorize a hosted write.
 */

const base = require('./release-manifest-v6-global-escrow-fee-candidate.cjs');

const constraintMatches = (table, name, fragments) => `SELECT EXISTS (
  SELECT 1 FROM pg_constraint con
  JOIN pg_class rel ON rel.oid = con.conrelid
  JOIN pg_namespace ns ON ns.oid = rel.relnamespace
  WHERE ns.nspname = 'public' AND rel.relname = '${table}'
    AND con.conname = '${name}' AND con.contype = 'f' AND con.convalidated
    AND lower(pg_get_constraintdef(con.oid, true)) LIKE ALL(ARRAY[${fragments.map((part) => `'%${part.toLowerCase()}%'`).join(', ')}]::text[])
) AS ok`;

const order = base.ARTIFACTS.length + 1;
const ARTIFACTS = [
  ...base.ARTIFACTS,
  {
    order,
    file: '20261016_store_hub_audit_actor_user_fk.sql',
    version: 2026101601,
    checksum: '678bb798595de1ada20d6110cb6c1423cdd0a10c38244e728b1c6b2e166e11cc',
    ledger: 'release',
    handledBy: 'runner',
    allowReconcile: false,
    title: 'Restore Store Hub audit actor user foreign key',
    checks: [
      {
        id: `${order}:audit-actor-foreign-key`,
        description: 'Store Hub audit actor references users with ON DELETE SET NULL',
        sql: constraintMatches(
          'store_hub_audit_events',
          'store_hub_audit_events_actor_user_id_fkey',
          ['foreign key', 'actor_user_id', 'references users(id)', 'on delete set null'],
        ),
      },
    ],
  },
];

module.exports = {
  RELEASE_ID: 'trustnest-store-hub-audit-actor-fk-candidate-20261016',
  ARTIFACTS,
  EXTRA_CHECKS: base.EXTRA_CHECKS,
  MUTATIONS: base.MUTATIONS,
};
