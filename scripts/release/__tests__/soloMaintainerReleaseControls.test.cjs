'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const test = require('node:test');
const { loadManifest, sha256File } = require('../../../backend/src/database/releaseControls.cjs');
const { isTimerCandidateGateStateSafe, TIMER_CANONICAL_GATE_IDS } = require('../escrowTimerCandidatePolicy.cjs');
const {
    isNotificationTypeCandidateGateStateSafe,
    NOTIFICATION_TYPE_CANDIDATE_EXTRA_CHECKS,
    NOTIFICATION_TYPE_CANDIDATE_GATE_STATES,
} = require('../notificationTypeCandidatePolicy.cjs');
const {
    SOLO_RELEASE_ID,
    READINESS_RELEASE_ID,
    READINESS_SOURCE_COMMIT_SHA,
    SELLER_CATALOG_FORWARD_RELEASE_ID,
    PAYOUT_METHOD_RELEASE_ID,
    MANAGER_PAYOUT_RELEASE_ID,
    NOTIFICATION_TYPE_RELEASE_ID,
    TIMER_RELEASE_ID,
    assertCandidateSourceIncluded,
    assertMutationCandidateCountsUnchanged,
    assertSoloEligibleManifest,
    getReadOnlyMutationQueries,
    validateSoloMaintainerEvidence,
} = require('../soloMaintainerReleaseControls.cjs');

const candidatePath = path.resolve(__dirname, '../release-manifest-v4-admin-candidate.cjs');
const manifest = loadManifest(candidatePath);
const readinessCandidatePath = path.resolve(__dirname, '../release-manifest-v3-readiness-candidate.cjs');
const readinessManifest = loadManifest(readinessCandidatePath);
const timerCandidatePath = path.resolve(__dirname, '../release-manifest-v10-escrow-review-timer-candidate.cjs');
const timerManifest = loadManifest(timerCandidatePath);
const timerManifestHash = sha256File(timerCandidatePath);
const sellerCatalogForwardCandidatePath = path.resolve(__dirname, '../release-manifest-v12-seller-catalog-forward-repair-candidate.cjs');
const sellerCatalogForwardManifest = loadManifest(sellerCatalogForwardCandidatePath);
const payoutMethodCandidatePath = path.resolve(__dirname, '../release-manifest-v14-store-hub-payout-method-repair-candidate.cjs');
const payoutMethodManifest = loadManifest(payoutMethodCandidatePath);
const managerPayoutCandidatePath = path.resolve(__dirname, '../release-manifest-v15-store-hub-manager-payout-candidate.cjs');
const managerPayoutManifest = loadManifest(managerPayoutCandidatePath);
const notificationTypeCandidatePath = path.resolve(__dirname, '../release-manifest-v16-notifications-type-check-candidate.cjs');
const notificationTypeManifest = loadManifest(notificationTypeCandidatePath);
const now = Date.parse('2026-10-13T10:10:00.000Z');
const manifestHash = 'b'.repeat(64);
const dumpHash = 'c'.repeat(64);
const commitSha = 'a'.repeat(40);
const readinessReleaseControlCommitSha = '14ec6c6114dc06dcf0acf1d9b5dcef50dbbc1c5e';
const target = { host: 'ep-example.neon.tech', database: 'neondb' };
const readinessSourceFiles = {
    'backend/src/database/storeHubReadinessContracts.cjs': '81304d55aca36638d51c0e9c1e32e0d5bed830d44e1a22885d69164390f53b72',
    'backend/src/database/__tests__/storeHubReadiness.test.cjs': '221166475d11a93f5001e71ab69f709070d00691ef67222fa20f7a426c184d73',
    'scripts/migrations/20261014_store_hub_readiness_schema_reconciliation.sql': '69199c2711bc8b735823fa79b9f38d679b6322fb783f62e8b64246f71b85163f',
    'scripts/release/release-manifest-v3-readiness-candidate.cjs': '8d6cc98a336eaaab3085b574538f8e6ef499eecafc6c93ee62d61a244536c3d5',
};

