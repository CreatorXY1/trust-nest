'use strict';

/**
 * Store Hub Stage 6 — Local startup-boundary schema coverage (read-only).
 *
 * Purpose
 * -------
 * The verify-only startup path (STARTUP_DB_MODE=verify) safely replaces the legacy
 * schema-modifying apply chain ONLY for local Alpha development if every schema
 * object the apply chain would guarantee is proven present before the listener
 * opens. This module declares that required-object inventory as READ-ONLY checks.
 *
 * Guarantee model
 * ---------------
 * Every declaration is derived from the actual DDL in the 19 `ensure*` startup
 * functions in server.cjs (lines ~641–1793). We only enforce what the apply chain
 * GUARANTEES:
 *   - `CREATE TABLE IF NOT EXISTS ...`          -> table must exist
 *   - `ADD COLUMN IF NOT EXISTS ...`            -> column must exist
 *   - `ALTER TABLE ... ADD CONSTRAINT <name>...` -> named CHECK must exist
 *   - `CREATE INDEX IF NOT EXISTS <name>...`      -> index must exist (valid & ready)
 *   - `CREATE UNIQUE INDEX IF NOT EXISTS <name>`  -> unique index must exist
 *   - `CREATE TRIGGER <name> ...` after `DROP TRIGGER IF EXISTS` -> trigger must exist
 *   - `CREATE OR REPLACE FUNCTION <name>`        -> function must exist
 *
 * Objects added under a guarded best-effort `.catch(() => {})` where the APPLY chain
 * explicitly tolerates failure (e.g. re-adding a CHECK that existing data could
 * violate, or swapping a constraint) are NOT enforced here. Enforcing them would
 * produce false positives on a legitimate, verified database. They are recorded for
 * completeness in the coverage matrix as "not enforced (soft)" with rationale.
 *
 * These checks are strictly read-only. They can never create, alter, repair, or
 * backfill any schema or data. Every statement runs inside the caller's BEGIN
 * READ ONLY / savepoint guard.
 */

// ---------------------------------------------------------------------------
// SQL primitive builders (parameter-safe; names come from a fixed registry, not
// user input, so interpolation is acceptable here, matching release-manifest.cjs).
// ---------------------------------------------------------------------------

const tableExists = (name) => `SELECT EXISTS (
  SELECT 1 FROM pg_class rel
  JOIN pg_namespace ns ON ns.oid = rel.relnamespace
  WHERE ns.nspname = 'public' AND rel.relname = '${name}' AND rel.relkind IN ('r','p')
) AS ok`;

const columnExists = (table, column) => `SELECT EXISTS (
  SELECT 1 FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = '${table}' AND column_name = '${column}'
) AS ok`;

const constraintExists = (table, name) => `SELECT EXISTS (
  SELECT 1 FROM pg_constraint con
  JOIN pg_class rel ON rel.oid = con.conrelid
  JOIN pg_namespace ns ON ns.oid = rel.relnamespace
  WHERE ns.nspname = 'public' AND rel.relname = '${table}' AND con.conname = '${name}'
) AS ok`;

