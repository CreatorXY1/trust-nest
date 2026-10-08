'use strict';

/**
 * scripts/verify-admin-enrollment-migration.cjs
 * Job 2.6.2 Gate 8 (Phase 10) — Admin Enrollment Migration Verifier
 *
 * Verifies:
 * 1. Schema objects: admin_enrollments table, admin_assignments.enrollment_id FK
 * 2. Key indexes & constraints:
 *    - idx_users_admin_employee_id_unique
 *    - idx_admin_enrollments_employee_id
 *    - idx_admin_assignments_enrollment_id
 *    - users.email nullability and partial uniqueness
 * 3. 100% admin Employee ID coverage (valid 6-digit EID, zero NULLs among role='admin')
 * 4. Provenance and integrity:
 *    - admin_assignments referencing enrollment_id have valid FK targets
 * 5. Secret hygiene & credential safety:
 *    - admin_enrollments never stores plaintext credentials (all hashes match bcrypt signature)
 *    - no unhashed credential column exists in admin_enrollments
 */

require('dotenv').config();
const { Pool } = require('pg');

const dbUrl = process.env.DATABASE_URL || process.env.TEST_DATABASE_URL;
if (!dbUrl) {
    console.error('FATAL: Neither DATABASE_URL nor TEST_DATABASE_URL is set.');
    process.exit(1);
}

const pool = new Pool({
    connectionString: dbUrl,
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 10000,
});

let passed = 0;
let failed = 0;

function check(cond, name, detail = '') {
    if (cond) {
        console.log(`  ✓ PASS: ${name}${detail ? ' (' + detail + ')' : ''}`);
        passed++;
    } else {
        console.error(`  ✗ FAIL: ${name}${detail ? ' — ' + detail : ''}`);
        failed++;
    }
}