function makeEvidence() {
    const releaseWindow = {
        startAt: '2026-10-13T10:00:00.000Z',
        endAt: '2026-10-13T11:00:00.000Z',
    };
    return {
        schemaVersion: 2,
        approvalMode: 'SOLO_MAINTAINER_BOUNDED_ADMIN_RECONCILIATION',
        releaseId: SOLO_RELEASE_ID,
        manifestSha256: manifestHash,
        releaseCommitSha: commitSha,
        target,
        releaseWindow,
        backup: { sha256: dumpHash },
        soloMaintainerException: {
            status: 'ACCEPTED',
            maintainer: {
                name: 'Sole Maintainer',
                soleMaintainerConfirmed: true,
                unavailabilityReason: 'No independent project reviewer is available.',
                evidenceReference: 'restricted://governance/sole-maintainer',
            },
            riskAcceptance: {
                decision: 'ACCEPTED',
                acceptedResidualRisk: true,
                acceptedAt: '2026-10-13T09:55:00.000Z',
                evidenceReference: 'restricted://release/exception-acceptance',
                scope: { releaseId: SOLO_RELEASE_ID, manifestSha256: manifestHash, target, releaseWindow },
            },
            roleAssignments: {
                releaseOperator: { name: 'Sole Maintainer' },
                rollbackDecisionOwner: { name: 'Sole Maintainer' },
                supportRecoveryOwner: { name: 'Sole Maintainer' },
            },
            unavailableReviews: {
                independentReviewer: { status: 'UNAVAILABLE', reason: 'No independent reviewer is available.' },
                auditReviewer: { status: 'UNAVAILABLE', reason: 'No independent audit reviewer is available.' },
            },
            compensatingChecks: {
                ci: { status: 'PASS', commitSha, evidenceReference: 'https://github.com/example/run/1' },
                isolatedReplay: { status: 'PASS', sourceDumpSha256: dumpHash, manifestSha256: manifestHash, evidenceReference: 'restricted://release/replay' },
                hostedT0: { status: 'PASS', target, capturedAt: '2026-10-13T10:05:00.000Z', evidenceReference: 'restricted://release/t0' },
                selfReview: { status: 'PASS', completedAt: '2026-10-13T09:58:00.000Z', evidenceReference: 'restricted://release/self-review' },
                recoveryPlan: { status: 'PASS', recoveryPointReference: 'restricted://release/backup', evidenceReference: 'restricted://release/recovery-plan' },
            },
        },
    };
}

function validate(evidence, overrides = {}) {
    return validateSoloMaintainerEvidence(evidence, {
        allowSoloFlag: true,
        releaseId: SOLO_RELEASE_ID,
        manifestHash,
        target,
        manifest,
        now,
        currentCommitSha: commitSha,
        sourceTreeClean: true,
        ...overrides,
    });
}

test('allows only the fixed candidate manifest and its five bounded reconciliation artifacts', () => {
    assert.deepEqual(assertSoloEligibleManifest(manifest), { baseArtifactCount: 13, soloArtifactCount: 5 });
    const changed = { ...manifest, ARTIFACTS: manifest.ARTIFACTS.map((entry) => ({ ...entry })) };
    changed.ARTIFACTS[13].checksum = '0'.repeat(64);
    assert.throws(() => assertSoloEligibleManifest(changed), /outside its approved bounded scope/);
});

test('binds readiness release evidence to exact candidate files present in the release-control commit', () => {
    const releaseCommitSha = readinessReleaseControlCommitSha;
    const result = assertCandidateSourceIncluded({
        candidateSourceCommitSha: READINESS_SOURCE_COMMIT_SHA,
        releaseCommitSha,
        sourceFiles: readinessSourceFiles,
    });
    assert.deepEqual(result, { contentVerified: true, fileCount: 4 });
    assert.equal(READINESS_RELEASE_ID, 'trustnest-seller-delivery-readiness-candidate-20261014');
});

test('refuses a release-control commit that does not contain the fixed readiness candidate files', () => {
    assert.throws(() => assertCandidateSourceIncluded({
        candidateSourceCommitSha: READINESS_SOURCE_COMMIT_SHA,
        releaseCommitSha: '08403255b98b6f04eb34a52888c7251492fde829',
        sourceFiles: readinessSourceFiles,
    }), /candidate source file is absent|candidate source file differs/);
});

