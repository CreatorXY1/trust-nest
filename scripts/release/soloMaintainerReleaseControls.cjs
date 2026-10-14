'use strict';

const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const SOLO_RELEASE_ID = 'trustnest-admin-team-payout-candidate-20261014';
const MAX_RELEASE_WINDOW_MS = 4 * 60 * 60 * 1000;
const MAX_T0_AGE_MS = 15 * 60 * 1000;
const BASE_MANIFEST_PATH = path.resolve(__dirname, 'release-manifest.cjs');
const CANDIDATE_MANIFEST_PATH = path.resolve(__dirname, 'release-manifest-v4-admin-candidate.cjs');
const v3 = require('./release-manifest-v3-candidate.cjs');
const READINESS_RELEASE_ID = 'trustnest-seller-delivery-readiness-candidate-20261014';
const READINESS_MANIFEST_PATH = path.resolve(__dirname, 'release-manifest-v3-readiness-candidate.cjs');
const READINESS_MANIFEST_SHA256 = '8d6cc98a336eaaab3085b574538f8e6ef499eecafc6c93ee62d61a244536c3d5';
const READINESS_SOURCE_COMMIT_SHA = '171b4d23c13965929c7eef6fbee202eba59dddd8';
const READINESS_TARGET = { host: 'ep-cold-mud-ani215qb.c-6.us-east-1.aws.neon.tech', database: 'neondb' };
const CATALOG_RELEASE_ID = 'trustnest-store-hub-catalog-authoritative-candidate-20261014';
const CATALOG_MANIFEST_PATH = path.resolve(__dirname, 'release-manifest-v5-catalog-authoritative-candidate.cjs');
const CATALOG_MANIFEST_SHA256 = 'a9068920012cf688bfc809a34b40e39e25ff593b6ea6e6b664ad6ac47da5a357';
const CATALOG_SOURCE_COMMIT_SHA = '4339734ae307bf3de27bd5f84d4561709d03e3fb';
const SOLO_ARTIFACTS = [
    ...v3.ARTIFACTS.slice(13).map(({ order, version, file, checksum, ledger, handledBy, allowReconcile }) => ({ order, version, file, checksum, ledger, handledBy, allowReconcile })),
    { order: 17, version: 2026101401, file: '20261011_admin_team_structure.sql', checksum: '1823bfecda08b0eb7075f377289cc29af40c293434ebda68119e746899411f23' },
    { order: 18, version: 2026101402, file: '20261014_admin_finance_payout_permission_backfill.sql', checksum: '24b18833b0f96103ad8ec6d87a33581be9894e9196b45308d23a39a2c23ad60b' },
];
const READINESS_SOLO_ARTIFACTS = [
    {
        order: 14,
        version: 2026101403,
        file: '20261014_store_hub_readiness_schema_reconciliation.sql',
        checksum: '69199c2711bc8b735823fa79b9f38d679b6322fb783f62e8b64246f71b85163f',
        ledger: 'release',
        handledBy: 'runner',
        allowReconcile: false,
    },
];
const CATALOG_SOLO_ARTIFACTS = [
    ...READINESS_SOLO_ARTIFACTS,
    {
        order: 15,
        version: 2026101404,
        file: '20261014_store_hub_catalog_authoritative_product_data.sql',
        checksum: 'd1dd11d9102379faad6b7e9dce65c06b496af9730f6c51c9661072c65b6468ba',
        ledger: 'release',
        handledBy: 'runner',
        allowReconcile: false,
    },
];

