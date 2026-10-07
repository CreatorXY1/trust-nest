'use strict';

/**
 * Store Hub Stage 6 - S6-03 frozen release manifest (control revision v2, 2026-10-07).
 *
 * Revision v2 (2026-10-07): appended Job 2.6.2 Gate 1a (admin_enrollments), Gate 1b
 * (admin_assignments.enrollment_id FK), and Gate 1e (post-backfill constraints) artifacts.
 * All v1 checksums are unchanged.
 *
 * Rules (S6-03 Release Control Definition, R1.3-R1.5):
 *  - Artifact checksums are frozen at commit 0e35db7127f18a1f3d8ff604ed2394784d5401bf.
 *    Any edit to a listed file requires a new manifest revision and new approvals.
 *  - Entries with handledBy 'delivery-wrappers' are applied/verified by the existing
 *    Delivery 2.12/2.13 wrappers (delivery_migration_history is their ledger).
 *  - All other entries are applied by scripts/release/apply-release-manifest.cjs and
 *    recorded in release_migration_history.
 *  - allowReconcile is only for artifacts already applied out-of-band by application
 *    startup before the release boundary existed (baseline reconciliation, S6-03 R1.4).
 *    Reconciliation requires the entry object checks to pass first; apply times are
 *    never fabricated.
 */

const RELEASE_ID = 'store-hub-stage6-s603-v2';

const tableExists = (name) => `SELECT EXISTS (SELECT 1 FROM pg_class rel JOIN pg_namespace ns ON ns.oid = rel.relnamespace WHERE ns.nspname = 'public' AND rel.relname = '${name}' AND rel.relkind IN ('r', 'p')) AS ok`;
const columnExists = (table, column) => `SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = '${table}' AND column_name = '${column}') AS ok`;
const constraintExists = (table, name) => `SELECT EXISTS (SELECT 1 FROM pg_constraint con JOIN pg_class rel ON rel.oid = con.conrelid JOIN pg_namespace ns ON ns.oid = rel.relnamespace WHERE ns.nspname = 'public' AND rel.relname = '${table}' AND con.conname = '${name}') AS ok`;
const indexExists = (table, name) => `SELECT EXISTS (SELECT 1 FROM pg_index idx JOIN pg_class rel ON rel.oid = idx.indrelid JOIN pg_class ind ON ind.oid = idx.indexrelid JOIN pg_namespace ns ON ns.oid = rel.relnamespace WHERE ns.nspname = 'public' AND rel.relname = '${table}' AND ind.relname = '${name}' AND idx.indisvalid AND idx.indisready) AS ok`;
const checks = (order, defs) => defs.map(([id, description, sql]) => ({ id: `${order}:${id}`, description, sql }));