test('validates the full readiness exception when the release commit contains the pinned candidate files', () => {
    const releaseCommitSha = readinessReleaseControlCommitSha;
    const releaseWindow = { startAt: '2026-10-14T07:00:00.000Z', endAt: '2026-10-14T09:00:00.000Z' };
    const readinessTarget = {
        host: 'ep-cold-mud-ani215qb.c-6.us-east-1.aws.neon.tech',
        database: 'neondb',
    };
    const readinessHash = '8d6cc98a336eaaab3085b574538f8e6ef499eecafc6c93ee62d61a244536c3d5';
    const sourceDumpSha256 = 'c'.repeat(64);
    const evidence = {
        schemaVersion: 2,
        approvalMode: 'SOLO_MAINTAINER_BOUNDED_SELLER_DELIVERY_READINESS',
        releaseId: READINESS_RELEASE_ID,
        candidateSourceCommitSha: READINESS_SOURCE_COMMIT_SHA,
        releaseCommitSha,
        manifestSha256: readinessHash,
        target: readinessTarget,
        releaseWindow,
        backup: { sha256: sourceDumpSha256 },
        soloMaintainerException: {
            status: 'ACCEPTED',
            maintainer: {
                name: 'Sole Maintainer', soleMaintainerConfirmed: true,
                unavailabilityReason: 'The project has one maintainer.', evidenceReference: 'restricted://maintainer',
            },
            riskAcceptance: {
                decision: 'ACCEPTED', acceptedResidualRisk: true,
                acceptedAt: '2026-10-14T06:50:00.000Z', evidenceReference: 'restricted://risk',
                scope: { releaseId: READINESS_RELEASE_ID, manifestSha256: readinessHash, target: readinessTarget, releaseWindow },
            },
            roleAssignments: {
                releaseOperator: { name: 'Sole Maintainer' },
                rollbackDecisionOwner: { name: 'Sole Maintainer' },
                supportRecoveryOwner: { name: 'Sole Maintainer' },
            },
            unavailableReviews: {
                independentReviewer: { status: 'UNAVAILABLE', reason: 'There is no second maintainer.' },
                auditReviewer: { status: 'UNAVAILABLE', reason: 'There is no separate audit reviewer.' },
            },
            compensatingChecks: {
                ci: { status: 'PASS', commitSha: releaseCommitSha, evidenceReference: 'https://github.com/example/run/1' },
                isolatedReplay: { status: 'PASS', sourceDumpSha256, manifestSha256: readinessHash, evidenceReference: 'restricted://replay' },
                hostedT0: { status: 'PASS', target: readinessTarget, capturedAt: '2026-10-14T07:55:00.000Z', evidenceReference: 'restricted://t0' },
                selfReview: { status: 'PASS', completedAt: '2026-10-14T06:55:00.000Z', evidenceReference: 'restricted://self-review' },
                recoveryPlan: { status: 'PASS', recoveryPointReference: 'restricted://backup', evidenceReference: 'restricted://recovery' },
            },
        },
    };
    const result = validateSoloMaintainerEvidence(evidence, {
        allowSoloFlag: true,
        releaseId: READINESS_RELEASE_ID,
        manifestHash: readinessHash,
        target: readinessTarget,
        manifest: readinessManifest,
        now: Date.parse('2026-10-14T08:00:00.000Z'),
        currentCommitSha: releaseCommitSha,
        sourceTreeClean: true,
    });
    assert.equal(result.mode, 'SOLO_MAINTAINER_BOUNDED_SELLER_DELIVERY_READINESS');
    assert.equal(result.soloArtifactCount, 1);
});

