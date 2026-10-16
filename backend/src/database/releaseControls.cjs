'use strict';

/**
 * Store Hub Stage 6 - S6-03 release controls (shared, read-only verification path).
 * Used by:
 *  - server.cjs startup verification (Option B: verify-only production boot)
 *  - scripts/release/apply-release-manifest.cjs (runner verify/apply/reconcile)
 *  - scripts/release/fingerprint-database.cjs (T0/T1 capture)
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const { COVERAGE_CHECKS } = require('./schemaCoverage.cjs');

const MANIFEST_PATH = path.resolve(__dirname, '../../../scripts/release/release-manifest.cjs');
const MIGRATIONS_DIR = path.resolve(__dirname, '../../../scripts/migrations');
const RELEASE_LEDGER_TABLE = 'release_migration_history';
const STARTUP_RUNTIME_GATE_REGISTRY_CHECK = {
    id: 'runtime-gates-registry',
    description: 'Exactly the five canonical Delivery runtime gates exist with valid states',
    sql: `SELECT (
      ARRAY(SELECT gate_id FROM delivery_runtime_gates ORDER BY gate_id)
        = ARRAY[
          'CAPABILITY_MANAGEMENT',
          'DELIVERY_COMPLETION',
          'EVIDENCE_RETENTION',
          'EXTERNAL_PROVIDER_AUTHENTICATION',
          'MULTI_SELLER_DELIVERY'
        ]::text[]
      AND NOT EXISTS (
        SELECT 1 FROM delivery_runtime_gates WHERE state NOT IN ('CLOSED', 'OPEN')
      )
    ) AS ok`,
};

const RELEASE_LEDGER_DDL = `CREATE TABLE IF NOT EXISTS release_migration_history (
  version BIGINT PRIMARY KEY,
  migration_name TEXT NOT NULL UNIQUE,
  checksum_sha256 CHAR(64) NOT NULL CHECK (checksum_sha256 ~ '^[0-9a-f]{64}$'),
  mode TEXT NOT NULL CHECK (mode IN ('APPLIED', 'RECONCILED')),
  release_id TEXT NOT NULL,
  applied_by TEXT NOT NULL,
  note TEXT,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
)`;

function loadManifest(manifestPath = MANIFEST_PATH) {
    const resolved = path.resolve(manifestPath);
    delete require.cache[resolved];
    return { manifestPath: resolved, ...require(resolved) };
}

function sha256File(filePath) {
    return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function verifyManifestArtifactHashes(manifest) {
    const failures = [];
    for (const entry of [...manifest.ARTIFACTS].sort((a, b) => a.order - b.order)) {
        const filePath = path.join(MIGRATIONS_DIR, entry.file);
        if (!fs.existsSync(filePath)) {
            failures.push(`[${entry.order}] missing artifact file ${entry.file}`);
            continue;
        }
        if (sha256File(filePath) !== entry.checksum) failures.push(`[${entry.order}] checksum mismatch for ${entry.file}`);
    }
    if (failures.length) throw new Error(`Manifest artifact preflight failed before database access:\n${failures.join('\n')}`);
    return true;
}

function resolveStartupDbMode(env = process.env) {
    const explicit = String(env.STARTUP_DB_MODE ?? '').trim().toLowerCase();
    const isRenderHosted = String(env.RENDER ?? '').trim().toLowerCase() === 'true';
    const isProduction = String(env.NODE_ENV ?? '').trim().toLowerCase() === 'production'
        || isRenderHosted;
    if (explicit) {
        if (!['apply', 'verify'].includes(explicit)) {
            throw new Error(`Invalid STARTUP_DB_MODE "${explicit}"; expected "apply" or "verify".`);
        }
        if (isProduction && explicit !== 'verify') {
            throw new Error('Production and Render startup are verify-only; STARTUP_DB_MODE=apply is not permitted.');
        }
        return explicit;
    }
    return isProduction ? 'verify' : 'apply';
}

function resolveReleaseTarget(env = process.env, { allowLocal = false } = {}) {
    const raw = String(env.RELEASE_DATABASE_URL || env.DATABASE_URL || '').trim();
    if (!raw) throw new Error('RELEASE_DATABASE_URL or DATABASE_URL must be set.');
    const parsed = new URL(raw);
    const host = parsed.hostname;
    const database = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
    const isNeon = /\.neon\.tech$/i.test(host);
    const isLocal = ['localhost', '127.0.0.1', '::1', 'postgres'].includes(host);
    if (!isNeon && !isLocal) {
        throw new Error(`target host "${host}" is not a Neon endpoint; refusing (use a local disposable database with --allow-local).`);
    }
    if (isLocal && !allowLocal) {
        throw new Error(`target host "${host}" is local; pass --allow-local to confirm a disposable database.`);
    }
    return { raw, host, database, isNeon };
}

async function queryWithSavepoint(client, sql, params = []) {
    let useSavepoint = true;
    try {
        await client.query('SAVEPOINT release_controls_sp');
    } catch {
        // Not inside a transaction (auto-commit): a failed statement cannot poison later ones.
        useSavepoint = false;
    }
    try {
        const result = await client.query(sql, params);
        if (useSavepoint) {
            try { await client.query('RELEASE SAVEPOINT release_controls_sp'); } catch { /* ignore */ }
        }
        return result;
    } catch (error) {
        if (useSavepoint) {
            try { await client.query('ROLLBACK TO SAVEPOINT release_controls_sp'); } catch { /* ignore */ }
        }
        throw error;
    }
}

