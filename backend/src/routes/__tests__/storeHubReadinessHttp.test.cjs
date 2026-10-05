'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { StoreHubReadiness, requireStoreHubFeatureReadiness } = require('../../database/storeHubReadiness.cjs');
const { registerDeliveryTaskRoutes } = require('../deliveryTask.routes.cjs');

async function withServer(t, { readinessStatus = 'UNKNOWN', service = {}, upload } = {}) {
    const app = express();
    app.use(express.json());
    let readinessChecks = 0;
    const readinessGroups = [];
    const readiness = new StoreHubReadiness({
        db: { connect: async () => { throw new Error('Incomplete contracts must not connect.'); } },
        groups: {},
    });
    readiness.check = async (group) => {
        readinessChecks += 1;
        readinessGroups.push(group);
        return { status: readinessStatus, checkedAt: '2026-10-02T00:00:00.000Z', checks: [{ id: group, status: readinessStatus }] };
    };
    const auth = (req, _res, next) => {
        req.user = { id: 'worker-or-seller-1' };
        req.authTokenPayload = { storeHub: req.get('x-store-hub') === 'true' };
        req.currentBusiness = { business_id: 'business-1' };
        next();
    };
    const requireStoreHubRole = (requiredRole) => (req, res, next) => {
        if (req.get('x-role') !== requiredRole) return res.status(403).json({ code: 'ROLE_REQUIRED' });
        return next();
    };
    const requireSellerType = () => (req, res, next) => {
        if (req.get('x-role') !== 'SELLER') return res.status(403).json({ code: 'SELLER_REQUIRED' });
        return next();
    };
    registerDeliveryTaskRoutes(app, {
        auth,
        requireSellerType,
        requireStoreHubRole,
        requireStoreHubFeatureReadiness: (group) => requireStoreHubFeatureReadiness(readiness, group),
        deliveryTaskService: service,
        deliveryEvidenceUpload: upload,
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
    };
}

test('Store Hub worker request with UNKNOWN readiness fails closed before task service', async (t) => {
    let serviceCalls = 0;
    const server = await withServer(t, {
        service: { listActorTasks: async () => { serviceCalls += 1; return []; } },
    });
    const response = await server.request('/api/delivery/tasks', {
        headers: { 'x-store-hub': 'true', 'x-role': 'DELIVERY_WORKER' },
    });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), {
        code: 'FEATURE_NOT_READY', retryable: true,
        message: 'This feature is temporarily unavailable. Please try again later.',
    });
    assert.equal(server.readinessChecks, 1);
    assert.equal(serviceCalls, 0, 'readiness must reject before a task query or service call');
});

test('unauthorized role is rejected before readiness inspection', async (t) => {
    let serviceCalls = 0;
    const server = await withServer(t, {
        service: { listActorTasks: async () => { serviceCalls += 1; return []; } },
    });
    const response = await server.request('/api/delivery/tasks', {
        headers: { 'x-store-hub': 'true', 'x-role': 'SELLER' },
    });
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { code: 'ROLE_REQUIRED' });
    assert.equal(server.readinessChecks, 0);
    assert.equal(serviceCalls, 0);
});

test('UNKNOWN worker readiness rejects multipart outcome before evidence upload side effects', async (t) => {
    let uploadCalls = 0;
    let serviceCalls = 0;
    const server = await withServer(t, {
        upload: { array: () => (_req, _res, next) => { uploadCalls += 1; next(); } },
        service: { recordDeliveryOutcome: async () => { serviceCalls += 1; return {}; } },
    });
    const response = await server.request('/api/delivery/tasks/task-1/outcome', {
        method: 'POST',
        headers: {
            'x-store-hub': 'true', 'x-role': 'DELIVERY_WORKER',
            'content-type': 'multipart/form-data; boundary=test-boundary',
        },
        body: '--test-boundary--\r\n',
    });
    assert.equal(response.status, 503);
    assert.equal(server.readinessChecks, 1);
    assert.equal(uploadCalls, 0, 'readiness must run before multipart upload middleware');
    assert.equal(serviceCalls, 0);
});

test('legacy Seller delivery read bypasses Store Hub readiness but remains business-scoped', async (t) => {
    const calls = [];
    const server = await withServer(t, {
        service: { listSellerTasks: async (args) => { calls.push(args); return [{ taskId: 'legacy-task' }]; } },
    });
    const response = await server.request('/api/seller/delivery/tasks', {
        headers: { 'x-store-hub': 'false', 'x-role': 'SELLER' },
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { tasks: [{ taskId: 'legacy-task' }] });
    assert.equal(server.readinessChecks, 0);
    assert.deepEqual(calls, [{ businessId: 'business-1', actorUserId: 'worker-or-seller-1' }]);
});

test('Store Hub Seller delivery read remains unavailable when its management contract is UNKNOWN', async (t) => {
    let serviceCalls = 0;
    const server = await withServer(t, {
        service: { listSellerTasks: async () => { serviceCalls += 1; return []; } },
    });
    const response = await server.request('/api/seller/delivery/tasks', {
        headers: { 'x-store-hub': 'true', 'x-role': 'SELLER' },
    });
    assert.equal(response.status, 503);
    assert.equal(server.readinessChecks, 1);
    assert.deepEqual(server.readinessGroups, ['DELIVERY_MANAGEMENT']);
    assert.equal(serviceCalls, 0);
});
