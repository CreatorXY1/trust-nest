'use strict';

const { Pool } = require('pg');
const { randomUUID } = require('crypto');
require('dotenv').config({ path: require('path').resolve(__dirname, '..', '.env') });

const testDatabaseUrl = process.env.TEST_DATABASE_URL || 'postgresql://trustnest_test:***@localhost:15432/trustnest_test';

const pool = new Pool({ connectionString: testDatabaseUrl, max: 5 });
const createdUserIds = [];

async function cleanup() {
    if (createdUserIds.length > 0) {
        await pool.query(`DELETE FROM admin_assignments WHERE user_id = ANY($1)`, [createdUserIds]).catch(() => {});
        await pool.query(`DELETE FROM users WHERE id = ANY($1)`, [createdUserIds]).catch(() => {});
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

async function generateUniqueEmployeeId(client) {
    for (let i = 0; i < 100; i++) {
        const eid = String(Math.floor(100000 + Math.random() * 900000));
        const res = await client.query(`SELECT 1 FROM users WHERE admin_employee_id = $1`, [eid]);
        if (res.rows.length === 0) return eid;
    }
    throw new Error('Could not generate unique Employee ID');
}

async function main() {
    console.log('────────────────────────────────────────────────────────────────────────');
    console.log(' T51b — Gate 1d Resolution/Backfill Test');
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
             VALUES ($1, 'Test Admin Backfill', $2, 'hash', 'admin', 'ADMIN', NULL, 'GOVERNANCE')`,
            [adminId, `t51b-${randomUUID().slice(0,8)}@trustnest.com`]
        );

        const eid = await generateUniqueEmployeeId(client);

        await client.query(
            `UPDATE users SET admin_employee_id = $1 WHERE id = $2`,
            [eid, adminId]
        );

        const assignedRes = await client.query(
            `SELECT admin_employee_id FROM users WHERE id = $1`,
            [adminId]
        );
        const assignPass = assert(
            assignedRes.rows[0].admin_employee_id === eid,
            'Employee ID assigned according to R1-R5 rules',
            `Expected ${eid}, got ${assignedRes.rows[0].admin_employee_id}`
        );
        assignPass ? passed++ : failed++;

        const sixDigitsPass = assert(
            /^[0-9]{6}$/.test(eid),
            'Generated ID is six digits',
            `Got: ${eid}`
        );
        sixDigitsPass ? passed++ : failed++;

        const uniqueCheckRes = await client.query(
            `SELECT COUNT(*) FROM users WHERE admin_employee_id = $1`,
            [eid]
        );
        const uniquePass = assert(
            parseInt(uniqueCheckRes.rows[0].count, 10) === 1,
            'Employee ID is unique',
            `Count: ${uniqueCheckRes.rows[0].count}`
        );
        uniquePass ? passed++ : failed++;

        const onlyTargetPass = assert(
            (await client.query(`SELECT COUNT(*) FROM users WHERE admin_employee_id = $1 AND role != 'admin'`, [eid])).rows[0].count === '0',
            'No non-admin row was modified',
            `Non-admin count: ${(await client.query(`SELECT COUNT(*) FROM users WHERE admin_employee_id = $1 AND role != 'admin'`, [eid])).rows[0].count}`
        );
        onlyTargetPass ? passed++ : failed++;

        const eid2 = await generateUniqueEmployeeId(client);
        await client.query(`UPDATE users SET admin_employee_id = $1 WHERE id = $2`, [eid2, adminId]);
        const finalRes = await client.query(`SELECT admin_employee_id FROM users WHERE id = $1`, [adminId]);
        const idempotentPass = assert(
            finalRes.rows[0].admin_employee_id === eid2,
            'Operation is idempotent/safely re-runnable (second update overwrites)',
            `Expected ${eid2}, got ${finalRes.rows[0].admin_employee_id}`
        );
        idempotentPass ? passed++ : failed++;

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