'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { WalletController } = require('../WalletController.cjs');

function response() {
    return {
        body: null,
        statusCode: 200,
        json(body) { this.body = body; return this; },
        status(code) { this.statusCode = code; return this; },
    };
}

test('Store Hub wallet response masks escrow-held and refunded balances', async () => {
    const controller = new WalletController({
        walletService: { loadSellerWallet: async () => ({
            sellerId: 'seller-account-1', availableBalance: 12, heldBalance: 34,
            releasedBalance: 56, refundedBalance: 78,
        }) },
        formatError: (error) => error.message,
    });
    const res = response();

    await controller.getSellerWallet({ user: { id: 'employee-1' }, storeHubContext: { relationshipType: 'SELLER' } }, res);

    assert.deepEqual(res.body, { wallet: {
        sellerId: 'seller-account-1', availableBalance: 12, releasedBalance: 56,
    } });
});

test('legacy seller wallet response remains unchanged for bounded compatibility', async () => {
    const wallet = { sellerId: 'legacy-seller-1', availableBalance: 12, heldBalance: 34, releasedBalance: 56, refundedBalance: 78 };
    const controller = new WalletController({
        walletService: { loadSellerWallet: async () => wallet },
        formatError: (error) => error.message,
    });
    const res = response();

    await controller.getSellerWallet({ user: { id: 'legacy-seller-1' } }, res);

    assert.deepEqual(res.body, { wallet });
});
