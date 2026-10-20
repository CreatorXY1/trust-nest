'use strict';

/**
 * UNAPPROVED forward-only Store Hub catalog repair candidate.
 * Keeps the applied audit actor migration immutable and adds a new repair
 * migration at version 2026102001. This manifest does not authorize a hosted write.
 */

const base = require('./release-manifest-v7-store-hub-audit-actor-fk-candidate.cjs');
const feePolicyArtifact = '20261015_platform_escrow_fee_policy.sql';

const ARTIFACTS = base.ARTIFACTS.map((artifact) => {
  if (artifact.file !== feePolicyArtifact) return artifact;
  return {
    ...artifact,
    checks: artifact.checks.map((check) => check.id === `${artifact.order}:initial-global-rate`
      ? {
        ...check,
        description: 'global fee policy contains exactly one intended 3.00 percent rate',
        sql: `SELECT (SELECT COUNT(*) FROM platform_escrow_fee_policy) = 1 AND EXISTS (
  SELECT 1 FROM platform_escrow_fee_policy WHERE id = 1 AND fee_percent = 3.00
) AS ok`,
      }
      : check),
  };
});

ARTIFACTS.push({
  order: 18,
  file: '20261020_store_hub_audit_actor_fk_repair.sql',
  version: 2026102001,
  checksum: 'bf30fc3eb05dc6f499b16a9bc1b738a45c8dbbfbf5bf3bc85f140341ee131bfc',
  ledger: 'release',
  handledBy: 'runner',
  allowReconcile: false,
  title: 'Forward-only repair for Store Hub audit actor foreign key',
  checks: [{
    id: '18:audit-actor-foreign-key',
    description: 'Store Hub audit actor references users with ON DELETE SET NULL',
    sql: `SELECT EXISTS (
  SELECT 1 FROM pg_constraint con
  JOIN pg_class rel ON rel.oid = con.conrelid
  JOIN pg_namespace ns ON ns.oid = rel.relnamespace
  WHERE ns.nspname = 'public' AND rel.relname = 'store_hub_audit_events'
    AND con.conname = 'store_hub_audit_events_actor_user_id_fkey'
    AND con.contype = 'f' AND con.convalidated
    AND lower(pg_get_constraintdef(con.oid, true)) LIKE ALL(ARRAY[
      '%foreign key%', '%actor_user_id%', '%references users(id)%', '%on delete set null%'
    ]::text[])
) AS ok`,
  }],
});

module.exports = {
  RELEASE_ID: 'trustnest-store-hub-seller-catalog-forward-repair-candidate-20261020',
  ARTIFACTS,
  EXTRA_CHECKS: base.EXTRA_CHECKS,
  MUTATIONS: base.MUTATIONS,
};
