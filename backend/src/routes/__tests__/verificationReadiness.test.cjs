'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { StoreHubReadiness, requireStoreHubFeatureReadiness } = require('../../database/storeHubReadiness.cjs');
const { registerVerificationRoutes } = require('../verification.routes.cjs');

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
        next();
    };
    const requireSellerType = () => (req, res, next) => {
        if (req.get('x-role') !== 'SELLER') return res.status(403).json({ code: 'SELLER_REQUIRED' });
        return next();
    };
    const pass = (_req, _res, next) => next();
    registerVerificationRoutes(app, {
        db: { query: async (sql) => { dbQueries.push(String(sql)); return { rows: [] }; } },
        auth,
        requireSellerType,
        requireSellerContextIfSeller: pass,
        requireSellerMembershipRole: () => pass,
        requireAdmin: pass,
        requireModuleAccess: () => pass,
        requirePermissionCheck: () => pass,
        requireStoreHubFeatureReadiness: (group) => requireStoreHubFeatureReadiness(readiness, group),
        uuid: () => 'test-id',
        createNotification: async () => {},
        formatError: (error) => error?.message,
        businessRepository: { syncBusinessVerificationStatus: async () => {} },
    });
    app.use((error, _req, res, _next) => res.status(500).json({ code: error.code || 'TEST_ERROR' }));
    const server = await new Promise((resolve) => {
        const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
    });
    t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
    const address = server.address();
    return {
        request: (path, options = {}) => fetch(`http://127.0.0.1:${address.port}${path}`, options),
        get readinessChecks() { return readinessChecks; },
        get readinessGroups() { return [...readinessGroups]; },
        get dbQueries() { return [...dbQueries]; },
    };
}

const READY_HEADERS = { 'x-store-hub': 'true', 'x-role': 'SELLER' };

test('Store Hub verification status with UNKNOWN readiness fails closed before any repository query', async (t) => {
    const server = await withServer(t);
    const response = await server.request('/api/verification/status', { headers: READY_HEADERS });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), {
        code: 'FEATURE_NOT_READY', retryable: true,
        message: 'This feature is temporarily unavailable. Please try again later.',
    });
    assert.equal(server.readinessChecks, 1);
    assert.deepEqual(server.readinessGroups, ['SELLER_VERIFICATION']);
    assert.deepEqual(server.dbQueries, [], 'readiness must reject before the verification query runs');
});

test('Store Hub verification status with FAIL readiness also fails closed', async (t) => {
    const server = await withServer(t, { readinessStatus: 'FAIL' });
    const response = await server.request('/api/verification/status', { headers: READY_HEADERS });
    assert.equal(response.status, 503);
    assert.deepEqual(server.dbQueries, [], 'a FAIL result must not reach the verification repository');
});

test('Store Hub resubmit with UNKNOWN readiness fails closed before any verification write', async (t) => {
    const server = await withServer(t);
    const response = await server.request('/api/verification/verification-1/resubmit', {
        method: 'POST', headers: { ...READY_HEADERS, 'content-type': 'application/json' }, body: '{}',
    });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), {
        code: 'FEATURE_NOT_READY', retryable: true,
        message: 'This feature is temporarily unavailable. Please try again later.',
    });
    assert.deepEqual(server.readinessGroups, ['SELLER_VERIFICATION']);
    assert.deepEqual(server.dbQueries, [], 'readiness must reject before any resubmit read or write');
});

test('unauthorized role is rejected before verification readiness inspection', async (t) => {
    const server = await withServer(t);
    const response = await server.request('/api/verification/status', { headers: { 'x-store-hub': 'true', 'x-role': 'BUYER' } });
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { code: 'SELLER_REQUIRED' });
    assert.equal(server.readinessChecks, 0);
    assert.deepEqual(server.dbQueries, []);
});

test('Store Hub verification status with PASS returns the owner-scoped status read', async (t) => {
    const server = await withServer(t, { readinessStatus: 'PASS' });
    const response = await server.request('/api/verification/status', { headers: READY_HEADERS });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: 'UNVERIFIED', verification: null });
    assert.equal(server.dbQueries.length, 1);
    assert.equal(server.dbQueries[0].includes('seller_verifications'), true);
    assert.equal(server.dbQueries[0].includes('seller_id = $1'), true);
});

test('Store Hub trust score request with PASS reads trust, badge, and history projections', async (t) => {
    const server = await withServer(t, { readinessStatus: 'PASS' });
    const response = await server.request('/api/trust/score/me', { headers: READY_HEADERS });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { trustScore: null, badges: [], history: [] });
    assert.equal(server.dbQueries.length, 3);
    assert.equal(server.dbQueries.some((sql) => sql.includes('trust_scores')), true);
    assert.equal(server.dbQueries.some((sql) => sql.includes('seller_badges')), true);
    assert.equal(server.dbQueries.some((sql) => sql.includes('trust_score_history')), true);
});

test('legacy Seller verification request bypasses Store Hub readiness but still reads status', async (t) => {
    const server = await withServer(t);
    const response = await server.request('/api/verification/status', { headers: { 'x-store-hub': 'false', 'x-role': 'SELLER' } });
    assert.equal(response.status, 200);
    assert.equal(server.readinessChecks, 0);
    assert.equal(server.dbQueries.length, 1);
});
