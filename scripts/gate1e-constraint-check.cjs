'use strict';
// Gate 1e pre-flight: check production email/employee_id constraint state.
// Run from repo root: node scripts/gate1e-constraint-check.cjs
require('dotenv').config();
const { Pool } = require('pg');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });

async function checkState() {
  const c = await pool.connect();
  try {
    // 1. Email nullability
    const col = await c.query(`
      SELECT is_nullable FROM information_schema.columns
      WHERE table_schema='public' AND table_name='users' AND column_name='email'
    `);
    console.log('users.email is_nullable:', col.rows[0]?.is_nullable);

    // 2. Email constraints
    const con = await c.query(`
      SELECT con.conname, con.contype
      FROM pg_constraint con
      JOIN pg_class rel ON rel.oid = con.conrelid
      JOIN pg_namespace ns ON ns.oid = rel.relnamespace
      WHERE ns.nspname='public' AND rel.relname='users'
        AND pg_get_constraintdef(con.oid) ILIKE '%email%'
    `);
    console.log('Email constraints:');
    if (con.rows.length === 0) console.log('  (none)');
    con.rows.forEach(r => console.log(' ', r.conname, 'type:', r.contype));

    // 3. Email indexes
    const idx = await c.query(`
      SELECT ind.relname AS idx_name, ix.indisunique,
             pg_get_indexdef(ix.indexrelid) AS def
      FROM pg_index ix
      JOIN pg_class rel ON rel.oid = ix.indrelid
      JOIN pg_class ind ON ind.oid = ix.indexrelid
      JOIN pg_namespace ns ON ns.oid = rel.relnamespace
      WHERE ns.nspname='public' AND rel.relname='users'
        AND pg_get_indexdef(ix.indexrelid) ILIKE '%email%'
    `);
    console.log('Email indexes:');
    if (idx.rows.length === 0) console.log('  (none)');
    idx.rows.forEach(r => console.log(' ', r.idx_name, '| unique:', r.indisunique, '\n  def:', r.def));

    // 4. admin_employee_id indexes
    const eidIdx = await c.query(`
      SELECT ind.relname AS idx_name, ix.indisunique,
             pg_get_indexdef(ix.indexrelid) AS def
      FROM pg_index ix
      JOIN pg_class rel ON rel.oid = ix.indrelid
      JOIN pg_class ind ON ind.oid = ix.indexrelid
      JOIN pg_namespace ns ON ns.oid = rel.relnamespace
      WHERE ns.nspname='public' AND rel.relname='users'
        AND pg_get_indexdef(ix.indexrelid) ILIKE '%admin_employee_id%'
    `);
    console.log('admin_employee_id indexes:');
    if (eidIdx.rows.length === 0) console.log('  (none — partial unique to be added at Gate 1e)');
    eidIdx.rows.forEach(r => console.log(' ', r.idx_name, '| unique:', r.indisunique, '\n  def:', r.def));
  } finally {
    c.release();
    await pool.end();
  }
}

checkState().catch(e => { console.error(e.message); process.exit(1); });
