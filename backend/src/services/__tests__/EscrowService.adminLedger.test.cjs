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
