'use strict';

/**
 * Store Hub Stage 6 - S6-03 operator-run release manifest runner (Option C) and verifier.
 *
 * Usage:
 *   node scripts/release/apply-release-manifest.cjs --verify [--allow-local] [--manifest <path>]
 *   node scripts/release/apply-release-manifest.cjs --apply [--dry-run] [--allow-local] [--release-id <id>]
 *   node scripts/release/apply-release-manifest.cjs --reconcile [--allow-local] [--release-id <id>]
 *
 * Exit codes: 0 = success, 1 = control failure, 2 = usage/target refusal.
 * Never prints credentials; prints host and database only.
 */

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
require('dotenv').config();
const { Pool } = require('pg');
const {
    loadManifest,
    verifyManifestArtifactHashes,
    verifyReleaseRequirements,
    resolveReleaseTarget,
    runNamedChecks,
    RELEASE_LEDGER_DDL,
} = require('../../backend/src/database/releaseControls.cjs');
const { applyDeliveryFoundationMigration } = require('../../backend/src/database/applyDeliveryFoundationMigration.cjs');
const { applyDeliveryDomainMigration } = require('../../backend/src/database/applyDeliveryDomainMigration.cjs');

const ADVISORY_LOCK_KEY = 60320260930;
const MIGRATIONS_DIR = path.resolve(__dirname, '../migrations');

function parseArgs(argv) {
    const options = { verify: false, apply: false, reconcile: false, dryRun: false, allowLocal: false, allowHostedWrite: Boolean(process.env.ALLOW_HOSTED_RELEASE_APPLY), manifest: null, releaseId: null };
    for (let index = 0; index < argv.length; index += 1) {
        const arg = argv[index];
        if (arg === '--verify') options.verify = true;
        else if (arg === '--apply') options.apply = true;
        else if (arg === '--reconcile') options.reconcile = true;
        else if (arg === '--dry-run') options.dryRun = true;
        else if (arg === '--allow-local') options.allowLocal = true;
        else if (arg === '--allow-hosted-write') options.allowHostedWrite = true;
        else if (arg === '--manifest') options.manifest = argv[++index];
        else if (arg === '--release-id') options.releaseId = argv[++index];
        else { console.error(`REFUSED: unknown argument ${arg}`); process.exit(2); }
    }
    const actions = [options.verify, options.apply, options.reconcile].filter(Boolean).length;
    if (actions !== 1) { console.error('REFUSED: choose exactly one of --verify, --apply, --reconcile.'); process.exit(2); }
    if (options.dryRun && !options.apply) { console.error('REFUSED: --dry-run is only valid with --apply.'); process.exit(2); }
    return options;
}

async function readRow(client, version) {
    const result = await client.query('SELECT migration_name, checksum_sha256, mode FROM release_migration_history WHERE version = $1', [version]);
    return result.rows[0] ?? null;
}

async function readRowSafe(client, version) {
    try { return await readRow(client, version); } catch { return null; }
}