const SOLO_PROFILES = [
    {
        releaseId: SOLO_RELEASE_ID,
        approvalMode: 'SOLO_MAINTAINER_BOUNDED_ADMIN_RECONCILIATION',
        manifestPath: CANDIDATE_MANIFEST_PATH,
        artifacts: SOLO_ARTIFACTS,
        sourcePaths: [CANDIDATE_MANIFEST_PATH, path.resolve(__dirname, 'release-manifest-v3-candidate.cjs')],
    },
    {
        releaseId: READINESS_RELEASE_ID,
        approvalMode: 'SOLO_MAINTAINER_BOUNDED_SELLER_DELIVERY_READINESS',
        manifestPath: READINESS_MANIFEST_PATH,
        manifestSha256: READINESS_MANIFEST_SHA256,
        candidateSourceCommitSha: READINESS_SOURCE_COMMIT_SHA,
        target: READINESS_TARGET,
        artifacts: READINESS_SOLO_ARTIFACTS,
        sourceFiles: {
            'backend/src/database/storeHubReadinessContracts.cjs': '81304d55aca36638d51c0e9c1e32e0d5bed830d44e1a22885d69164390f53b72',
            'backend/src/database/__tests__/storeHubReadiness.test.cjs': '221166475d11a93f5001e71ab69f709070d00691ef67222fa20f7a426c184d73',
            'scripts/migrations/20261014_store_hub_readiness_schema_reconciliation.sql': '69199c2711bc8b735823fa79b9f38d679b6322fb783f62e8b64246f71b85163f',
            'scripts/release/release-manifest-v3-readiness-candidate.cjs': READINESS_MANIFEST_SHA256,
        },
    },
    {
        releaseId: CATALOG_RELEASE_ID,
        approvalMode: 'SOLO_MAINTAINER_BOUNDED_CATALOG_RECONCILIATION',
        manifestPath: CATALOG_MANIFEST_PATH,
        manifestSha256: CATALOG_MANIFEST_SHA256,
        candidateSourceCommitSha: CATALOG_SOURCE_COMMIT_SHA,
        artifacts: CATALOG_SOLO_ARTIFACTS,
        sourceFiles: {
            'backend/src/database/storeHubReadinessContracts.cjs': '174e1cde4d3a080b438488e34fda5a207f446c60785c622594c0200bb1257254',
            'backend/src/repositories/SellerRepository.cjs': 'bc619b91feb37f8b153aee0872a39e83ddd7bf2587ccef189dd559fde30e1ec6',
            'backend/src/repositories/StoreHubCatalogRepository.cjs': '36bb48990e666305befeeab9e6b788c470e1ccb2b73a056964bd2db185055703',
            'backend/src/routes/storeHub.routes.cjs': '2a3aeecb1473c7829f3e9417f7588ff9f636211b6bfbe9b67d878040451ccc1e',
            'backend/src/services/SellerService.cjs': 'cdfffe2ebb00779c25bf2ce69f6a8004cf1c9395e9cf79de350344759e86263f',
            'backend/src/services/StoreHubCatalogService.cjs': '37c68a57e667eb58e94f7e6972c29572662bef626805bc3fa97653feb1eb471e',
            'schema.sql': '0d89333385565c163d64e6fa4d84c4d330fd186a3d3a76d07eec937ba8db00c2',
            'scripts/migrations/20261014_store_hub_readiness_schema_reconciliation.sql': '69199c2711bc8b735823fa79b9f38d679b6322fb783f62e8b64246f71b85163f',
            'scripts/migrations/20261014_store_hub_catalog_authoritative_product_data.sql': 'd1dd11d9102379faad6b7e9dce65c06b496af9730f6c51c9661072c65b6468ba',
            'server.cjs': '067d0ae44a496fa29bd58055b71916707ebd56dd9a767779b01ac42c63abc8ee',
            'src/pages/seller/SellerProductsPage.jsx': '5f8e42b243b2a517a55623afbfa15205d574cc3bbf0a8612a88b66fd40d634c0',
            'src/pages/storeHub/ManagerProductCatalogPanel.jsx': '1d42a526b86108e1603674975b6464a3b2ad21af92f9f7052c4b6995adfed410',
            'src/services/api.js': 'a8238df74e231379803efe0d54888e3c4818f3a4225c224295dc45f21316a551',
        },
    },
];

function soloProfileFor({ releaseId, approvalMode, manifest }) {
    const candidateId = releaseId ?? manifest?.RELEASE_ID;
    const profile = SOLO_PROFILES.find((item) => item.releaseId === candidateId
        && (!approvalMode || item.approvalMode === approvalMode));
    if (!profile) throw new Error('solo-maintainer mode is limited to an explicitly allowlisted release candidate.');
    return profile;
}

