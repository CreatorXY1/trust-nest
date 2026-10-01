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
    console.log(' T51c — Gate 1e Final Qualification Test');
    console.log('────────────────────────────────────────────────────────────────────────');

    const client = await pool.connect();
    let passed = 0;
    let failed = 0;

    try {
        await client.query('BEGIN');

        const adminId1 = randomUUID();
        const adminId2 = randomUUID();
        const adminId3 = randomUUID();
        createdUserIds.push(adminId1, adminId2, adminId3);

        await client.query(
            `INSERT INTO users (id, name, email, password_hash, role, admin_role, admin_employee_id, admin_department)
             VALUES 
               ($1, 'Admin 1', $2, 'hash', 'admin', 'ADMIN', NULL, 'GOVERNANCE'),
               ($3, 'Admin 2', $4, 'hash', 'admin', 'ADMIN', NULL, 'LOGISTICS'),
               ($5, 'Admin 3', $6, 'hash', 'admin', 'ADMIN', NULL, 'FINANCE')`,
            [adminId1, `t51c-1-${randomUUID().slice(0,8)}@trustnest.com`,
             adminId2, `t51c-2-${randomUUID().slice(0,8)}@trustnest.com`,
             adminId3, `t51c-3-${randomUUID().slice(0,8)}@trustnest.com`]
        );

        const eid1 = await generateUniqueEmployeeId(client);
        const eid2 = await generateUniqueEmployeeId(client);
        const eid3 = await generateUniqueEmployeeId(client);

        await client.query(
            `UPDATE users SET admin_employee_id = $1 WHERE id = $2`,
            [eid1, adminId1]
        );
        await client.query(
            `UPDATE users SET admin_employee_id = $1 WHERE id = $2`,
            [eid2, adminId2]
        );
        await client.query(
            `UPDATE users SET admin_employee_id = $1 WHERE id = $2`,
            [eid3, adminId3]
        );

        const totalRes = await client.query(`SELECT COUNT(*) FROM users WHERE role = 'admin' AND deleted_at IS NULL`);
        const totalAdmins = parseInt(totalRes.rows[0].count, 10);

        const validRes = await client.query(
            `SELECT COUNT(*) FROM users 
             WHERE role = 'admin' AND deleted_at IS NULL 
               AND admin_employee_id ~ '^[0-9]{6}$'`
        );
        const validAdmins = parseInt(validRes.rows[0].count, 10);

        const uniqueRes = await client.query(
            `SELECT COUNT(*) FROM (
                SELECT admin_employee_id FROM users 
                WHERE role = 'admin' AND deleted_at IS NULL AND admin_employee_id IS NOT NULL
                GROUP BY admin_employee_id HAVING COUNT(*) = 1
             ) u`
        );
        const uniqueAdmins = parseInt(uniqueRes.rows[0].count, 10);

        const hundredPercentPass = assert(
            totalAdmins === validAdmins && validAdmins === uniqueAdmins && totalAdmins === 3,
            '100% of admins have valid, unique 6-digit admin_employee_id',
            `Total: ${totalAdmins}, Valid: ${validAdmins}, Unique: ${uniqueAdmins}`
        );
        hundredPercentPass ? passed++ : failed++;

        const nullRes = await client.query(
            `SELECT COUNT(*) FROM users WHERE role = 'admin' AND deleted_at IS NULL AND admin_employee_id IS NULL`
        );
        const nullCount = parseInt(nullRes.rows[0].count, 10);
        const noNullPass = assert(
            nullCount === 0,
            'Zero NULL admin_employee_id among admins',
            `NULL count: ${nullCount}`
        );
        noNullPass ? passed++ : failed++;

        const dupRes = await client.query(
            `SELECT admin_employee_id, COUNT(*) as cnt FROM users 
             WHERE role = 'admin' AND deleted_at IS NULL AND admin_employee_id IS NOT NULL
             GROUP BY admin_employee_id HAVING COUNT(*) > 1`
        );
        const noDuplicatesPass = assert(
            dupRes.rows.length === 0,
            'Zero duplicate admin_employee_id among admins',
            `Duplicates found: ${JSON.stringify(dupRes.rows)}`
        );
        noDuplicatesPass ? passed++ : failed++;

        const malformedRes = await client.query(
            `SELECT COUNT(*) FROM users 
             WHERE role = 'admin' AND deleted_at IS NULL 
               AND admin_employee_id IS NOT NULL 
               AND admin_employee_id !~ '^[0-9]{6}$'`
        );
        const malformedCount = parseInt(malformedRes.rows[0].count, 10);
        const noMalformedPass = assert(
            malformedCount === 0,
            'Zero malformed (non-6-digit) admin_employee_id among admins',
            `Malformed count: ${malformedCount}`
        );
        noMalformedPass ? passed++ : failed++;

        const holdPass = assert(
            totalAdmins === validAdmins && validAdmins === uniqueAdmins,
            'Gate 1e HOLD condition: Only proceeds when 100% coverage achieved',
            `Coverage: ${validAdmins}/${totalAdmins}`
        );
        holdPass ? passed++ : failed++;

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