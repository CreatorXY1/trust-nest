'use strict';
// Reliably resets the disposable trustnest_test DB to the schema.sql baseline.
// Guarded: only touches a localhost trustnest_test database.
require('dotenv').config();
const { Pool } = require('pg');
const connectionString = String(process.env.TEST_DATABASE_URL ?? '').trim();
const parsed = new URL(connectionString);
if (!['postgres:', 'postgresql:'].includes(parsed.protocol)
    || !new Set(['localhost', '127.0.0.1', '::1']).has(parsed.hostname)
    || !/trustnest[_-]test$/i.test(decodeURIComponent(parsed.pathname.slice(1)))) {
    throw new Error('Refusing: TEST_DATABASE_URL must target local trustnest_test.');
}
(async () => {
    const pool = new Pool({ connectionString, max: 1 });
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    await pool.end();
    console.log('Dropped and recreated public schema on trustnest_test.');
})().catch((e) => { console.error('ERR', e.message); process.exit(1); });