function getSoloSourcePaths(manifest) {
    const profile = soloProfileFor({ manifest });
    return profile.sourcePaths
        ?? Object.keys(profile.sourceFiles ?? {}).map((sourcePath) => path.resolve(__dirname, '../..', sourcePath));
}

function assertCandidateSourceIncluded({ candidateSourceCommitSha, releaseCommitSha, sourceFiles }) {
    if (!/^[a-f0-9]{40}$/i.test(candidateSourceCommitSha) || !/^[a-f0-9]{40}$/i.test(releaseCommitSha)) {
        throw new Error('candidate source and release-control commits must be full Git SHAs.');
    }
    if (!sourceFiles || typeof sourceFiles !== 'object' || Array.isArray(sourceFiles) || Object.keys(sourceFiles).length === 0) {
        throw new Error('candidate source inclusion requires an explicit source-file hash allowlist.');
    }
    const repoRoot = path.resolve(__dirname, '../..');
    for (const [sourcePath, expectedSha256] of Object.entries(sourceFiles)) {
        const absolutePath = path.resolve(repoRoot, sourcePath);
        const relativePath = path.relative(repoRoot, absolutePath);
        if (relativePath === '..' || relativePath.startsWith(`..${path.sep}`) || path.isAbsolute(relativePath)) {
            throw new Error('candidate source-file allowlist must remain inside the repository.');
        }
        if (!/^[a-f0-9]{64}$/i.test(expectedSha256)) throw new Error('candidate source-file hash allowlist is invalid.');
        const source = spawnSync('git', ['show', `${releaseCommitSha}:${relativePath.replaceAll(path.sep, '/')}`], {
            cwd: repoRoot, encoding: null, windowsHide: true, maxBuffer: 8 * 1024 * 1024,
        });
        if (source.error || source.status !== 0 || !Buffer.isBuffer(source.stdout)) {
            throw new Error(`candidate source file is absent from the release-control commit: ${relativePath}`);
        }
        const actualSha256 = crypto.createHash('sha256').update(source.stdout).digest('hex');
        if (actualSha256 !== expectedSha256.toLowerCase()) {
            throw new Error(`candidate source file differs from the fixed candidate revision: ${relativePath}`);
        }
    }
    return { contentVerified: true, fileCount: Object.keys(sourceFiles).length };
}

function requireText(value, label) {
    if (typeof value !== 'string' || value.trim() === '') throw new Error(`${label} is required.`);
    return value.trim();
}

function parseTime(value, label) {
    const parsed = Date.parse(requireText(value, label));
    if (!Number.isFinite(parsed)) throw new Error(`${label} must be a valid ISO-8601 timestamp.`);
    return parsed;
}

function sameTarget(left, right) {
    return String(left?.host ?? '').toLowerCase() === String(right?.host ?? '').toLowerCase()
        && String(left?.database ?? '') === String(right?.database ?? '');
}

