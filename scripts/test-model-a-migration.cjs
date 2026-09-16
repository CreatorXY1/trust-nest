'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { Pool } = require('pg');

const testDbUrl = String(process.env.TEST_DATABASE_URL ?? 'postgresql://trustnest_test:trustnest_test@localhost:15432/trustnest_test').trim();
if (!/trustnest[_-]test$/i.test(testDbUrl) || !testDbUrl.includes('localhost') && !testDbUrl.includes('127.0.0.1')) {
    throw new Error('Refusing to run: must target local disposable trustnest_test database.');
}

const pool = new Pool({ connectionString: testDbUrl, max: 2 });

const LEGACY_ROLES = [
    'ACCESS_CONTROL_ADMIN',
    'PAYMENT_SETTLEMENT_OFFICER',
    'ESCROW_RELEASE_OFFICER',
    'DISPUTE_RESOLUTION_SPECIALIST',
    'TRUST_AND_SAFETY_ANALYST',
    'SELLER_VERIFICATION_SPECIALIST',
    'CUSTOMER_SUPPORT_SPECIALIST',
    'COMPLIANCE_AUDITOR',
    'AUDIT_VIEWER'
];

const LEGACY_DEPARTMENTS = [
    'PRODUCT_AND_CATEGORY_MANAGEMENT',
    'SELLER_MANAGEMENT_AND_VENDOR_RELATIONS',
    'BUYER_SUPPORT_AND_CUSTOMER_SERVICE',
    'TECHNOLOGY_AND_DEVELOPMENT',
    'PAYMENTS_AND_FINANCE',
    'LOGISTICS_AND_FULFILLMENT',
    'MARKETING_AND_GROWTH',
    'LEGAL_AND_COMPLIANCE'
];