async function insertRow(client, entry, mode, releaseId, note) {
    await client.query(
        `INSERT INTO release_migration_history (version, migration_name, checksum_sha256, mode, release_id, applied_by, note)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [entry.version, entry.file, entry.checksum, mode, releaseId, os.userInfo().username || 'operator', note ?? null]
    );
}

async function runApply(pool, manifest, options) {
    const releaseId = options.releaseId || manifest.RELEASE_ID;
    const client = await pool.connect();
    const summary = [];
    try {
        await client.query('SELECT pg_advisory_lock($1::bigint)', [ADVISORY_LOCK_KEY]);
        if (!options.dryRun) await client.query(RELEASE_LEDGER_DDL);
        for (const entry of [...manifest.ARTIFACTS].sort((a, b) => a.order - b.order)) {
            if (entry.handledBy === 'delivery-wrappers') {
                if (options.dryRun) { summary.push(`[${entry.order}] ${entry.file}: wrapper-handled (dry run)`); continue; }
                const result = entry.version === 2026092501
                    ? await applyDeliveryFoundationMigration(pool)
                    : await applyDeliveryDomainMigration(pool);
                summary.push(`[${entry.order}] ${entry.file}: wrapper ${result?.applied ? 'APPLIED' : 'verified (already recorded)'}`);
                continue;
            }
            const existing = options.dryRun ? await readRowSafe(client, entry.version) : await readRow(client, entry.version);
            if (existing) {
                if (existing.migration_name !== entry.file || String(existing.checksum_sha256).trim() !== entry.checksum) {
                    throw new Error(`[${entry.order}] release ledger conflict for v${entry.version}`);
                }
                summary.push(`[${entry.order}] ${entry.file}: already recorded (${existing.mode})`);
                continue;
            }
            if (options.dryRun) { summary.push(`[${entry.order}] ${entry.file}: PENDING (dry run)`); continue; }
            const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, entry.file), 'utf8');
            await client.query(sql);
            await insertRow(client, entry, 'APPLIED', releaseId, 'runner apply');
            summary.push(`[${entry.order}] ${entry.file}: APPLIED and recorded (v${entry.version})`);
        }
    } finally {
        try { await client.query('SELECT pg_advisory_unlock($1::bigint)', [ADVISORY_LOCK_KEY]); } catch { /* ignore */ }
        client.release();
    }
    return summary;
}

async function runReconcile(pool, manifest, options) {
    const releaseId = options.releaseId || `${manifest.RELEASE_ID}-reconcile`;
    const client = await pool.connect();
    const summary = [];
    try {
        await client.query('SELECT pg_advisory_lock($1::bigint)', [ADVISORY_LOCK_KEY]);
        await client.query(RELEASE_LEDGER_DDL);
        for (const entry of [...manifest.ARTIFACTS].sort((a, b) => a.order - b.order)) {
            if (entry.ledger !== 'release' || !entry.allowReconcile) continue;
            const existing = await readRow(client, entry.version);
            if (existing) { summary.push(`[${entry.order}] ${entry.file}: already recorded (${existing.mode})`); continue; }
            const results = await runNamedChecks(client, entry.checks);
            const failed = results.filter((result) => !result.ok);
            if (failed.length) {
                throw new Error(`[${entry.order}] cannot reconcile ${entry.file}: object checks failed (${failed.map((item) => item.id).join(', ')}); refusing to fabricate history`);
            }
            await insertRow(client, entry, 'RECONCILED', releaseId, 'baseline reconciliation per Stage 6 S6-03 R1.4; evidence: Stage 6 preflight catalog verification (2026-09-30)');
            summary.push(`[${entry.order}] ${entry.file}: RECONCILED (object checks passed; no apply time fabricated)`);
        }
    } finally {
        try { await client.query('SELECT pg_advisory_unlock($1::bigint)', [ADVISORY_LOCK_KEY]); } catch { /* ignore */ }
        client.release();
    }
    return summary;
}

async function main() {
    const options = parseArgs(process.argv.slice(2));
    let target;
    try {
        target = resolveReleaseTarget(process.env, { allowLocal: options.allowLocal });
    } catch (error) {
        console.error(`REFUSED: ${error.message}`);
        process.exit(2);
    }
    const manifest = loadManifest(options.manifest ?? undefined);
    try {
        verifyManifestArtifactHashes(manifest);
    } catch (error) {
        console.error(`[ReleaseRunner] REFUSED: ${error.message}`);
        process.exit(1);
    }
    if (target.isNeon && ((options.apply && !options.dryRun) || options.reconcile) && !options.allowHostedWrite) {
        console.error('[ReleaseRunner] REFUSED: hosted writes are disabled until S6-02 evidence, named approvals, and the approved release window are recorded and a reviewed hosted-write authorization control is enabled (pass --allow-hosted-write to authorize).');
        process.exit(2);
    }
    console.log(`[ReleaseRunner] target host=${target.host} database=${target.database} manifest=${manifest.manifestPath}`);
    const pool = new Pool({ connectionString: target.raw, ssl: target.isNeon ? { rejectUnauthorized: false } : undefined, max: 4, connectionTimeoutMillis: 20000 });
    try {
        if (options.verify) {
            const verification = await verifyReleaseRequirements(pool, { manifest });
            for (const check of verification.checks) console.log(`[ReleaseRunner] ${check.ok ? '[ok]' : '[FAIL]'} ${check.id}`);
            for (const failure of verification.failures) console.log(`[ReleaseRunner] [FAIL] ${failure}`);
            console.log(verification.ok ? '[ReleaseRunner] verify PASS' : '[ReleaseRunner] verify FAIL');
            process.exitCode = verification.ok ? 0 : 1;
            return;
        }
        const summary = options.reconcile ? await runReconcile(pool, manifest, options) : await runApply(pool, manifest, options);
        for (const line of summary) console.log(`[ReleaseRunner] ${line}`);
        if (options.dryRun) {
            console.log('[ReleaseRunner] dry run complete; no writes performed.');
            return;
        }
        const verification = await verifyReleaseRequirements(pool, { manifest });
        for (const failure of verification.failures) console.log(`[ReleaseRunner] [FAIL] ${failure}`);
        console.log(verification.ok ? '[ReleaseRunner] post-apply verify PASS' : '[ReleaseRunner] post-apply verify FAIL');
        process.exitCode = verification.ok ? 0 : 1;
    } finally {
        await pool.end();
    }
}

main().catch((error) => {
    console.error(`[ReleaseRunner] ${String(error?.message ?? error)}`);
    process.exitCode = 1;
});
