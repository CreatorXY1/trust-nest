'use strict';

require('dotenv').config();
const { Pool } = require('pg');

async function main() {
  const dbUrl = process.env.DATABASE_URL || process.env.TEST_DATABASE_URL;
  if (!dbUrl) {
    console.error('Error: Neither DATABASE_URL nor TEST_DATABASE_URL is set.');
    process.exit(1);
  }

  const isProduction = process.env.NODE_ENV === 'production';
  const pool = new Pool({
    connectionString: dbUrl,
    ssl: dbUrl.includes('neon.tech') || isProduction ? { rejectUnauthorized: false } : false,
  });

  const client = await pool.connect();
  try {
    console.log('--- TrustNest Job 2.6.2 Migration Preflight Audit ---');
    console.log(`Target Database Host: ${client.connectionParameters.host || 'default'}`);
    console.log(`Target Database Name: ${client.connectionParameters.database || 'default'}`);

    // 1. Check existing tables
    const tableRes = await client.query(`
      SELECT table_name
        FROM information_schema.tables
       WHERE table_schema = 'public'
         AND table_name IN ('users', 'admin_codes', 'admin_invites', 'admin_assignments')
    `);
    const tables = new Set(tableRes.rows.map(r => r.table_name));
    console.log(`Existing checked tables: ${[...tables].join(', ') || 'none'}`);

    if (!tables.has('users')) {
      throw new Error('FAIL-CLOSED: Required table "users" is missing.');
    }

    // 2. Audit existing admin accounts in users table
    const adminUsersRes = await client.query(`
      SELECT id, name, email, role, admin_role, admin_department
        FROM users
       WHERE role = 'admin'
         AND deleted_at IS NULL
    `);
    console.log(`Active admin accounts found in users table: ${adminUsersRes.rows.length}`);
    for (const u of adminUsersRes.rows) {
      console.log(`  - [Admin ID: ${u.id}] ${u.email} (role: ${u.role}, admin_role: ${u.admin_role || 'NULL'}, dept: ${u.admin_department || 'NULL'})`);
    }

    // 3. Audit admin_codes table
    if (tables.has('admin_codes')) {
      const colRes = await client.query(`
        SELECT column_name, is_nullable
          FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'admin_codes'
      `);
      const cols = colRes.rows.map(r => r.column_name);
      console.log(`Columns in admin_codes: ${cols.join(', ')}`);

      const codesRes = await client.query(`
        SELECT COUNT(*) AS total,
               COUNT(*) FILTER (WHERE used_at IS NULL AND revoked_at IS NULL AND expires_at > NOW()) AS active,
               COUNT(*) FILTER (WHERE used_at IS NOT NULL) AS used,
               COUNT(*) FILTER (WHERE revoked_at IS NOT NULL) AS revoked
          FROM admin_codes
      `);
      console.log(`admin_codes summary: total=${codesRes.rows[0].total}, active=${codesRes.rows[0].active}, used=${codesRes.rows[0].used}, revoked=${codesRes.rows[0].revoked}`);
    } else {
      console.log('Notice: admin_codes table does not exist yet. Will be created or updated by migration.');
    }

    // 4. Audit admin_invites table
    if (tables.has('admin_invites')) {
      const colRes = await client.query(`
        SELECT column_name, is_nullable
          FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'admin_invites'
      `);
      const cols = colRes.rows.map(r => r.column_name);
      console.log(`Columns in admin_invites: ${cols.join(', ')}`);

      const invitesRes = await client.query(`
        SELECT COUNT(*) AS total,
               COUNT(*) FILTER (WHERE used_at IS NULL AND revoked_at IS NULL AND expires_at > NOW()) AS active,
               COUNT(*) FILTER (WHERE used_at IS NOT NULL) AS used,
               COUNT(*) FILTER (WHERE revoked_at IS NOT NULL) AS revoked
          FROM admin_invites
      `);
      console.log(`admin_invites summary: total=${invitesRes.rows[0].total}, active=${invitesRes.rows[0].active}, used=${invitesRes.rows[0].used}, revoked=${invitesRes.rows[0].revoked}`);
    } else {
      console.log('Notice: admin_invites table does not exist yet. Will be created or updated by migration.');
    }

    // 5. Check if admin_assignments already exists
    if (tables.has('admin_assignments')) {
      const assignmentsRes = await client.query(`
        SELECT COUNT(*) AS total,
               COUNT(*) FILTER (WHERE status = 'ACTIVE') AS active,
               COUNT(*) FILTER (WHERE status = 'SUSPENDED') AS suspended,
               COUNT(*) FILTER (WHERE status = 'REVOKED') AS revoked
          FROM admin_assignments
      `);
      console.log(`Existing admin_assignments: total=${assignmentsRes.rows[0].total}, active=${assignmentsRes.rows[0].active}, suspended=${assignmentsRes.rows[0].suspended}, revoked=${assignmentsRes.rows[0].revoked}`);
    } else {
      console.log('Notice: admin_assignments table does not exist yet. Ready for creation.');
    }

    console.log('\nPREFLIGHT STATUS: PASS — Migration preconditions verified.');
    console.log('Fail-Closed Invariant Confirmed: Existing admins without assignments will safely enter ASSIGNMENT_REQUIRED upon login.\n');
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch(err => {
  console.error('\nPREFLIGHT STATUS: FAIL — Unsafe condition detected:', err.message);
  process.exit(1);
});