const NOTIFICATION_TYPES = [
  'VERIFICATION_SUBMITTED', 'VERIFICATION_APPROVED', 'VERIFICATION_REJECTED',
  'TRUST_SCORE_CHANGED', 'BADGE_EARNED', 'BADGE_LOST', 'RISK_WARNING',
  'VERIFICATION_EXPIRING', 'INFO_REQUESTED', 'MESSAGE', 'GENERAL',
  'ORDER_CREATED', 'ORDER_PLACED', 'ORDER_CONFIRMED', 'ORDER_SHIPPED',
  'DELIVERY_ASSIGNED', 'DELIVERY_ACCEPTED', 'DELIVERY_DECLINED', 'DELIVERY_CANCELLED',
  'ORDER_OUT_FOR_DELIVERY', 'DELIVERY_IN_PROGRESS', 'ORDER_DELIVERED', 'DELIVERY_COMPLETED', 'DELIVERY_FAILED',
  'DISPUTE_OPENED', 'DISPUTE_RESOLVED',
  'STORE_HUB_VERIFICATION_UPDATED', 'STORE_HUB_WORKFORCE_INVITATION_ACCEPTED',
  'STORE_HUB_PAYOUT_CHANGE_REQUESTED', 'INVENTORY_LOW', 'OUT_OF_STOCK',
];
const notificationTypeCheckIsComplete = () => `SELECT EXISTS (
  SELECT 1 FROM pg_constraint con
  JOIN pg_class rel ON rel.oid = con.conrelid
  JOIN pg_namespace ns ON ns.oid = rel.relnamespace
  WHERE ns.nspname = 'public' AND rel.relname = 'notifications'
    AND con.conname = 'notifications_type_check'
    AND lower(pg_get_constraintdef(con.oid, true)) LIKE ALL(ARRAY[${NOTIFICATION_TYPES.map((type) => `'%${type.toLowerCase()}%'`).join(', ')}]::text[])
) AS ok`;

const indexExists = (table, name) => `SELECT EXISTS (
  SELECT 1 FROM pg_index idx
  JOIN pg_class rel ON rel.oid = idx.indrelid
  JOIN pg_class ind ON ind.oid = idx.indexrelid
  JOIN pg_namespace ns ON ns.oid = rel.relnamespace
  WHERE ns.nspname = 'public' AND rel.relname = '${table}' AND ind.relname = '${name}'
    AND idx.indisvalid AND idx.indisready
) AS ok`;

const triggerExists = (table, name) => `SELECT EXISTS (
  SELECT 1 FROM pg_trigger trg
  JOIN pg_class rel ON rel.oid = trg.tgrelid
  JOIN pg_namespace ns ON ns.oid = rel.relnamespace
  WHERE ns.nspname = 'public' AND rel.relname = '${table}'
    AND trg.tgname = '${name}' AND NOT trg.tgisinternal
) AS ok`;

const functionExists = (name) => `SELECT EXISTS (
  SELECT 1 FROM pg_proc proc
  JOIN pg_namespace ns ON ns.oid = proc.pronamespace
  WHERE ns.nspname = 'public' AND proc.proname = '${name}'
) AS ok`;

/**
 * Build the named-check descriptors for the release verifier.
 * Each check returns a single boolean `ok` column; violations are reported by the
 * caller without touching the database.
 */
