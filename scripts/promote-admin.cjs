'use strict';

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
    const result = await pool.query(
      `UPDATE users
          SET role='admin',
              admin_role='ADMIN',
              admin_department=NULL,
              seller_type=NULL,
              seller_onboarding_step=1,
              seller_onboarding_completed=FALSE,
              seller_can_sell=FALSE,
              updated_at=NOW()
        WHERE email=$1
          AND deleted_at IS NULL
      RETURNING id, name, email, role, admin_role`,
      [email]
    );

    if (!result.rows.length) {
      console.error(`No active account found for ${email}.`);
      process.exit(1);
    }

    const user = result.rows[0];
    console.log('Admin role granted:');
    console.log(`- id: ${user.id}`);
    console.log(`- name: ${user.name}`);
    console.log(`- email: ${user.email}`);
    console.log(`- role: ${user.role}`);
    console.log(`- admin_role: ${user.admin_role}`);
  } catch (err) {
    console.error('Failed to promote admin:', err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

main();
