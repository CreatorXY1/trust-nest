'use strict';
// Probe: after a fresh schema.sql reset + frozen-manifest apply, does the
// verify-only release verification (including full schema coverage) pass?
// Read-only probe; never mutates the database.
require('dotenv').config();
const { Pool } = require('pg');
const { loadManifest, verifyReleaseRequirements } = require('../../backend/src/database/releaseControls.cjs');

const connectionString = String(process.env.TEST_DATABASE_URL ?? '').trim();
if (!connectionString) throw new Error('TEST_DATABASE_URL is required.');

(async () => {
    const pool = new Pool({ connectionString, max: 1 });
    const manifest = loadManifest();
    const result = await verifyReleaseRequirements(pool, { manifest, includeCoverage: true, logger: null });
    console.log('ok:', result.ok);
    console.log('coverageChecks:', result.coverageChecks);
    console.log('checks:', result.checks.length, 'failures:', result.failures.length);
    const coverageFails = result.checks.filter((c) => c.id.includes('.') && !c.ok);
    for (const f of coverageFails.slice(0, 80)) console.log('COVFAIL:', f.id, f.error ?? '');
    const otherFails = result.checks.filter((c) => !c.ok && !c.id.includes('.')).map((c) => c.id);
    console.log('non-coverage check failures:', JSON.stringify(otherFails));
    for (const f of result.failures.slice(0, 40)) console.log('FAIL:', f);
    await pool.end();
})().catch((e) => { console.error('ERR', e); process.exit(1); });