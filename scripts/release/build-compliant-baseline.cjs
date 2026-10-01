'use strict';
/**
 * Build a fully compliant disposable-local schema baseline for S6-03 E2E validation.
 *
 * Sequence (against the disposable local trustnest_test DB ONLY):
 *   1. drop-test-schema        - reset public schema (removes everything)
 *   2. init-test-db            - load schema.sql base
 *   3. apply startup chain     - boot server.cjs in STARTUP_DB_MODE=apply so the
 *                                legacy ensure* chain builds ALL objects the apply
 *                                migrations depend on (e.g. business_memberships).
 *   4. apply frozen manifest   - record the 10 release artifacts in the ledgers.
 *
 * This mirrors how a real local Alpha environment is first provisioned: the legacy
 * apply chain builds the schema; verify-only then validates it on later boots.
 */
require('dotenv').config();
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../..');
const HARNESS = path.join(ROOT, '_s603_boot_smoke.cjs');
const TEST_DB_URL = String(process.env.TEST_DATABASE_URL ?? '').trim();
if (!TEST_DB_URL) throw new Error('TEST_DATABASE_URL is required (disposable local DB).');
const parsed = new URL(TEST_DB_URL);
const dbName = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
if (!['localhost', '127.0.0.1', '::1'].includes(parsed.hostname) || dbName !== 'trustnest_test') {
    throw new Error(`REFUSED: TEST_DATABASE_URL must target local trustnest_test; got ${parsed.hostname}/${dbName}`);
}

// NOTE: we deliberately do NOT force DATABASE_URL here. init-test-db.cjs refuses to run
// when TEST_DATABASE_URL === DATABASE_URL, so DATABASE_URL must keep its default (.env)
// value for that step (which is only used as a guard; init-test-db works off
// TEST_DATABASE_URL). For steps that genuinely need server.cjs/apply/probe to target the
// disposable DB, we pass DATABASE_URL locally (they run through server.cjs / pg Pool).
const baseEnv = {
    ...process.env,
    RELEASE_DATABASE_URL: TEST_DB_URL,
    REDIS_URL: 'redis://localhost:6479',
};
// Env for steps that must reach the disposable DB via DATABASE_URL (server boot / probe).
const localDbEnv = { DATABASE_URL: TEST_DB_URL };

function run(args, { env = {}, timeout = 150000 } = {}) {
    const res = spawnSync(process.execPath, args, {
        cwd: ROOT,
        env: { ...baseEnv, ...env },
        encoding: 'utf8',
        timeout,
        maxBuffer: 1024 * 1024 * 32,
    });
    return { status: res.status, output: (res.stdout ?? '') + (res.stderr ?? '') };
}

function runStep(name, args, { expectOk = true, env = {} } = {}) {
    const r = run(args, { env });
    console.log(`[baseline] ${name}: status=${r.status}`);
    if (expectOk && r.status !== 0) {
        console.error(r.output);
        throw new Error(`baseline step failed: ${name}`);
    }
    return r;
}

// Step 1: reset public schema.
runStep('drop-test-schema', [path.join(ROOT, 'scripts/release/drop-test-schema.cjs')]);
// Step 2: load schema.sql base.
runStep('init-test-db', [path.join(ROOT, 'scripts/init-test-db.cjs')]);
// Step 3: run the full legacy apply chain (these ensure* functions build objects like
// business_memberships that the migration artifacts further depend on). We boot server.cjs
// in apply mode to BUILD the schema; the harness reports the outcome, but its SMOKE_LOG
// filter does not expose the chain-completion line, so we rely on subsequent steps to prove
// the schema was actually built (manifest apply succeeds + coverage probe passes).
const applyRes = run([HARNESS], { env: { ...localDbEnv, STARTUP_DB_MODE: 'apply' } });
if (!/still-running/.test(applyRes.output)) {
    // The harness only emits still-running after the listener opened. In apply mode the
    // listener opens only after the full ensure* schema chain completes, so still-running
    // is the reliable proof that the legacy apply chain built the schema.
    console.error(applyRes.output);
    throw new Error('startup apply chain did not produce a running schema; see output above');
}
// Step 4: apply the frozen manifest to record the release/delivery ledger entries.
runStep('apply-release-manifest', [
    path.join(ROOT, 'scripts/release/apply-release-manifest.cjs'),
    '--apply', '--allow-local', '--release-id', 's6-e2e-baseline',
], { expectOk: true, env: localDbEnv });
// Step 5: prove the baseline is fully compliant via the coverage probe (all 242 checks).
const probe = run([path.join(ROOT, 'scripts/release/probe-coverage.cjs')], { env: localDbEnv });
console.log(`[baseline] coverage probe output:\n${probe.output}`);
if (!/^ok: true/m.test(probe.output)) {
    throw new Error('coverage probe did not pass after baseline build; see output above');
}

console.log('[baseline] COMPLIANT BASELINE READY');