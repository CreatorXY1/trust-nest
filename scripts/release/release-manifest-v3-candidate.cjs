'use strict';

/**
 * UNAPPROVED candidate for the next Store Hub S6-03 release manifest.
 *
 * This file is deliberately separate from release-manifest.cjs (the active,
 * frozen v2 manifest). Do not select it for hosted apply/reconcile or deploy it
 * as the active startup manifest until the S6-02 evidence, named approvals,
 * release window, and reviewed hosted-write authorization are recorded.
 */

const base = require('./release-manifest.cjs');

const tableExists = (name) => `SELECT EXISTS (SELECT 1 FROM pg_class rel JOIN pg_namespace ns ON ns.oid = rel.relnamespace WHERE ns.nspname = 'public' AND rel.relname = '${name}' AND rel.relkind IN ('r', 'p')) AS ok`;
const columnExists = (table, column) => `SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = '${table}' AND column_name = '${column}') AS ok`;
const constraintExists = (table, name) => `SELECT EXISTS (SELECT 1 FROM pg_constraint con JOIN pg_class rel ON rel.oid = con.conrelid JOIN pg_namespace ns ON ns.oid = rel.relnamespace WHERE ns.nspname = 'public' AND rel.relname = '${table}' AND con.conname = '${name}') AS ok`;
const indexExists = (table, name) => `SELECT EXISTS (SELECT 1 FROM pg_index idx JOIN pg_class rel ON rel.oid = idx.indrelid JOIN pg_class ind ON ind.oid = idx.indexrelid JOIN pg_namespace ns ON ns.oid = rel.relnamespace WHERE ns.nspname = 'public' AND rel.relname = '${table}' AND ind.relname = '${name}' AND idx.indisvalid AND idx.indisready) AS ok`;
const checks = (order, definitions) => definitions.map(([id, description, sql]) => ({ id: `${order}:${id}`, description, sql }));
const nullableUuidColumn = (table, column) => `SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = '${table}' AND column_name = '${column}' AND udt_name = 'uuid' AND is_nullable = 'YES') AS ok`;

const ARTIFACTS = [
  ...base.ARTIFACTS,
  {
    order: 14,
    file: '20261011_store_hub_owner_manager_intake.sql',
    version: 2026101301,
    checksum: 'f05692b1675b1bbd9bf64aa5a60136cb6cd277a2fad96d8f22c0c2e3f2a4c4f1',
    ledger: 'release', handledBy: 'runner', allowReconcile: false,
    title: 'Owner-submitted business registration and designated Manager intake contract',
    checks: checks(14, [
      ['registrant-nullable-uuid', 'registration registrant_id is nullable UUID', nullableUuidColumn('store_hub_business_registrations', 'registrant_id')],
      ['designated-manager-name', 'designated_manager_name exists', columnExists('store_hub_business_registrations', 'designated_manager_name')],
      ['designated-manager-email', 'designated_manager_email exists', columnExists('store_hub_business_registrations', 'designated_manager_email')],
      ['designated-manager-phone', 'designated_manager_phone exists', columnExists('store_hub_business_registrations', 'designated_manager_phone')],
      ['registration-idempotency-index', 'idx_store_hub_registration_idempotency_key exists and is valid', indexExists('store_hub_business_registrations', 'idx_store_hub_registration_idempotency_key')],
      ['setup-employee-name', 'setup invitation employee_name exists', columnExists('store_hub_setup_invitations', 'employee_name')],
      ['setup-account-type-check', 'setup invitation account_type check exists', constraintExists('store_hub_setup_invitations', 'store_hub_setup_invitations_account_type_check')],
    ]),
  },
  {
    order: 15,
    file: '20261012_sensitive_documents_and_recovery_audit.sql',
    version: 2026101302,
    checksum: 'bf9076ee2dd05ca7aa18c9ebd099e34eecb5e100aa83787787bd165f2fe5068d',
    ledger: 'release', handledBy: 'runner', allowReconcile: false,
    title: 'Sensitive-document review/removal lifecycle and manager recovery audit fields',
    checks: checks(15, [
      ['document-reviewed-by', 'document reviewed_by exists', columnExists('store_hub_business_verification_documents', 'reviewed_by')],
      ['document-reviewed-at', 'document reviewed_at exists', columnExists('store_hub_business_verification_documents', 'reviewed_at')],
      ['document-deleted-at', 'document deleted_at exists', columnExists('store_hub_business_verification_documents', 'deleted_at')],
      ['document-deleted-by', 'document deleted_by exists', columnExists('store_hub_business_verification_documents', 'deleted_by')],
      ['document-deletion-reason', 'document deletion_reason exists', columnExists('store_hub_business_verification_documents', 'deletion_reason')],
      ['document-superseded-by', 'document superseded_by exists', columnExists('store_hub_business_verification_documents', 'superseded_by')],
      ['document-status-check', 'document lifecycle status check exists', constraintExists('store_hub_business_verification_documents', 'store_hub_business_verification_documents_status_check')],
      ['document-active-index', 'idx_store_hub_verification_documents_active exists and is valid', indexExists('store_hub_business_verification_documents', 'idx_store_hub_verification_documents_active')],
      ['recovery-previous-manager', 'recovery previous_manager_user_id exists', columnExists('store_hub_manager_recovery_cases', 'previous_manager_user_id')],
    ]),
  },
  {
    order: 16,
    file: '20261012_store_hub_document_permanent_purge.sql',
    version: 2026101303,
    checksum: '2400685c966d13401bc206aca9deedd64dd2075f334487baa5c11790c4be570b',
    ledger: 'release', handledBy: 'runner', allowReconcile: false,
    title: 'Sensitive-document permanent-purge state and audit fields',
    checks: checks(16, [
      ['purge-status', 'document purge_status exists', columnExists('store_hub_business_verification_documents', 'purge_status')],
      ['purge-requested-at', 'document purge_requested_at exists', columnExists('store_hub_business_verification_documents', 'purge_requested_at')],
      ['purge-requested-by', 'document purge_requested_by exists', columnExists('store_hub_business_verification_documents', 'purge_requested_by')],
      ['purge-reason', 'document purge_reason exists', columnExists('store_hub_business_verification_documents', 'purge_reason')],
      ['purged-at', 'document purged_at exists', columnExists('store_hub_business_verification_documents', 'purged_at')],
      ['purged-by', 'document purged_by exists', columnExists('store_hub_business_verification_documents', 'purged_by')],
      ['purge-error-code', 'document purge_error_code exists', columnExists('store_hub_business_verification_documents', 'purge_error_code')],
      ['purge-status-check', 'document purge status check exists', constraintExists('store_hub_business_verification_documents', 'store_hub_business_verification_documents_purge_status_check')],
      ['purge-state-check', 'document purge state consistency check exists', constraintExists('store_hub_business_verification_documents', 'store_hub_business_verification_documents_purge_state_check')],
    ]),
  },
];

module.exports = {
  RELEASE_ID: 'store-hub-stage6-s603-v3-candidate-20261013',
  ARTIFACTS,
  EXTRA_CHECKS: base.EXTRA_CHECKS,
  MUTATIONS: base.MUTATIONS,
};
