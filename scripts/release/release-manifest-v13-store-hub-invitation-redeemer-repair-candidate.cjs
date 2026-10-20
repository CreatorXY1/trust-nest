'use strict';

/**
 * UNAPPROVED forward-only Store Hub invitation redeemer repair candidate.
 * Retains redeemed status and timestamp, removes one reviewed orphaned user
 * reference with an audit entry, aligns its CHECK with ON DELETE SET NULL,
 * and restores the validated named foreign key. This manifest authorizes no
 * hosted write.
 */

const base = require('./release-manifest-v12-seller-catalog-forward-repair-candidate.cjs');

const ARTIFACTS = [...base.ARTIFACTS, {
  order: 19,
  file: '20261020_store_hub_invitation_redeemer_fk_repair.sql',
  version: 2026102002,
  checksum: '5ae7dc57e292e9531856cb22bdb946d7be0605bdf4c9e738eeeeec2976a08e55',
  ledger: 'release',
  handledBy: 'runner',
  allowReconcile: false,
  title: 'Repair Store Hub invitation redeemer reference and foreign key',
  checks: [
    {
      id: '19:invitation-redeemer-foreign-key',
      description: 'Redeemed-by references users with ON DELETE SET NULL',
      sql: `SELECT EXISTS (
  SELECT 1 FROM pg_constraint con
  JOIN pg_class rel ON rel.oid = con.conrelid
  JOIN pg_namespace ns ON ns.oid = rel.relnamespace
  WHERE ns.nspname = 'public' AND rel.relname = 'store_hub_setup_invitations'
    AND con.conname = 'store_hub_setup_invitations_redeemed_by_fkey'
    AND con.contype = 'f' AND con.convalidated
    AND lower(pg_get_constraintdef(con.oid, true)) LIKE ALL(ARRAY[
      '%foreign key%', '%redeemed_by%', '%references users(id)%', '%on delete set null%'
    ]::text[])
) AS ok`,
    },
    {
      id: '19:invitation-redemption-consistency',
      description: 'Redeemed invitation history remains valid when the redeemer link is null',
      sql: `SELECT EXISTS (
  SELECT 1 FROM pg_constraint con
  JOIN pg_class rel ON rel.oid = con.conrelid
  JOIN pg_namespace ns ON ns.oid = rel.relnamespace
  WHERE ns.nspname = 'public' AND rel.relname = 'store_hub_setup_invitations'
    AND con.conname = 'store_hub_setup_invitation_redemption_consistent'
    AND con.contype = 'c' AND con.convalidated
    AND lower(pg_get_constraintdef(con.oid, true)) LIKE ALL(ARRAY[
      '%status = ''redeemed''%', '%redeemed_at is not null%',
      '%status <> ''redeemed''%', '%redeemed_at is null%', '%redeemed_by is null%'
    ]::text[])
    AND lower(pg_get_constraintdef(con.oid, true)) NOT LIKE '%redeemed_by is not null%'
) AS ok`,
    },
    {
      id: '19:no-orphaned-invitation-redeemers',
      description: 'No non-null invitation redeemer references a missing user',
      sql: `SELECT NOT EXISTS (
  SELECT 1 FROM public.store_hub_setup_invitations i
  LEFT JOIN public.users u ON u.id = i.redeemed_by
  WHERE i.redeemed_by IS NOT NULL AND u.id IS NULL
) AS ok`,
    },
    {
      id: '19:reviewed-invitation-audited',
      description: 'The reviewed redeemed invitation retains its timestamp and has an immutable remediation audit entry',
      sql: `SELECT EXISTS (
  SELECT 1 FROM public.store_hub_setup_invitations i
  WHERE i.id = '81679bf5-2200-4b18-a65c-920d1ea37751'::uuid
    AND i.status = 'REDEEMED'
    AND i.redeemed_at = '2026-10-15T17:01:36.384087Z'::timestamptz
    AND i.redeemed_by IS NULL
) AND EXISTS (
  SELECT 1 FROM public.store_hub_audit_events e
  WHERE e.request_id = 'migration:2026102002'
    AND e.action = 'STORE_HUB_INVITATION_REDEEMER_REFERENCE_REPAIRED'
    AND e.target_id = '81679bf5-2200-4b18-a65c-920d1ea37751'
    AND e.metadata->>'priorRedeemedByUserId' IS NOT NULL
) AS ok`,
    },
  ],
}];

module.exports = {
  RELEASE_ID: 'trustnest-store-hub-invitation-redeemer-forward-repair-candidate-20261020',
  ARTIFACTS,
  EXTRA_CHECKS: base.EXTRA_CHECKS,
  MUTATIONS: base.MUTATIONS,
};
