'use strict';

/**
 * Gate 1c — Pre-Backfill Inventory Audit (§F.4)
 * Job 2.6.2 — Admin Registration Implementation Plan Corrected(5)
 *
 * READ-ONLY audit of production state.  Abort conditions per §F.4:
 *   - Malformed admin_employee_id values (non-null, not matching ^[0-9]{6}$)
 *   - Duplicate admin_employee_id values among admins
 * NULL employee_id does NOT abort; it is a Gate 1d action item.
 */

require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

async function gate1cAudit() {
  const client = await pool.connect();
  try {
    console.log('=== Gate 1c — Pre-Backfill Inventory Audit (§F.4) ===');
    console.log('Timestamp:', new Date().toISOString());
    console.log('');

    // ── F.4 Item 1: Admin user counts ────────────────────────────────────────
    const admins = await client.query(`
      SELECT
        COUNT(*)::int                                                          AS total_admins,
        COUNT(*) FILTER (WHERE admin_employee_id IS NOT NULL)::int            AS with_employee_id,
        COUNT(*) FILTER (WHERE admin_employee_id IS NULL)::int                AS without_employee_id,
        COUNT(*) FILTER (
          WHERE admin_employee_id IS NOT NULL
            AND admin_employee_id ~ '^[0-9]{6}$'
        )::int                                                                AS valid_6digit,
        COUNT(*) FILTER (
          WHERE admin_employee_id IS NOT NULL
            AND admin_employee_id !~ '^[0-9]{6}$'
        )::int                                                                AS malformed_employee_id
      FROM users WHERE role = 'admin'
    `);
    const a = admins.rows[0];
    console.log('F.4 Item 1 — Admin user inventory:');
    console.log('  Total admins:        ', a.total_admins);
    console.log('  With employee_id:    ', a.with_employee_id);
    console.log('  Without employee_id: ', a.without_employee_id,
      a.without_employee_id > 0 ? '<- backfill needed (Gate 1d)' : '');
    console.log('  Valid 6-digit IDs:   ', a.valid_6digit);
    console.log('  Malformed IDs:       ', a.malformed_employee_id,
      a.malformed_employee_id > 0 ? '<- ABORT GATE 1c' : '');
    console.log('');

    // ── F.4 Item 2: Duplicate employee IDs ───────────────────────────────────
    const dups = await client.query(`
      SELECT admin_employee_id, COUNT(*)::int AS cnt
      FROM users
      WHERE role = 'admin' AND admin_employee_id IS NOT NULL
      GROUP BY admin_employee_id
      HAVING COUNT(*) > 1
    `);
    console.log('F.4 Item 2 — Duplicate admin_employee_id values:');
    if (dups.rows.length === 0) {
      console.log('  None (OK)');
    } else {
      console.log('  ABORT GATE 1c — duplicates found:');
      dups.rows.forEach(r => console.log('   ', r.admin_employee_id, ':', r.cnt, 'rows'));
    }
    console.log('');

    // ── F.4 Item 4: Admins with NULL email (should be 0 before Gate 1e) ──────
    const nullEmail = await client.query(`
      SELECT COUNT(*)::int AS cnt FROM users WHERE role = 'admin' AND email IS NULL
    `);
    console.log('F.4 Item 4 — Admins with NULL email (expect 0 before Gate 1e):');
    console.log('  Count:', nullEmail.rows[0].cnt,
      nullEmail.rows[0].cnt === 0 ? '(OK)' : '<- UNEXPECTED');
    console.log('');

    // ── F.4 Item 5: Outstanding legacy credential inventory ───────────────────
    const invites = await client.query(`
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (
          WHERE used_at IS NULL AND revoked_at IS NULL AND expires_at > NOW()
        )::int AS outstanding
      FROM admin_invites
    `);
    const codes = await client.query(`
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (
          WHERE used_at IS NULL AND revoked_at IS NULL AND expires_at > NOW()
        )::int AS outstanding
      FROM admin_codes
    `);
    console.log('F.4 Item 5 — Legacy credential inventory (deprecation window):');
    console.log('  admin_invites: total', invites.rows[0].total,
      '| outstanding (unused+unexpired):', invites.rows[0].outstanding);
    console.log('  admin_codes:   total', codes.rows[0].total,
      '| outstanding (unused+unexpired):', codes.rows[0].outstanding);
    console.log('');

    // ── F.4 Item 6: Assignment status distribution ────────────────────────────
    const assigns = await client.query(`
      SELECT
        COALESCE(SUM(CASE WHEN status = 'ACTIVE'    THEN 1 ELSE 0 END), 0)::int AS active_assignments,
        COALESCE(SUM(CASE WHEN status = 'SUSPENDED' THEN 1 ELSE 0 END), 0)::int AS suspended_assignments,
        COALESCE(SUM(CASE WHEN status = 'REVOKED'   THEN 1 ELSE 0 END), 0)::int AS revoked_assignments
      FROM admin_assignments
    `);
    const noActive = await client.query(`
      SELECT COUNT(*)::int AS cnt
      FROM users u
      WHERE u.role = 'admin'
        AND NOT EXISTS (
          SELECT 1 FROM admin_assignments aa
          WHERE aa.user_id = u.id AND aa.status = 'ACTIVE'
        )
    `);
    const aa = assigns.rows[0];
    console.log('F.4 Item 6 — Assignment status distribution:');
    console.log('  ACTIVE:    ', aa.active_assignments);
    console.log('  SUSPENDED: ', aa.suspended_assignments);
    console.log('  REVOKED:   ', aa.revoked_assignments);
    console.log('  Admins with NO active assignment:', noActive.rows[0].cnt,
      noActive.rows[0].cnt > 0 ? '<- ASSIGNMENT_REQUIRED (no auto-grant per F.6 P4)' : '');
    console.log('');

    // ── F.4 Item 7: CLI-designated rows (all provenance FKs NULL) ─────────────
    const cliRows = await client.query(`
      SELECT COUNT(*)::int AS cnt
      FROM admin_assignments
      WHERE invite_id IS NULL AND code_id IS NULL AND assigned_by IS NULL
    `);
    console.log('F.4 Item 7 — CLI-designated assignment rows (§F.6 P2 provenance backfill):');
    console.log('  Count:', cliRows.rows[0].cnt,
      cliRows.rows[0].cnt > 0 ? '<- provenance backfill needed (Gate 1d §F.6 P2)' : '(none — OK)');
    console.log('');

    // ── Gate 1c abort assessment ──────────────────────────────────────────────
    console.log('=== Gate 1c Abort Assessment ===');
    const malformedAbort = a.malformed_employee_id > 0;
    const dupsAbort = dups.rows.length > 0;
    const abort = malformedAbort || dupsAbort;

    if (abort) {
      console.log('RESULT: ABORT GATE 1c');
      if (malformedAbort) console.log('  Reason: malformed admin_employee_id values exist (non-null, not 6 digits)');
      if (dupsAbort)      console.log('  Reason: duplicate admin_employee_id values exist');
      process.exitCode = 2;
    } else {
      console.log('RESULT: PASS — no abort conditions (malformed=0, duplicates=0)');
      if (a.without_employee_id > 0) {
        console.log('  Gate 1d action: backfill Employee IDs for', a.without_employee_id, 'admin(s)');
      } else {
        console.log('  All', a.total_admins, 'admin(s) already have valid 6-digit Employee IDs');
        console.log('  Gate 1d backfill scope: none (R1 applies to all rows)');
      }
      if (cliRows.rows[0].cnt > 0) {
        console.log('  Gate 1d action: provenance backfill for', cliRows.rows[0].cnt, 'CLI-designated assignment row(s) (§F.6 P2)');
      }
    }
    console.log('');
    console.log('=== End of Gate 1c Audit ===');
  } finally {
    client.release();
    await pool.end();
  }
}

gate1cAudit().catch(e => {
  console.error('AUDIT ERROR:', e.message);
  process.exit(1);
});
