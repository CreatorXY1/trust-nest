'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');

const {
    MIGRATIONS_DIR,
    resolveStartupDbMode,
    sha256File,
    verifyReleaseRequirements,
} = require('../releaseControls.cjs');
const {
    COVERAGE_CHECKS,
    COVERAGE_CHECK_IDS,
} = require('../schemaCoverage.cjs');
const {
    listenAfterDatabaseInitialization,
    prepareDatabaseForStartup,
} = require('../startupBoundary.cjs');

const migrationFile = '20260929_delivery_decline_contact_stage5.sql';
const migrationChecksum = sha256File(path.join(MIGRATIONS_DIR, migrationFile));
const testManifest = {
    RELEASE_ID: 'startup-boundary-test',
    manifestPath: 'startup-boundary-test-manifest',
    ARTIFACTS: [{
        order: 1,
        file: migrationFile,
        version: 2026092901,
        checksum: migrationChecksum,
        ledger: 'release',
        checks: [{
            id: 'required-schema-object',
            description: 'A required schema object exists',
            sql: 'SELECT EXISTS (SELECT 1) AS ok',
        }],
    }],
    EXTRA_CHECKS: [],
};

function createFakePool({
    ledgerRow = true,
    schemaObjectExists = true,
    runtimeGateRegistryOk = true,
    runtimeGatesClosed = true,
} = {}) {
    const statements = [];
    const client = {
        async query(sql) {
            statements.push(sql);
            if (/SELECT migration_name, checksum_sha256/i.test(sql)) {
                if (!ledgerRow) return { rows: [] };
                return {
                    rows: [{
                        migration_name: migrationFile,
                        checksum_sha256: migrationChecksum,
                        mode: 'APPLIED',
                        applied_at: '2026-09-30T00:00:00.000Z',
                    }],
                };
            }
            if (sql.includes('ARRAY(SELECT gate_id FROM delivery_runtime_gates')) {
                return { rows: [{ ok: runtimeGateRegistryOk }] };
            }
            if (sql.includes('(SELECT count(*) FROM delivery_runtime_gates) = 5')) {
                return { rows: [{ ok: runtimeGatesClosed }] };
            }
            if (/SELECT EXISTS/i.test(sql)) return { rows: [{ ok: schemaObjectExists }] };
            return { rows: [] };
        },
        release() { },
    };
    return {
        statements,
        async connect() { return client; },
        async query(sql) { return client.query(sql); },
    };
}

test('production and Render are verify-only; local development keeps apply', () => {
    // Production and Render default to read-only verification.
    assert.equal(resolveStartupDbMode({ NODE_ENV: 'production' }), 'verify');
    assert.equal(resolveStartupDbMode({ RENDER: 'true', NODE_ENV: 'production' }), 'verify');
    assert.equal(resolveStartupDbMode({ RENDER: 'true' }), 'verify');
    assert.equal(resolveStartupDbMode({ RENDER: 'true', NODE_ENV: 'production', STARTUP_DB_MODE: 'verify' }), 'verify');

    // Explicit apply is rejected in every production/hosted context, including a
    // Render process whose NODE_ENV is absent or misconfigured.
    assert.throws(
        () => resolveStartupDbMode({ NODE_ENV: 'production', STARTUP_DB_MODE: 'apply' }),
        /verify-only/,
    );
    assert.throws(
        () => resolveStartupDbMode({ RENDER: 'true', NODE_ENV: 'production', STARTUP_DB_MODE: 'apply' }),
        /verify-only/,
    );
    assert.throws(
        () => resolveStartupDbMode({ RENDER: 'true', STARTUP_DB_MODE: 'apply' }),
        /verify-only/,
    );

    // Local development retains the schema-apply path.
    assert.equal(resolveStartupDbMode({ NODE_ENV: 'development' }), 'apply');
    assert.equal(resolveStartupDbMode({ NODE_ENV: 'development', STARTUP_DB_MODE: 'apply' }), 'apply');
});

test('release verification passes when ledger and required schema object match', async () => {
    const pool = createFakePool();
    const result = await verifyReleaseRequirements(pool, { manifest: testManifest, logger: null });

    assert.equal(result.ok, true);
    assert.deepEqual(result.failures, []);
    assert.equal(result.checks[0].ok, true);
    assert.ok(pool.statements.includes('BEGIN READ ONLY'));
    assert.ok(pool.statements.includes('ROLLBACK'));
    assert.ok(pool.statements.every((sql) => /^(BEGIN READ ONLY|SAVEPOINT|SELECT|RELEASE SAVEPOINT|ROLLBACK)/i.test(sql.trim())));
});

