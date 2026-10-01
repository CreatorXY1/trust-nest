'use strict';
// Job 2.6.2 working-tree reconciliation (C-16 / D.5.x / Corrected(4) condition 5a):
// BREAK-GLASS / RECOVERY ONLY, permanently. Non-Admin targets are refused
// unconditionally, in every environment: no lifecycle detection of any kind
// (no cutover flag, no pg_indexes probe, no environment switch).
// Permitted: recovery/correction of an account that already holds role=admin.
// Non-Admin -> Admin conversion belongs solely to the temporary migration-only
// promotion tool (pre-Gate-5); new Admin accounts come from the enrollment
// system. This script never writes admin_enrollments, never issues
// credentials, and never creates assignments.

require('dotenv').config();
const { Pool } = require('pg');

function normalizeEmail(value = '') {
  return String(value).trim().toLowerCase();
}

async function main() {
  const emailArg = process.argv[2];
  const email = normalizeEmail(emailArg);
  if (!email) {
    console.error('Usage: node scripts/promote-admin.cjs <user-email>');
    process.exit(1);
  }

  const dbSSL = process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false;
  const hasDatabaseUrl = Boolean(process.env.DATABASE_URL?.trim());
  const pool = new Pool(
    hasDatabaseUrl
      ? { connectionString: process.env.DATABASE_URL, ssl: dbSSL }
      : {
          host: process.env.PGHOST ?? process.env.DB_HOST ?? 'localhost',
          port: parseInt(process.env.PGPORT ?? process.env.DB_PORT ?? '5432', 10),
          user: process.env.PGUSER ?? process.env.DB_USER ?? 'postgres',
          password: process.env.PGPASSWORD ?? process.env.DB_PASSWORD ?? '',
          database: process.env.PGDATABASE ?? process.env.DB_NAME ?? 'trust_nest',
          ssl: dbSSL,
        }
  );

  try {
    const currentUserRes = await pool.query(
      `SELECT id, name, email, role, admin_role, admin_employee_id
       FROM users
       WHERE email = $1 AND deleted_at IS NULL`,
      [email]
    );

    if (!currentUserRes.rows.length) {
      console.error(`No active account found for ${email}.`);
      process.exit(1);
    }

    const currentUser = currentUserRes.rows[0];
    const isAlreadyAdmin = currentUser.role === 'admin';

    if (!isAlreadyAdmin) {
      console.error('Error: promotion of a non-admin account to admin is not permitted in any environment.');
      console.error('promote-admin.cjs is restricted to recovery operations on existing Admin accounts only.');
      console.error('New Admin accounts must be created through the enrollment system.');
      process.exit(1);
    }

    if (isAlreadyAdmin) {
      console.log('Recovery operation: Updating existing Admin account.');
      const result = await pool.query(
        `UPDATE users
            SET admin_role='ADMIN',
                admin_department=NULL,
                seller_type=NULL,
                seller_onboarding_step=1,
                seller_onboarding_completed=FALSE,
                seller_can_sell=FALSE,
                updated_at=NOW()
          WHERE email=$1
            AND deleted_at IS NULL
          RETURNING id, name, email, role, admin_role, admin_employee_id`,
        [email]
      );

      const user = result.rows[0];
      console.log('Admin account updated:');
      console.log(`- id: ${user.id}`);
      console.log(`- name: ${user.name}`);
      console.log(`- email: ${user.email}`);
      console.log(`- role: ${user.role}`);
      console.log(`- admin_role: ${user.admin_role}`);
      console.log(`- admin_employee_id: ${user.admin_employee_id || 'NULL (REQUIRES RESOLUTION BEFORE GATE 5)'}`);
      if (!user.admin_employee_id) {
        console.warn('WARNING: This Admin account lacks an Employee ID. It will block the Gate 5 login cutover until resolved.');
      }
    }
  } catch (err) {
    console.error('Failed to promote admin:', err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

main();