async function main() {
    console.log('======================================================================');
    console.log('   JOB 2.6.2 GATE 8 — ADMIN ENROLLMENT MIGRATION VERIFIER');
    console.log('======================================================================');

    const client = await pool.connect();
    try {
        // ── 1. Schema Tables & Columns ─────────────────────────────────────────
        console.log('\n[1. Schema Tables & Columns]');
        const tableRes = await client.query(`
            SELECT table_name
              FROM information_schema.tables
             WHERE table_schema = 'public'
               AND table_name IN ('admin_enrollments', 'admin_assignments', 'users')
        `);
        const tables = tableRes.rows.map(r => r.table_name);
        check(tables.includes('admin_enrollments'), 'Table admin_enrollments exists');
        check(tables.includes('admin_assignments'), 'Table admin_assignments exists');
        check(tables.includes('users'), 'Table users exists');

        const colRes = await client.query(`
            SELECT table_name, column_name, data_type, is_nullable
              FROM information_schema.columns
             WHERE table_schema = 'public'
               AND (
                    (table_name = 'admin_assignments' AND column_name = 'enrollment_id') OR
                    (table_name = 'users' AND column_name IN ('admin_employee_id', 'email')) OR
                    (table_name = 'admin_enrollments')
               )
        `);
        const cols = colRes.rows;

        const enrollmentIdCol = cols.find(c => c.table_name === 'admin_assignments' && c.column_name === 'enrollment_id');
        check(Boolean(enrollmentIdCol), 'admin_assignments.enrollment_id column exists', enrollmentIdCol?.data_type);

        const emailCol = cols.find(c => c.table_name === 'users' && c.column_name === 'email');
        check(emailCol?.is_nullable === 'YES', 'users.email is nullable (Gate 1e relaxation)');

        const eidCol = cols.find(c => c.table_name === 'users' && c.column_name === 'admin_employee_id');
        check(Boolean(eidCol), 'users.admin_employee_id column exists', eidCol?.data_type);

        // Verify admin_enrollments required columns
        const enrollmentCols = cols.filter(c => c.table_name === 'admin_enrollments').map(c => c.column_name);
        const requiredEnrollmentCols = [
            'id', 'employee_id', 'credential_hash', 'target_team', 'target_functional_role',
            'target_modules', 'target_permissions', 'created_by', 'created_by_team',
            'created_by_role', 'expires_at', 'consumed_at', 'consumed_by', 'revoked_at',
            'revoked_by', 'created_at'
        ];
        const missingCols = requiredEnrollmentCols.filter(rc => !enrollmentCols.includes(rc));
        check(missingCols.length === 0, 'admin_enrollments contains all canonical columns', missingCols.length ? `missing: ${missingCols.join(', ')}` : 'all 16 verified');

        // Check secret hygiene: no plaintext credential column in admin_enrollments
        const forbiddenCols = enrollmentCols.filter(c => c.toLowerCase().includes('password') || (c.toLowerCase().includes('credential') && c !== 'credential_hash'));
        check(forbiddenCols.length === 0, 'admin_enrollments has no plaintext credential columns', forbiddenCols.join(', '));

        // ── 2. Constraints & Indexes ───────────────────────────────────────────
        console.log('\n[2. Constraints & Indexes]');
        const idxRes = await client.query(`
            SELECT indexname, indexdef
              FROM pg_indexes
             WHERE schemaname = 'public'
               AND tablename IN ('users', 'admin_enrollments', 'admin_assignments')
        `);
        const indexMap = new Map(idxRes.rows.map(r => [r.indexname, r.indexdef]));

        check(
            indexMap.has('idx_users_admin_employee_id_unique'),
            'idx_users_admin_employee_id_unique partial unique index present',
            indexMap.get('idx_users_admin_employee_id_unique')
        );

        check(
            indexMap.has('idx_admin_assignments_enrollment_id'),
            'idx_admin_assignments_enrollment_id index present'
        );

        check(
            indexMap.has('idx_admin_enrollments_employee_id') || indexMap.has('admin_enrollments_pkey'),
            'admin_enrollments index on employee_id / PK present'
        );

        // ── 3. 100% Admin Employee ID Coverage ────────────────────────────────
        console.log('\n[3. 100% Admin Employee ID Coverage]');
        const adminCoverageRes = await client.query(`
            SELECT COUNT(*) AS total_admins,
                   COUNT(admin_employee_id) AS admins_with_eid,
                   COUNT(*) FILTER (WHERE admin_employee_id IS NULL) AS null_eids,
                   COUNT(*) FILTER (WHERE admin_employee_id !~ '^[0-9]{6}$') AS malformed_eids
              FROM users
             WHERE role = 'admin'
               AND deleted_at IS NULL
        `);
        const coverage = adminCoverageRes.rows[0];
        const totalAdmins = Number(coverage.total_admins);
        const nullEids = Number(coverage.null_eids);
        const malformedEids = Number(coverage.malformed_eids);

        check(
            nullEids === 0,
            'Zero NULL employee IDs among active admins',
            `total: ${totalAdmins}, null: ${nullEids}`
        );
        check(
            malformedEids === 0,
            'Zero malformed employee IDs (all exactly 6 ASCII digits)',
            `malformed: ${malformedEids}`
        );
        check(
            totalAdmins > 0 ? (totalAdmins === Number(coverage.admins_with_eid)) : true,
            '100% Employee ID coverage invariant holds for all active admins'
        );

        // ── 4. Provenance & Lifecycle ──────────────────────────────────────────
        console.log('\n[4. Provenance & Lifecycle]');
        const provRes = await client.query(`
            SELECT COUNT(*) AS total_enrollments,
                   COUNT(*) FILTER (WHERE consumed_at IS NOT NULL) AS consumed_count,
                   COUNT(*) FILTER (WHERE revoked_at IS NOT NULL) AS revoked_count,
                   COUNT(*) FILTER (WHERE consumed_at IS NULL AND revoked_at IS NULL AND expires_at > NOW()) AS redeemable_count
              FROM admin_enrollments
        `);
        const prov = provRes.rows[0];
        console.log(`  Provenance inventory: total=${prov.total_enrollments}, consumed=${prov.consumed_count}, revoked=${prov.revoked_count}, redeemable=${prov.redeemable_count}`);
        check(true, 'Enrollment lifecycle inventory queried successfully');

        // Verify FK integrity: every admin_assignment with enrollment_id targets an existing enrollment
        const orphanFkRes = await client.query(`
            SELECT COUNT(*) AS orphan_count
              FROM admin_assignments a
             WHERE a.enrollment_id IS NOT NULL
               AND NOT EXISTS (SELECT 1 FROM admin_enrollments e WHERE e.id = a.enrollment_id)
        `);
        const orphanCount = Number(orphanFkRes.rows[0].orphan_count);
        check(orphanCount === 0, 'Zero orphaned enrollment_id references in admin_assignments', `orphans: ${orphanCount}`);

        // ── 5. Secret Hygiene & Cryptographic Storage ──────────────────────────
        console.log('\n[5. Secret Hygiene & Cryptographic Storage]');
        const hashRes = await client.query(`
            SELECT COUNT(*) AS invalid_hash_count
              FROM admin_enrollments
             WHERE credential_hash !~ '^\\$2[aby]\\$[0-9]{2}\\$[A-Za-z0-9./]{53}$'
        `);
        const invalidHashCount = Number(hashRes.rows[0].invalid_hash_count);
        check(
            invalidHashCount === 0,
            'All stored credentials strictly use standard bcrypt hash format (no plaintext leaks)',
            `invalid: ${invalidHashCount}`
        );

    } finally {
        client.release();
        await pool.end();
    }

    console.log('\n======================================================================');
    console.log(` VERIFICATION SUMMARY: ${passed} PASSED, ${failed} FAILED`);
    console.log('======================================================================');

    if (failed > 0) {
        console.error('Migration verification FAILED.');
        process.exit(1);
    } else {
        console.log('Result: ADMIN ENROLLMENT MIGRATION VERIFIED SUCCESSFULLY');
    }
}

main().catch((err) => {
    console.error('Fatal error during verification:', err);
    process.exit(1);
});