test('allows only the escrow timer migration appended to the active base manifest', () => {
    assert.deepEqual(assertSoloEligibleManifest(timerManifest), { baseArtifactCount: 13, soloArtifactCount: 1 });
    const changed = { ...timerManifest, ARTIFACTS: timerManifest.ARTIFACTS.map((entry) => ({ ...entry })) };
    changed.ARTIFACTS[13].checksum = '0'.repeat(64);
    assert.throws(() => assertSoloEligibleManifest(changed), /outside its approved bounded scope/);

    const unsafeGatePolicy = { ...timerManifest, EXTRA_CHECKS: [] };
    assert.throws(() => assertSoloEligibleManifest(unsafeGatePolicy), /explicitly allowlisted verification checks/);
});

test('escrow timer candidate permits only DELIVERY_COMPLETION to be open during the additive schema change', () => {
    const [gateCheck] = timerManifest.EXTRA_CHECKS;
    assert.equal(gateCheck.id, 'timer-release-runtime-gates-safe');
    assert.match(gateCheck.sql, /ARRAY\(SELECT gate_id FROM delivery_runtime_gates ORDER BY gate_id\)/);
    assert.match(gateCheck.sql, /gate_id <> 'DELIVERY_COMPLETION' AND state <> 'CLOSED'/);
    assert.match(gateCheck.sql, /state NOT IN \('CLOSED', 'OPEN'\)/);

    const gates = TIMER_CANONICAL_GATE_IDS.map((gate_id) => ({ gate_id, state: 'CLOSED' }));
    gates.find((gate) => gate.gate_id === 'DELIVERY_COMPLETION').state = 'OPEN';
    assert.equal(isTimerCandidateGateStateSafe(gates), true);
    gates.find((gate) => gate.gate_id === 'EVIDENCE_RETENTION').state = 'OPEN';
    assert.equal(isTimerCandidateGateStateSafe(gates), false);
    gates.find((gate) => gate.gate_id === 'EVIDENCE_RETENTION').state = 'CLOSED';
    gates[0].gate_id = 'UNEXPECTED_GATE';
    assert.equal(isTimerCandidateGateStateSafe(gates), false);
});

test('validates a solo escrow timer exception only for the pinned production target', () => {
    const timerTarget = { host: 'ep-cold-mud-ani215qb.c-6.us-east-1.aws.neon.tech', database: 'neondb' };
    const releaseWindow = { startAt: '2026-10-18T10:00:00.000Z', endAt: '2026-10-18T11:00:00.000Z' };
    const timerCommitSha = 'f'.repeat(40);
    const sourceDumpSha256 = 'e'.repeat(64);
    const evidence = {
        schemaVersion: 2,
        approvalMode: 'SOLO_MAINTAINER_BOUNDED_ESCROW_REVIEW_TIMER_ACTIVE_DELIVERY',
        releaseId: TIMER_RELEASE_ID,
        releaseCommitSha: timerCommitSha,
        manifestSha256: timerManifestHash,
        target: timerTarget,
        releaseWindow,
        backup: { sha256: sourceDumpSha256 },
        soloMaintainerException: {
            status: 'ACCEPTED',
            maintainer: {
                name: 'Sole Maintainer', soleMaintainerConfirmed: true,
                unavailabilityReason: 'There is one project maintainer.', evidenceReference: 'restricted://maintainer',
            },
            riskAcceptance: {
                decision: 'ACCEPTED', acceptedResidualRisk: true,
                acceptedAt: '2026-10-18T09:55:00.000Z', evidenceReference: 'restricted://risk',
                scope: { releaseId: TIMER_RELEASE_ID, manifestSha256: timerManifestHash, target: timerTarget, releaseWindow },
            },
            roleAssignments: {
                releaseOperator: { name: 'Sole Maintainer' },
                rollbackDecisionOwner: { name: 'Sole Maintainer' },
                supportRecoveryOwner: { name: 'Sole Maintainer' },
            },
            unavailableReviews: {
                independentReviewer: { status: 'UNAVAILABLE', reason: 'No independent project reviewer is available.' },
                auditReviewer: { status: 'UNAVAILABLE', reason: 'No independent audit reviewer is available.' },
            },
            compensatingChecks: {
                ci: { status: 'PASS', commitSha: timerCommitSha, evidenceReference: 'https://github.com/example/run/2' },
                isolatedReplay: { status: 'PASS', sourceDumpSha256, manifestSha256: timerManifestHash, evidenceReference: 'restricted://replay' },
                hostedT0: { status: 'PASS', target: timerTarget, capturedAt: '2026-10-18T10:05:00.000Z', evidenceReference: 'restricted://t0' },
                selfReview: { status: 'PASS', completedAt: '2026-10-18T09:58:00.000Z', evidenceReference: 'restricted://self-review' },
                recoveryPlan: { status: 'PASS', recoveryPointReference: 'restricted://backup', evidenceReference: 'restricted://recovery-plan' },
            },
        },
    };
    const result = validateSoloMaintainerEvidence(evidence, {
        allowSoloFlag: true,
        releaseId: TIMER_RELEASE_ID,
        manifestHash: timerManifestHash,
        target: timerTarget,
        manifest: timerManifest,
        now: Date.parse('2026-10-18T10:10:00.000Z'),
        currentCommitSha: timerCommitSha,
        sourceTreeClean: true,
    });
    assert.equal(result.mode, 'SOLO_MAINTAINER_BOUNDED_ESCROW_REVIEW_TIMER_ACTIVE_DELIVERY');
    assert.equal(result.baseArtifactCount, 13);
    assert.equal(result.soloArtifactCount, 1);

    assert.throws(() => validateSoloMaintainerEvidence(evidence, {
        allowSoloFlag: true,
        releaseId: TIMER_RELEASE_ID,
        manifestHash: timerManifestHash,
        target: { ...timerTarget, database: 'otherdb' },
        manifest: timerManifest,
        now: Date.parse('2026-10-18T10:10:00.000Z'),
        currentCommitSha: timerCommitSha,
        sourceTreeClean: true,
    }), /does not match the resolved hosted target/);
});

