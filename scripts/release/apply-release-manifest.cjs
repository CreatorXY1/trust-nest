'use strict';

/**
 * Store Hub Stage 6 - S6-03 operator-run release manifest runner (Option C) and verifier.
 *
 * Usage:
 *   node scripts/release/apply-release-manifest.cjs --verify [--allow-local] [--manifest <path>]
 *   node scripts/release/apply-release-manifest.cjs --apply [--dry-run] [--allow-local] [--manifest <path>] [--release-id <id>]
 *   node scripts/release/apply-release-manifest.cjs --reconcile [--allow-local] [--release-id <id>]
 *   Hosted writes additionally require --allow-hosted-write --backup-evidence <json>.
 *   An allowlisted bounded solo-maintainer release additionally requires
 *   --allow-solo-maintainer-exception and its exact candidate manifest.
 *
 * Exit codes: 0 = success, 1 = control failure, 2 = usage/target refusal.
 * Never prints credentials; prints host and database only.
 */

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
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
const {
    assertSoloEligibleManifest,
    getSoloSourcePaths,
    getSoloReleaseProfile,
    TIMER_RELEASE_ID,
    READINESS_RELEASE_ID,
    assertMutationCandidateCountsUnchanged,
    getReadOnlyMutationQueries,
    validateSoloMaintainerEvidence,
} = require('./soloMaintainerReleaseControls.cjs');

const ADVISORY_LOCK_KEY = 60320260930;
const MIGRATIONS_DIR = path.resolve(__dirname, '../migrations');
const REPO_ROOT = path.resolve(__dirname, '../..');

function parseArgs(argv) {
    const options = { verify: false, apply: false, reconcile: false, dryRun: false, allowLocal: false, allowHostedWrite: false, allowSoloMaintainerException: false, backupEvidence: null, manifest: null, releaseId: null };
    for (let index = 0; index < argv.length; index += 1) {
        const arg = argv[index];
        if (arg === '--verify') options.verify = true;
        else if (arg === '--apply') options.apply = true;
        else if (arg === '--reconcile') options.reconcile = true;
        else if (arg === '--dry-run') options.dryRun = true;
        else if (arg === '--allow-local') options.allowLocal = true;
        else if (arg === '--allow-hosted-write') options.allowHostedWrite = true;
        else if (arg === '--allow-solo-maintainer-exception') options.allowSoloMaintainerException = true;
        else if (arg === '--backup-evidence') options.backupEvidence = argv[++index];
        else if (arg === '--manifest') options.manifest = argv[++index];
        else if (arg === '--release-id') options.releaseId = argv[++index];
        else { console.error(`REFUSED: unknown argument ${arg}`); process.exit(2); }
    }
    const actions = [options.verify, options.apply, options.reconcile].filter(Boolean).length;
    if (actions !== 1) { console.error('REFUSED: choose exactly one of --verify, --apply, --reconcile.'); process.exit(2); }
    if (options.dryRun && !options.apply) { console.error('REFUSED: --dry-run is only valid with --apply.'); process.exit(2); }
    if (options.allowSoloMaintainerException && (!options.apply || options.reconcile || options.dryRun)) {
        console.error('REFUSED: --allow-solo-maintainer-exception is valid only for a hosted --apply, never --verify, --reconcile, or --dry-run.');
        process.exit(2);
    }
    if (options.allowSoloMaintainerException) {
        const candidateManifestPaths = [
            path.resolve(__dirname, 'release-manifest-v4-admin-candidate.cjs'),
            path.resolve(__dirname, 'release-manifest-v3-readiness-candidate.cjs'),
            path.resolve(__dirname, 'release-manifest-v5-catalog-authoritative-candidate.cjs'),
            path.resolve(__dirname, 'release-manifest-v6-global-escrow-fee-candidate.cjs'),
            path.resolve(__dirname, 'release-manifest-v7-store-hub-audit-actor-fk-candidate.cjs'),
            path.resolve(__dirname, 'release-manifest-v11-seller-catalog-repair-candidate.cjs'),
            path.resolve(__dirname, 'release-manifest-v12-seller-catalog-forward-repair-candidate.cjs'),
            path.resolve(__dirname, 'release-manifest-v13-store-hub-invitation-redeemer-repair-candidate.cjs'),
            path.resolve(__dirname, 'release-manifest-v14-store-hub-payout-method-repair-candidate.cjs'),
            path.resolve(__dirname, 'release-manifest-v15-store-hub-manager-payout-candidate.cjs'),
            path.resolve(__dirname, 'release-manifest-v16-notifications-type-check-candidate.cjs'),
            path.resolve(__dirname, 'release-manifest-v17-notifications-type-check-repair-candidate.cjs'),
            path.resolve(__dirname, 'release-manifest-v10-escrow-review-timer-candidate.cjs'),
        ];
        if (!options.manifest) {
            console.error('REFUSED: solo-maintainer mode requires an explicitly allowlisted candidate manifest; the default manifest is the active v2 runtime manifest.');
            process.exit(2);
        }
        if (!candidateManifestPaths.includes(path.resolve(options.manifest))) {
            console.error('REFUSED: solo-maintainer mode accepts only an explicitly allowlisted candidate manifest; do not pass the active v2 runtime manifest.');
            process.exit(2);
        }
    }
    return options;
}