function assertSoloEligibleManifest(manifest) {
    const profile = soloProfileFor({ manifest });
    if (path.resolve(manifest.manifestPath ?? '') !== profile.manifestPath) throw new Error('solo-maintainer mode requires the committed allowlisted candidate manifest path.');

    const base = require(BASE_MANIFEST_PATH);
    const artifacts = manifest.ARTIFACTS;
    if (!Array.isArray(artifacts) || artifacts.length !== base.ARTIFACTS.length + profile.artifacts.length) {
        throw new Error('solo-maintainer candidate artifact count does not match its approved bounded release scope.');
    }
    for (let index = 0; index < base.ARTIFACTS.length; index += 1) {
        const expected = base.ARTIFACTS[index];
        const actual = artifacts[index];
        if (actual.order !== expected.order || actual.version !== expected.version || actual.file !== expected.file
            || actual.checksum !== expected.checksum || actual.ledger !== expected.ledger
            || (actual.handledBy ?? null) !== (expected.handledBy ?? null)) {
            throw new Error(`solo-maintainer candidate changes or reorders base artifact ${expected.order}.`);
        }
    }
    for (let index = 0; index < profile.artifacts.length; index += 1) {
        const expected = profile.artifacts[index];
        const actual = artifacts[base.ARTIFACTS.length + index];
        if (actual.order !== expected.order || actual.version !== expected.version || actual.file !== expected.file || actual.checksum !== expected.checksum
            || actual.ledger !== (expected.ledger ?? 'release') || actual.handledBy !== (expected.handledBy ?? 'runner')
            || actual.allowReconcile !== (expected.allowReconcile ?? false)) {
            throw new Error(`solo-maintainer candidate artifact ${expected.order} is outside its approved bounded scope.`);
        }
    }
    if (JSON.stringify(manifest.MUTATIONS) !== JSON.stringify(base.MUTATIONS)
        || JSON.stringify(manifest.EXTRA_CHECKS) !== JSON.stringify(base.EXTRA_CHECKS)) {
        throw new Error('solo-maintainer candidate may not change the base mutation inventory or verification checks.');
    }
    getReadOnlyMutationQueries(manifest.MUTATIONS);
    if (profile.manifestSha256 && sha256File(profile.manifestPath) !== profile.manifestSha256) {
        throw new Error('solo-maintainer candidate manifest bytes do not match the explicitly approved SHA-256.');
    }
    return { baseArtifactCount: base.ARTIFACTS.length, soloArtifactCount: profile.artifacts.length };
}

function sha256File(filePath) {
    const canonicalText = fs.readFileSync(filePath, 'utf8').replace(/\r\n/g, '\n');
    return crypto.createHash('sha256').update(canonicalText, 'utf8').digest('hex');
}

function getReadOnlyMutationQueries(mutations) {
    if (!Array.isArray(mutations) || mutations.length === 0) throw new Error('solo-maintainer mode requires the manifest mutation-candidate inventory.');
    const ids = new Set();
    return mutations.map((mutation) => {
        const id = requireText(mutation?.id, 'mutation candidate id');
        if (ids.has(id)) throw new Error(`duplicate mutation candidate id: ${id}.`);
        ids.add(id);
        const sql = requireText(mutation?.sql, `mutation candidate ${id} SQL`);
        if (!/^SELECT\b/i.test(sql) || /;\s*\S/.test(sql)) throw new Error(`mutation candidate ${id} must be a single read-only SELECT.`);
        return { id, sql };
    });
}

function assertMutationCandidateCountsUnchanged(beforeCounts, afterCounts) {
    const toMap = (counts, label) => {
        if (!Array.isArray(counts)) throw new Error(`${label} mutation-candidate counts must be an array.`);
        const map = new Map();
        for (const item of counts) {
            const id = requireText(item?.id, `${label} mutation-candidate id`);
            const count = String(item?.count ?? '');
            if (!/^\d+$/.test(count)) throw new Error(`${label} mutation-candidate ${id} count must be a non-negative integer.`);
            if (map.has(id)) throw new Error(`${label} mutation-candidate inventory contains duplicate id ${id}.`);
            map.set(id, BigInt(count).toString());
        }
        return map;
    };
    const before = toMap(beforeCounts, 'preflight');
    const after = toMap(afterCounts, 'postflight');
    if (before.size !== after.size || [...before.keys()].some((id) => !after.has(id))) {
        throw new Error('declared mutation-candidate inventory changed during the schema-only release.');
    }
    const changed = [...before.keys()].filter((id) => before.get(id) !== after.get(id));
    if (changed.length) {
        throw new Error(`declared mutation-candidate counts changed during the schema-only release: ${changed.map((id) => `${id}=${before.get(id)}->${after.get(id)}`).join(', ')}.`);
    }
    return [...after].map(([id, count]) => ({ id, count }));
}