test('accepts a fully bound solo-maintainer evidence record only with explicit opt-in', () => {
    const result = validate(makeEvidence());
    assert.equal(result.mode, 'SOLO_MAINTAINER_BOUNDED_ADMIN_RECONCILIATION');
    assert.equal(result.baseArtifactCount, 13);
    assert.equal(result.soloArtifactCount, 5);
});

test('forward-only seller catalog candidate keeps the applied migration immutable and appends a new repair version', () => {
    const eligibility = assertSoloEligibleManifest(sellerCatalogForwardManifest);
    assert.equal(sellerCatalogForwardManifest.RELEASE_ID, SELLER_CATALOG_FORWARD_RELEASE_ID);
    assert.equal(eligibility.baseArtifactCount, 13);
    assert.equal(eligibility.soloArtifactCount, 5);
    const historicalAuditMigration = sellerCatalogForwardManifest.ARTIFACTS.find((artifact) => artifact.version === 2026101601);
    const repairMigration = sellerCatalogForwardManifest.ARTIFACTS.find((artifact) => artifact.version === 2026102001);
    assert.equal(historicalAuditMigration.checksum, '678bb798595de1ada20d6110cb6c1423cdd0a10c38244e728b1c6b2e166e11cc');
    assert.equal(repairMigration.file, '20261020_store_hub_audit_actor_fk_repair.sql');
    assert.equal(repairMigration.order, 18);
    const escrowFeeCheck = sellerCatalogForwardManifest.ARTIFACTS
        .find((artifact) => artifact.file === '20261015_platform_escrow_fee_policy.sql')
        .checks.find((check) => check.id === '16:initial-global-rate');
    assert.match(escrowFeeCheck.sql, /fee_percent = 3\.00/);
});

test('payout method repair is an exact solo-maintainer candidate with one additive migration', () => {
    const eligibility = assertSoloEligibleManifest(payoutMethodManifest);
    assert.equal(payoutMethodManifest.RELEASE_ID, PAYOUT_METHOD_RELEASE_ID);
    assert.equal(eligibility.baseArtifactCount, 13);
    assert.equal(eligibility.soloArtifactCount, 7);
    const repair = payoutMethodManifest.ARTIFACTS.find((artifact) => artifact.version === 2026102003);
    assert.equal(repair.file, '20261020_store_hub_payout_method_contract_repair.sql');
    assert.equal(repair.order, 20);
    assert.equal(repair.allowReconcile, false);
});