function buildCoverageChecks() {
  const checks = [];

  // ensureUserProfileColumns (server.cjs:641) — guaranteed columns on `users`.
  const userProfileColumns = [
    'birthdate', 'age', 'sex', 'marital_status', 'lives_in', 'first_name',
    'middle_name', 'last_name', 'email_verification_status', 'email_verified_at',
    'phone_verification_status', 'phone_verified_at', 'admin_role',
    'admin_employee_id', 'store_hub_employee_id', 'admin_department', 'seller_type', 'seller_onboarding_step',
    'seller_onboarding_completed', 'seller_can_sell', 'business_type', 'store_name',
    'business_address', 'business_city', 'business_country', 'government_id_number',
    'business_registration_number', 'tax_identification_number', 'payout_method',
    'payout_account', 'preferred_currency', 'avatar_url', 'deletion_requested_at',
    'deletion_scheduled_for', 'deleted_at',
  ];
  userProfileColumns.forEach((col) => checks.push({
    id: `users.profile.${col}`, description: `users.${col} exists`,
    sql: columnExists('users', col),
  }));
  // users_admin_role_check is re-added unconditionally (not .catch) at :715.
  checks.push({
    id: 'users.admin-role-check', description: 'users_admin_role_check exists',
    sql: constraintExists('users', 'users_admin_role_check'),
  });
  // The seller-onboarding-step / email / phone verification status CHECKs are
  // dropped and re-added by the apply chain (:679–684). A compliant schema includes
  // them; verify-only fails closed if any is missing (detect-only, never repairs).
  [
    ['users_seller_onboarding_step_check', 'seller onboarding step'],
    ['users_email_verification_status_check', 'email verification status'],
    ['users_phone_verification_status_check', 'phone verification status'],
  ].forEach(([name, label]) => checks.push({
    id: `users.constraint-check.${name}`, description: `${name} (${label}) exists`,
    sql: constraintExists('users', name),
  }));

  // ensureProductColumns (server.cjs:1281) — guaranteed columns on `products`.
  const productColumns = [
    'condition', 'condition_note', 'seller_currency', 'seller_price',
    'seller_original_price', 'discount', 'archived_at', 'archive_expires_at',
    'purged_at',
  ];
  productColumns.forEach((col) => checks.push({
    id: `products.cols.${col}`, description: `products.${col} exists`,
    sql: columnExists('products', col),
  }));
  // products_condition_check is dropped then re-added (not .catch) at :1318.
  // products_seller_currency_check re-added under .catch at :1333 (soft).
  checks.push({
    id: 'products.condition-check', description: 'products_condition_check exists',
    sql: constraintExists('products', 'products_condition_check'),
  });
  checks.push({
    id: 'products.archive-status-index', description: 'idx_products_archive_status exists',
    sql: indexExists('products', 'idx_products_archive_status'),
  });

  // ensureMessageColumns (server.cjs:1354) — guaranteed columns on `messages`.
  ['attachment_url', 'updated_at', 'edited_at', 'deleted_at'].forEach((col) => checks.push({
    id: `messages.cols.${col}`, description: `messages.${col} exists`,
    sql: columnExists('messages', col),
  }));
  checks.push({
    id: 'messages.sender-index', description: 'idx_messages_sender_id exists',
    sql: indexExists('messages', 'idx_messages_sender_id'),
  });
  // messages_content_check is dropped best-effort (soft); not enforced.

  // ensureOrderTrackingLocationTable (server.cjs:1378).
  checks.push({
    id: 'order-tracking.table', description: 'order_tracking_locations exists',
    sql: tableExists('order_tracking_locations'),
  });
  ['id', 'order_id', 'status', 'label', 'latitude', 'longitude', 'created_at'].forEach((col) => checks.push({
    id: `order-tracking.cols.${col}`, description: `order_tracking_locations.${col} exists`,
    sql: columnExists('order_tracking_locations', col),
  }));
  checks.push({
    id: 'order-tracking.order-index', description: 'idx_order_tracking_locations_order_id exists',
    sql: indexExists('order_tracking_locations', 'idx_order_tracking_locations_order_id'),
  });

  // ensureOrderCheckoutKeyColumn (server.cjs:1396).
  checks.push({
    id: 'orders.checkout-key-column', description: 'orders.checkout_key exists',
    sql: columnExists('orders', 'checkout_key'),
  });
  checks.push({
    id: 'orders.buyer-checkout-key-index', description: 'idx_orders_buyer_checkout_key exists',
    sql: indexExists('orders', 'idx_orders_buyer_checkout_key'),
  });

  // ensureP15AuthorizationSchema (server.cjs:1405).
  checks.push({
    id: 'p15.handover-tokens-table', description: 'order_handover_tokens exists',
    sql: tableExists('order_handover_tokens'),
  });
  ['id', 'order_id', 'buyer_id', 'token_hash', 'expires_at', 'consumed_at', 'created_at'].forEach((col) => checks.push({
    id: `p15.handover.cols.${col}`, description: `order_handover_tokens.${col} exists`,
    sql: columnExists('order_handover_tokens', col),
  }));
  checks.push({
    id: 'p15.handover-active-index', description: 'idx_order_handover_tokens_active exists',
    sql: indexExists('order_handover_tokens', 'idx_order_handover_tokens_active'),
  });
  checks.push({
    id: 'p15.disputes-resolution-note', description: 'disputes.resolution_note exists',
    sql: columnExists('disputes', 'resolution_note'),
  });
  checks.push({
    id: 'p15.disputes-resolved-by', description: 'disputes.resolved_by exists',
    sql: columnExists('disputes', 'resolved_by'),
  });

  // ensureFeedbackTable (server.cjs:1426).
  checks.push({
    id: 'feedback.set-updated-at-fn', description: 'set_updated_at() function exists',
    sql: functionExists('set_updated_at'),
  });
  checks.push({
    id: 'feedback.entries-table', description: 'feedback_entries exists',
    sql: tableExists('feedback_entries'),
  });
  ['id', 'user_id', 'role', 'title', 'category', 'message', 'status', 'created_at', 'updated_at'].forEach((col) => checks.push({
    id: `feedback.cols.${col}`, description: `feedback_entries.${col} exists`,
    sql: columnExists('feedback_entries', col),
  }));
  checks.push({
    id: 'feedback.user-index', description: 'idx_feedback_entries_user_id exists',
    sql: indexExists('feedback_entries', 'idx_feedback_entries_user_id'),
  });
  checks.push({
    id: 'feedback.updated-at-trigger', description: 'trg_feedback_entries_updated_at trigger exists',
    sql: triggerExists('feedback_entries', 'trg_feedback_entries_updated_at'),
  });

  // ensureTrustSystemTables (server.cjs:1463) — users trust columns.
  ['trust_score', 'trust_category', 'verification_status', 'response_time_avg', 'last_active_at'].forEach((col) => checks.push({
    id: `users.trust.${col}`, description: `users.${col} exists`,
    sql: columnExists('users', col),
  }));
  // verification/seller trust tables.
  checks.push({
    id: 'trust.seller-verifications-table', description: 'seller_verifications exists',
    sql: tableExists('seller_verifications'),
  });
  checks.push({
    id: 'trust.verification-documents-table', description: 'verification_documents exists',
    sql: tableExists('verification_documents'),
  });
  checks.push({
    id: 'trust.verification-logs-table', description: 'verification_logs exists',
    sql: tableExists('verification_logs'),
  });
  checks.push({
    id: 'trust.trust-scores-table', description: 'trust_scores exists',
    sql: tableExists('trust_scores'),
  });
  checks.push({
    id: 'trust.trust-score-history-table', description: 'trust_score_history exists',
    sql: tableExists('trust_score_history'),
  });
  checks.push({
    id: 'trust.seller-badges-table', description: 'seller_badges exists',
    sql: tableExists('seller_badges'),
  });
  checks.push({
    id: 'trust.seller-risk-flags-table', description: 'seller_risk_flags exists',
    sql: tableExists('seller_risk_flags'),
  });
  checks.push({
    id: 'trust.notifications-table', description: 'notifications exists',
    sql: tableExists('notifications'),
  });
  // Named CHECK constraints (some under .catch but swap-then-re-add), and indexes.
  checks.push({
    id: 'trust.seller-verifs-status-check', description: 'seller_verifications_status_check exists',
    sql: constraintExists('seller_verifications', 'seller_verifications_status_check'),
  });
  checks.push({
    id: 'trust.verif-docs-type-check', description: 'verification_documents_document_type_check exists',
    sql: constraintExists('verification_documents', 'verification_documents_document_type_check'),
  });
  checks.push({
    id: 'trust.verif-docs-status-check', description: 'verification_documents_status_check exists',
    sql: constraintExists('verification_documents', 'verification_documents_status_check'),
  });
  checks.push({
    id: 'trust.verif-logs-action-check', description: 'verification_logs_action_check exists',
    sql: constraintExists('verification_logs', 'verification_logs_action_check'),
  });
  checks.push({
    id: 'trust.notifications-type-check', description: 'notifications_type_check exists and includes every supported notification type',
    sql: notificationTypeCheckIsComplete(),
  });
  // SH-RDY-06: seller_verifications.suspension_reason / reinstatement_reason
  // are aligned by the apply chain best-effort and intentionally stay
  // not-enforced here: hosted presence is UNKNOWN, and enforcing them would
  // fail verify-only startup service-wide for a dependency that the Store Hub
  // SELLER_VERIFICATION feature-readiness group already detects and gates.
  // Guaranteed indexes declared by ensureTrustSystemTables.
  [
    ['seller_verifications', 'idx_seller_verifications_seller_id'],
    ['seller_verifications', 'idx_seller_verifications_status'],
    ['verification_documents', 'idx_verification_documents_verification_id'],
    ['verification_logs', 'idx_verification_logs_verification_id'],
    ['trust_scores', 'idx_trust_scores_seller_id'],
    ['trust_score_history', 'idx_trust_score_history_seller_id'],
    ['seller_badges', 'idx_seller_badges_seller_id'],
    ['seller_risk_flags', 'idx_seller_risk_flags_seller_id'],
    ['seller_risk_flags', 'idx_seller_risk_flags_status'],
    ['notifications', 'idx_notifications_user_id'],
    ['notifications', 'idx_notifications_is_read'],
  ].forEach(([tbl, idx]) => checks.push({
    id: `trust.indexes.${idx}`, description: `${idx} exists`,
    sql: indexExists(tbl, idx),
  }));

  // ensureAdminSystemTables (server.cjs:723) creates only the operational
  // admin_seller_actions table. The legacy admin_invites/admin_codes tables are
  // intentionally retired by the current startup apply chain and must not be
  // required by fail-closed verify-only startup checks.
  checks.push({
    id: 'admin.admin-seller-actions-table', description: 'admin_seller_actions exists',
    sql: tableExists('admin_seller_actions'),
  });
  [
    ['admin_seller_actions', 'idx_admin_seller_actions_seller_created'],
  ].forEach(([tbl, idx]) => checks.push({
    id: `admin.indexes.${idx}`, description: `${idx} exists`,
    sql: indexExists(tbl, idx),
  }));

  // ensureCollaborationTables (server.cjs:847) -> 20260921_job28_collaboration.sql.
  ['case_access_grants', 'case_rfis', 'case_rfi_attachments'].forEach((tbl) => checks.push({
    id: `collab.table.${tbl}`, description: `${tbl} exists`,
    sql: tableExists(tbl),
  }));
  [
    ['case_access_grants', 'idx_case_access_grants_lookup'],
    ['case_access_grants', 'idx_one_unrevoked_grant_per_admin_case'],
    ['case_rfis', 'idx_case_rfis_case'],
    ['case_rfis', 'idx_case_rfis_requesting_team'],
    ['case_rfis', 'idx_case_rfis_target_team'],
    ['case_rfis', 'idx_case_rfis_created_by'],
    ['case_rfi_attachments', 'idx_case_rfi_attachments_rfi'],
  ].forEach(([tbl, idx]) => checks.push({
    id: `collab.indexes.${idx}`, description: `${idx} exists`,
    sql: indexExists(tbl, idx),
  }));
  checks.push({
    id: 'collab.case-rfis-trigger', description: 'trg_case_rfis_updated_at trigger exists on case_rfis',
    sql: triggerExists('case_rfis', 'trg_case_rfis_updated_at'),
  });

  // ensureEscrowFinancialTables (server.cjs:859).
  [
    'seller_wallets', 'escrow_payments', 'escrow_ledger', 'settlement_releases',
    'escrow_refunds', 'escrow_freezes', 'escrow_review_timers', 'escrow_adjustments', 'audit_trail',
  ].forEach((tbl) => checks.push({
    id: `escrow.table.${tbl}`, description: `${tbl} exists`,
    sql: tableExists(tbl),
  }));
  checks.push({
    id: 'escrow.wallet-updated-trigger', description: 'trg_seller_wallets_updated_at trigger exists',
    sql: triggerExists('seller_wallets', 'trg_seller_wallets_updated_at'),
  });
  checks.push({
    id: 'escrow.settlement-updated-trigger', description: 'trg_settlement_releases_updated_at trigger exists',
    sql: triggerExists('settlement_releases', 'trg_settlement_releases_updated_at'),
  });
  [
    ['seller_wallets', 'idx_seller_wallets_seller_id'],
    ['escrow_payments', 'idx_escrow_payments_order_seller'],
    ['escrow_payments', 'idx_escrow_payments_seller_state'],
    ['escrow_payments', 'idx_escrow_payments_state_order'],
    ['escrow_ledger', 'idx_escrow_ledger_order'],
    ['escrow_ledger', 'idx_escrow_ledger_seller'],
    ['escrow_ledger', 'idx_escrow_ledger_type'],
    ['escrow_ledger', 'idx_escrow_ledger_reference'],
    ['settlement_releases', 'idx_settlement_releases_seller'],
    ['settlement_releases', 'idx_settlement_releases_order'],
    ['settlement_releases', 'idx_settlement_releases_status'],
    ['escrow_refunds', 'idx_escrow_refunds_order_seller'],
    ['escrow_refunds', 'idx_escrow_refunds_created'],
    ['escrow_freezes', 'idx_escrow_freezes_order_seller'],
    ['escrow_freezes', 'idx_escrow_freezes_status'],
    ['escrow_review_timers', 'idx_escrow_review_timers_running'],
    ['escrow_adjustments', 'idx_escrow_adjustments_order_seller'],
    ['escrow_adjustments', 'idx_escrow_adjustments_created'],
    ['audit_trail', 'idx_audit_trail_user'],
    ['audit_trail', 'idx_audit_trail_order'],
    ['audit_trail', 'idx_audit_trail_action'],
  ].forEach(([tbl, idx]) => checks.push({
    id: `escrow.indexes.${idx}`, description: `${idx} exists`,
    sql: indexExists(tbl, idx),
  }));
  // Unique indexes guaranteed by ensureEscrowFinancialTables.
  [
    ['settlement_releases', 'idx_settlement_releases_unique_completed'],
    ['escrow_refunds', 'idx_escrow_refunds_unique_full'],
    ['escrow_refunds', 'idx_escrow_refunds_unique_partial'],
    ['escrow_freezes', 'idx_escrow_freezes_unique_frozen'],
  ].forEach(([tbl, idx]) => checks.push({
    id: `escrow.unique-indexes.${idx}`, description: `unique ${idx} exists`,
    sql: indexExists(tbl, idx),
  }));

  // ensureGoogleOAuthColumns (server.cjs:1052).
  checks.push({
    id: 'oauth.users-google-id', description: 'users.google_id exists',
    sql: columnExists('users', 'google_id'),
  });
  ['idx_users_google_id', 'idx_users_google_id_unique'].forEach((idx) => checks.push({
    id: `oauth.indexes.${idx}`, description: `${idx} exists`,
    sql: indexExists('users', idx),
  }));

  // ensureSellerBusinessTables (server.cjs:1077).
  ['businesses', 'business_memberships', 'seller_invitations'].forEach((tbl) => checks.push({
    id: `sales.business.${tbl}`, description: `${tbl} exists`,
    sql: tableExists(tbl),
  }));
  ['display_name', 'legal_name', 'business_type', 'business_address', 'barangay',
    'business_city', 'business_region', 'postal_code', 'business_country',
    'business_contact_number', 'business_email', 'website_social',
    'verification_status', 'status', 'migration_status', 'seller_account_id',
    'legacy_source_user_id', 'created_at', 'updated_at',
  ].forEach((col) => checks.push({
    id: `sales.businesses.cols.${col}`, description: `businesses.${col} exists`,
    sql: columnExists('businesses', col),
  }));
  ['company_email', 'business_role', 'status', 'invited_by', 'joined_at', 'created_at',
    'updated_at',
  ].forEach((col) => checks.push({
    id: `sales.memberships.cols.${col}`, description: `business_memberships.${col} exists`,
    sql: columnExists('business_memberships', col),
  }));
  ['token_hash', 'business_role', 'status', 'invited_by', 'expires_at', 'accepted_at',
    'accepted_by', 'revoked_at', 'created_at', 'updated_at',
  ].forEach((col) => checks.push({
    id: `sales.invitations.cols.${col}`, description: `seller_invitations.${col} exists`,
    sql: columnExists('seller_invitations', col),
  }));
  [
    ['businesses', 'idx_businesses_legacy_source_user'],
    ['businesses', 'idx_businesses_seller_account'],
    ['businesses', 'idx_businesses_status'],
    ['business_memberships', 'idx_business_memberships_user_status'],
    ['business_memberships', 'idx_business_memberships_business_status'],
    ['seller_invitations', 'idx_seller_invitations_email'],
    ['seller_invitations', 'idx_seller_invitations_business'],
  ].forEach(([tbl, idx]) => checks.push({
    id: `sales.indexes.${idx}`, description: `${idx} exists`,
    sql: indexExists(tbl, idx),
  }));

  // ensureSellerOnboardingTables (server.cjs:1689).
  [
    'seller_onboarding_applications', 'business_ownership', 'beneficial_owners',
    'seller_payout_accounts',
  ].forEach((tbl) => checks.push({
    id: `onboarding.table.${tbl}`, description: `${tbl} exists`,
    sql: tableExists(tbl),
  }));
  checks.push({
    id: 'onboarding.seller-payout-active-index', description: 'idx_seller_payout_accounts_active_seller exists',
    sql: indexExists('seller_payout_accounts', 'idx_seller_payout_accounts_active_seller'),
  });
  [
    ['seller_onboarding_applications', 'idx_seller_onboarding_applications_status'],
    ['seller_onboarding_applications', 'idx_seller_onboarding_applications_business'],
    ['business_ownership', 'idx_business_ownership_registrant'],
    ['beneficial_owners', 'idx_beneficial_owners_business'],
    ['seller_payout_accounts', 'idx_seller_payout_accounts_business'],
  ].forEach(([tbl, idx]) => checks.push({
    id: `onboarding.indexes.${idx}`, description: `${idx} exists`,
    sql: indexExists(tbl, idx),
  }));

  // ensureTrustedDevicesTable (server.cjs:1778).
  checks.push({
    id: 'trusted-devices.table', description: 'trusted_devices exists',
    sql: tableExists('trusted_devices'),
  });
  ['id', 'user_id', 'portal', 'device_token_hash', 'created_at', 'expires_at', 'last_used_at'].forEach((col) => checks.push({
    id: `trusted-devices.cols.${col}`, description: `trusted_devices.${col} exists`,
    sql: columnExists('trusted_devices', col),
  }));
  [
    ['trusted_devices', 'idx_trusted_devices_user_portal'],
    ['trusted_devices', 'idx_trusted_devices_expires_at'],
  ].forEach(([tbl, idx]) => checks.push({
    id: `trusted-devices.indexes.${idx}`, description: `${idx} exists`,
    sql: indexExists(tbl, idx),
  }));

  return checks;
}

// Cached descriptors (computed once at load).
const COVERAGE_CHECKS = buildCoverageChecks();
const COVERAGE_CHECK_IDS = COVERAGE_CHECKS.map((check) => check.id);

module.exports = {
  COVERAGE_CHECKS,
  COVERAGE_CHECK_IDS,
  buildCoverageChecks,
};
