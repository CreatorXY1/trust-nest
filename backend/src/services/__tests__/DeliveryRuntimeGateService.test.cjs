'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { DeliveryRuntimeGateService, DELIVERY_COMPLETION_PREREQUISITES } = require('../DeliveryRuntimeGateService.cjs');
const { CANONICAL_MODULES, CANONICAL_POLICY } = require('../../../middleware/adminPolicy.cjs');

function harness({ gate = { gate_id: 'DELIVERY_COMPLETION', state: 'CLOSED', version: '4' }, authorized = true } = {}) {
    const calls = [];
    const repository = {
        async findAuthorizedAssignment(tx, values) {
            calls.push(['assignment', values]);
            return authorized ? { id: values.assignmentId } : null;
        },
        async findGateForUpdate(tx, gateId) {
            calls.push(['lock', gateId]);
            return gate;
        },
        async transition(tx, values) {
            calls.push(['transition', values]);
            return { gate_id: values.gateId, state: values.nextState, version: values.expectedVersion + 1 };
        },
        async appendAudit(tx, values) {
            calls.push(['audit', values]);
        },
    };
    const boundary = {
        async execute(work) {
            calls.push(['transaction']);
            return work({});
        },
    };
    return {
        calls,
        service: new DeliveryRuntimeGateService({ boundary, repository }),
    };
}

function request(overrides = {}) {
    return {
        actorUserId: 'actor-id', assignmentId: 'assignment-id',
        gateId: 'DELIVERY_COMPLETION', nextState: 'CLOSED', expectedVersion: 4,
        reason: 'Fail-safe close after review', evidenceReference: 'release://review/123',
        ip: '127.0.0.1', userAgent: 'test-agent',
        ...overrides,
    };
}

test('only the canonical governance administrator has the new permission/module', () => {
    assert.ok(CANONICAL_MODULES.PLATFORM_GOVERNANCE.includes('platform_governance'));
    assert.ok(CANONICAL_POLICY.PLATFORM_GOVERNANCE.PLATFORM_ADMINISTRATOR.includes('delivery.runtime_gate.change'));
    assert.ok(!CANONICAL_POLICY.PLATFORM_GOVERNANCE.TEAM_MEMBER.includes('delivery.runtime_gate.change'));
    assert.ok(!CANONICAL_POLICY.PLATFORM_GOVERNANCE.TEAM_LEADER.includes('delivery.runtime_gate.change'));
});

test('closes the completion gate with version control and an atomic audit operation', async () => {
    const { service, calls } = harness({ gate: { gate_id: 'DELIVERY_COMPLETION', state: 'OPEN', version: '4' } });
    const result = await service.change(request());

    assert.equal(result.state, 'CLOSED');
    assert.equal(result.version, 5);
    assert.deepEqual(calls.map(([name]) => name), ['transaction', 'assignment', 'lock', 'transition', 'audit']);
    assert.equal(calls[3][1].expectedVersion, 4);
    assert.equal(calls[4][1].resultingVersion, 5);
});

test('rejects an opening request when prerequisite evidence is incomplete before opening a transaction', async () => {
    const { service, calls } = harness();
    await assert.rejects(
        service.change(request({ nextState: 'OPEN' })),
        { code: 'GATE_PREREQUISITES_UNVERIFIED', status: 409 }
    );
    assert.deepEqual(calls, []);
});

test('accepts complete prerequisite attestations and records them in the gate audit metadata', async () => {
    const { service, calls } = harness();
    const prerequisiteEvidence = DELIVERY_COMPLETION_PREREQUISITES.map((id) => ({
        id, status: 'VERIFIED', evidenceReference: `evidence://${id}`,
    }));
    const result = await service.change(request({ nextState: 'OPEN', prerequisiteEvidence }));

    assert.equal(result.state, 'OPEN');
    assert.equal(calls[3][1].auditMetadata.prerequisiteEvidence.length, DELIVERY_COMPLETION_PREREQUISITES.length);
    assert.equal(calls[4][1].resultingState, 'OPEN');
});

test('rejects unknown gates, invalid versions, stale versions, and inactive assignments', async (t) => {
    const invalidGate = harness();
    await assert.rejects(invalidGate.service.change(request({ gateId: 'CAPABILITY_MANAGEMENT' })),
        { code: 'INVALID_GATE_CHANGE', status: 400 });

    const invalidVersion = harness();
    await assert.rejects(invalidVersion.service.change(request({ expectedVersion: 0 })),
        { code: 'INVALID_EXPECTED_VERSION', status: 400 });

    const stale = harness({ gate: { gate_id: 'DELIVERY_COMPLETION', state: 'OPEN', version: '5' } });
    await assert.rejects(stale.service.change(request()), { code: 'RUNTIME_GATE_VERSION_CONFLICT', status: 409 });
    assert.deepEqual(stale.calls.map(([name]) => name), ['transaction', 'assignment', 'lock']);

    const unauthorized = harness({ authorized: false });
    await assert.rejects(unauthorized.service.change(request()), { code: 'GOVERNED_ASSIGNMENT_REQUIRED', status: 403 });
    assert.deepEqual(unauthorized.calls.map(([name]) => name), ['transaction', 'assignment']);
});

test('rejects duplicate or unverified prerequisite evidence', async () => {
    const { service, calls } = harness();
    const prerequisiteEvidence = DELIVERY_COMPLETION_PREREQUISITES.map((id) => ({
        id, status: 'VERIFIED', evidenceReference: `evidence://${id}`,
    }));
    prerequisiteEvidence[1] = { ...prerequisiteEvidence[0] };
    await assert.rejects(
        service.change(request({ nextState: 'OPEN', prerequisiteEvidence })),
        { code: 'GATE_PREREQUISITES_UNVERIFIED', status: 409 }
    );
    assert.deepEqual(calls, []);
});
