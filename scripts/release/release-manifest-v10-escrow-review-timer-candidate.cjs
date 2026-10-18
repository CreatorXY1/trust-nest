'use strict';

/**
 * UNAPPROVED, narrowly scoped escrow review timer schema candidate.
 * Appends only the timer persistence migration to the active base manifest.
 * It does not authorize a hosted write.
 */

const tableExists = `SELECT EXISTS (
  SELECT 1 FROM pg_class rel
  JOIN pg_namespace ns ON ns.oid = rel.relnamespace
  WHERE ns.nspname = 'public' AND rel.relname = 'escrow_review_timers'
    AND rel.relkind IN ('r', 'p')
) AS ok`;
const base = require('./release-manifest.cjs');
const { TIMER_CANDIDATE_EXTRA_CHECKS } = require('./escrowTimerCandidatePolicy.cjs');
const order = base.ARTIFACTS.length + 1;
const columnExists = (column) => `SELECT EXISTS (
  SELECT 1 FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'escrow_review_timers'
    AND column_name = '${column}'
) AS ok`;
const constraintExists = (name, type) => `SELECT EXISTS (
  SELECT 1 FROM pg_constraint con
  JOIN pg_class rel ON rel.oid = con.conrelid
  JOIN pg_namespace ns ON ns.oid = rel.relnamespace
  WHERE ns.nspname = 'public' AND rel.relname = 'escrow_review_timers'
    AND con.conname = '${name}' AND con.contype = '${type}' AND con.convalidated
) AS ok`;
const indexExists = `SELECT EXISTS (
  SELECT 1 FROM pg_index idx
  JOIN pg_class ind ON ind.oid = idx.indexrelid
  JOIN pg_namespace ns ON ns.oid = ind.relnamespace
  WHERE ns.nspname = 'public' AND ind.relname = 'idx_escrow_review_timers_running'
    AND idx.indisvalid AND idx.indisready
) AS ok`;

module.exports = {
  RELEASE_ID: 'trustnest-escrow-review-timer-candidate-20261018',
  ARTIFACTS: [...base.ARTIFACTS, {
      order,
      file: '20261018_escrow_review_timer_pause_resume.sql',
      version: 2026101803,
      checksum: '8906f4474a74c8cc2e7b605596ea84af3da135bf708bc930183edfea59b7ffec',
      ledger: 'release',
      handledBy: 'runner',
      allowReconcile: false,
      title: 'Persist pause and resume state for order escrow review timers',
      checks: [
        { id: `${order}:timer-table`, description: 'escrow review timers table exists', sql: tableExists },
        ...['order_id', 'remaining_seconds', 'running_since', 'paused_at', 'completed_at', 'updated_at'].map((column) => ({
          id: `${order}:timer-${column}`,
          description: `escrow review timer ${column} exists`,
          sql: columnExists(column),
        })),
        { id: `${order}:timer-state-check`, description: 'escrow timer state constraint is validated', sql: constraintExists('escrow_review_timer_one_state', 'c') },
        { id: `${order}:timer-order-reference`, description: 'escrow timer order reference is validated', sql: constraintExists('escrow_review_timers_order_id_fkey', 'f') },
        { id: `${order}:timer-running-index`, description: 'escrow timer running index is valid', sql: indexExists },
      ],
  }],
  EXTRA_CHECKS: TIMER_CANDIDATE_EXTRA_CHECKS,
  MUTATIONS: base.MUTATIONS,
};
