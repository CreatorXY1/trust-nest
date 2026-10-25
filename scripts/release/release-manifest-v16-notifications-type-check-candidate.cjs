'use strict';

/**
 * Bounded schema candidate restoring the canonical notification type check.
 * The hosted write remains gated by release evidence and the release runner.
 */
const base = require('./release-manifest.cjs');
const { NOTIFICATION_TYPE_CANDIDATE_EXTRA_CHECKS } = require('./notificationTypeCandidatePolicy.cjs');
const constraintExists = (table, name) => `SELECT EXISTS (SELECT 1 FROM pg_constraint con JOIN pg_class rel ON rel.oid = con.conrelid JOIN pg_namespace ns ON ns.oid = rel.relnamespace WHERE ns.nspname = 'public' AND rel.relname = '${table}' AND con.conname = '${name}') AS ok`;
const constraintContains = (table, name, snippets) => `SELECT EXISTS (SELECT 1 FROM pg_constraint con JOIN pg_class rel ON rel.oid = con.conrelid JOIN pg_namespace ns ON ns.oid = rel.relnamespace WHERE ns.nspname = 'public' AND rel.relname = '${table}' AND con.conname = '${name}' AND lower(pg_get_constraintdef(con.oid, true)) LIKE ALL(ARRAY[${snippets.map((item) => `'%${item.toLowerCase()}%'`).join(', ')}]::text[])) AS ok`;

const allowedTypes = [
  'VERIFICATION_SUBMITTED', 'VERIFICATION_APPROVED', 'VERIFICATION_REJECTED',
  'TRUST_SCORE_CHANGED', 'BADGE_EARNED', 'BADGE_LOST', 'RISK_WARNING',
  'VERIFICATION_EXPIRING', 'INFO_REQUESTED', 'MESSAGE', 'GENERAL',
  'ORDER_CREATED', 'ORDER_PLACED', 'ORDER_CONFIRMED', 'ORDER_SHIPPED',
  'DELIVERY_ASSIGNED', 'DELIVERY_ACCEPTED', 'DELIVERY_DECLINED', 'DELIVERY_CANCELLED',
  'ORDER_OUT_FOR_DELIVERY', 'DELIVERY_IN_PROGRESS', 'ORDER_DELIVERED', 'DELIVERY_COMPLETED', 'DELIVERY_FAILED',
  'DISPUTE_OPENED', 'DISPUTE_RESOLVED',
  'STORE_HUB_VERIFICATION_UPDATED',
  'STORE_HUB_WORKFORCE_INVITATION_ACCEPTED',
  'STORE_HUB_PAYOUT_CHANGE_REQUESTED',
  'INVENTORY_LOW',
  'OUT_OF_STOCK',
];

const notificationTypeArtifact = {
  order: 14,
  file: '20261022_store_hub_z_seller_order_notifications.sql',
  version: 2026102501,
  checksum: 'a50f7c3b25b4008094bd85e3510d9f009769c0c3155d41363819cb4e208b2498',
  ledger: 'release',
  handledBy: 'runner',
  allowReconcile: false,
  title: 'Restore the complete notification type constraint required by verify-only startup',
  checks: [
    {
      id: '14:notifications-type-check-exists',
      description: 'notifications_type_check exists on notifications',
      sql: constraintExists('notifications', 'notifications_type_check'),
    },
    {
      id: '14:notifications-type-check-values',
      description: 'notifications_type_check includes every supported notification type',
      sql: constraintContains('notifications', 'notifications_type_check', allowedTypes),
    },
  ],
};

module.exports = {
  RELEASE_ID: 'trustnest-notifications-type-check-candidate-20261025',
  ARTIFACTS: [...base.ARTIFACTS, notificationTypeArtifact],
  EXTRA_CHECKS: NOTIFICATION_TYPE_CANDIDATE_EXTRA_CHECKS,
  MUTATIONS: base.MUTATIONS,
};
