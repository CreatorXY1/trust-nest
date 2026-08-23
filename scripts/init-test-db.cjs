'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { Pool } = require('pg');
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });

const rawUrl = String(process.env.TEST_DATABASE_URL ?? '').trim();
if (!rawUrl) throw new Error('TEST_DATABASE_URL is required; refusing to use DATABASE_URL for tests.');

let parsed;
try {
    parsed = new URL(rawUrl);
} catch {
    throw new Error('TEST_DATABASE_URL is malformed.');
}

const allowedHosts = new Set(['localhost', '127.0.0.1', '::1', 'postgres']);
const databaseName = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
if (!['postgres:', 'postgresql:'].includes(parsed.protocol) || !allowedHosts.has(parsed.hostname) || !/trustnest[_-]test$/i.test(databaseName)) {
    throw new Error('Refusing test database initialization: TEST_DATABASE_URL must target a local/disposable trustnest_test database.');
}
if (rawUrl === String(process.env.DATABASE_URL ?? '').trim()) {
    throw new Error('TEST_DATABASE_URL must not equal DATABASE_URL.');
}

const pool = new Pool({ connectionString: rawUrl, max: 2 });
const schemaPath = path.resolve(__dirname, '..', 'schema.sql');

async function main() {
    const client = await pool.connect();
    try {
        await client.query('SELECT 1');
        if (['1', 'true', 'yes', 'on'].includes(String(process.env.RESET_TEST_DATABASE ?? '').toLowerCase())) {
            await client.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
            console.log('Reset disposable test database schema.');
        }
        await client.query(fs.readFileSync(schemaPath, 'utf8'));
        console.log('Initialized disposable PostgreSQL test schema.');
    } finally {
        client.release();
        await pool.end();
    }
}

main().catch((error) => {
    console.error(`Test database initialization failed: ${error.message}`);
    process.exitCode = 1;
});