async function runNamedChecks(client, checkList) {
    const results = [];
    for (const check of checkList ?? []) {
        try {
            const result = await queryWithSavepoint(client, check.sql);
            const value = result.rows[0] ? Object.values(result.rows[0])[0] : null;
            results.push({ id: check.id, description: check.description, ok: value === true });
        } catch (error) {
            results.push({ id: check.id, description: check.description, ok: false, error: String(error?.message ?? error).slice(0, 300) });
        }
    }
    return results;
}

async function readLedgerRow(client, table, version) {
    const modeColumn = table === RELEASE_LEDGER_TABLE ? 'mode' : `'APPLIED' AS mode`;
    try {
        const result = await queryWithSavepoint(client, `SELECT migration_name, checksum_sha256, ${modeColumn}, applied_at FROM ${table} WHERE version = $1`, [version]);
        return result.rows[0] ?? null;
    } catch (error) {
        return { error: String(error?.message ?? error).slice(0, 200) };
    }
}

async function verifyReleaseRequirements(pool, {
    manifest = loadManifest(),
    logger = console,
    includeCoverage = false,
    verificationProfile = 'release',
} = {}) {
    if (!['release', 'startup'].includes(verificationProfile)) {
        throw new TypeError(`Invalid release verification profile "${verificationProfile}"; expected "release" or "startup".`);
    }
    const failures = [];
    const checks = [];
    const ledger = { release: [], delivery: [] };
    const client = await pool.connect();
    try {
        await client.query('BEGIN READ ONLY');
        for (const entry of manifest.ARTIFACTS) {
            const filePath = path.join(MIGRATIONS_DIR, entry.file);
            if (!fs.existsSync(filePath)) {
                failures.push(`[${entry.order}] missing artifact file ${entry.file}`);
            } else {
                const actual = sha256File(filePath);
                if (actual !== entry.checksum) {
                    failures.push(`[${entry.order}] checksum mismatch for ${entry.file} (file ${actual.slice(0, 12)}... != manifest ${String(entry.checksum).slice(0, 12)}...)`);
                }
            }
            const table = entry.ledger === 'release' ? RELEASE_LEDGER_TABLE : 'delivery_migration_history';
            const row = await readLedgerRow(client, table, entry.version);
            if (!row) failures.push(`[${entry.order}] ${table} row missing (v${entry.version}); not applied or reconciled`);
            else if (row.error) failures.push(`[${entry.order}] ${table} unreadable: ${row.error}`);
            else {
                if (row.migration_name !== entry.file) failures.push(`[${entry.order}] ${table} name mismatch (${row.migration_name})`);
                if (String(row.checksum_sha256).trim() !== entry.checksum) failures.push(`[${entry.order}] ${table} checksum mismatch`);
                ledger[entry.ledger].push({ order: entry.order, version: entry.version, name: row.migration_name, mode: row.mode, applied_at: row.applied_at });
            }
            checks.push(...await runNamedChecks(client, entry.checks));
        }
        // Keep the frozen all-CLOSED assertion for explicit release verification,
        // but do not make normal service availability depend on a runtime switch.
        // Startup still validates the exact canonical registry and legal states.
        const extraChecks = verificationProfile === 'startup'
            ? manifest.EXTRA_CHECKS.filter((check) => check.id !== 'runtime-gates-closed')
            : manifest.EXTRA_CHECKS;
        checks.push(...await runNamedChecks(client, extraChecks));
        if (verificationProfile === 'startup') {
            checks.push(...await runNamedChecks(client, [STARTUP_RUNTIME_GATE_REGISTRY_CHECK]));
        }
        if (includeCoverage) {
            // Local Alpha verify-only startup: also prove every object guaranteed by
            // the legacy apply chain is present. This is the schema coverage matrix's
            // "explicitly verified" enforcement. Strictly read-only.
            checks.push(...await runNamedChecks(client, COVERAGE_CHECKS));
        }
        for (const check of checks) {
            if (!check.ok) failures.push(`check ${check.id}${check.error ? ` error: ${check.error}` : ''}`);
        }
        await client.query('ROLLBACK');
    } catch (error) {
        try { await client.query('ROLLBACK'); } catch { /* ignore */ }
        failures.push(`verification query failure: ${String(error?.message ?? error).slice(0, 300)}`);
    } finally {
        client.release();
    }
    if (failures.length === 0 && logger && typeof logger.log === 'function') {
        logger.log(`[ReleaseControls] verification passed (${manifest.ARTIFACTS.length} artifacts, ${checks.length} checks)`);
    }
    return {
        ok: failures.length === 0,
        failures,
        checks,
        coverageChecks: includeCoverage ? COVERAGE_CHECKS.length : 0,
        ledger,
        releaseId: manifest.RELEASE_ID,
        manifestPath: manifest.manifestPath,
    };
}

module.exports = {
    MANIFEST_PATH,
    MIGRATIONS_DIR,
    RELEASE_LEDGER_TABLE,
    RELEASE_LEDGER_DDL,
    STARTUP_RUNTIME_GATE_REGISTRY_CHECK,
    loadManifest,
    sha256File,
    verifyManifestArtifactHashes,
    resolveStartupDbMode,
    resolveReleaseTarget,
    queryWithSavepoint,
    runNamedChecks,
    verifyReleaseRequirements,
};
