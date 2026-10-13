'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const test = require('node:test');
const { loadManifest } = require('../../../backend/src/database/releaseControls.cjs');
const {
    SOLO_RELEASE_ID,
    assertMutationCandidateCountsUnchanged,
    assertSoloEligibleManifest,
    getReadOnlyMutationQueries,
    validateSoloMaintainerEvidence,
} = require('../soloMaintainerReleaseControls.cjs');

const candidatePath = path.resolve(__dirname, '../release-manifest-v4-admin-candidate.cjs');
const manifest = loadManifest(candidatePath);
const now = Date.parse('2026-10-13T10:10:00.000Z');
const manifestHash = 'b'.repeat(64);
const dumpHash = 'c'.repeat(64);
const commitSha = 'a'.repeat(40);
const target = { host: 'ep-example.neon.tech', database: 'neondb' };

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
    assert.throws(() => assertSoloEligibleManifest(changed), /outside the approved Admin reconciliation scope/);
});

test('accepts a fully bound solo-maintainer evidence record only with explicit opt-in', () => {
    const result = validate(makeEvidence());
    assert.equal(result.mode, 'SOLO_MAINTAINER_BOUNDED_ADMIN_RECONCILIATION');
    assert.equal(result.baseArtifactCount, 13);
    assert.equal(result.soloArtifactCount, 5);
});

test('refuses solo evidence without the dedicated CLI opt-in', () => {
    assert.throws(() => validateSoloMaintainerEvidence(makeEvidence(), {
        allowSoloFlag: false, releaseId: SOLO_RELEASE_ID, manifestHash, target, manifest, now,
        currentCommitSha: commitSha, sourceTreeClean: true,
    }), /explicit --allow-solo-maintainer-exception/);
});

test('refuses a different release ID or a non-current commit', () => {
    assert.throws(() => validate(makeEvidence(), { releaseId: 'other-release' }), /releaseId does not match/);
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
