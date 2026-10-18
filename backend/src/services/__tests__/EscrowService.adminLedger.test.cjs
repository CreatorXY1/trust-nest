'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { EscrowRepository } = require('../../repositories/EscrowRepository.cjs');
const { EscrowService } = require('../EscrowService.cjs');

test('admin escrow ledger returns renderer entries with joined buyer and seller names', async () => {
    let queryText = '';
    const repository = new EscrowRepository({
        db: {
            query: async (sql) => {
                queryText = sql;
                return {
                    rows: [{
                        id: 'ledger-1',
                        order_id: 'order-1234567890',
                        buyer_id: 'buyer-1',
                        seller_id: 'seller-1',
                        transaction_type: 'PAYMENT_HELD',
                        amount: '125.50',
                        balance_before: '0.00',
                        balance_after: '125.50',
                        reference_id: null,
                        notes: null,
                        performed_by: null,
                        ip_address: null,
                        user_agent: null,
                        created_at: '2026-10-09T00:00:00.000Z',
                        performed_by_name: null,
                        buyer_name: 'Buyer Example',
                        seller_name: 'Seller Example Store',
                        financial_state: 'HELD',
                    }],
                };
            },
        },
    });
    const service = new EscrowService({ escrowRepository: repository, uuid: () => 'unused' });

    const result = await service.loadAdminEscrowLedger({ limit: '100' });

    assert.match(queryText, /LEFT JOIN users buyer ON buyer\.id = el\.buyer_id/);
    assert.match(queryText, /LEFT JOIN users seller ON seller\.id = el\.seller_id/);
    assert.deepEqual(result.entries, [{
        id: 'ledger-1',
        orderId: 'order-1234567890',
        buyerName: 'Buyer Example',
        sellerName: 'Seller Example Store',
        amount: 125.5,
        currency: 'PHP',
        status: 'held',
        createdAt: '2026-10-09T00:00:00.000Z',
    }]);
});

test('admin escrow ledger preserves rows whose order was deleted', async () => {
    const service = new EscrowService({
        escrowRepository: {
            loadAdminEscrowLedger: async () => [{
                id: 'ledger-orphan',
                order_id: null,
                amount: '10.00',
                transaction_type: 'ADJUSTMENT',
                created_at: '2026-10-09T00:00:00.000Z',
                buyer_name: '—',
                seller_name: '—',
                financial_state: null,
            }],
        },
        uuid: () => 'unused',
    });

    const result = await service.loadAdminEscrowLedger({});

    assert.equal(result.entries[0].orderId, null);
    assert.equal(result.entries[0].status, 'adjustment');
});

test('a dispute freeze pauses the delivered review timer with only the remaining seconds', async () => {
    let saved;
    const repository = {
        getReviewTimerForUpdate: async () => ({
            remaining_seconds: 7200,
            running_since: new Date(Date.now() - 120_000),
            paused_at: null,
            completed_at: null,
        }),
        saveReviewTimer: async (_client, timer) => { saved = timer; },
    };
    const service = new EscrowService({ escrowRepository: repository, uuid: () => 'unused' });

    await service.pauseReviewTimer({}, 'order-1');

    assert.ok(saved.remainingSeconds >= 7078 && saved.remainingSeconds <= 7080);
    assert.ok(saved.pausedAt instanceof Date);
    assert.equal(saved.runningSince, undefined);
});

test('a resolved freeze resumes the timer with the persisted remainder', async () => {
    let saved;
    const repository = {
        getReviewTimerForUpdate: async () => ({ remaining_seconds: 3600, paused_at: new Date(), completed_at: null }),
        saveReviewTimer: async (_client, timer) => { saved = timer; },
    };
    const service = new EscrowService({ escrowRepository: repository, uuid: () => 'unused' });

    await service.resumeReviewTimer({}, 'order-1');

    assert.equal(saved.remainingSeconds, 3600);
    assert.ok(saved.runningSince instanceof Date);
    assert.equal(saved.pausedAt, undefined);
});

test('unfreezing a delivered order without a timer starts a fresh review window', async () => {
    let saved;
    const repository = {
        getReviewTimerForUpdate: async () => null,
        getLatestDeliveredAt: async () => new Date(Date.now() - 86_400_000),
        saveReviewTimer: async (_client, timer) => { saved = timer; },
    };
    const service = new EscrowService({ escrowRepository: repository, uuid: () => 'unused', autoReleaseHours: 72 });

    await service.resumeReviewTimer({}, 'order-1');

    assert.equal(saved.remainingSeconds, 72 * 60 * 60);
    assert.ok(saved.runningSince instanceof Date);
});
