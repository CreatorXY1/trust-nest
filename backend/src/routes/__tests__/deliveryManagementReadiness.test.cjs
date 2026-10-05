'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { StoreHubReadiness, requireStoreHubFeatureReadiness } = require('../../database/storeHubReadiness.cjs');
const { registerDeliveryTaskRoutes } = require('../deliveryTask.routes.cjs');

async function withServer(t, { readinessStatus = 'UNKNOWN' } = {}) {
    const app = express();
    app.use(express.json());
    let readinessChecks = 0;
    const readinessGroups = [];
    const serviceCalls = [];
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
        req.currentBusiness = { business_id: 'biz-1' };
        next();
    };
    const requireSellerType = () => (req, res, next) => {
        if (req.get('x-role') !== 'SELLER') return res.status(403).json({ code: 'SELLER_REQUIRED' });
        return next();
    };
    const pass = (_req, _res, next) => next();

    const deliveryTaskService = {
        listSellerTasks: async (args) => { serviceCalls.push(['listSellerTasks', args]); return [{ id: 'task-1' }]; },
        disposeDeliveryTask: async (args) => { serviceCalls.push(['disposeDeliveryTask', args]); return { taskState: args.disposition }; },
        proposeAssignment: async (args) => { serviceCalls.push(['proposeAssignment', args]); return { assignmentId: 'assign-1' }; },
        listEligibleDeliveryWorkers: async (args) => { serviceCalls.push(['listEligibleDeliveryWorkers', args]); return []; },
        getSellerTask: async (args) => { serviceCalls.push(['getSellerTask', args]); return { id: args.taskId }; },
    };

    registerDeliveryTaskRoutes(app, {
        auth,
        requireSellerType,
        requireStoreHubRole: () => pass,
        requireStoreHubFeatureReadiness: (group) => requireStoreHubFeatureReadiness(readiness, group),
        deliveryTaskService,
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
        get serviceCalls() { return [...serviceCalls]; },
    };
}

const READY_HEADERS = { 'x-store-hub': 'true', 'x-role': 'SELLER' };
const JSON_HEADERS = { ...READY_HEADERS, 'content-type': 'application/json' };
const TASK_PATH = '/api/seller/delivery/tasks/11111111-1111-1111-1111-111111111111';

test('Store Hub seller delivery tasks list with UNKNOWN readiness fails closed before service call', async (t) => {
    const server = await withServer(t);
    const response = await server.request('/api/seller/delivery/tasks', { headers: READY_HEADERS });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), {
        code: 'FEATURE_NOT_READY', retryable: true,
        message: 'This feature is temporarily unavailable. Please try again later.',
    });
    assert.equal(server.readinessChecks, 1);
    assert.deepEqual(server.readinessGroups, ['DELIVERY_MANAGEMENT']);
    assert.deepEqual(server.serviceCalls, [], 'readiness must reject before the delivery task service runs');
});

test('Store Hub seller delivery tasks list with FAIL readiness also fails closed', async (t) => {
    const server = await withServer(t, { readinessStatus: 'FAIL' });
    const response = await server.request('/api/seller/delivery/tasks', { headers: READY_HEADERS });
    assert.equal(response.status, 503);
    assert.deepEqual(server.serviceCalls, [], 'a FAIL result must not reach the service');
});

test('Store Hub seller task disposition with UNKNOWN readiness fails closed before service call', async (t) => {
    const server = await withServer(t);
    const response = await server.request(`${TASK_PATH}/disposition`, {
        method: 'POST', headers: JSON_HEADERS,
        body: JSON.stringify({ disposition: 'CANCELLED', reason: 'Customer requested cancellation', expectedTaskVersion: 1, idempotencyKey: 'idemp-key-1234567890' }),
    });
    assert.equal(response.status, 503);
    assert.deepEqual(server.readinessGroups, ['DELIVERY_MANAGEMENT']);
    assert.deepEqual(server.serviceCalls, [], 'readiness must reject before disposition mutation');
});

test('Store Hub seller assignment propose with UNKNOWN readiness fails closed before service call', async (t) => {
    const server = await withServer(t);
    const response = await server.request(`${TASK_PATH}/assignments`, {
        method: 'POST', headers: JSON_HEADERS,
        body: JSON.stringify({ targetUserId: '22222222-2222-2222-2222-222222222222', expectedTaskVersion: 1, idempotencyKey: 'idemp-key-1234567890' }),
    });
    assert.equal(response.status, 503);
    assert.deepEqual(server.readinessGroups, ['DELIVERY_MANAGEMENT']);
    assert.deepEqual(server.serviceCalls, [], 'readiness must reject before assignment proposal');
});

test('unauthorized seller role is rejected before delivery management readiness inspection', async (t) => {
    const server = await withServer(t);
    const response = await server.request('/api/seller/delivery/tasks', {
        headers: { 'x-store-hub': 'true', 'x-role': 'BUYER' },
    });
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { code: 'SELLER_REQUIRED' });
    assert.equal(server.readinessChecks, 0);
    assert.deepEqual(server.serviceCalls, []);
});

test('Store Hub seller delivery tasks list with PASS readiness executes the service call', async (t) => {
    const server = await withServer(t, { readinessStatus: 'PASS' });
    const response = await server.request('/api/seller/delivery/tasks', { headers: READY_HEADERS });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { tasks: [{ id: 'task-1' }] });
    assert.equal(server.readinessChecks, 1);
    assert.equal(server.serviceCalls.length, 1);
    assert.equal(server.serviceCalls[0][0], 'listSellerTasks');
    assert.deepEqual(server.serviceCalls[0][1], { businessId: 'biz-1', actorUserId: 'seller-user-1' });
});

test('legacy Seller delivery request bypasses Store Hub readiness but executes the service call', async (t) => {
    const server = await withServer(t);
    const response = await server.request('/api/seller/delivery/tasks', {
        headers: { 'x-store-hub': 'false', 'x-role': 'SELLER' },
    });
    assert.equal(response.status, 200);
    assert.equal(server.readinessChecks, 0);
    assert.equal(server.serviceCalls.length, 1);
    assert.equal(server.serviceCalls[0][0], 'listSellerTasks');
});