const ARTIFACTS = [
  {
    order: 1, file: '20260927_store_hub_workforce_foundation.sql', version: 2026093001,
    checksum: '3862f6a65ceda6338adab2566e06db95abefd2c5ab069e608d6a88a02b84b2e4',
    ledger: 'release', handledBy: 'runner', allowReconcile: false,
    title: 'Workforce foundation: membership authority model, invitations, worker memberships, recovery credentials, audit',
    checks: checks(1, [
      ['authority-model-column', 'business_memberships.authority_model exists', columnExists('business_memberships', 'authority_model')],
      ['one-active-manager-index', 'idx_store_hub_one_active_manager_per_business exists on business_memberships', indexExists('business_memberships', 'idx_store_hub_one_active_manager_per_business')],
      ['setup-invitations-table', 'store_hub_setup_invitations exists', tableExists('store_hub_setup_invitations')],
      ['worker-memberships-table', 'delivery_worker_memberships exists', tableExists('delivery_worker_memberships')],
      ['recovery-credentials-table', 'business_manager_recovery_credentials exists', tableExists('business_manager_recovery_credentials')],
      ['audit-events-table', 'store_hub_audit_events exists', tableExists('store_hub_audit_events')],
    ]),
  },
  {
    order: 2, file: '20260927_store_hub_registration_stage2.sql', version: 2026093002,
    checksum: 'abf58119d2cbfef446464f866fc331549f8d4f582eae627da6b34fd41b637329',
    ledger: 'release', handledBy: 'runner', allowReconcile: false,
    title: 'Registration base: store_hub_business_registrations',
    checks: checks(2, [
      ['registrations-table', 'store_hub_business_registrations exists', tableExists('store_hub_business_registrations')],
    ]),
  },
  {
    order: 3, file: '20260927_store_hub_stage2_verification.sql', version: 2026093003,
    checksum: '25d8f790937979dbbfa44e6de68ad7286bcfaf36a65914a56ec099735bd1650c',
    ledger: 'release', handledBy: 'runner', allowReconcile: false,
    title: 'Registration verification: documents and owner email tokens',
    checks: checks(3, [
      ['verification-documents-table', 'store_hub_business_verification_documents exists', tableExists('store_hub_business_verification_documents')],
      ['owner-email-tokens-table', 'store_hub_owner_email_verification_tokens exists', tableExists('store_hub_owner_email_verification_tokens')],
    ]),
  },
  {
    order: 4, file: '20260927_store_hub_registration_verification_recovery.sql', version: 2026093004,
    checksum: '9648f5be30773573fbd66b7c8cb0f612f892922e938b41c3708a4aff73707e00',
    ledger: 'release', handledBy: 'runner', allowReconcile: false,
    title: 'Registration verification recovery: manager recovery cases and final review constraint',
    checks: checks(4, [
      ['recovery-cases-table', 'store_hub_manager_recovery_cases exists', tableExists('store_hub_manager_recovery_cases')],
      ['registration-review-constraint', 'store_hub_registration_review_consistent exists on store_hub_business_registrations', constraintExists('store_hub_business_registrations', 'store_hub_registration_review_consistent')],
    ]),
  },
  {
    order: 5, file: '20260927_store_hub_workforce_lifecycle.sql', version: 2026093005,
    checksum: 'e147024769edd480eb70460901e64ac50aa5b891410b4c351c332e790c521401',
    ledger: 'release', handledBy: 'runner', allowReconcile: false,
    title: 'Workforce lifecycle: token version fencing and lower-case email uniqueness',
    checks: checks(5, [
      ['auth-token-version-column', 'users.auth_token_version exists', columnExists('users', 'auth_token_version')],
      ['auth-token-version-check', 'users_auth_token_version_check exists on users', constraintExists('users', 'users_auth_token_version_check')],
      ['email-lower-unique-index', 'idx_users_email_lower_unique exists on users', indexExists('users', 'idx_users_email_lower_unique')],
    ]),
  },
  {
    order: 6, file: '20260928_store_hub_business_data_stage4.sql', version: 2026093006,
    checksum: 'da561067d71c33f999cbb8a060f08c11c29ad42e1654e0ebb8e8f1b3346edf3f',
    ledger: 'release', handledBy: 'runner', allowReconcile: true,
    title: 'Stage 4 business data: product provenance and business payout records',
    checks: checks(6, [
      ['products-origin-column', 'products.product_origin exists', columnExists('products', 'product_origin')],
      ['products-business-column', 'products.business_id exists', columnExists('products', 'business_id')],
      ['products-origin-check', 'products_origin_check exists on products', constraintExists('products', 'products_origin_check')],
      ['products-origin-business-consistency-check', 'products_origin_business_consistency_check exists on products', constraintExists('products', 'products_origin_business_consistency_check')],
      ['products-business-identity-immutable-trigger', 'trg_products_business_identity_immutable exists on products', `SELECT EXISTS (SELECT 1 FROM pg_trigger trg JOIN pg_class rel ON rel.oid = trg.tgrelid JOIN pg_namespace ns ON ns.oid = rel.relnamespace WHERE ns.nspname = 'public' AND rel.relname = 'products' AND trg.tgname = 'trg_products_business_identity_immutable' AND NOT trg.tgisinternal) AS ok`],
      ['products-business-origin-index', 'idx_products_business_origin exists on products', indexExists('products', 'idx_products_business_origin')],
      ['payout-destinations-table', 'store_hub_payout_destinations exists', tableExists('store_hub_payout_destinations')],
      ['payout-change-requests-table', 'store_hub_payout_change_requests exists', tableExists('store_hub_payout_change_requests')],
      ['payout-events-table', 'store_hub_payout_events exists', tableExists('store_hub_payout_events')],
      ['payout-destination-status-check', 'payout destination status constraint exists on expected table', constraintExists('store_hub_payout_destinations', 'store_hub_payout_destination_current_status_check')],
      ['payout-review-fields-check', 'payout destination review constraint exists on expected table', constraintExists('store_hub_payout_destinations', 'store_hub_payout_destination_review_fields_check')],
      ['payout-change-request-review-check', 'payout change request review constraint exists on expected table', constraintExists('store_hub_payout_change_requests', 'store_hub_payout_change_request_review_fields_check')],
      ['payout-change-request-completion-check', 'payout change request completion constraint exists on expected table', constraintExists('store_hub_payout_change_requests', 'store_hub_payout_change_request_completion_check')],
      ['payout-destination-request-index', 'idx_store_hub_payout_destination_request exists on expected table', indexExists('store_hub_payout_destinations', 'idx_store_hub_payout_destination_request')],
      ['payout-current-destination-index', 'idx_store_hub_one_current_payout_destination exists on expected table', indexExists('store_hub_payout_destinations', 'idx_store_hub_one_current_payout_destination')],
      ['payout-open-change-request-index', 'idx_store_hub_one_open_payout_change_request exists on expected table', indexExists('store_hub_payout_change_requests', 'idx_store_hub_one_open_payout_change_request')],
    ]),
  },
  {
    order: 7, file: '20260929_store_hub_product_catalog_stage4.sql', version: 2026093007,
    checksum: '468310dbbe925fb3957180fa65d72943aec9cf55d17c70117c9079e2ceba3a3b',
    ledger: 'release', handledBy: 'runner', allowReconcile: true,
    title: 'Stage 4 product catalog',
    checks: checks(7, [
      ['catalog-table', 'store_hub_product_catalog exists', tableExists('store_hub_product_catalog')],
      ['catalog-column', 'products.catalog_product_id exists', columnExists('products', 'catalog_product_id')],
      ['catalog-business-sku-index', 'idx_store_hub_product_catalog_business_sku exists on catalog', indexExists('store_hub_product_catalog', 'idx_store_hub_product_catalog_business_sku')],
      ['catalog-business-barcode-index', 'idx_store_hub_product_catalog_business_barcode exists on catalog', indexExists('store_hub_product_catalog', 'idx_store_hub_product_catalog_business_barcode')],
      ['catalog-business-gtin-index', 'idx_store_hub_product_catalog_business_gtin exists on catalog', indexExists('store_hub_product_catalog', 'idx_store_hub_product_catalog_business_gtin')],
      ['product-catalog-link-index', 'idx_products_catalog_product exists on products', indexExists('products', 'idx_products_catalog_product')],
      ['catalog-listing-guard-trigger', 'trg_store_hub_catalog_listing_guard exists on products', `SELECT EXISTS (SELECT 1 FROM pg_trigger trg JOIN pg_class rel ON rel.oid = trg.tgrelid JOIN pg_namespace ns ON ns.oid = rel.relnamespace WHERE ns.nspname = 'public' AND rel.relname = 'products' AND trg.tgname = 'trg_store_hub_catalog_listing_guard' AND NOT trg.tgisinternal) AS ok`],
    ]),
  },
  {
    order: 8, file: '20260925_job212_delivery_foundation.sql', version: 2026092501,
    checksum: 'f132ae2812927d23681ab8b127d0e7f2e78bbe2271c7e2739c0b53c3f034bb64',
    ledger: 'delivery', handledBy: 'delivery-wrappers', allowReconcile: false,
    title: 'Delivery 2.12 foundation (applied/verified by its existing wrapper)',
    checks: [],
  },
  {
    order: 9, file: '20260925_job213_delivery_domain.sql', version: 2026092502,
    checksum: '62ec8f1d7b9e006d0555aac1dea914ce3c41810ced79062a60e1a8e70c564aa2',
    ledger: 'delivery', handledBy: 'delivery-wrappers', allowReconcile: false,
    title: 'Delivery 2.13 domain (applied/verified by its existing wrapper)',
    checks: [],
  },
  {
    order: 10, file: '20260929_delivery_decline_contact_stage5.sql', version: 2026093008,
    checksum: '066a90cc821e4bc0a426730d72577df5bd3b4f68ceb189e3f5bb4876c6d36597',
    ledger: 'release', handledBy: 'runner', allowReconcile: true,
    title: 'Stage 5 decline contact snapshot',
    checks: checks(10, [
      ['decline-contact-column', 'delivery_assignments.decline_contact_phone exists', columnExists('delivery_assignments', 'decline_contact_phone')],
      ['decline-contact-check', 'delivery_assignment_decline_contact_phone_check exists on delivery_assignments', constraintExists('delivery_assignments', 'delivery_assignment_decline_contact_phone_check')],
    ]),
  },
  // ── Job 2.6.2 Gate 1 — Admin Registration Schema Foundation (revision v2, 2026-10-07) ──
  {
    order: 11, file: '20261007_job262_gate1a_admin_enrollments.sql', version: 2026100701,
    checksum: '621cc3b3b9edaaad4ba74b4e170ffc840e5b40fc91225d7a4c87c43c7ed51cd6',
    ledger: 'release', handledBy: 'runner', allowReconcile: false,
    title: 'Job 2.6.2 Gate 1a: admin_enrollments table (canonical registration authorization record)',
    checks: checks(11, [
      ['admin-enrollments-table', 'admin_enrollments exists', tableExists('admin_enrollments')],
      ['one-active-per-employee-index', 'idx_admin_enrollments_one_active_per_employee exists on admin_enrollments', indexExists('admin_enrollments', 'idx_admin_enrollments_one_active_per_employee')],
      ['lifecycle-index', 'idx_admin_enrollments_lifecycle exists on admin_enrollments', indexExists('admin_enrollments', 'idx_admin_enrollments_lifecycle')],
      ['created-by-index', 'idx_admin_enrollments_created_by exists on admin_enrollments', indexExists('admin_enrollments', 'idx_admin_enrollments_created_by')],
      ['employee-id-index', 'idx_admin_enrollments_employee_id exists on admin_enrollments', indexExists('admin_enrollments', 'idx_admin_enrollments_employee_id')],
    ]),
  },
  {
    order: 12, file: '20261007_job262_gate1b_enrollment_id_fk.sql', version: 2026100702,
    checksum: 'aba5f4c080b3ed84dc05383d6c0b892efdf2aacf3fd9aa125996ee71974eab13',
    ledger: 'release', handledBy: 'runner', allowReconcile: false,
    title: 'Job 2.6.2 Gate 1b: admin_assignments.enrollment_id FK column',
    checks: checks(12, [
      ['enrollment-id-column', 'admin_assignments.enrollment_id exists', columnExists('admin_assignments', 'enrollment_id')],
      ['enrollment-id-index', 'idx_admin_assignments_enrollment_id exists on admin_assignments', indexExists('admin_assignments', 'idx_admin_assignments_enrollment_id')],
    ]),
  },
  {
    order: 13, file: '20261007_job262_gate1e_post_backfill_constraints.sql', version: 2026100703,
    checksum: '0248a64a767ad62205088b9417df682d05ec5a3fdac8eb43a2e0fcc801ba6fee',
    ledger: 'release', handledBy: 'runner', allowReconcile: false,
    title: 'Job 2.6.2 Gate 1e: admin_employee_id partial unique index + email NOT NULL relaxation',
    checks: checks(13, [
      ['admin-employee-id-unique-index', 'idx_users_admin_employee_id_unique exists on users', indexExists('users', 'idx_users_admin_employee_id_unique')],
      ['email-nullable', 'users.email is nullable', `SELECT (is_nullable = 'YES') AS ok FROM information_schema.columns WHERE table_schema='public' AND table_name='users' AND column_name='email'`],
      ['email-lower-partial-unique-index', 'idx_users_email_lower_unique is a partial unique index on users', indexExists('users', 'idx_users_email_lower_unique')],
      ['email-partial-unique-index', 'idx_users_email_unique exists on users', indexExists('users', 'idx_users_email_unique')],
    ]),
  },
];

