'use strict';
/**
 * Store Hub Stage 6 - S6-03 local startup-boundary E2E validation (disposable DB only).
 *
 * Validates that verify-only startup can safely replace the legacy schema-modifying
 * apply chain on LOCAL ALPHA environments, using only the disposable local PostgreSQL
 * instance. Never touches hosted Render/Neon.
 *
 * Scenarios (first arg):
 *   valid          - compliant schema; verify-only boot must PASS, listener opens,
 *                    /api/health returns 200, and T0->T1 fingerprint is unchanged.
 *   invalid        - a required DB object is removed from the compliant schema; verify-only
 *                    boot must FAIL (exit != 0), listener stays closed, and T0->T1
 *                    fingerprint is unchanged (no repair/modify occurs).
 *   env-reject     - apply mode is rejected in production/Render and under NODE_ENV/
 *                    RENDER override bypass attempts.
 *
 * All DB writes performed here (schema disruption, manifest apply) target ONLY the
 * disposable local trustnest_test database identified by TEST_DATABASE_URL.
 */
require('dotenv').config();
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../..');
const BOOT_HARNESS = path.join(ROOT, '_s603_boot_smoke.cjs');
const FINGERPRINT = path.join(ROOT, 'scripts/release/fingerprint-database.cjs');

const TEST_DB_URL = String(process.env.TEST_DATABASE_URL ?? '').trim();
if (!TEST_DB_URL) throw new Error('TEST_DATABASE_URL is required (disposable local DB).');
const parsed = new URL(TEST_DB_URL);
const isDisposableLocal = ['localhost', '127.0.0.1', '::1'].includes(parsed.hostname)
    && ['trustnest_test'].includes(decodeURIComponent(parsed.pathname.replace(/^\//, '')));
if (!isDisposableLocal) {
    throw new Error(`REFUSED: TEST_DATABASE_URL must target a disposable local trustnest_test DB; got ${parsed.hostname}/${parsed.pathname}`);
}

const OUT_DIR = path.join(ROOT, 'scripts/release/.e2e-output');
fs.mkdirSync(OUT_DIR, { recursive: true });

function envForDb() {
    // Point every DB consumer at the disposable local test DB; never DATABASE_URL (Neon).
    const env = { ...process.env, DATABASE_URL: TEST_DB_URL, RELEASE_DATABASE_URL: TEST_DB_URL };
    // Use the local disposable Redis (docker trust-nest-redis-1 on 6479) so boot tests stay
    // fully offline and never depend on the hosted Upstash Redis in .env (which dotenv would
    // otherwise re-inject into the child process).
    env.REDIS_URL = 'redis://localhost:6479';
    return env;
}

/**
 * Env for the baseline builder. It must NOT force DATABASE_URL to the test URL, because
 * build-compliant-baseline.cjs runs init-test-db.cjs which refuses to run when
 * TEST_DATABASE_URL === DATABASE_URL. The baseline builder injects the disposable
 * DATABASE_URL itself only for the boot/apply/probe steps that need it.
 */
function envForBaseline() {
    const env = { ...process.env, RELEASE_DATABASE_URL: TEST_DB_URL };
    env.REDIS_URL = 'redis://localhost:6479';
    return env;
}

function runNode(args, extraEnv = {}, opts = {}) {
    const res = spawnSync(process.execPath, args, {
        cwd: ROOT,
        env: { ...envForDb(), ...extraEnv },
        encoding: 'utf8',
        maxBuffer: 1024 * 1024 * 16,
        ...opts,
    });
    return { status: res.status, stdout: res.stdout ?? '', stderr: res.stderr ?? '' };
}

function capture(outFile) {
    const res = runNode([FINGERPRINT, 'capture', '--out', outFile, '--allow-local']);
    return { status: res.status, output: res.stdout + res.stderr };
}

function compare(before, after, report) {
    const res = runNode([FINGERPRINT, 'compare', '--before', before, '--after', after, '--out', report]);
    return { status: res.status, output: res.stdout + res.stderr };
}

/**
 * Boot server.cjs through the proven _s603_boot_smoke.cjs harness (which spawns the
 * server as a child, probes /api/health, and reports SMOKE_* lines) instead of
 * re-implementing fragile subprocess/health logic here.
 */
function bootServer({ startupDbMode, nodeEnvExtras = {} }) {
    const port = process.env.PORT ?? '40199';
    const res = spawnSync(process.execPath, [BOOT_HARNESS], {
        cwd: ROOT,
        env: { ...envForDb(), STARTUP_DB_MODE: startupDbMode, PORT: port, ...nodeEnvExtras },
        encoding: 'utf8',
        timeout: 60000,
        maxBuffer: 1024 * 1024 * 16,
    });
    const output = (res.stdout ?? '') + (res.stderr ?? '');
    const exitCode = /SMOKE_RESULT exit (\d+)/.exec(output)?.[1] != null
        ? Number(/SMOKE_RESULT exit (\d+)/.exec(output)[1])
        : null;
    const stillRunning = /SMOKE_RESULT still-running/.test(output);
    const healthMatch = /SMOKE_HEALTH (\d+) (.+)/.exec(output);
    const healthError = /SMOKE_HEALTH error (.+)/.exec(output);
    return {
        exitCode,
        stillRunning,
        healthStatus: healthMatch ? Number(healthMatch[1]) : null,
        healthBody: healthMatch ? healthMatch[2] : (healthError ? healthError[1] : null),
        log: output,
    };
}

function assert(cond, msg, logs = null) {
    const line = `${cond ? 'PASS' : 'FAIL'} - ${msg}`;
    console.log(line);
    if (Array.isArray(logs)) logs.push(line);
    if (!cond) process.exitCode = 1;
}

/**
 * A fingerprint compare report proves zero schema/data changes when every inventory
 * category shows added/removed/changed = 0 and table fingerprints show Changed: 0.
 * The report's "REVIEW REQUIRED"/"FAIL" footer reflects a standing control-signoff state,
 * not necessarily detected differences (e.g. a deliberately dropped ledger table surfaces
 * as a control failure even though before/after are identical).
 */
function zeroDifferences(compareOutput) {
    const categoriesOk = compareOutput.includes('- tables: added=0 removed=0 changed=0')
        && compareOutput.includes('- columns: added=0 removed=0 changed=0')
        && compareOutput.includes('- constraints: added=0 removed=0 changed=0')
        && compareOutput.includes('- indexes: added=0 removed=0 changed=0')
        && compareOutput.includes('- triggers: added=0 removed=0 changed=0')
        && compareOutput.includes('- functions: added=0 removed=0 changed=0');
    const tablesOk = /Changed:\s*0/.test(compareOutput) && /Added tables \(0\): none/.test(compareOutput) && /Removed tables \(0\): none/.test(compareOutput);

    // Ledgers prove no startup change when before and after are in the SAME state and no
    // rows were added or removed. Accept numeric-equal (before=8 after=8) or identical
    // error state (before=error(...) after=error(...)) for either ledger table.
    const ledgerSame = (prefix) => {
        const line = compareOutput.split(/\r?\n/).find((l) => l.trim().startsWith(`- ${prefix}:`));
        if (!line) return false;
        const before = /before=([^ ]*)/.exec(line)?.[1] ?? '';
        const after = /after=([^ ]*)/.exec(line)?.[1] ?? '';
        const addedRemoved = /added=\[-\] removed=\[-\]/.test(line);
        return before !== '' && before === after && addedRemoved;
    };
    const ledgersOk = ledgerSame('release') && ledgerSame('delivery');
    return categoriesOk && tablesOk && ledgersOk;
}

const scenario = process.argv[2];
const LOGS = [];
if (!scenario) throw new Error('usage: node scripts/release/s6-e2e-validate.cjs <valid|invalid|env-reject>');

async function main() {
    if (scenario === 'valid') {
        LOGS.push('=== SCENARIO: valid (verify-only boot against compliant disposable schema) ===');
        // Re-establish a fully compliant baseline so the scenario is reproducible regardless
        // of prior scenario runs' side effects (e.g. the invalid scenario drops a table).
        const base = runNode([path.join(ROOT, 'scripts/release/build-compliant-baseline.cjs')], {}, { env: envForBaseline() });
        LOGS.push(`Baseline build: ${base.status}\n${base.output}`);
        if (base.status !== 0) {
            throw new Error(`failed to establish compliant baseline for valid scenario\nSTDOUT:\n${base.output}`);
        }

        const t0 = path.join(OUT_DIR, 'valid-t0.json');
        const t1 = path.join(OUT_DIR, 'valid-t1.json');
        const report = path.join(OUT_DIR, 'valid-compare.md');
        const cap0 = capture(t0);
        LOGS.push(`T0 capture status=${cap0.status}\n${cap0.output}`);
        const boot = await bootServer({ startupDbMode: 'verify' });
        LOGS.push(`Server exit=${boot.exitCode} stillRunning=${boot.stillRunning} healthStatus=${boot.healthStatus}\n${boot.log}`);
        const cap1 = capture(t1);
        LOGS.push(`T1 capture status=${cap1.status}\n${cap1.output}`);
        const cmp = compare(t0, t1, report);
        LOGS.push(`Compare status=${cmp.status}\n${cmp.output}`);
        const reportText = fs.readFileSync(report, 'utf8');

        assert(boot.stillRunning === true, 'verify-only boot opens listener and keeps process running (valid schema)', LOGS);
        assert(boot.healthStatus === 200, 'listener is live and /api/health returns 200', LOGS);
        assert(boot.exitCode === null, 'no non-zero exit observed during healthy boot', LOGS);
        assert(cap0.status === 0 && cap1.status === 0, 'T0 and T1 fingerprint capture succeeded', LOGS);
        assert(zeroDifferences(reportText), `T0->T1 fingerprint confirms zero schema/data modifications (see ${report})`, LOGS);
    } else if (scenario === 'invalid') {
        LOGS.push('=== SCENARIO: invalid (verify-only boot against disrupted disposable schema) ===');
        const t0 = path.join(OUT_DIR, 'invalid-t0.json');
        const t1 = path.join(OUT_DIR, 'invalid-t1.json');
        const report = path.join(OUT_DIR, 'invalid-compare.md');

        // Re-establish a fully compliant baseline so the disruption starts from a valid schema.
        const base = runNode([path.join(ROOT, 'scripts/release/build-compliant-baseline.cjs')], {}, { env: envForBaseline() });
        LOGS.push(`Baseline build: ${base.status}\n${base.output}`);
        if (base.status !== 0) {
            throw new Error(`failed to establish compliant baseline for invalid scenario\nSTDOUT:\n${base.output}`);
        }

        // Disrupt: drop a table that is a coverage/ledger requirement (release_migration_history).
        // This creates the "invalid schema" state that verify-only must detect.
        const dropRes = runNode(['-e', `const {Pool}=require('pg');const u=process.env.TEST_DATABASE_URL;const p=new Pool({connectionString:u,max:1});(async()=>{const c=await p.connect();try{await c.query('BEGIN');await c.query('DROP TABLE IF EXISTS public.release_migration_history');await c.query('COMMIT');console.log('DROPPED release_migration_history');}catch(e){await c.query('ROLLBACK');console.error('ERR',e.message);process.exitCode=1;}finally{c.release();await p.end();}})();`],
            {}, { env: { ...envForDb() } });
        LOGS.push(`Disrupt (drop ledger table): ${dropRes.status}\n${dropRes.stdout}${dropRes.stderr}`);

        // T0 is captured AFTER the disruption but BEFORE the verify-only boot. Comparing
        // T0 -> T1 therefore isolates exactly what verify-only startup changed (it must
        // change nothing), excluding the intentional disruption itself.
        const cap0 = capture(t0);
        LOGS.push(`T0 (post-disruption, pre-boot) capture status=${cap0.status}\n${cap0.output}`);

        const boot = await bootServer({ startupDbMode: 'verify' });
        LOGS.push(`Server exit=${boot.exitCode} stillRunning=${boot.stillRunning} healthStatus=${boot.healthStatus}\n${boot.log}`);
        const cap1 = capture(t1);
        LOGS.push(`T1 (post-boot) capture status=${cap1.status}\n${cap1.output}`);
        const cmp = compare(t0, t1, report);
        LOGS.push(`Compare status=${cmp.status}\n${cmp.output}`);
        const invalidReportText = fs.readFileSync(report, 'utf8');

        assert(boot.exitCode !== 0, 'verify-only boot FAILS (non-zero exit) when a required object is missing', LOGS);
        assert(boot.healthStatus === null, 'application listener remains closed (no health response)', LOGS);
        assert(/verification failed|refusing to serve|relation "release_migration_history" does not exist/i.test(boot.log), 'fail-closed error identifies the missing object', LOGS);
        assert(cap0.status === 0 && cap1.status === 0, 'T0 and T1 fingerprint capture succeeded', LOGS);
        assert(zeroDifferences(invalidReportText), `T0->T1 fingerprint confirms verify-only made ZERO schema/data modifications (see ${report})`, LOGS);
    } else if (scenario === 'env-reject') {
        LOGS.push('=== SCENARIO: env-reject (apply mode rejected in production/Render; NODE_ENV bypass attempts) ===');

        const { resolveStartupDbMode } = require(path.join(ROOT, 'backend/src/database/releaseControls.cjs'));

        const cases = [
            { name: 'NODE_ENV=production, STARTUP_DB_MODE=apply', env: { NODE_ENV: 'production', STARTUP_DB_MODE: 'apply' }, expectReject: true, expectMode: null },
            { name: 'RENDER=true, NODE_ENV=development, STARTUP_DB_MODE=apply', env: { RENDER: 'true', NODE_ENV: 'development', STARTUP_DB_MODE: 'apply' }, expectReject: true, expectMode: null },
            { name: 'NODE_ENV=production, no explicit mode', env: { NODE_ENV: 'production' }, expectReject: false, expectMode: 'verify' },
            { name: 'RENDER=true, no explicit mode', env: { RENDER: 'true', NODE_ENV: 'development' }, expectReject: false, expectMode: 'verify' },
            { name: 'NODE_ENV=l33t (override attempt), STARTUP_DB_MODE=apply (still local-development letter)', env: { NODE_ENV: 'l33t', STARTUP_DB_MODE: 'apply' }, expectReject: false, expectMode: 'apply' },
        ];
        for (const c of cases) {
            let threw = null;
            let mode = null;
            try { mode = resolveStartupDbMode(c.env); } catch (e) { threw = e; }
            if (c.expectReject) {
                assert(threw !== null && /verify-only|not permitted/i.test(threw?.message ?? ''), `${c.name} is rejected`, LOGS);
            } else {
                assert(threw === null, `${c.name} does not throw`, LOGS);
                assert(mode === c.expectMode, `${c.name} resolves to ${c.expectMode}`, LOGS);
            }
        }

        // Boot-level proof: booting the server with STARTUP_DB_MODE=apply in production fails closed.
        LOGS.push('--- Boot-level: STARTUP_DB_MODE=apply with NODE_ENV=production must fail before listening ---');
        const boot = await bootServer({ startupDbMode: 'apply', nodeEnvExtras: { NODE_ENV: 'production' } });
        LOGS.push(`Server exit=${boot.exitCode} stillRunning=${boot.stillRunning} healthStatus=${boot.healthStatus}\n${boot.log}`);
        assert(boot.exitCode !== 0, 'server process exits non-zero for apply mode under production', LOGS);
        assert(boot.healthStatus === null, 'listener stays closed for apply mode under production', LOGS);
    } else {
        throw new Error(`unknown scenario "${scenario}"`);
    }

    const logFile = path.join(OUT_DIR, `${scenario}-run.log`);
    fs.writeFileSync(logFile, LOGS.join('\n\n'), 'utf8');
    console.log(`\nFull scenario log written to ${logFile}`);
    if (process.exitCode) console.log(`\nSCENARIO ${scenario}: AT LEAST ONE ASSERTION FAILED`);
    else console.log(`\nSCENARIO ${scenario}: ALL ASSERTIONS PASSED`);
}

main().catch((e) => { console.error('ERR', e); process.exit(1); });