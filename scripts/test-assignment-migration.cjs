'use strict';

const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });

async function main() {
  const dbUrl = process.env.DATABASE_URL || process.env.TEST_DATABASE_URL;
  if (!dbUrl) {
    throw new Error('Database URL is required.');
  }

  const isProduction = process.env.NODE_ENV === 'production';
  const pool = new Pool({
    connectionString: dbUrl,
    ssl: dbUrl.includes('neon.tech') || isProduction ? { rejectUnauthorized: false } : false,
  });

  const client = await pool.connect();
  try {
    console.log('--- Applying Migration: 20260915_admin_assignments.sql ---');
    const sqlPath = path.resolve(__dirname, 'migrations', '20260915_admin_assignments.sql');
    const migrationSql = fs.readFileSync(sqlPath, 'utf8');

    await client.query(migrationSql);
    console.log('PASS: Migration executed successfully.');

    console.log('\n--- Verifying Database Constraints (INV-A & INV-M) ---');

    // Create 3 temporary test users for verification
    const testAdminRes = await client.query(`
      INSERT INTO users (name, email, password_hash, role)
      VALUES 
        ('Test Admin 1', 'test_migration_1@trustnest.example', 'hash1', 'admin'),
        ('Test Admin 2', 'test_migration_2@trustnest.example', 'hash2', 'admin'),
        ('Test Admin 3', 'test_migration_3@trustnest.example', 'hash3', 'admin')
      ON CONFLICT (email) DO UPDATE SET role = 'admin'
      RETURNING id, email;
    `);

    const userMap = {};
    for (const r of testAdminRes.rows) {
      userMap[r.email] = r.id;
    }
    const id1 = userMap['test_migration_1@trustnest.example'];
    const id2 = userMap['test_migration_2@trustnest.example'];
    const id3 = userMap['test_migration_3@trustnest.example'];

    // Clean any previous test assignment rows
    await client.query(`DELETE FROM admin_assignments WHERE user_id IN ($1, $2, $3)`, [id1, id2, id3]);

    // Test 1: Active assignment for user 1
    await client.query(`
      INSERT INTO admin_assignments (user_id, team, functional_role, modules, permissions, status)
      VALUES ($1, 'FINANCE_AND_ESCROW', 'TEAM_LEADER', '{"payments"}', '["payments.view","escrow.release"]', 'ACTIVE')
    `, [id1]);
    console.log('PASS: Inserted first ACTIVE Team Leader for FINANCE_AND_ESCROW.');

    // Test 2: INV-A (Attempting second ACTIVE assignment for same user id1)
    let invAViolated = false;
    try {
      await client.query(`
        INSERT INTO admin_assignments (user_id, team, functional_role, modules, permissions, status)
        VALUES ($1, 'FULFILLMENT_AND_LOGISTICS', 'TEAM_MEMBER', '{"orders"}', '["orders.view"]', 'ACTIVE')
      `, [id1]);
    } catch (err) {
      if (err.code === '23505') {
        invAViolated = true;
      } else {
        throw err;
      }
    }
    if (!invAViolated) {
      throw new Error('FAIL: INV-A violated! Database allowed two ACTIVE assignments for the same admin.');
    }
    console.log('PASS: INV-A verified — second ACTIVE assignment for same admin rejected by idx_one_active_per_admin (error 23505).');

    // Test 3: Multiple non-active assignments for same user id1 are permitted
    await client.query(`
      INSERT INTO admin_assignments (user_id, team, functional_role, modules, permissions, status)
      VALUES ($1, 'FULFILLMENT_AND_LOGISTICS', 'TEAM_MEMBER', '{"orders"}', '["orders.view"]', 'REVOKED')
    `, [id1]);
    console.log('PASS: REVOKED assignment for same admin allowed alongside ACTIVE assignment.');

    // Test 4: INV-M (Attempting second ACTIVE TEAM_LEADER for same team FINANCE_AND_ESCROW)
    let invMViolated = false;
    try {
      await client.query(`
        INSERT INTO admin_assignments (user_id, team, functional_role, modules, permissions, status)
        VALUES ($1, 'FINANCE_AND_ESCROW', 'TEAM_LEADER', '{"payments"}', '["payments.view"]', 'ACTIVE')
      `, [id2]);
    } catch (err) {
      if (err.code === '23505') {
        invMViolated = true;
      } else {
        throw err;
      }
    }
    if (!invMViolated) {
      throw new Error('FAIL: INV-M violated! Database allowed two ACTIVE Team Leaders for FINANCE_AND_ESCROW.');
    }
    console.log('PASS: INV-M verified — second ACTIVE Team Leader for same team rejected by idx_one_active_team_leader_per_team (error 23505).');

    // Test 5: ACTIVE Team Leader for a different team is permitted
    await client.query(`
      INSERT INTO admin_assignments (user_id, team, functional_role, modules, permissions, status)
      VALUES ($1, 'FULFILLMENT_AND_LOGISTICS', 'TEAM_LEADER', '{"orders"}', '["orders.view"]', 'ACTIVE')
    `, [id3]);
    console.log('PASS: ACTIVE Team Leader for different team (FULFILLMENT_AND_LOGISTICS) permitted.');

    // Clean up test rows
    await client.query(`DELETE FROM admin_assignments WHERE user_id IN ($1, $2, $3)`, [id1, id2, id3]);
    await client.query(`DELETE FROM users WHERE id IN ($1, $2, $3)`, [id1, id2, id3]);
    console.log('Cleaned up test verification records.');

    console.log('\nALL DATABASE FOUNDATION CONSTRAINTS VERIFIED: PASS');
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch(err => {
  console.error('\nDATABASE VERIFICATION FAILED:', err.message);
  process.exit(1);
});