test('manager payout schema candidate is an exact solo-maintainer candidate with one additive migration', () => {
    const eligibility = assertSoloEligibleManifest(managerPayoutManifest);
    assert.equal(managerPayoutManifest.RELEASE_ID, MANAGER_PAYOUT_RELEASE_ID);
    assert.equal(eligibility.baseArtifactCount, 13);
    assert.equal(eligibility.soloArtifactCount, 1);
    const migration = managerPayoutManifest.ARTIFACTS.find((artifact) => artifact.version === 2026102201);
    assert.equal(migration.file, '20261022_store_hub_manager_payout_requests.sql');
    assert.equal(migration.order, 14);
    assert.equal(migration.allowReconcile, false);
});

test('notification type constraint candidate registers only the rehearsed migration', () => {
    const eligibility = assertSoloEligibleManifest(notificationTypeManifest);
    assert.equal(notificationTypeManifest.RELEASE_ID, NOTIFICATION_TYPE_RELEASE_ID);
    assert.equal(eligibility.baseArtifactCount, 13);
    assert.equal(eligibility.soloArtifactCount, 1);
    const migration = notificationTypeManifest.ARTIFACTS.find((artifact) => artifact.version === 2026102501);
    assert.equal(migration.file, '20261022_store_hub_z_seller_order_notifications.sql');
    assert.equal(migration.order, 14);
    assert.equal(migration.allowReconcile, false);
    assert.ok(migration.checks.some((check) => check.id === '14:notifications-type-check-values'));
    assert.deepEqual(notificationTypeManifest.EXTRA_CHECKS, NOTIFICATION_TYPE_CANDIDATE_EXTRA_CHECKS);

    const changed = structuredClone(notificationTypeManifest);
    changed.ARTIFACTS[13].version = 2026102502;
    assert.throws(() => assertSoloEligibleManifest(changed), /outside its approved bounded scope/);
});

test('notification type candidate preserves only the observed DELIVERY_COMPLETION OPEN v4 gate state', () => {
    const [gateCheck] = NOTIFICATION_TYPE_CANDIDATE_EXTRA_CHECKS;
    assert.equal(gateCheck.id, 'notification-type-release-runtime-gates-preserved');
    assert.match(gateCheck.sql, /state <> 'OPEN' OR version <> 4/);
    assert.match(gateCheck.sql, /state <> 'CLOSED' OR version <> 1/);

    const gates = NOTIFICATION_TYPE_CANDIDATE_GATE_STATES.map((gate) => ({ ...gate }));
    assert.equal(isNotificationTypeCandidateGateStateSafe(gates), true);
    gates.find((gate) => gate.gate_id === 'DELIVERY_COMPLETION').version = 5;
    assert.equal(isNotificationTypeCandidateGateStateSafe(gates), false);
    gates.find((gate) => gate.gate_id === 'DELIVERY_COMPLETION').version = 4;
    gates.find((gate) => gate.gate_id === 'EVIDENCE_RETENTION').state = 'OPEN';
    assert.equal(isNotificationTypeCandidateGateStateSafe(gates), false);
});

test('refuses solo evidence without the dedicated CLI opt-in', () => {
    assert.throws(() => validateSoloMaintainerEvidence(makeEvidence(), {
        allowSoloFlag: false, releaseId: SOLO_RELEASE_ID, manifestHash, target, manifest, now,
        currentCommitSha: commitSha, sourceTreeClean: true,
    }), /explicit --allow-solo-maintainer-exception/);
});

test('refuses a different release ID or a non-current commit', () => {
    assert.throws(() => validate(makeEvidence(), { releaseId: 'other-release' }), /limited to an explicitly allowlisted release candidate/);
    assert.throws(() => validate(makeEvidence(), { currentCommitSha: 'd'.repeat(40) }), /current checked-out commit/);
    assert.throws(() => validate(makeEvidence(), { sourceTreeClean: false }), /differs from the checked-out commit/);
});

