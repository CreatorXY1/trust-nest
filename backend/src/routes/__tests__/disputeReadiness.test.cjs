'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { StoreHubReadiness, requireStoreHubFeatureReadiness } = require('../../database/storeHubReadiness.cjs');
const { registerUserDisputeRoutes } = require('../dispute.routes.cjs');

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
        req.user = { id: 'seller-user-1', role: String(req.get('x-role') ?? 'SELLER').toLowerCase() };
        req.authTokenPayload = { storeHub: req.get('x-store-hub') === 'true' };
        next();
    };
    const requireSellerType = () => (req, res, next) => {
        if (req.get('x-role') !== 'SELLER') return res.status(403).json({ code: 'SELLER_REQUIRED' });
        return next();
    };
    const pass = (_req, _res, next) => next();
    registerUserDisputeRoutes(app, {
        db: {
            query: async (sql) => { dbQueries.push(String(sql)); return { rows: [] }; },
            connect: async () => { throw new Error('the stubbed repository must not open a transaction'); },
        },
        auth,
        requireSellerType,
        requireSellerContextIfSeller: pass,
        requireBuyerAccount: pass,
        disputeEvidenceUpload: { single: () => pass },
        requireStoreHubFeatureReadiness: (group) => requireStoreHubFeatureReadiness(readiness, group),
        uuid: () => 'test-id',
        io: {},
        uploadSensitiveFile: async () => {},
        downloadSensitiveFile: async () => { throw new Error('storage must not be reached'); },
        formatError: (error) => error?.message,
        toInteger: (value, fallback) => Number.parseInt(value ?? '', 10) || fallback,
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
const JSON_HEADERS = { ...READY_HEADERS, 'content-type': 'application/json' };
const DISPUTE_PATH = '/api/disputes/11111111-1111-1111-1111-111111111111';

test('Store Hub dispute list with UNKNOWN readiness fails closed before any repository query', async (t) => {
    const server = await withServer(t);
    const response = await server.request('/api/disputes', { headers: READY_HEADERS });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), {
        code: 'FEATURE_NOT_READY', retryable: true,
        message: 'This feature is temporarily unavailable. Please try again later.',
    });
    assert.equal(server.readinessChecks, 1);
    assert.deepEqual(server.readinessGroups, ['SELLER_DISPUTES']);
    assert.deepEqual(server.dbQueries, [], 'readiness must reject before the dispute list query runs');
});

test('Store Hub dispute list with FAIL readiness also fails closed', async (t) => {
    const server = await withServer(t, { readinessStatus: 'FAIL' });
    const response = await server.request('/api/disputes', { headers: READY_HEADERS });
    assert.equal(response.status, 503);
    assert.deepEqual(server.dbQueries, [], 'a FAIL result must not reach the dispute repository');
});

test('Store Hub seller response with UNKNOWN readiness fails closed before the dispute write', async (t) => {
    const server = await withServer(t);
    const response = await server.request(`${DISPUTE_PATH}/response`, {
        method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ sellerResponse: 'REJECT_CLAIM', note: 'x' }),
    });
    assert.equal(response.status, 503);
    assert.deepEqual(server.readinessGroups, ['SELLER_DISPUTES']);
    assert.deepEqual(server.dbQueries, [], 'readiness must reject before any dispute read or write');
});

test('Store Hub appeal with UNKNOWN readiness fails closed before the appeal write', async (t) => {
    const server = await withServer(t);
    const response = await server.request(`${DISPUTE_PATH}/appeal`, {
        method: 'POST', headers: JSON_HEADERS,
        body: JSON.stringify({ appealReason: 'NEW_EVIDENCE', writtenJustification: 'photos' }),
    });
test('unauthorized seller role is rejected before dispute readiness inspection', async (t) => {
    const server = await withServer(t);
    const response = await server.request(`${DISPUTE_PATH}/response`, {
        method: 'POST', headers: { 'x-store-hub': 'true', 'x-role': 'BUYER', 'content-type': 'application/json' },
        body: JSON.stringify({ sellerResponse: 'REJECT_CLAIM', note: 'x' }),
    });
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { code: 'SELLER_REQUIRED' });
    assert.equal(server.readinessChecks, 0);
    assert.deepEqual(server.dbQueries, []);
});

test('Store Hub dispute list with PASS readiness runs the owner-scoped dispute read', async (t) => {
    const server = await withServer(t, { readinessStatus: 'PASS' });
    const response = await server.request('/api/disputes', { headers: READY_HEADERS });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { disputes: [] });
    assert.equal(server.dbQueries.length, 1);
    assert.equal(server.dbQueries[0].includes('FROM disputes d'), true);
    assert.equal(server.dbQueries[0].includes('JOIN users b ON b.id = d.buyer_id'), true);
    assert.equal(server.dbQueries[0].includes('JOIN users s ON s.id = d.seller_id'), true);
    assert.equal(server.dbQueries[0].includes('WHERE d.buyer_id = $1 OR d.seller_id = $1'), true);
});

test('legacy Seller dispute request bypasses Store Hub readiness but still reads the dispute surface', async (t) => {
    const server = await withServer(t);
    const response = await server.request('/api/disputes', { headers: { 'x-store-hub': 'false', 'x-role': 'SELLER' } });
    assert.equal(response.status, 200);
    assert.equal(server.readinessChecks, 0);
    assert.equal(server.dbQueries.length, 1);
});
    assert.equal(response.status, 503);
    assert.deepEqual(server.readinessGroups, ['SELLER_DISPUTES']);
    assert.deepEqual(server.dbQueries, []);
});