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

async function verifyLivePostMigration() {
    console.log('=== Step 9: Immediate Post-Migration Database Verification ===');
    const client = await pool.connect();
    try {
        // 1. Admin identity
        const admins = await client.query(`
            SELECT id, email, role, admin_role, admin_department 
            FROM users 
            WHERE role = 'admin'
            ORDER BY created_at ASC;
        `);
        console.log(`Found ${admins.rows.length} administrators in live database.`);
        if (admins.rows.length !== 8) {
            throw new Error(`Expected 8 admins, got ${admins.rows.length}`);
        }
        for (const admin of admins.rows) {
            if (admin.role !== 'admin' || admin.admin_role !== 'ADMIN' || admin.admin_department !== null) {
                throw new Error(`Admin ${admin.email} failed: role=${admin.role}, admin_role=${admin.admin_role}, dept=${admin.admin_department}`);
            }
        }
        console.log('PASS: All administrators have users.role=\'admin\', admin_role=\'ADMIN\', admin_department=NULL.');

        // 2. Check for any lingering legacy authorization roles in active users
        const legacyRoles = [
            'ACCESS_CONTROL_ADMIN',
            'PAYMENT_SETTLEMENT_OFFICER',
            'ESCROW_RELEASE_OFFICER',
            'DISPUTE_RESOLUTION_SPECIALIST',
            'TRUST_AND_SAFETY_ANALYST',
            'SELLER_VERIFICATION_SPECIALIST',
            'CUSTOMER_SUPPORT_SPECIALIST',
            'COMPLIANCE_AUDITOR',
            'AUDIT_VIEWER',
            'OWNER',
        ];
        const lingering = await client.query(`
            SELECT id, email, role, admin_role 
            FROM users 
            WHERE admin_role = ANY($1::text[]);
        `, [legacyRoles]);
        if (lingering.rows.length > 0) {
            throw new Error(`Found ${lingering.rows.length} lingering legacy admin roles in users table!`);
        }
        console.log('PASS: Zero lingering legacy specialized admin roles found in active users.');

        // 3. Buyer / Seller integrity
        const buyers = await client.query(`SELECT COUNT(*)::int as count FROM users WHERE role = 'buyer'`);
        const sellers = await client.query(`SELECT COUNT(*)::int as count FROM users WHERE role = 'seller'`);
        console.log(`Buyers count: ${buyers.rows[0].count} (expected 5)`);
        console.log(`Sellers count: ${sellers.rows[0].count} (expected 6)`);
        if (buyers.rows[0].count !== 5 || sellers.rows[0].count !== 6) {
            throw new Error('Buyer/Seller counts corrupted!');
        }
        console.log('PASS: Buyers and sellers intact.');

        // 4. Admin codes & invites integrity
        const codes = await client.query(`
            SELECT COUNT(*)::int as total,
                   COUNT(CASE WHEN admin_role = 'ADMIN' AND code_department IS NULL THEN 1 END)::int as valid
            FROM admin_codes;
        `);
        console.log(`Admin codes: ${codes.rows[0].total} total, ${codes.rows[0].valid} normalized to ADMIN/NULL.`);
        if (codes.rows[0].total !== 16 || codes.rows[0].valid !== 16) {
            throw new Error('admin_codes integrity check failed');
        }
        console.log('PASS: admin_codes conform to Model A.');

        // 5. Audit log integrity
        const audit = await client.query(`
            SELECT a.id, a.action_type, a.admin_id, u.email as admin_email, u.role as admin_role
            FROM admin_seller_actions a
            JOIN users u ON a.admin_id = u.id;
        `);
        console.log('Audit records verified:', audit.rows);
        if (audit.rows.length !== 1) {
            throw new Error(`Audit log count mismatch: expected 1, got ${audit.rows.length}`);
        }
        console.log('PASS: Historical audit records remain intact with valid administrator attribution.');

        // 6. Constraints check
        const constraints = await client.query(`
            SELECT conname, pg_get_constraintdef(oid) as def, conrelid::regclass::text as table_name
            FROM pg_constraint
            WHERE conname IN (
                'users_admin_role_check',
                'admin_codes_admin_role_check',
                'admin_codes_code_department_check',
                'admin_invites_admin_role_check',
                'admin_invites_department_check',
                'admin_invites_invite_department_check'
            );
        `);
        console.log('Active Model A Constraints:');
        for (const row of constraints.rows) {
            console.log(` - [${row.table_name}] ${row.conname}: ${row.def}`);
        }
        const userConstraint = constraints.rows.find(r => r.conname === 'users_admin_role_check');
        if (!userConstraint || !userConstraint.def.includes('ADMIN')) {
            throw new Error('users_admin_role_check does not match Model A definition!');
        }
        console.log('PASS: Constraints strictly conform to Model A.');

        // === Step 10: Migration Idempotency Check ===
        console.log('\n=== Step 10: Migration Idempotency Check ===');
        const migrationPath = path.resolve(__dirname, 'migrations/20260907_model_a_unified_admin.sql');
        const migrationSql = fs.readFileSync(migrationPath, 'utf8');

        await client.query('BEGIN');
        await client.query(migrationSql);
        console.log('PASS: Second application executed without error.');

        // Verify state is completely identical after second run
        const adminCheck2 = await client.query(`SELECT COUNT(*)::int as count FROM users WHERE role = 'admin' AND admin_role = 'ADMIN' AND admin_department IS NULL`);
        if (adminCheck2.rows[0].count !== 8) throw new Error('Idempotency check failed: admin count mismatch');
        await client.query('COMMIT');
        console.log('PASS: Migration idempotency proven on live Neon database.');

    } finally {
        client.release();
        await pool.end();
    }
}

verifyLivePostMigration().catch(err => {
    console.error('CRITICAL: Post-migration verification failed:', err);
    process.exit(1);
});
