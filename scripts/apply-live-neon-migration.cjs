'use strict';

const fs = require('node:fs');
const path = require('node:path');
require('dotenv').config();
const { Pool } = require('pg');

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
    console.error('ERROR: DATABASE_URL not set');
    process.exit(1);
}

const pool = new Pool({
    connectionString: databaseUrl,
    ssl: { rejectUnauthorized: false },
    max: 2,
    connectionTimeoutMillis: 20000,
});

async function runLiveMigration() {
    console.log('=== TrustNest Job 1.2: Controlled Live Neon Migration ===');
    const parsed = new URL(databaseUrl);
    console.log('Target Database Host:', parsed.hostname);
    console.log('Target Database Name:', parsed.pathname.replace(/^\//, ''));

    // Verify host is live Neon
    if (!parsed.hostname.includes('neon.tech')) {
        throw new Error(`Safety stop: Expected Neon database host, but got: ${parsed.hostname}`);
    }

    const migrationPath = path.resolve(__dirname, 'migrations/20260907_model_a_unified_admin.sql');
    const migrationSql = fs.readFileSync(migrationPath, 'utf8');
    console.log(`Loaded migration SQL from: ${migrationPath} (${migrationSql.length} bytes)`);

    const client = await pool.connect();
    try {
        console.log('\nStarting transactional migration execution...');
        await client.query('BEGIN');

        // Execute migration SQL statements
        await client.query(migrationSql);
        console.log('Migration DDL and UPDATE statements executed.');

        // Validate within transaction before final COMMIT
        console.log('\nValidating post-migration state within transaction...');

        // 1. Check admin counts and values
        const adminCheck = await client.query(`
            SELECT id, email, role, admin_role, admin_department 
            FROM users 
            WHERE role = 'admin' 
            ORDER BY id;
        `);
        console.log(`Total live admins: ${adminCheck.rows.length}`);
        if (adminCheck.rows.length !== 8) {
            throw new Error(`Admin count mismatch: expected 8, found ${adminCheck.rows.length}`);
        }
        for (const admin of adminCheck.rows) {
            if (admin.role !== 'admin' || admin.admin_role !== 'ADMIN' || admin.admin_department !== null) {
                throw new Error(`Admin ${admin.email} failed normalization: role=${admin.role}, admin_role=${admin.admin_role}, admin_department=${admin.admin_department}`);
            }
        }
        console.log('PASS: All 8 live admins normalized to users.role=\'admin\', admin_role=\'ADMIN\', admin_department=NULL');

        // 2. Check buyers and sellers untouched
        const buyerCount = await client.query(`SELECT COUNT(*)::int as count FROM users WHERE role = 'buyer'`);
        const sellerCount = await client.query(`SELECT COUNT(*)::int as count FROM users WHERE role = 'seller'`);
        if (buyerCount.rows[0].count !== 5) throw new Error(`Buyer count altered: expected 5, got ${buyerCount.rows[0].count}`);
        if (sellerCount.rows[0].count !== 6) throw new Error(`Seller count altered: expected 6, got ${sellerCount.rows[0].count}`);
        console.log('PASS: Buyer count (5) and Seller count (6) remain completely untouched.');

        // 3. Check admin_codes
        const codesCheck = await client.query(`
            SELECT COUNT(*)::int as total,
                   COUNT(CASE WHEN admin_role = 'ADMIN' AND code_department IS NULL THEN 1 END)::int as normalized
            FROM admin_codes;
        `);
        if (codesCheck.rows[0].total !== 16 || codesCheck.rows[0].normalized !== 16) {
            throw new Error(`admin_codes normalization mismatch: total=${codesCheck.rows[0].total}, normalized=${codesCheck.rows[0].normalized}`);
        }
        console.log('PASS: All 16 admin_codes normalized to admin_role=\'ADMIN\' and code_department=NULL.');

        // 4. Check admin_seller_actions audit log
        const auditCount = await client.query(`SELECT COUNT(*)::int as count FROM admin_seller_actions`);
        if (auditCount.rows[0].count !== 1) {
            throw new Error(`Audit log altered: expected 1, found ${auditCount.rows[0].count}`);
        }
        console.log('PASS: Audit records intact (count = 1).');

        // 5. Test constraint enforcement inside transaction: reject obsolete role
        let constraintFailedAsExpected = false;
        try {
            await client.query(`
                INSERT INTO users (id, name, email, password_hash, role, admin_role)
                VALUES (gen_random_uuid(), 'Test Bad Admin', 'bad_legacy_test@trustnest.invalid', 'hash', 'admin', 'ACCESS_CONTROL_ADMIN');
            `);
        } catch (err) {
            constraintFailedAsExpected = true;
            console.log('PASS: Model A check constraint successfully rejected obsolete legacy role ACCESS_CONTROL_ADMIN.');
        }
        if (!constraintFailedAsExpected) {
            throw new Error('Check constraint failed to reject obsolete role ACCESS_CONTROL_ADMIN!');
        }

        // Commit transaction
        await client.query('COMMIT');
        console.log('\nTRANSACTION COMMITTED SUCCESSFULLY TO LIVE NEON DATABASE!');

    } catch (err) {
        console.error('Migration failed, rolling back transaction...', err);
        try {
            await client.query('ROLLBACK');
            console.log('Rollback successful.');
        } catch (rbErr) {
            console.error('Rollback error:', rbErr);
        }
        throw err;
    } finally {
        client.release();
        await pool.end();
    }
}

runLiveMigration().catch(err => {
    console.error('CRITICAL: Live migration failed:', err.message);
    process.exit(1);
});