function validateSoloMaintainerEvidence(evidence, context) {
    const { allowSoloFlag, releaseId, manifestHash, target, manifest, now = Date.now(), currentCommitSha, sourceTreeClean } = context;
    if (!allowSoloFlag) throw new Error('solo-maintainer evidence requires the explicit --allow-solo-maintainer-exception flag.');
    const profile = soloProfileFor({ releaseId, approvalMode: evidence.approvalMode, manifest });
    if (evidence.schemaVersion !== 2) {
        throw new Error('solo-maintainer evidence must use schemaVersion 2.');
    }
    assertSoloEligibleManifest(manifest);
    if (evidence.releaseId !== releaseId || releaseId !== profile.releaseId) throw new Error('solo-maintainer evidence releaseId does not match the allowlisted release.');
    if (String(evidence.manifestSha256 ?? '').toLowerCase() !== manifestHash) throw new Error('solo-maintainer evidence manifestSha256 does not match the selected manifest.');
    if (profile.manifestSha256 && manifestHash !== profile.manifestSha256) throw new Error('solo-maintainer manifestSha256 does not match the candidate-specific allowlist.');
    const commitSha = requireText(evidence.releaseCommitSha, 'releaseCommitSha');
    if (!/^[a-f0-9]{40}$/i.test(commitSha) || commitSha.toLowerCase() !== String(currentCommitSha ?? '').toLowerCase()) {
        throw new Error('releaseCommitSha must match the current checked-out commit.');
    }
    if (profile.candidateSourceCommitSha) {
        if (String(evidence.candidateSourceCommitSha ?? '').toLowerCase() !== profile.candidateSourceCommitSha) {
            throw new Error('candidateSourceCommitSha does not match the identified readiness candidate source commit.');
        }
        assertCandidateSourceIncluded({
            candidateSourceCommitSha: profile.candidateSourceCommitSha,
            releaseCommitSha: commitSha,
            sourceFiles: profile.sourceFiles,
        });
    }
    if (sourceTreeClean !== true) throw new Error('candidate manifest or migration source differs from the checked-out commit.');
    if (!sameTarget(evidence.target, target)) throw new Error('solo-maintainer evidence target does not match the resolved hosted target.');
    if (profile.target && !sameTarget(evidence.target, profile.target)) throw new Error('solo-maintainer evidence target is outside the candidate-specific target allowlist.');

    const startAt = parseTime(evidence.releaseWindow?.startAt, 'releaseWindow.startAt');
    const endAt = parseTime(evidence.releaseWindow?.endAt, 'releaseWindow.endAt');
    if (startAt >= endAt || now < startAt || now > endAt || endAt - startAt > MAX_RELEASE_WINDOW_MS) {
        throw new Error('solo-maintainer release window must be active and no longer than four hours.');
    }

    const exception = evidence.soloMaintainerException;
    if (evidence.approvals && Object.keys(evidence.approvals).length > 0) {
        throw new Error('solo-maintainer mode must not contain standard multi-person approval claims.');
    }
    if (exception?.status !== 'ACCEPTED') throw new Error('soloMaintainerException.status must be ACCEPTED.');
    const maintainerName = requireText(exception.maintainer?.name, 'soloMaintainerException.maintainer.name');
    if (exception.maintainer?.soleMaintainerConfirmed !== true) throw new Error('soleMaintainerConfirmed must be true.');
    requireText(exception.maintainer?.unavailabilityReason, 'soloMaintainerException.maintainer.unavailabilityReason');
    requireText(exception.maintainer?.evidenceReference, 'soloMaintainerException.maintainer.evidenceReference');

    const risk = exception.riskAcceptance;
    if (risk?.decision !== 'ACCEPTED' || risk?.acceptedResidualRisk !== true) throw new Error('explicit residual-risk acceptance is required.');
    const acceptedAt = parseTime(risk.acceptedAt, 'soloMaintainerException.riskAcceptance.acceptedAt');
    if (acceptedAt > now || acceptedAt > startAt) throw new Error('risk acceptance must be recorded before the release window starts.');
    requireText(risk.evidenceReference, 'soloMaintainerException.riskAcceptance.evidenceReference');
    const acceptedScope = risk.scope;
    if (acceptedScope?.releaseId !== releaseId || String(acceptedScope?.manifestSha256 ?? '').toLowerCase() !== manifestHash
        || !sameTarget(acceptedScope?.target, target)
        || parseTime(acceptedScope?.releaseWindow?.startAt, 'riskAcceptance.scope.releaseWindow.startAt') !== startAt
        || parseTime(acceptedScope?.releaseWindow?.endAt, 'riskAcceptance.scope.releaseWindow.endAt') !== endAt) {
        throw new Error('riskAcceptance.scope must bind the exact release, manifest, target, and window.');
    }

    const roles = exception.roleAssignments;
    for (const role of ['releaseOperator', 'rollbackDecisionOwner', 'supportRecoveryOwner']) {
        const assignment = roles?.[role];
        if (requireText(assignment?.name, `soloMaintainerException.roleAssignments.${role}.name`).toLowerCase() !== maintainerName.toLowerCase()) {
            throw new Error(`${role} must explicitly name the sole maintainer for this exception.`);
        }
    }
    for (const role of ['independentReviewer', 'auditReviewer']) {
        const review = exception.unavailableReviews?.[role];
        if (review?.status !== 'UNAVAILABLE') throw new Error(`${role} must be recorded as UNAVAILABLE for solo-maintainer mode.`);
        requireText(review.reason, `soloMaintainerException.unavailableReviews.${role}.reason`);
        if (review.name || review.decision === 'APPROVED') throw new Error(`${role} cannot be represented as an approval in solo-maintainer mode.`);
    }

    const checks = exception.compensatingChecks;
    const checkRef = (check, label) => {
        if (check?.status !== 'PASS') throw new Error(`${label}.status must be PASS.`);
        return requireText(check.evidenceReference, `${label}.evidenceReference`);
    };
    const ci = checks?.ci;
    checkRef(ci, 'soloMaintainerException.compensatingChecks.ci');
    if (String(ci.commitSha ?? '').toLowerCase() !== commitSha.toLowerCase()) throw new Error('CI evidence commitSha must match releaseCommitSha.');
    checkRef(checks?.isolatedReplay, 'soloMaintainerException.compensatingChecks.isolatedReplay');
    if (String(checks.isolatedReplay.sourceDumpSha256 ?? '').toLowerCase() !== String(evidence.backup?.sha256 ?? '').toLowerCase()
        || String(checks.isolatedReplay.manifestSha256 ?? '').toLowerCase() !== manifestHash) {
        throw new Error('isolated replay evidence must bind the exact backup and candidate manifest.');
    }
    const t0 = checks?.hostedT0;
    checkRef(t0, 'soloMaintainerException.compensatingChecks.hostedT0');
    if (!sameTarget(t0.target, target)) throw new Error('hosted T0 evidence target does not match the release target.');
    const t0At = parseTime(t0.capturedAt, 'soloMaintainerException.compensatingChecks.hostedT0.capturedAt');
    if (t0At > now || now - t0At > MAX_T0_AGE_MS || t0At < startAt) throw new Error('hosted T0 must be from this active window and no more than 15 minutes old.');
    const selfReview = checks?.selfReview;
    checkRef(selfReview, 'soloMaintainerException.compensatingChecks.selfReview');
    const selfReviewAt = parseTime(selfReview.completedAt, 'soloMaintainerException.compensatingChecks.selfReview.completedAt');
    if (selfReviewAt > now || selfReviewAt > startAt) throw new Error('self-review checklist must be complete before the release window starts.');
    checkRef(checks?.recoveryPlan, 'soloMaintainerException.compensatingChecks.recoveryPlan');
    requireText(checks.recoveryPlan.recoveryPointReference, 'soloMaintainerException.compensatingChecks.recoveryPlan.recoveryPointReference');

    return {
        mode: profile.approvalMode,
        maintainerName,
        baseArtifactCount: manifest.ARTIFACTS.length - profile.artifacts.length,
        soloArtifactCount: profile.artifacts.length,
    };
}

module.exports = {
    MAX_RELEASE_WINDOW_MS,
    MAX_T0_AGE_MS,
    SOLO_RELEASE_ID,
    READINESS_RELEASE_ID,
    READINESS_MANIFEST_SHA256,
    READINESS_SOURCE_COMMIT_SHA,
    getSoloSourcePaths,
    assertCandidateSourceIncluded,
    assertSoloEligibleManifest,
    assertMutationCandidateCountsUnchanged,
    getReadOnlyMutationQueries,
    validateSoloMaintainerEvidence,
};
