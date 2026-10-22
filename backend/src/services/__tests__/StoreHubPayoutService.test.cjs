'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { StoreHubPayoutService, StoreHubPayoutError } = require('../StoreHubPayoutService.cjs');

function harness() {
    const calls = [];
    const repository = {
        withTransaction: async (work) => work({}),
        getOverview: async (businessId) => ({ latestDestination: null, events: [], businessId }),
        createChangeRequest: async (data) => { calls.push(['request', data]); return data; },
        reviewChangeRequest: async (data) => { calls.push(['reviewRequest', data]); return { status: data.decision }; },
        submitDestination: async (data) => { calls.push(['submit', data]); return { id: data.id, last4: data.last4 }; },
        createPayoutRequest: async (data) => { calls.push(['payoutRequest', data]); return { id: data.id, amount: data.amount, status: 'SUBMITTED' }; },
        listPayoutRequests: async () => [],
        reviewDestination: async (data) => { calls.push(['reviewDestination', data]); return { status: data.status }; },
    };
    const service = new StoreHubPayoutService({ repository, uuid: () => 'payout-id', sensitiveDataKey: 'test-only-key' });
    return { service, calls };
}

test('Manager payout-change request stores bounded intent without destination credentials', async () => {
    const { service, calls } = harness();
    const result = await service.requestChange({ businessId: 'business-a', actorId: 'manager-a', reason: 'Please update the bank destination.', requestId: 'trace-1' });
    assert.equal(result.businessId, 'business-a');
    assert.equal(calls[0][1].actorId, 'manager-a');
    assert.equal(Object.hasOwn(calls[0][1], 'accountIdentifier'), false);
});

test('Manager payout submission encrypts credentials and returns only last four digits', async () => {
    const { service, calls } = harness();
    const result = await service.submitDestination({
        businessId: 'business-a', actorId: 'manager-a', requestId: '00000000-0000-4000-8000-000000000002', traceId: 'trace-2',
        body: { method: 'BANK_ACCOUNT', accountHolderName: 'Sample Shop', provider: 'Sample Bank', accountIdentifier: '1234-5678-9012' },
    });
    const saved = calls[0][1];
    assert.equal(saved.businessId, 'business-a');
    assert.equal(saved.last4, '9012');
    assert.notEqual(saved.encrypted, '123456789012');
    assert.equal(JSON.stringify(result).includes('123456789012'), false);
});

test('payout operations reject missing tenant scope and invalid credentials', async () => {
    const { service } = harness();
    await assert.rejects(() => service.getOverview(null), (error) => error instanceof StoreHubPayoutError && error.status === 403);
    await assert.rejects(() => service.submitDestination({ businessId: 'business-a', actorId: 'manager-a', requestId: 'r', body: {
        method: 'BANK_ACCOUNT', accountHolderName: 'Shop', provider: 'Bank', accountIdentifier: '12',
    } }), (error) => error instanceof StoreHubPayoutError && error.status === 400);
});

test('only explicit reviewed payout decisions are accepted', async () => {
    const { service } = harness();
    await assert.rejects(() => service.reviewDestination({ destinationId: 'd', actorId: 'admin', status: 'SUPERSEDED' }),
        (error) => error instanceof StoreHubPayoutError && error.status === 400);
    await assert.rejects(() => service.reviewChangeRequest({ businessId: 'b', requestId: 'r', actorId: 'm', decision: 'IGNORE' }),
        (error) => error instanceof StoreHubPayoutError && error.status === 400);
});

test('Manager payout request validates amount and never includes destination credentials', async () => {
    const { service, calls } = harness();
    const result = await service.requestPayout({
        businessId: 'business-a', actorId: 'manager-a', destinationId: '00000000-0000-4000-8000-000000000003',
        amount: '1250.50', note: 'Weekly operating payout.', idempotencyKey: 'manager-request-1', traceId: 'trace-3',
    });
    assert.equal(result.status, 'SUBMITTED');
    assert.equal(calls[0][0], 'payoutRequest');
    assert.equal(calls[0][1].amount, '1250.50');
    assert.equal(Object.hasOwn(calls[0][1], 'accountIdentifier'), false);
    await assert.rejects(() => service.requestPayout({
        businessId: 'business-a', actorId: 'manager-a', destinationId: '00000000-0000-4000-8000-000000000003', amount: '0', idempotencyKey: 'manager-request-2',
    }), (error) => error instanceof StoreHubPayoutError && error.status === 400);
});
