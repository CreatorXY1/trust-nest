'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { StoreHubReadiness, requireStoreHubFeatureReadiness } = require('../../database/storeHubReadiness.cjs');
const { registerWalletRoutes } = require('../wallet.routes.cjs');

const WALLET_ROW = {
    id: 'wallet-1',
    seller_id: 'seller-user-1',
    available_balance: '10.00',
    held_balance: '2.00',
    released_balance: '8.00',
    refunded_balance: '0.00',
    created_at: '2026-10-04T00:00:00.000Z',
    updated_at: '2026-10-04T00:00:00.000Z',
};

async function withServer(t, { readinessStatus = 'UNKNOWN' } = {}) {
    const app = express();
    app.use(express.json());
    let readinessChecks = 0;
    const readinessGroups = [];
    const dbQueries = [];
    const readiness = new StoreHubReadiness({
        db: { connect: async () => { throw new Error('The stubbed readiness must not inspect the database.'); } },
        groups: {},
    });
    readiness.check = async (group) => {
        readinessChecks += 1;
        readinessGroups.push(group);
        return { status: readinessStatus, checkedAt: '2026-10-04T00:00:00.000Z', checks: [{ id: group, status: readinessStatus }] };
    };
    const auth = (req, _res, next) => {
        req.user = { id: 'seller-user-1' };
        req.authTokenPayload = { storeHub: req.get('x-store-hub') === 'true' };
        if (req.authTokenPayload.storeHub) req.storeHubContext = { businessId: 'business-1' };
        next();
    };
    const requireSellerType = () => (req, res, next) => {
        if (req.get('x-role') !== 'SELLER') return res.status(403).json({ code: 'SELLER_REQUIRED' });
        return next();
    };
    registerWalletRoutes(app, {
        db: {
            query: async (sql) => {
                dbQueries.push(String(sql));
                return { rows: [WALLET_ROW] };
            },
        },
        auth,
        requireSellerType,
        requireStoreHubFeatureReadiness: (group) => requireStoreHubFeatureReadiness(readiness, group),
        formatError: (error) => error?.message,
    });
    app.use((error, _req, res, _next) => res.status(500).json({ code: error.code || 'TEST_ERROR' }));
    const server = await new Promise((resolve) => {
        const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
    });
    t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
    const address = server.address();
    return {
        request: (options = {}) => fetch(`http://127.0.0.1:${address.port}/api/seller/wallet`, options),
        get readinessChecks() { return readinessChecks; },
        get readinessGroups() { return [...readinessGroups]; },
        get dbQueries() { return [...dbQueries]; },
    };
}

test('Store Hub wallet request with UNKNOWN readiness fails closed before the wallet query', async (t) => {
    const server = await withServer(t);
    const response = await server.request({ headers: { 'x-store-hub': 'true', 'x-role': 'SELLER' } });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), {
        code: 'FEATURE_NOT_READY', retryable: true,
        message: 'This feature is temporarily unavailable. Please try again later.',
    });
    assert.equal(server.readinessChecks, 1);
    assert.deepEqual(server.readinessGroups, ['SELLER_WALLET']);
    assert.deepEqual(server.dbQueries, [], 'readiness must reject before the wallet query runs');
});

test('Store Hub wallet request with FAIL readiness also fails closed', async (t) => {
    const server = await withServer(t, { readinessStatus: 'FAIL' });
    const response = await server.request({ headers: { 'x-store-hub': 'true', 'x-role': 'SELLER' } });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), {
        code: 'FEATURE_NOT_READY', retryable: true,
        message: 'This feature is temporarily unavailable. Please try again later.',
    });
    assert.deepEqual(server.dbQueries, [], 'a FAIL result must not reach the wallet repository');
});

test('unauthorized role is rejected before wallet readiness inspection', async (t) => {
    const server = await withServer(t);
    const response = await server.request({ headers: { 'x-store-hub': 'true', 'x-role': 'BUYER' } });
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { code: 'SELLER_REQUIRED' });
    assert.equal(server.readinessChecks, 0);
    assert.deepEqual(server.dbQueries, []);
});

test('Store Hub wallet request with PASS returns the minimized Store Hub projection', async (t) => {
    const server = await withServer(t, { readinessStatus: 'PASS' });
    const response = await server.request({ headers: { 'x-store-hub': 'true', 'x-role': 'SELLER' } });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
        wallet: { sellerId: 'seller-user-1', availableBalance: 10, releasedBalance: 8 },
    });
    assert.equal(server.dbQueries.length, 1);
    assert.equal(server.dbQueries[0].includes('seller_wallets'), true);
    assert.equal(server.dbQueries[0].includes('seller_id = $1'), true);
});

test('legacy Seller wallet request bypasses Store Hub readiness but still reads the wallet', async (t) => {
    const server = await withServer(t);
    const response = await server.request({ headers: { 'x-store-hub': 'false', 'x-role': 'SELLER' } });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
        wallet: {
            sellerId: 'seller-user-1', availableBalance: 10,
            heldBalance: 2, releasedBalance: 8, refundedBalance: 0,
        },
    });
    assert.equal(server.readinessChecks, 0);
    assert.equal(server.dbQueries.length, 1);
});
