'use strict';

/**
 * UNAPPROVED forward-only payout destination method constraint repair.
 * Restores the supported BANK_ACCOUNT, GCASH, and MAYA methods without
 * changing payout destination data. This manifest authorizes no hosted write.
 */

const base = require('./release-manifest-v13-store-hub-invitation-redeemer-repair-candidate.cjs');

const ARTIFACTS = [...base.ARTIFACTS, {
  order: 20,
  file: '20261020_store_hub_payout_method_contract_repair.sql',
  version: 2026102003,
  checksum: '3d7f6b5b0fe07fbc38cc72eaf7fee040585691d40b190435244ee094a293943c',
  ledger: 'release',
  handledBy: 'runner',
  allowReconcile: false,
  title: 'Restore supported Store Hub payout destination methods',
  checks: [
    {
      id: '20:payout-method-constraint',
      description: 'Payout destination method constraint is validated and permits bank, GCash, and Maya methods',
      sql: `SELECT EXISTS (
  SELECT 1 FROM pg_constraint con
  JOIN pg_class rel ON rel.oid = con.conrelid
  JOIN pg_namespace ns ON ns.oid = rel.relnamespace
  WHERE ns.nspname = 'public' AND rel.relname = 'store_hub_payout_destinations'
    AND con.conname = 'store_hub_payout_destinations_method_check'
    AND con.contype = 'c' AND con.convalidated
    AND lower(pg_get_constraintdef(con.oid, true)) LIKE ALL(ARRAY[
      '%check%', '%method%', '%bank_account%', '%gcash%', '%maya%'
    ]::text[])
) AS ok`,
    },
    {
      id: '20:payout-method-data-compatible',
      description: 'All existing payout destination methods remain within the supported set',
      sql: `SELECT NOT EXISTS (
  SELECT 1 FROM public.store_hub_payout_destinations
  WHERE method IS NULL OR method NOT IN ('BANK_ACCOUNT', 'GCASH', 'MAYA')
) AS ok`,
    },
  ],
}];

module.exports = {
  RELEASE_ID: 'trustnest-store-hub-payout-method-contract-repair-candidate-20261020',
  ARTIFACTS,
  EXTRA_CHECKS: base.EXTRA_CHECKS,
  MUTATIONS: base.MUTATIONS,
};
