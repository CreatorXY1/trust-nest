'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { CollaborationService } = require('../CollaborationService.cjs');

const caseId = 'ORD-MVANMVOD-6f5b5844-3701-417d-9f5c-0c23ab0cbe2c';
const resolved = {
    caseType: 'ORDER_EXCEPTION', caseId,
    owningTeam: 'TRUST_SAFETY_AND_RESOLUTION', exists: true, qualified: true,
};

test('returns an empty RFI list to an authorized case owner when no requests exist', async () => {
    const queries = [];
    const service = new CollaborationService({
        repository: { listRfiAttachments: async () => [] },
        db: { query: async (sql) => {
            queries.push(sql);
            return { rows: [{ allowed: false }] };
        } },
    });

    const rfis = await service.listCaseRfis({
        resolved,
        assignment: { team: 'TRUST_SAFETY_AND_RESOLUTION' },
        adminId: 'admin-owner',
    });

    assert.deepEqual(rfis, []);
    assert.equal(queries.length, 1);
    assert.match(queries[0], /FROM case_rfis/);
});

test('does not reveal an RFI list to a team without docket access', async () => {
    const warnings = [];
    const service = new CollaborationService({
        repository: { listRfiAttachments: async () => [] },
        securityLogger: { warn: (...args) => warnings.push(args) },
        db: { query: async (sql) => {
            if (sql.includes('case_access_grants')) return { rows: [] };
            if (sql.includes('SELECT EXISTS')) return { rows: [{ active: false }] };
            throw new Error(`Unexpected query: ${sql}`);
        } },
    });

    await assert.rejects(
        service.listCaseRfis({
            resolved,
            assignment: { team: 'FINANCE_AND_ESCROW' },
            adminId: 'unrelated-admin',
        }),
        (error) => error.code === 'CASE_NOT_FOUND' && error.status === 404,
    );
    assert.equal(warnings.length, 1);
    assert.equal(warnings[0][0], 'CASE_ACCESS_DENIED');
    assert.equal(warnings[0][1], null);
    assert.equal(warnings[0][2].userId, 'unrelated-admin');
    assert.equal(warnings[0][2].caseType, 'ORDER_EXCEPTION');
    assert.match(warnings[0][2].caseIdHash, /^[a-f0-9]{16}$/);
});

test('allows an authorized read-only case grantee to load the docket without exposing RFIs', async () => {
    const queries = [];
    const service = new CollaborationService({
        repository: { listRfiAttachments: async () => [] },
        db: { query: async (sql) => {
            queries.push(sql);
            if (sql.includes('case_access_grants')) return { rows: [{ expires_at: new Date(Date.now() + 60_000), revoked_at: null }] };
            return { rows: [{ allowed: false }] };
        } },
    });

    const rfis = await service.listCaseRfis({
        resolved,
        assignment: { team: 'FINANCE_AND_ESCROW' },
        adminId: 'granted-admin',
    });

    assert.deepEqual(rfis, []);
    assert.equal(queries.filter((sql) => sql.includes('case_rfis')).length, 1);
});

test('does not allow read-only docket access to create an RFI', async () => {
    const service = new CollaborationService({
        repository: {
            withTransaction: async () => { throw new Error('RFI transaction must not start'); },
        },
        db: { query: async () => ({ rows: [{ expires_at: new Date(Date.now() + 60_000), revoked_at: null }] }) },
    });

    await assert.rejects(
        service.createRfi({
            resolved,
            assignment: { team: 'FINANCE_AND_ESCROW' },
            actorId: 'granted-admin',
            input: {
                targetTeam: 'MARKETPLACE_AND_CATALOG',
                subject: 'Verify order status',
                question: 'Please verify the order status for this case.',
                priority: 'MEDIUM',
                dueHours: 168,
            },
        }),
        (error) => error.code === 'PERMISSION_DENIED' && /read-only case access/i.test(error.message),
    );
});
