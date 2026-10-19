'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { CollaborationService } = require('../CollaborationService.cjs');

const orderId = 'ORD-MVANMVOD-6f5b5844-3701-417d-9f5c-0c23ab0cbe2c';

test('creates an RFI for a qualified order using its full ORD reference', async () => {
    const repositoryCalls = [];
    const rfiRow = {
        id: 'rfi-1',
        case_type: 'ORDER_EXCEPTION',
        case_id: orderId,
        requesting_team: 'TRUST_SAFETY_AND_RESOLUTION',
        target_team: 'MARKETPLACE_AND_CATALOG',
        subject: 'Review disputed order',
        question: 'Please review the order evidence and report your findings.',
        priority: 'HIGH',
        status: 'OPEN',
        created_by: 'admin-1',
        due_at: new Date('2026-10-20T00:00:00.000Z'),
        created_at: new Date('2026-10-19T00:00:00.000Z'),
        updated_at: new Date('2026-10-19T00:00:00.000Z'),
    };
    const client = {
        query: async (sql, params = []) => {
            if (sql.includes('INSERT INTO case_rfis')) {
                assert.equal(params[1], orderId);
                return { rows: [rfiRow] };
            }
            return { rows: [] };
        },
    };
    const repository = {
        resolveCase: async (caseType, caseId) => {
            repositoryCalls.push({ caseType, caseId });
            return { row: { qualified: true, id: orderId }, source: 'orders' };
        },
        withTransaction: async (work) => work(client),
    };
    const service = new CollaborationService({ repository, db: { query: async () => ({ rows: [] }) } });

    const resolved = await service.resolveCase('ORDER_EXCEPTION', orderId);
    const result = await service.createRfi({
        resolved,
        assignment: { team: 'TRUST_SAFETY_AND_RESOLUTION', functionalRole: 'TEAM_LEADER' },
        actorId: 'admin-1',
        input: {
            targetTeam: 'MARKETPLACE_AND_CATALOG',
            subject: 'Review disputed order',
            question: 'Please review the order evidence and report your findings.',
            priority: 'HIGH',
            dueHours: 168,
        },
    });

    assert.deepEqual(repositoryCalls, [{ caseType: 'ORDER_EXCEPTION', caseId: orderId }]);
    assert.equal(result.caseId, orderId);
    assert.equal(result.status, 'OPEN');
});