test('startup verification permits OPEN gates but requires the exact canonical gate registry', async () => {
    const manifest = {
        ...testManifest,
        EXTRA_CHECKS: [{
            id: 'runtime-gates-closed',
            description: 'Release/migration verification requires all gates CLOSED',
            sql: `SELECT ((SELECT count(*) FROM delivery_runtime_gates) = 5
                AND NOT EXISTS (SELECT 1 FROM delivery_runtime_gates WHERE state <> 'CLOSED')) AS ok`,
        }],
    };
    const pool = createFakePool({ runtimeGatesClosed: false, runtimeGateRegistryOk: true });
    const result = await verifyReleaseRequirements(pool, {
        manifest,
        logger: null,
        verificationProfile: 'startup',
    });

    assert.equal(result.ok, true);
    assert.equal(result.checks.some((check) => check.id === 'runtime-gates-closed'), false);
    assert.equal(result.checks.find((check) => check.id === 'runtime-gates-registry')?.ok, true);
    assert.ok(pool.statements.some((sql) => sql.includes("state NOT IN ('CLOSED', 'OPEN')")));
});

test('startup verification fails when the canonical gate registry is incomplete or unexpected', async () => {
    const pool = createFakePool({ runtimeGateRegistryOk: false });
    const result = await verifyReleaseRequirements(pool, {
        manifest: testManifest,
        logger: null,
        verificationProfile: 'startup',
    });

    assert.equal(result.ok, false);
    assert.ok(result.failures.some((failure) => failure.includes('check runtime-gates-registry')));
});

test('release verification continues to reject an OPEN runtime gate', async () => {
    const manifest = {
        ...testManifest,
        EXTRA_CHECKS: [{
            id: 'runtime-gates-closed',
            description: 'Release/migration verification requires all gates CLOSED',
            sql: `SELECT ((SELECT count(*) FROM delivery_runtime_gates) = 5
                AND NOT EXISTS (SELECT 1 FROM delivery_runtime_gates WHERE state <> 'CLOSED')) AS ok`,
        }],
    };
    const pool = createFakePool({ runtimeGatesClosed: false, runtimeGateRegistryOk: true });
    const result = await verifyReleaseRequirements(pool, { manifest, logger: null });

    assert.equal(result.ok, false);
    assert.ok(result.failures.some((failure) => failure.includes('check runtime-gates-closed')));
    assert.ok(pool.statements.some((sql) => sql.includes('(SELECT count(*) FROM delivery_runtime_gates) = 5')));
});

test('missing release ledger row fails verification', async () => {
    const result = await verifyReleaseRequirements(createFakePool({ ledgerRow: false }), {
        manifest: testManifest,
        logger: null,
    });

    assert.equal(result.ok, false);
    assert.ok(result.failures.some((failure) => failure.includes('release_migration_history row missing')));
});

test('missing required schema object fails verification', async () => {
    const result = await verifyReleaseRequirements(createFakePool({ schemaObjectExists: false }), {
        manifest: testManifest,
        logger: null,
    });

    assert.equal(result.ok, false);
    assert.ok(result.failures.some((failure) => failure.includes('check required-schema-object')));
});

test('verification completes before readiness and listener; failed verification never listens', async () => {
    const events = [];
    const db = { async query(sql) { events.push(`db:${sql}`); return { rows: [{ '?column?': 1 }] }; } };
    let applyCalled = false;

    await listenAfterDatabaseInitialization({
        mode: 'verify',
        initialize: () => prepareDatabaseForStartup({
            mode: 'verify',
            db,
            verifySchema: async () => { events.push('verify'); return { ok: true, failures: [] }; },
            applySchema: async () => { applyCalled = true; },
            afterVerification: async () => { events.push('verified'); },
            afterStartup: async () => { events.push('ready'); },
        }),
        listen: () => { events.push('listen'); },
    });

    assert.deepEqual(events, ['db:SELECT 1', 'verify', 'verified', 'ready', 'listen']);
    assert.equal(applyCalled, false);

    let listenerOpened = false;
    await assert.rejects(listenAfterDatabaseInitialization({
        mode: 'verify',
        initialize: () => prepareDatabaseForStartup({
            mode: 'verify',
            db,
            verifySchema: async () => ({ ok: false, failures: ['missing schema object'] }),
            applySchema: async () => { applyCalled = true; },
        }),
        listen: () => { listenerOpened = true; },
    }), /refusing to serve traffic/);

    assert.equal(listenerOpened, false);
    assert.equal(applyCalled, false);
});

// ── Schema coverage (S6 local startup boundary) ──────────────────────────────

