'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { CollaborationService } = require('../CollaborationService.cjs');

const caseId = '00000000-0000-4000-8000-000000000010';
const assignment = { team: 'STORE_HUB_AND_ACCOUNT_OPERATIONS', functionalRole: 'TEAM_LEADER' };

function makeService({ referral = true } = {}) {
    const statements = [];
    let businessLockCount = 0;
    const client = {
        query: async (sql) => {
            statements.push(sql);
            if (sql.includes('FROM case_rfis')) return { rowCount: referral ? 1 : 0, rows: referral ? [{ id: 'rfi-1' }] : [] };
            return { rowCount: 1, rows: [] };
        },
    };
    const repository = {
        resolveCase: async () => ({ row: { qualified: true, order_id: 'order-1' }, source: 'disputes' }),
        withTransaction: async (work) => work(client),
        getDisputeBusinessForUpdate: async () => { businessLockCount += 1; return { business_id: 'business-1', display_name: 'Example Store', business_status: 'ACTIVE' }; },
    };
    const db = {
        query: async (sql) => sql.includes('case_access_grants')
            ? { rows: [] }
            : { rows: [{ active: true }] },
    };
    return { service: new CollaborationService({ repository, db }), statements, getBusinessLockCount: () => businessLockCount };
}

test('SHAO team leader suspends a referred business with a locked referral and audit note', async () => {
    const { service, statements, getBusinessLockCount } = makeService();

    const result = await service.updateDisputedBusinessStatus({
        caseId, assignment, actorId: 'admin-1', status: 'SUSPENDED', contactOutcome: 'IGNORED',
        reason: 'Manager contacted by phone; business did not resolve the verified mismatch.',
    });

    assert.deepEqual(result, { businessId: 'business-1', businessName: 'Example Store', status: 'SUSPENDED' });
    assert.equal(getBusinessLockCount(), 1);
    assert.match(statements[0], /requesting_team = 'TRUST_SAFETY_AND_RESOLUTION'/);
    assert.match(statements[0], /target_team = 'STORE_HUB_AND_ACCOUNT_OPERATIONS'/);
    assert.ok(statements.some((sql) => sql.includes('UPDATE businesses SET status')));
    assert.ok(statements.some((sql) => sql.includes('INSERT INTO audit_trail')));
});

test('SHAO business status action fails closed without a live TSR referral', async () => {
    const { service, getBusinessLockCount } = makeService({ referral: false });

    await assert.rejects(
        service.updateDisputedBusinessStatus({
            caseId, assignment, actorId: 'admin-1', status: 'SUSPENDED', contactOutcome: 'NO_RESPONSE',
            reason: 'Manager contacted by phone; business did not resolve the verified mismatch.',
        }),
        (error) => error.code === 'SHAO_REFERRAL_REQUIRED' && error.status === 409,
    );
    assert.equal(getBusinessLockCount(), 0);
});

test('SHAO team members cannot change business status', async () => {
    const { service } = makeService();
    await assert.rejects(
        service.updateDisputedBusinessStatus({
            caseId, assignment: { team: assignment.team, functionalRole: 'TEAM_MEMBER' },
            actorId: 'admin-2', status: 'SUSPENDED', contactOutcome: 'IGNORED', reason: 'Contact and decision notes long enough.',
        }),
        (error) => error.code === 'PERMISSION_DENIED' && error.status === 403,
    );
});