test('refuses self-approval presented as independent review', () => {
    const evidence = makeEvidence();
    evidence.soloMaintainerException.unavailableReviews.independentReviewer.name = 'Sole Maintainer';
    assert.throws(() => validate(evidence), /cannot be represented as an approval/);
});

test('refuses risk acceptance not bound to the exact target and manifest', () => {
    const evidence = makeEvidence();
    evidence.soloMaintainerException.riskAcceptance.scope.manifestSha256 = 'd'.repeat(64);
    assert.throws(() => validate(evidence), /bind the exact release, manifest, target, and window/);
});

test('refuses stale hosted T0 evidence', () => {
    const evidence = makeEvidence();
    evidence.soloMaintainerException.compensatingChecks.hostedT0.capturedAt = '2026-10-13T09:40:00.000Z';
    assert.throws(() => validate(evidence), /no more than 15 minutes old/);
});

test('refuses an overlong release window, mismatched CI commit, or cross-target T0', () => {
    const overlongWindow = makeEvidence();
    overlongWindow.releaseWindow.endAt = '2026-10-13T15:00:00.000Z';
    overlongWindow.soloMaintainerException.riskAcceptance.scope.releaseWindow.endAt = overlongWindow.releaseWindow.endAt;
    assert.throws(() => validate(overlongWindow), /no longer than four hours/);

    const wrongCiCommit = makeEvidence();
    wrongCiCommit.soloMaintainerException.compensatingChecks.ci.commitSha = 'e'.repeat(40);
    assert.throws(() => validate(wrongCiCommit), /CI evidence commitSha/);

    const wrongT0Target = makeEvidence();
    wrongT0Target.soloMaintainerException.compensatingChecks.hostedT0.target = { ...target, database: 'otherdb' };
    assert.throws(() => validate(wrongT0Target), /hosted T0 evidence target/);
});

test('refuses standard approval claims mixed into the solo exception', () => {
    const evidence = makeEvidence();
    evidence.approvals = { independentReviewer: { name: 'Sole Maintainer', decision: 'APPROVED' } };
    assert.throws(() => validate(evidence), /must not contain standard multi-person approval claims/);
});

test('CLI refuses to combine solo-maintainer mode with dry-run', () => {
    const runnerPath = path.resolve(__dirname, '../apply-release-manifest.cjs');
    const result = spawnSync(process.execPath, [runnerPath, '--apply', '--dry-run', '--allow-solo-maintainer-exception'], {
        encoding: 'utf8',
        windowsHide: true,
        env: { ...process.env, ALLOW_HOSTED_RELEASE_APPLY: '' },
    });
    assert.equal(result.status, 2);
    assert.match(result.stderr, /valid only for a hosted --apply/);
});

test('mutation candidate inventory permits only single read-only SELECT statements', () => {
    assert.deepEqual(getReadOnlyMutationQueries([{ id: 'safe', sql: 'SELECT 0::bigint AS candidates' }]), [
        { id: 'safe', sql: 'SELECT 0::bigint AS candidates' },
    ]);
    assert.throws(() => getReadOnlyMutationQueries([{ id: 'unsafe', sql: 'UPDATE users SET role = \'seller\'' }]), /single read-only SELECT/);
    assert.throws(() => getReadOnlyMutationQueries([{ id: 'multi', sql: 'SELECT 0; DELETE FROM users' }]), /single read-only SELECT/);
});

test('solo guard accepts nonzero mutation-candidate baselines only when every count stays unchanged', () => {
    const baseline = [
        { id: 'users', count: '0' },
        { id: 'memberships', count: '2' },
    ];
    assert.deepEqual(assertMutationCandidateCountsUnchanged(baseline, [
        { id: 'users', count: '0' },
        { id: 'memberships', count: '2' },
    ]), baseline);
    assert.throws(() => assertMutationCandidateCountsUnchanged(baseline, [
        { id: 'users', count: '0' },
        { id: 'memberships', count: '3' },
    ]), /counts changed during the schema-only release/);
    assert.throws(() => assertMutationCandidateCountsUnchanged(baseline, [
        { id: 'users', count: '0' },
    ]), /inventory changed during the schema-only release/);
});