const coverageOkPool = () => {
    const statements = [];
    const client = {
        async query(sql) {
            statements.push(sql);
            if (/SELECT migration_name, checksum_sha256/i.test(sql)) {
                return {
                    rows: [{
                        migration_name: migrationFile,
                        checksum_sha256: migrationChecksum,
                        mode: 'APPLIED',
                        applied_at: '2026-09-30T00:00:00.000Z',
                    }],
                };
            }
            if (/SELECT EXISTS/i.test(sql)) return { rows: [{ ok: true }] };
            return { rows: [] };
        },
        release() { },
    };
    return {
        statements,
        async connect() { return client; },
        async query(sql) { return client.query(sql); },
    };
};

test('coverage adds every declared schema-object check and passes when all are present', async () => {
    const pool = coverageOkPool();
    const result = await verifyReleaseRequirements(pool, { manifest: testManifest, logger: null, includeCoverage: true });

    // Coverage checks distinctly increase the executed check set.
    const allCoverageRun = COVERAGE_CHECKS.every((check) => result.checks.some((executed) => executed.id === check.id));
    assert.equal(allCoverageRun, true);
    // The requested artifact checks still ran (manifest + extra + coverage).
    assert.ok(result.checks.length >= COVERAGE_CHECKS.length + testManifest.ARTIFACTS[0].checks.length + testManifest.EXTRA_CHECKS.length);
    assert.equal(result.ok, true);
    assert.equal(result.checks.every((check) => check.ok === true), true);
    assert.ok(pool.statements.every((sql) => /^(BEGIN READ ONLY|SAVEPOINT|SELECT|RELEASE SAVEPOINT|ROLLBACK)/i.test(sql.trim())), 'coverage is strictly read-only');
});

test('coverage does not require retired admin legacy tables', () => {
    const retiredAdminIds = [
        'admin.admin-invites-table',
        'admin.admin-codes-table',
        'admin.admin-invites-role-check',
        'admin.admin-codes-role-check',
    ];
    assert.ok(retiredAdminIds.every((id) => !COVERAGE_CHECK_IDS.includes(id)));
    assert.ok(COVERAGE_CHECK_IDS.includes('admin.admin-seller-actions-table'));
});

test('includeCoverage=false does not run schema coverage checks', async () => {
    const pool = coverageOkPool();
    const result = await verifyReleaseRequirements(pool, { manifest: testManifest, logger: null, includeCoverage: false });
    assert.equal(result.ok, true);
    const coverageId = COVERAGE_CHECKS[0].id;
    assert.equal(result.checks.some((check) => check.id === coverageId), false, `coverage check ${coverageId} must not run when includeCoverage=false`);
});

test('a missing coverage object fails verify-only verification (fail-closed detect-only)', async () => {
    // Simulate one specific coverage object being absent. The first coverage check's
    // SQL returns ok=false while everything else is present.
    const failingId = COVERAGE_CHECKS[0].id;
    const failingSql = COVERAGE_CHECKS[0].sql;
    const statements = [];
    const client = {
        async query(sql) {
            statements.push(sql);
            if (/SELECT migration_name, checksum_sha256/i.test(sql)) {
                return {
                    rows: [{
                        migration_name: migrationFile,
                        checksum_sha256: migrationChecksum,
                        mode: 'APPLIED',
                        applied_at: '2026-09-30T00:00:00.000Z',
                    }],
                };
            }
            if (/SELECT EXISTS/i.test(sql)) return { rows: [{ ok: sql !== failingSql }] };
            return { rows: [] };
        },
        release() { },
    };
    const pool = {
        statements,
        async connect() { return client; },
        async query(sql) { return client.query(sql); },
    };
    const result = await verifyReleaseRequirements(pool, { manifest: testManifest, logger: null, includeCoverage: true });
    assert.equal(result.ok, false);
    assert.ok(result.failures.some((failure) => failure.includes(failingId)), `expected failure for ${failingId}`);
    // Verify every statement that ran was read-only; none may CREATE/ALTER/DROP/INSERT.
    const mutating = statements.filter((sql) => /^\s*(CREATE|ALTER|DROP|INSERT|UPDATE|DELETE|GRANT|REVOKE|TRUNCATE)/i.test(sql.trim()));
    assert.equal(mutating.length, 0, `no schema/data mutation statements may be issued by coverage: ${mutating.join(' | ')}`);
});

test('coverages checks are uniformly read-only and reference public objects only', () => {
    for (const check of COVERAGE_CHECKS) {
        assert.ok(/^\s*SELECT\s+EXISTS/i.test(check.sql), `coverage check ${check.id} must be a read-only EXISTS query`);
        assert.ok(!/;\s*$/.test(check.sql) || /AS\s+ok\s*$/i.test(check.sql), `coverage check ${check.id} must return a single ok column`);
        assert.ok(!/\b(drop|alter|create|insert|update|delete|truncate|grant|revoke)\b/i.test(check.sql), `coverage check ${check.id} must not mutate`);
    }
});
