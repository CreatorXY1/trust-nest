'use strict';

require('dotenv').config();
const { Pool } = require('pg');

const CANONICAL_PA_MODULES = [
  'users',
  'admin_team',
  'dashboard',
  'platform_governance',
  'risk_review',
  'cases',
];

const CANONICAL_PA_PERMISSIONS = [
  'dashboard.view',
  'users.view',
  'users.verify',
  'admin_team.view',
  'admin.invite.generate',
  'admin.invite.revoke',
  'admin.enrollment.provision',
  'admin.enrollment.revoke',
  'admin.assignment.manage',
  'cases.docket.view',
  'cases.rfi.view',
  'cases.grant.manage',
];

function normalizeEmail(value = '') {
  return String(value).trim().toLowerCase();
}

async function main() {
  const args = process.argv.slice(2);
  const emailArg = args.find(a => !a.startsWith('--'));
  const forceReassign = args.includes('--force-reassign');

  const email = normalizeEmail(emailArg);
  if (!email) {
    console.error('Usage: node scripts/designate-platform-admin.cjs <user-email> [--force-reassign]');
    process.exit(1);
  }

  const dbUrl = process.env.DATABASE_URL || process.env.TEST_DATABASE_URL;
  if (!dbUrl) {
    console.error('Error: DATABASE_URL is not set.');
    process.exit(1);
  }

  const isProduction = process.env.NODE_ENV === 'production';
  const pool = new Pool({
    connectionString: dbUrl,
    ssl: dbUrl.includes('neon.tech') || isProduction ? { rejectUnauthorized: false } : false,
  });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // 1. Validate user identity
    const userRes = await client.query(`
      SELECT id, name, email, role
        FROM users
       WHERE email = $1
         AND deleted_at IS NULL
       FOR UPDATE
    `, [email]);

    if (userRes.rows.length === 0) {
      console.error(`Error: No active account found for email: ${email}`);
      await client.query('ROLLBACK');
      process.exit(1);
    }

    const user = userRes.rows[0];
    if (user.role !== 'admin') {
      console.error(`Error: User ${email} is not an admin (current role: ${user.role}). Run scripts/promote-admin.cjs first.`);
      await client.query('ROLLBACK');
      process.exit(1);
    }

    // 2. Check existing active assignment
    const activeRes = await client.query(`
      SELECT id, team, functional_role, status
        FROM admin_assignments
       WHERE user_id = $1
         AND status = 'ACTIVE'
       FOR UPDATE
    `, [user.id]);

    if (activeRes.rows.length > 0) {
      const active = activeRes.rows[0];
      if (active.team === 'PLATFORM_GOVERNANCE' && active.functional_role === 'PLATFORM_ADMINISTRATOR') {
        console.log(`Idempotent Notice: User ${email} is already the ACTIVE Platform Administrator.`);
        await client.query('COMMIT');
        process.exit(0);
      }

      if (!forceReassign) {
        console.error(`Error: User already has an active assignment for team "${active.team}" as "${active.functional_role}". Use --force-reassign to revoke existing assignment and reassign.`);
        await client.query('ROLLBACK');
        process.exit(1);
      }

      // Revoke existing assignment
      await client.query(`
        UPDATE admin_assignments
           SET status = 'REVOKED',
               revoked_at = NOW()
         WHERE id = $1
      `, [active.id]);
      console.log(`Revoked existing active assignment (${active.id}) for team ${active.team}.`);
    }

    // 3. Create new ACTIVE Platform Administrator assignment
    const insertRes = await client.query(`
      INSERT INTO admin_assignments (
        user_id,
        team,
        functional_role,
        modules,
        permissions,
        status,
        assigned_by,
        assigned_at
      ) VALUES ($1, $2, $3, $4, $5, 'ACTIVE', NULL, NOW())
      RETURNING id, team, functional_role, status, assigned_at
    `, [
      user.id,
      'PLATFORM_GOVERNANCE',
      'PLATFORM_ADMINISTRATOR',
      CANONICAL_PA_MODULES,
      JSON.stringify(CANONICAL_PA_PERMISSIONS),
    ]);

    await client.query('COMMIT');

    const assignment = insertRes.rows[0];
    console.log('Platform Administrator successfully designated:');
    console.log(`- Assignment ID:   ${assignment.id}`);
    console.log(`- Admin ID:        ${user.id}`);
    console.log(`- Admin Name:      ${user.name}`);
    console.log(`- Admin Email:     ${user.email}`);
    console.log(`- Team:            ${assignment.team}`);
    console.log(`- Functional Role: ${assignment.functional_role}`);
    console.log(`- Status:          ${assignment.status}`);
    console.log(`- Modules:         ${CANONICAL_PA_MODULES.join(', ')}`);
    console.log(`- Permissions:     ${CANONICAL_PA_PERMISSIONS.join(', ')}`);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Failed to designate Platform Administrator:', err.message);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

main();