function sha256File(filePath) {
    return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function requireEvidenceString(value, label) {
    if (typeof value !== 'string' || !value.trim()) throw new Error(`${label} is required.`);
    return value.trim();
}

function getCurrentCommitSha() {
    const result = spawnSync('git', ['rev-parse', '--verify', 'HEAD'], { cwd: REPO_ROOT, encoding: 'utf8', windowsHide: true });
    if (result.error || result.status !== 0) throw new Error('cannot resolve the current Git commit for solo-maintainer release binding.');
    return String(result.stdout ?? '').trim();
}

function assertSoloSourceTreeClean(manifest) {
    const readinessMode = manifest.RELEASE_ID === READINESS_RELEASE_ID;
    const timerMode = manifest.RELEASE_ID === TIMER_RELEASE_ID;
    const notificationTypeMode = manifest.RELEASE_ID === 'trustnest-notifications-type-check-candidate-20261025'
        || manifest.RELEASE_ID === 'trustnest-notifications-type-check-repair-candidate-20261026';
    const sellerCatalogRepairMode = manifest.RELEASE_ID === 'trustnest-store-hub-seller-catalog-repair-candidate-20261020'
        || manifest.RELEASE_ID === 'trustnest-store-hub-seller-catalog-forward-repair-candidate-20261020'
        || manifest.RELEASE_ID === 'trustnest-store-hub-invitation-redeemer-forward-repair-candidate-20261020'
        || manifest.RELEASE_ID === 'trustnest-store-hub-payout-method-contract-repair-candidate-20261020';
    const trackedPaths = [
        ...(readinessMode || timerMode || sellerCatalogRepairMode || notificationTypeMode ? getSoloSourcePaths(manifest) : []),
        manifest.manifestPath,
        path.resolve(__dirname, 'release-manifest.cjs'),
        ...(readinessMode ? [] : [path.resolve(__dirname, 'release-manifest-v3-candidate.cjs')]),
        path.resolve(__dirname, 'apply-release-manifest.cjs'),
        path.resolve(__dirname, 'soloMaintainerReleaseControls.cjs'),
        path.resolve(REPO_ROOT, 'backend/src/database/releaseControls.cjs'),
        path.resolve(REPO_ROOT, 'Delivery/Store_Hub_Stage_6_S6-03_Release_Control_Definition.md'),
        path.resolve(REPO_ROOT, 'Delivery/Store_Hub_Hosted_Release_PgDump_Recovery_Amendment_2026-10-13.md'),
        ...manifest.ARTIFACTS.map((entry) => path.join(MIGRATIONS_DIR, entry.file)),
    ]
        .map((filePath) => path.relative(REPO_ROOT, path.resolve(filePath)));
    const tracked = spawnSync('git', ['ls-files', '--error-unmatch', '--', ...trackedPaths], { cwd: REPO_ROOT, encoding: 'utf8', windowsHide: true });
    if (tracked.error || tracked.status !== 0) throw new Error('solo-maintainer manifest and every migration artifact must be tracked by Git.');
    const diff = spawnSync('git', ['diff', '--quiet', 'HEAD', '--', ...trackedPaths], { cwd: REPO_ROOT, encoding: 'utf8', windowsHide: true });
    if (diff.error || diff.status !== 0) throw new Error('solo-maintainer manifest or migration artifact has uncommitted changes.');
    return true;
}

function validateHostedBackupEvidence(evidencePath, target, manifest, releaseId, options) {
    const absoluteEvidencePath = path.resolve(evidencePath);
    let evidence;
    try {
        evidence = JSON.parse(fs.readFileSync(absoluteEvidencePath, 'utf8'));
    } catch (error) {
        throw new Error(`backup evidence cannot be read as JSON (${String(error?.message ?? error).slice(0, 160)}).`);
    }
    const soloMode = typeof evidence.approvalMode === 'string' && evidence.approvalMode.startsWith('SOLO_MAINTAINER_BOUNDED_');
    if (evidence.approvalMode !== undefined && !soloMode) throw new Error('backup evidence approvalMode is unsupported.');
    if (soloMode !== options.allowSoloMaintainerException) {
        throw new Error(soloMode
            ? 'solo-maintainer evidence requires --allow-solo-maintainer-exception.'
            : '--allow-solo-maintainer-exception requires schemaVersion 2 solo-maintainer evidence.');
    }
    if ((!soloMode && evidence.schemaVersion !== 1) || (soloMode && evidence.schemaVersion !== 2)) {
        throw new Error(soloMode ? 'solo-maintainer backup evidence schemaVersion must be 2.' : 'backup evidence schemaVersion must be 1.');
    }
    if (evidence.releaseId !== releaseId) throw new Error('backup evidence releaseId does not match this release.');
    const manifestHash = sha256File(manifest.manifestPath);
    if (String(evidence.manifestSha256 ?? '').toLowerCase() !== manifestHash) throw new Error('backup evidence manifestSha256 does not match the selected manifest bytes.');
    if (String(evidence.target?.host ?? '').toLowerCase() !== target.host.toLowerCase()
        || String(evidence.target?.database ?? '') !== target.database) {
        throw new Error('backup evidence target does not match the resolved hosted database target.');
    }

    const windowStart = Date.parse(requireEvidenceString(evidence.releaseWindow?.startAt, 'releaseWindow.startAt'));
    const windowEnd = Date.parse(requireEvidenceString(evidence.releaseWindow?.endAt, 'releaseWindow.endAt'));
    const now = Date.now();
    if (!Number.isFinite(windowStart) || !Number.isFinite(windowEnd) || windowStart >= windowEnd || now < windowStart || now > windowEnd) {
        throw new Error('current time is outside the approved release window in backup evidence.');
    }

    const backupCreatedAt = Date.parse(requireEvidenceString(evidence.backup?.createdAt, 'backup.createdAt'));
    if (!Number.isFinite(backupCreatedAt) || backupCreatedAt > now || now - backupCreatedAt > 24 * 60 * 60 * 1000) {
        throw new Error('backup.createdAt must be within 24 hours before this hosted write and cannot be in the future.');
    }
    const backupRelativePath = requireEvidenceString(evidence.backup?.file, 'backup.file');
    if (path.isAbsolute(backupRelativePath)) throw new Error('backup.file must be relative to the evidence JSON file.');
    const evidenceDirectory = path.dirname(absoluteEvidencePath);
    const dumpPath = path.resolve(evidenceDirectory, backupRelativePath);
    const relativeDumpPath = path.relative(evidenceDirectory, dumpPath);
    if (relativeDumpPath === '..' || relativeDumpPath.startsWith(`..${path.sep}`)) throw new Error('backup.file must remain inside the evidence directory.');
    if (!fs.existsSync(dumpPath) || !fs.statSync(dumpPath).isFile()) throw new Error('the backup dump file referenced by evidence is unavailable.');
    if (fs.statSync(dumpPath).size < 1) throw new Error('the backup dump file is empty.');
    const actualDumpHash = sha256File(dumpPath);
    if (String(evidence.backup?.sha256 ?? '').toLowerCase() !== actualDumpHash) throw new Error('backup SHA-256 does not match the referenced dump file.');
    if (evidence.backup?.format !== 'custom') throw new Error('backup format must be PostgreSQL custom format.');
    const restoreList = spawnSync(process.env.PG_RESTORE_BIN || 'pg_restore', ['--list', dumpPath], { encoding: 'utf8', windowsHide: true, maxBuffer: 8 * 1024 * 1024 });
    if (restoreList.error || restoreList.status !== 0) throw new Error('pg_restore --list failed for the referenced dump.');
    const archiveEntries = String(restoreList.stdout ?? '').split(/\r?\n/).filter((line) => line.trim() && !line.trimStart().startsWith(';')).length;
    if (archiveEntries < 1 || Number(evidence.backup?.archiveEntryCount) !== archiveEntries) throw new Error('backup archive entry count does not match pg_restore --list output.');

    const restoreCompletedAt = Date.parse(requireEvidenceString(evidence.restore?.completedAt, 'restore.completedAt'));
    if (evidence.restore?.status !== 'PASS' || evidence.restore?.isolated !== true
        || !Number.isFinite(restoreCompletedAt) || restoreCompletedAt < backupCreatedAt || restoreCompletedAt > now
        || String(evidence.restore?.sourceDumpSha256 ?? '').toLowerCase() !== actualDumpHash) {
        throw new Error('evidence must record a successful isolated restore of this exact dump, completed before now.');
    }
    const restoredHost = requireEvidenceString(evidence.restore?.targetHost, 'restore.targetHost').toLowerCase();
    const restoredDatabase = requireEvidenceString(evidence.restore?.targetDatabase, 'restore.targetDatabase');
    if (!['localhost', '127.0.0.1', '::1', 'postgres'].includes(restoredHost)
        || (restoredHost === target.host.toLowerCase() && restoredDatabase === target.database)) {
        throw new Error('restore target must be an isolated local/disposable PostgreSQL target, not a hosted database.');
    }
    requireEvidenceString(evidence.restore?.evidenceReference, 'restore.evidenceReference');

    let approvalSummary;
    if (soloMode) {
        const commitSha = getCurrentCommitSha();
        const sourceTreeClean = assertSoloSourceTreeClean(manifest);
        approvalSummary = validateSoloMaintainerEvidence(evidence, {
            allowSoloFlag: options.allowSoloMaintainerException,
            releaseId,
            manifestHash,
            target,
            manifest,
            now,
            currentCommitSha: commitSha,
            sourceTreeClean,
        });
    } else {
        const roles = ['releaseOperator', 'independentReviewer', 'rollbackDecisionOwner', 'supportRecoveryOwner', 'auditReviewer'];
        const names = {};
        for (const role of roles) {
            const approval = evidence.approvals?.[role];
            names[role] = requireEvidenceString(approval?.name, `approvals.${role}.name`);
            if (approval?.decision !== 'APPROVED') throw new Error(`approvals.${role}.decision must be APPROVED.`);
            requireEvidenceString(approval?.evidenceReference, `approvals.${role}.evidenceReference`);
        }
        requireEvidenceString(evidence.approvals?.approvalReference, 'approvals.approvalReference');
        if (names.releaseOperator.toLowerCase() === names.independentReviewer.toLowerCase()
            || names.releaseOperator.toLowerCase() === names.auditReviewer.toLowerCase()) {
            throw new Error('independent reviewer and audit reviewer must each be different from the release operator.');
        }
        approvalSummary = { mode: 'MULTI_PERSON' };
    }
    return { dumpSha256: actualDumpHash, archiveEntries, targetHost: target.host, targetDatabase: target.database, approvalMode: approvalSummary.mode };
}

async function runSoloReleasePreflight(client, candidateManifest, baseManifest) {
    assertSoloEligibleManifest(candidateManifest);
    const profile = getSoloReleaseProfile(candidateManifest);
    await client.query('BEGIN READ ONLY');
    try {
        for (const entry of baseManifest.ARTIFACTS) {
            const table = entry.ledger === 'release' ? 'release_migration_history' : 'delivery_migration_history';
            const rowResult = await client.query(`SELECT migration_name, checksum_sha256 FROM ${table} WHERE version = $1`, [entry.version]);
            const row = rowResult.rows[0];
            if (!row || row.migration_name !== entry.file || String(row.checksum_sha256).trim() !== entry.checksum) {
                throw new Error(`solo preflight requires exact existing ledger evidence for base artifact ${entry.order} (${entry.file}).`);
            }
            const checkResults = await runNamedChecks(client, entry.checks);
            const failed = checkResults.filter((check) => !check.ok);
            if (failed.length) throw new Error(`solo preflight base checks failed for artifact ${entry.order}: ${failed.map((check) => check.id).join(', ')}.`);
        }
        const extraChecks = profile.extraChecks ?? baseManifest.EXTRA_CHECKS;
        const extraFailures = (await runNamedChecks(client, extraChecks)).filter((check) => !check.ok);
        if (extraFailures.length) throw new Error(`solo preflight base extra checks failed: ${extraFailures.map((check) => check.id).join(', ')}.`);
        const counts = await readMutationCandidateCounts(client, candidateManifest);
        await client.query('COMMIT');
        return counts;
    } catch (error) {
        try { await client.query('ROLLBACK'); } catch { /* ignore */ }
        throw error;
    }
}

async function readMutationCandidateCounts(client, manifest) {
    const queries = getReadOnlyMutationQueries(manifest.MUTATIONS);
    const counts = [];
    for (const item of queries) {
        const result = await client.query(item.sql);
        const raw = result.rows[0]?.candidates;
        if (raw === undefined || !/^\d+$/.test(String(raw))) throw new Error(`mutation candidate ${item.id} did not return an integer candidates value.`);
        counts.push({ id: item.id, count: BigInt(String(raw)).toString() });
    }
    return counts;
}

async function assertSoloMutationCandidatesUnchanged(pool, manifest, baseline) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN READ ONLY');
        const counts = await readMutationCandidateCounts(client, manifest);
        await client.query('ROLLBACK');
        return assertMutationCandidateCountsUnchanged(baseline, counts);
    } catch (error) {
        try { await client.query('ROLLBACK'); } catch { /* ignore */ }
        throw error;
    } finally {
        client.release();
    }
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
    let soloMutationBaseline = null;
    try {
        await client.query('SELECT pg_advisory_lock($1::bigint)', [ADVISORY_LOCK_KEY]);
        const baseManifest = options.allowSoloMaintainerException ? loadManifest() : null;
        if (options.allowSoloMaintainerException) {
            soloMutationBaseline = await runSoloReleasePreflight(client, manifest, baseManifest);
            for (const item of soloMutationBaseline) console.log(`[ReleaseRunner] solo mutation-candidate baseline ${item.id}=${item.count}`);
            console.log(`[ReleaseRunner] solo bounded reconciliation preflight PASS (base artifacts ${baseManifest.ARTIFACTS.length} verified; allowlisted candidate artifacts may apply; baseline counts recorded)`);
        }
        if (!options.dryRun && !options.allowSoloMaintainerException) await client.query(RELEASE_LEDGER_DDL);
        for (const entry of [...manifest.ARTIFACTS].sort((a, b) => a.order - b.order)) {
            if (options.allowSoloMaintainerException && entry.order <= baseManifest.ARTIFACTS.length) {
                summary.push(`[${entry.order}] ${entry.file}: existing base artifact verified; not reapplied in solo mode`);
                continue;
            }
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
    return { summary, soloMutationBaseline };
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
    if (options.allowSoloMaintainerException && !target.isNeon) {
        console.error('[ReleaseRunner] REFUSED: solo-maintainer exception is limited to the allowlisted hosted Neon schema release.');
        process.exit(2);
    }
    const manifest = loadManifest(options.manifest ?? undefined);
    try {
        verifyManifestArtifactHashes(manifest);
    } catch (error) {
        console.error(`[ReleaseRunner] REFUSED: ${error.message}`);
        process.exit(1);
    }
    if (target.isNeon && ((options.apply && !options.dryRun) || options.reconcile)) {
        if (!options.allowHostedWrite) {
            console.error('[ReleaseRunner] REFUSED: hosted writes require the reviewed hosted-write authorization control (--allow-hosted-write).');
            process.exit(2);
        }
        if (!options.backupEvidence) {
            console.error('[ReleaseRunner] REFUSED: hosted writes require --backup-evidence with release-bound pg_dump, isolated-restore, target, approval, and release-window evidence.');
            process.exit(2);
        }
        try {
            const releaseId = options.releaseId || manifest.RELEASE_ID;
            const evidenceSummary = validateHostedBackupEvidence(options.backupEvidence, target, manifest, releaseId, options);
            console.log(`[ReleaseRunner] backup/restore evidence PASS (mode=${evidenceSummary.approvalMode}; target host=${evidenceSummary.targetHost} database=${evidenceSummary.targetDatabase}; archive entries=${evidenceSummary.archiveEntries}; sha256=${evidenceSummary.dumpSha256})`);
        } catch (error) {
            console.error(`[ReleaseRunner] REFUSED: hosted backup/restore evidence failed validation: ${error.message}`);
            process.exit(2);
        }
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
        let summary;
        let soloMutationBaseline = null;
        if (options.reconcile) {
            summary = await runReconcile(pool, manifest, options);
        } else {
            const applyResult = await runApply(pool, manifest, options);
            summary = applyResult.summary;
            soloMutationBaseline = applyResult.soloMutationBaseline;
        }
        for (const line of summary) console.log(`[ReleaseRunner] ${line}`);
        if (options.dryRun) {
            console.log('[ReleaseRunner] dry run complete; no writes performed.');
            return;
        }
        const verification = await verifyReleaseRequirements(pool, { manifest });
        for (const failure of verification.failures) console.log(`[ReleaseRunner] [FAIL] ${failure}`);
        if (options.allowSoloMaintainerException) {
            const mutationCounts = await assertSoloMutationCandidatesUnchanged(pool, manifest, soloMutationBaseline);
            for (const item of mutationCounts) console.log(`[ReleaseRunner] post-apply solo mutation-candidate unchanged ${item.id}=${item.count}`);
        }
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
