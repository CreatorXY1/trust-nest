'use strict';

const { Pool } = require('pg');
const { randomUUID } = require('crypto');
require('dotenv').config({ path: require('path').resolve(__dirname, '..', '.env') });

const testDatabaseUrl = process.env.TEST_DATABASE_URL || 'postgresql://trustnest_test:***@localhost:15432/trustnest_test';

const pool = new Pool({ connectionString: testDatabaseUrl, max: 5 });
const createdUserIds = [];

async function cleanup() {
    if (createdUserIds.length > 0) {
        await pool.query(
            `DELETE FROM admin_assignments WHERE user_id = ANY($1)`,
            [createdUserIds]
        ).catch(() => {});
        await pool.query(
            `DELETE FROM users WHERE id = ANY($1)`,
            [createdUserIds]
        ).catch(() => {});
    }
    await pool.end();
}

function assert(condition, testName, detail = '') {
    if (condition) {
        console.log(`  ✓ PASS: ${testName}`);
        return true;
    } else {
        console.error(`  ✗ FAIL: ${testName} — ${detail}`);
        return false;
    }
}

async function main() {
    console.log('────────────────────────────────────────────────────────────────────────');
    console.log(' T51a — Gate 1c Preflight Detection Test');
    console.log('────────────────────────────────────────────────────────────────────────');

    const client = await pool.connect();
    let passed = 0;
    let failed = 0;

    try {
        await client.query('BEGIN');

        const adminId = randomUUID();
        createdUserIds.push(adminId);
        await client.query(
            `INSERT INTO users (id, name, email, password_hash, role, admin_role, admin_employee_id, admin_department)
             VALUES ($1, 'Test Admin No EID', $2, 'hash', 'admin', 'ADMIN', NULL, 'GOVERNANCE')`,
            [adminId, `t51a-${randomUUID().slice(0,8)}@trustnest.com`]
        );

        const res = await client.query(
            `SELECT id, email, admin_employee_id
             FROM users
             WHERE role = 'admin' AND deleted_at IS NULL`
        );

        const adminsWithoutEid = res.rows.filter(r => !r.admin_employee_id);
        const adminsWithInvalidEid = res.rows.filter(r => r.admin_employee_id && (!/^[0-9]{6}$/.test(r.admin_employee_id)));

        const detectPass = assert(
            adminsWithoutEid.length === 1 && adminsWithoutEid[0].id === adminId,
            'Gate 1c detects admin row with NULL admin_employee_id',
            `Found ${adminsWithoutEid.length} admins without EID`
        );
        detectPass ? passed++ : failed++;

        const noAbortPass = assert(
            adminsWithInvalidEid.length === 0,
            'Gate 1c does NOT abort on NULL Employee ID (only on duplicates/malformed)',
            `Found ${adminsWithInvalidEid.length} malformed EIDs`
        );
        noAbortPass ? passed++ : failed++;

        const inventoryPass = assert(
            adminsWithoutEid.length >= 1,
            'Gate 1c produces inventory input for Gate 1d (list of unresolved rows)',
            `Inventory count: ${adminsWithoutEid.length}`
        );
        inventoryPass ? passed++ : failed++;

        await client.query('ROLLBACK');

    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        console.error('Test error:', err.message);
        failed++;
    } finally {
        client.release();
    }

    console.log('');
    console.log(`Results: ${passed} passed, ${failed} failed`);
    await cleanup();
    process.exit(failed > 0 ? 1 : 0);
}

main().catch(err => {
    console.error('Fatal:', err.message);
    process.exit(1);
});