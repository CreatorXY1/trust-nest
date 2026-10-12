'use strict';

const fs = require('node:fs');
const crypto = require('node:crypto');
const path = require('node:path');
const { Pool } = require('pg');
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });

const rawUrl = String(process.env.TEST_DATABASE_URL ?? '').trim();
if (!rawUrl) throw new Error('TEST_DATABASE_URL is required; refusing to use DATABASE_URL.');

let parsed;
try {
    parsed = new URL(rawUrl);
} catch {
    throw new Error('TEST_DATABASE_URL is malformed.');
}

const allowedHosts = new Set(['localhost', '127.0.0.1', '::1', 'postgres']);
const databaseName = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
if (!['postgres:', 'postgresql:'].includes(parsed.protocol)
    || !allowedHosts.has(parsed.hostname)
    || !/trustnest[_-]test$/i.test(databaseName)) {
    throw new Error('Refusing inventory: TEST_DATABASE_URL must target local disposable trustnest_test.');
}
if (rawUrl === String(process.env.DATABASE_URL ?? '').trim()) {
    throw new Error('TEST_DATABASE_URL must not equal DATABASE_URL.');
}

const requiredColumns = {
    users: ['id', 'email', 'role', 'seller_type', 'email_verification_status', 'email_verified_at',
        'deletion_scheduled_for', 'deleted_at', 'auth_token_version'],
    businesses: ['id'],
    business_memberships: ['business_id', 'user_id', 'authority_model', 'business_role', 'status'],
    delivery_worker_memberships: ['business_id', 'user_id', 'status'],
    store_hub_setup_invitations: ['id', 'business_id', 'email', 'status', 'expires_at'],
    store_hub_business_registrations: ['business_id', 'registrant_id'],
    store_hub_business_verification_documents: ['business_id', 'status'],
};

async function verifySchema(client) {
    for (const [table, columns] of Object.entries(requiredColumns)) {
        const result = await client.query(
            `SELECT column_name
               FROM information_schema.columns
              WHERE table_schema = 'public' AND table_name = $1
                AND column_name = ANY($2::text[])`,
            [table, columns]
        );
        const found = new Set(result.rows.map((row) => row.column_name));
        const missing = columns.filter((column) => !found.has(column));
        if (missing.length) throw new Error(`Required schema is incomplete for ${table}: ${missing.join(', ')}`);
    }
}

async function main() {
    const outputPath = process.argv[2]
        ? path.resolve(process.argv[2])
        : path.resolve(__dirname, '..', 'store-hub-account-inventory.local.json');
    const sqlPath = path.resolve(__dirname, '..', 'Delivery', 'Store_Hub_Account_Transition_Read_Only_Inventory.sql');
    const sql = fs.readFileSync(sqlPath, 'utf8');
    const startedAt = new Date().toISOString();
    const pool = new Pool({ connectionString: rawUrl, max: 1 });
    const client = await pool.connect();
    try {
        await client.query('BEGIN TRANSACTION READ ONLY');
        await client.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
        await client.query("SET LOCAL statement_timeout = '30s'");
        await client.query("SET LOCAL lock_timeout = '5s'");
        await verifySchema(client);
        const result = await client.query(sql);
        const dispositions = {};
        for (const row of result.rows) dispositions[row.disposition] = (dispositions[row.disposition] ?? 0) + 1;
        const report = {
            database: databaseName,
            host: parsed.hostname,
            readOnly: true,
            source: path.relative(path.resolve(__dirname, '..'), sqlPath),
            querySha256: crypto.createHash('sha256').update(sql).digest('hex'),
            startedAt,
            completedAt: new Date().toISOString(),
            rowCount: result.rowCount,
            dispositions,
            rows: result.rows,
        };
        fs.writeFileSync(outputPath, JSON.stringify(report, null, 2), 'utf8');
        await client.query('ROLLBACK');
        console.log(JSON.stringify({
            outputPath,
            database: databaseName,
            readOnly: true,
            rowCount: report.rowCount,
            dispositions,
        }, null, 2));
    } finally {
        client.release();
        await pool.end();
    }
}

main().catch((error) => {
    console.error(`Store Hub account inventory failed: ${error.message}`);
    process.exitCode = 1;
});
