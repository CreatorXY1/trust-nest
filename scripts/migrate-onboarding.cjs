'use strict';

require('dotenv').config();
const { Pool } = require('pg');

async function main() {
  const dbSSL = process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false;
  const hasDatabaseUrl = Boolean(process.env.DATABASE_URL?.trim());

  if (!hasDatabaseUrl) {
    console.error('Error: DATABASE_URL environment variable is missing.');
    process.exit(1);
  }

  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: dbSSL,
  });

  try {
    console.log('Connecting to database...');
    // Query check constraints on the seller_onboarding_step column in the users table
    const constraintsQuery = `
      SELECT tc.constraint_name
        FROM information_schema.table_constraints tc
        JOIN information_schema.constraint_column_usage ccu
          ON ccu.constraint_name = tc.constraint_name
       WHERE tc.table_name = 'users'
         AND ccu.column_name = 'seller_onboarding_step'
         AND tc.constraint_type = 'CHECK'
    `;
    const res = await pool.query(constraintsQuery);

    for (const row of res.rows) {
      console.log(`Dropping constraint: ${row.constraint_name}`);
      await pool.query(`ALTER TABLE users DROP CONSTRAINT IF EXISTS "${row.constraint_name}" CASCADE`);
    }

    // Add new constraint allowing steps between 1 and 5
    console.log('Adding new check constraint (1 BETWEEN 5)...');
    await pool.query(`
      ALTER TABLE users
      ADD CONSTRAINT users_seller_onboarding_step_check
      CHECK (seller_onboarding_step BETWEEN 1 AND 5)
    `);

    console.log('✓ Migration successful! seller_onboarding_step now supports steps 1-5.');
  } catch (err) {
    console.error('✗ Migration failed:', err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

main();