async function run() {
    const client = await pool.connect();
    try {
        console.log('=== Step 1: Initializing disposable DB schema (legacy baseline) ===');
        const schemaSql = fs.readFileSync(path.resolve(__dirname, '..', 'schema.sql'), 'utf8');
        const rollbackSql = fs.readFileSync(path.resolve(__dirname, 'migrations', '20260907_model_a_unified_admin_rollback.sql'), 'utf8');
        await client.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
        await client.query(schemaSql);
        await client.query(rollbackSql);
        console.log('Base legacy schema initialized.');

        console.log('\n=== Step 2: Seeding representative legacy data (9 roles, 8 departments, buyers, sellers, audit logs) ===');
        // Insert a buyer and seller
        await client.query(`
            INSERT INTO users (id, name, email, password_hash, role, first_name, last_name)
            VALUES 
                ('00000000-0000-0000-0000-000000000001', 'Test Buyer', 'buyer@example.com', 'hash', 'buyer', 'Test', 'Buyer'),
                ('00000000-0000-0000-0000-000000000002', 'Test Seller', 'seller@example.com', 'hash', 'seller', 'Test', 'Seller');
        `);

        // Insert legacy admin for each of the 9 roles
        for (let i = 0; i < LEGACY_ROLES.length; i++) {
            const role = LEGACY_ROLES[i];
            const dept = LEGACY_DEPARTMENTS[i % LEGACY_DEPARTMENTS.length];
            const id = `00000000-0000-0000-0000-00000000001${i}`;
            await client.query(`
                INSERT INTO users (id, name, email, password_hash, role, admin_role, admin_department, admin_employee_id, first_name, last_name)
                VALUES ($1, $2, $3, 'hash', 'admin', $4, $5, $6, 'Admin', $7);
            `, [id, `Admin ${role}`, `admin_${role.toLowerCase()}@trustnest.com`, role, dept, `EMP-${1000 + i}`, role]);

            // Insert an admin invite
            await client.query(`
                INSERT INTO admin_invites (email, admin_role, invite_department, invite_code_hash, created_by, expires_at)
                VALUES ($1, $2, $3, 'hash', $4, NOW() + INTERVAL '7 days');
            `, [`invite_${i}@trustnest.com`, role, dept, id]);

            // Insert an admin access code
            await client.query(`
                INSERT INTO admin_codes (admin_role, code_department, access_code_hash, created_by, expires_at)
                VALUES ($1, $2, 'hash', $3, NOW() + INTERVAL '7 days');
            `, [role, dept, id]);
        }

        // Insert admin with NULL legacy metadata
        await client.query(`
            INSERT INTO users (id, name, email, password_hash, role, admin_role, admin_department, admin_employee_id, first_name, last_name)
            VALUES ('00000000-0000-0000-0000-000000000020', 'Admin NullMeta', 'admin_nullmeta@trustnest.com', 'hash', 'admin', NULL, NULL, 'EMP-9998', 'Admin', 'NullMeta');
        `);

        // Insert admin with unexpected legacy metadata (temporarily relaxing constraint to simulate pre-existing dirty legacy data)
        await client.query('ALTER TABLE users DROP CONSTRAINT IF EXISTS users_admin_role_check;');
        await client.query(`
            INSERT INTO users (id, name, email, password_hash, role, admin_role, admin_department, admin_employee_id, first_name, last_name)
            VALUES ('00000000-0000-0000-0000-000000000021', 'Admin CustomRole', 'admin_custom@trustnest.com', 'hash', 'admin', 'CUSTOM_LEGACY_SPECIALIST', 'SPECIAL_DEPT', 'EMP-9999', 'Admin', 'Custom');
        `);

        // Insert audit records in admin_seller_actions
        await client.query(`
            INSERT INTO admin_seller_actions (id, seller_id, admin_id, action_type, note, created_at)
            VALUES 
                ('00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000010', 'WARNING_ISSUED', 'Legacy warning note', NOW() - INTERVAL '2 days'),
                ('00000000-0000-0000-0000-000000000102', '00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000011', 'SUPPORT_NOTE', 'Legacy support note', NOW() - INTERVAL '1 day');
        `);

        console.log('Seeded 9 legacy admins across 8 departments, plus NULL metadata admin, unexpected legacy metadata admin, buyer, seller, invites, codes, and audit records.');

        console.log('\n=== Step 3: Applying Model A Migration (20260907_model_a_unified_admin.sql) ===');
        const migrationSql = fs.readFileSync(path.resolve(__dirname, 'migrations', '20260907_model_a_unified_admin.sql'), 'utf8');
        await client.query(migrationSql);
        console.log('Migration executed successfully.');

        console.log('\n=== Step 4: Verifying Migrated Data & Schema Constraints ===');
        // Check users
        const adminUsers = await client.query(`
            SELECT id, email, role, admin_role, admin_department, admin_employee_id
            FROM users
            WHERE role = 'admin'
            ORDER BY id;
        `);
        console.log(`Verified ${adminUsers.rows.length} admin users.`);
        for (const user of adminUsers.rows) {
            if (user.admin_role !== 'ADMIN') throw new Error(`Expected admin_role = 'ADMIN', got: ${user.admin_role}`);
            if (user.admin_department !== null) throw new Error(`Expected admin_department = null, got: ${user.admin_department}`);
        }
        console.log('PASS: All admin users have admin_role = ADMIN and admin_department = null.');

        // Verify buyer and seller untouched
        const nonAdmins = await client.query(`
            SELECT id, role, admin_role, admin_department FROM users WHERE role IN ('buyer', 'seller') ORDER BY id;
        `);
        if (nonAdmins.rows[0].role !== 'buyer' || nonAdmins.rows[1].role !== 'seller') {
            throw new Error('Buyer/Seller roles corrupted!');
        }
        console.log('PASS: Buyer and Seller roles remain untouched.');

        // Check admin_invites
        const invites = await client.query(`SELECT admin_role, invite_department FROM admin_invites;`);
        for (const inv of invites.rows) {
            if (inv.admin_role !== 'ADMIN' || inv.invite_department !== null) {
                throw new Error(`Invalid invite migration: ${JSON.stringify(inv)}`);
            }
        }
        console.log(`PASS: All ${invites.rows.length} admin_invites migrated to ADMIN with null department.`);

        // Check admin_codes
        const codes = await client.query(`SELECT admin_role, code_department FROM admin_codes;`);
        for (const c of codes.rows) {
            if (c.admin_role !== 'ADMIN' || c.code_department !== null) {
                throw new Error(`Invalid code migration: ${JSON.stringify(c)}`);
            }
        }
        console.log(`PASS: All ${codes.rows.length} admin_codes migrated to ADMIN with null department.`);

        // Check audit attribution
        const auditActions = await client.query(`SELECT id, seller_id, admin_id, action_type, note FROM admin_seller_actions ORDER BY id;`);
        if (auditActions.rows.length !== 2) throw new Error('Audit records missing!');
        if (auditActions.rows[0].admin_id !== '00000000-0000-0000-0000-000000000010' || auditActions.rows[1].admin_id !== '00000000-0000-0000-0000-000000000011') {
            throw new Error('Audit attribution mismatch!');
        }
        console.log('PASS: Audit attribution in admin_seller_actions remains 100% intact.');

        // Test constraint enforcement: inserting legacy role must fail
        let failedAsExpected = false;
        try {
            await client.query(`
                INSERT INTO users (email, password_hash, role, admin_role)
                VALUES ('bad_admin@trustnest.com', 'hash', 'admin', 'ACCESS_CONTROL_ADMIN');
            `);
        } catch (e) {
            failedAsExpected = true;
            console.log('PASS: Inserting obsolete role ACCESS_CONTROL_ADMIN correctly rejected by constraint.');
        }
        if (!failedAsExpected) throw new Error('Constraint failed to reject legacy role ACCESS_CONTROL_ADMIN!');

        console.log('\n=== Step 5: Testing Repeated Execution (Idempotency) ===');
        await client.query(migrationSql);
        console.log('PASS: Migration ran a second time without error.');

        console.log('\n=== Step 6: Testing Rollback Migration (20260907_model_a_unified_admin_rollback.sql) ===');
        await client.query(rollbackSql);
        console.log('Rollback executed successfully.');

        // Check rollback state
        const rolledBackUsers = await client.query(`SELECT admin_role, admin_department FROM users WHERE role = 'admin';`);
        for (const u of rolledBackUsers.rows) {
            if (u.admin_role !== 'ACCESS_CONTROL_ADMIN' || u.admin_department !== 'TECHNOLOGY_AND_DEVELOPMENT') {
                throw new Error(`Rollback verification failed for user: ${JSON.stringify(u)}`);
            }
        }
        console.log('PASS: Rollback restored legacy default role and department.');

        console.log('\n=== Step 7: Re-applying Model A Migration for test environment ===');
        await client.query(migrationSql);
        console.log('PASS: Re-applied Model A migration cleanly.');

        console.log('\nALL DATABASE MIGRATION CHECKS PASSED ON DISPOSABLE POSTGRESQL!');
    } finally {
        client.release();
        await pool.end();
    }
}

run().catch((err) => {
    console.error('Migration test failed:', err);
    process.exitCode = 1;
});
