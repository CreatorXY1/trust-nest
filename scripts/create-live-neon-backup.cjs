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
    connectionTimeoutMillis: 15000,
});

async function createBackup() {
    const client = await pool.connect();
    try {
        const timestamp = new Date().toISOString();
        const backupDir = path.resolve(__dirname, 'backups');
        if (!fs.existsSync(backupDir)) {
            fs.mkdirSync(backupDir, { recursive: true });
        }

        console.log(`[Backup] Starting pre-migration backup at ${timestamp}...`);

        // 1. Extract full users table
        const usersRes = await client.query('SELECT * FROM users ORDER BY id ASC');
        console.log(`[Backup] Extracted ${usersRes.rows.length} users rows.`);

        // 2. Extract full admin_codes table
        const codesRes = await client.query('SELECT * FROM admin_codes ORDER BY id ASC');
        console.log(`[Backup] Extracted ${codesRes.rows.length} admin_codes rows.`);

        // 3. Extract full admin_invites table
        const invitesRes = await client.query('SELECT * FROM admin_invites ORDER BY id ASC');
        console.log(`[Backup] Extracted ${invitesRes.rows.length} admin_invites rows.`);

        // 4. Extract full admin_seller_actions table
        const actionsRes = await client.query('SELECT * FROM admin_seller_actions ORDER BY id ASC');
        console.log(`[Backup] Extracted ${actionsRes.rows.length} admin_seller_actions rows.`);

        // 5. Extract constraints
        const constraintsRes = await client.query(`
            SELECT conname, contype, conrelid::regclass::text as table_name, pg_get_constraintdef(oid) as def
            FROM pg_constraint
            WHERE conrelid::regclass::text IN ('users', 'admin_codes', 'admin_invites')
            ORDER BY table_name, conname;
        `);

        const backupData = {
            metadata: {
                timestamp,
                databaseUrlHost: new URL(databaseUrl).hostname,
                databaseName: new URL(databaseUrl).pathname.replace(/^\//, ''),
                purpose: 'Job 1.2 Model A Pre-Migration Full Snapshot',
                counts: {
                    users: usersRes.rows.length,
                    admin_codes: codesRes.rows.length,
                    admin_invites: invitesRes.rows.length,
                    admin_seller_actions: actionsRes.rows.length,
                },
            },
            constraints: constraintsRes.rows,
            users: usersRes.rows,
            admin_codes: codesRes.rows,
            admin_invites: invitesRes.rows,
            admin_seller_actions: actionsRes.rows,
        };

        const jsonBackupPath = path.join(backupDir, 'neon_pre_model_a_backup_20260907.json');
        fs.writeFileSync(jsonBackupPath, JSON.stringify(backupData, null, 2), 'utf8');
        console.log(`[Backup] Saved JSON backup to: ${jsonBackupPath}`);

        // Generate exact SQL restoration script for administrators and codes
        let sqlContent = `-- Pre-Migration Exact State Restoration Script\n-- Generated at: ${timestamp}\n\nBEGIN;\n\n`;

        // Restore users admin_role and admin_department specifically
        for (const user of usersRes.rows) {
            if (user.role === 'admin') {
                const adminRoleSql = user.admin_role ? `'${user.admin_role.replace(/'/g, "''")}'` : 'NULL';
                const adminDeptSql = user.admin_department ? `'${user.admin_department.replace(/'/g, "''")}'` : 'NULL';
                sqlContent += `UPDATE users SET admin_role = ${adminRoleSql}, admin_department = ${adminDeptSql} WHERE id = '${user.id}';\n`;
            }
        }

        // Restore admin_codes code_department and admin_role
        for (const code of codesRes.rows) {
            const roleSql = code.admin_role ? `'${code.admin_role.replace(/'/g, "''")}'` : 'NULL';
            const deptSql = code.code_department ? `'${code.code_department.replace(/'/g, "''")}'` : 'NULL';
            sqlContent += `UPDATE admin_codes SET admin_role = ${roleSql}, code_department = ${deptSql} WHERE id = '${code.id}';\n`;
        }

        sqlContent += '\nCOMMIT;\n';

        const sqlBackupPath = path.join(backupDir, 'neon_pre_model_a_restore_exact_20260907.sql');
        fs.writeFileSync(sqlBackupPath, sqlContent, 'utf8');
        console.log(`[Backup] Saved exact SQL restore script to: ${sqlBackupPath}`);

        // Verify backup files exist and are non-empty
        const jsonStat = fs.statSync(jsonBackupPath);
        const sqlStat = fs.statSync(sqlBackupPath);
        if (jsonStat.size === 0 || sqlStat.size === 0) {
            throw new Error('Backup files were generated with 0 bytes!');
        }

        console.log(`[Backup] VERIFICATION SUCCESSFUL: JSON (${jsonStat.size} bytes), SQL (${sqlStat.size} bytes).`);
    } finally {
        client.release();
        await pool.end();
    }
}

createBackup().catch(err => {
    console.error('[Backup Error]:', err);
    process.exit(1);
});
