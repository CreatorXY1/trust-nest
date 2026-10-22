'use strict';

/**
 * Store Hub manager-controlled business payout request release candidate.
 * Hosted writes remain gated by the release runner's backup/restore evidence.
 */
const base = require('./release-manifest.cjs');
const tableExists = (name) => `SELECT EXISTS (SELECT 1 FROM pg_class rel JOIN pg_namespace ns ON ns.oid = rel.relnamespace WHERE ns.nspname = 'public' AND rel.relname = '${name}' AND rel.relkind IN ('r', 'p')) AS ok`;
const columnExists = (table, column) => `SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = '${table}' AND column_name = '${column}') AS ok`;
const indexExists = (table, name) => `SELECT EXISTS (SELECT 1 FROM pg_index idx JOIN pg_class rel ON rel.oid = idx.indrelid JOIN pg_class ind ON ind.oid = idx.indexrelid JOIN pg_namespace ns ON ns.oid = rel.relnamespace WHERE ns.nspname = 'public' AND rel.relname = '${table}' AND ind.relname = '${name}' AND idx.indisvalid AND idx.indisready) AS ok`;
const constraintContains = (table, name, snippets) => `SELECT EXISTS (SELECT 1 FROM pg_constraint con JOIN pg_class rel ON rel.oid = con.conrelid JOIN pg_namespace ns ON ns.oid = rel.relnamespace WHERE ns.nspname = 'public' AND rel.relname = '${table}' AND con.conname = '${name}' AND lower(pg_get_constraintdef(con.oid, true)) LIKE ALL(ARRAY[${snippets.map((item) => `'%${item.toLowerCase()}%'`).join(', ')}]::text[])) AS ok`;
const triggerExists = (table, name) => `SELECT EXISTS (SELECT 1 FROM pg_trigger trg JOIN pg_class rel ON rel.oid = trg.tgrelid JOIN pg_namespace ns ON ns.oid = rel.relnamespace WHERE ns.nspname = 'public' AND rel.relname = '${table}' AND trg.tgname = '${name}' AND NOT trg.tgisinternal) AS ok`;

const newArtifact = {
  order: 14,
  file: '20261022_store_hub_manager_payout_requests.sql',
  version: 2026102201,
  checksum: '01c39b23557b3c02cad5f1be7d62b299836cb9861f9d4471f055030f8cc3e26d',
  ledger: 'release',
  handledBy: 'runner',
  allowReconcile: false,
  title: 'Manager-controlled Store Hub business payout requests and Finance execution records',
  checks: [
    { id: '14:payout-requests-table', description: 'store_hub_payout_requests exists', sql: tableExists('store_hub_payout_requests') },
    { id: '14:execution-note-column', description: 'store_hub_payout_requests.execution_note exists', sql: columnExists('store_hub_payout_requests', 'execution_note') },
    { id: '14:active-request-index', description: 'active business payout request uniqueness index exists', sql: indexExists('store_hub_payout_requests', 'idx_store_hub_one_active_business_payout_request') },
    { id: '14:business-status-index', description: 'business payout request status index exists', sql: indexExists('store_hub_payout_requests', 'idx_store_hub_payout_requests_business_status') },
    { id: '14:destination-index', description: 'payout request destination index exists', sql: indexExists('store_hub_payout_requests', 'idx_store_hub_payout_requests_destination') },
    { id: '14:request-event-constraint', description: 'payout request event types are accepted', sql: constraintContains('store_hub_payout_events', 'store_hub_payout_events_event_type_check', ['payout_request_submitted', 'payout_request_reviewed', 'payout_request_paid']) },
    { id: '14:updated-trigger', description: 'payout request updated_at trigger exists', sql: triggerExists('store_hub_payout_requests', 'trg_store_hub_payout_requests_updated_at') },
  ],
};

module.exports = {
  RELEASE_ID: 'trustnest-store-hub-manager-payout-candidate-20261022',
  ARTIFACTS: [...base.ARTIFACTS, newArtifact],
  EXTRA_CHECKS: base.EXTRA_CHECKS,
  MUTATIONS: base.MUTATIONS,
};