const EXTRA_CHECKS = [
  {
    id: 'runtime-gates-closed',
    description: 'Exactly the five Delivery runtime gates exist and all are CLOSED',
    sql: `SELECT ((SELECT count(*) FROM delivery_runtime_gates) = 5 AND NOT EXISTS (SELECT 1 FROM delivery_runtime_gates WHERE state <> 'CLOSED')) AS ok`,
  },
];

const MUTATIONS = [
  {
    id: 'users-seller-type',
    description: 'ensureUserProfileColumns seller_type backfill (apply mode only)',
    sql: `SELECT count(*)::bigint AS candidates FROM users WHERE role = 'seller' AND seller_type IS NULL`,
  },
  {
    id: 'users-preferred-currency',
    description: 'ensureUserProfileColumns preferred_currency backfill (apply mode only)',
    sql: `SELECT count(*)::bigint AS candidates FROM users WHERE role = 'seller' AND (preferred_currency IS NULL OR UPPER(TRIM(preferred_currency)) <> 'PHP')`,
  },
  {
    id: 'users-admin-role',
    description: 'ensureUserProfileColumns admin_role normalization (apply mode only)',
    sql: `SELECT count(*)::bigint AS candidates FROM users WHERE role = 'admin' AND (admin_role IS DISTINCT FROM 'ADMIN' OR admin_department IS NOT NULL)`,
  },
  {
    id: 'products-currency-price',
    description: 'ensureProductColumns currency/price backfill (apply mode only)',
    sql: `SELECT count(*)::bigint AS candidates FROM products WHERE seller_currency IS DISTINCT FROM 'PHP' OR seller_price IS DISTINCT FROM COALESCE(seller_price, price) OR seller_original_price IS DISTINCT FROM COALESCE(seller_original_price, original_price)`,
  },
  {
    id: 'memberships-legacy-label',
    description: 'Pre-existing membership rows must remain authority_model LEGACY (manifest artifact #1)',
    sql: `SELECT count(*)::bigint AS candidates FROM business_memberships WHERE authority_model IS DISTINCT FROM 'LEGACY'`,
  },
];

module.exports = { RELEASE_ID, ARTIFACTS, EXTRA_CHECKS, MUTATIONS };
