'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const express = require('express');
const { registerStoreHubRoutes } = require('../storeHub.routes.cjs');
const { registerCollaborationRoutes } = require('../collaboration.routes.cjs');

const orderReference = 'ORD-MVANMVOD-6f5b5844-3701-417d-9f5c-0c23ab0cbe2c';
const uuidCaseId = '00000000-0000-4000-8000-000000000001';

function pass(_req, _res, next) { next(); }

function buildApp() {
    const app = express();
    app.use(express.json());
    const db = {
        query: async () => ({ rows: [] }),
        connect: async () => ({ query: async () => ({ rows: [] }), release() {} }),
    };
    const auth = (_req, res) => res.status(401).json({ message: 'Authentication required' });
    const sharedDeps = {
        db,
        uuid: () => uuidCaseId,
        auth,
        requireModuleAccess: () => pass,
        requirePermissionCheck: () => pass,
        requireActiveAssignment: pass,
        requireFeatureReadiness: () => pass,
        requireStoreHubRole: () => pass,
        sensitiveDataKey: 'test-only-key',
    };

    registerStoreHubRoutes(app, sharedDeps);
    registerCollaborationRoutes(app, sharedDeps);
    return app;
}

async function withServer(app, run) {
    const server = await new Promise((resolve) => {
        const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
    });
    try {
        const address = server.address();
        await run(`http://127.0.0.1:${address.port}`);
    } finally {
        await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
}

test('Store Hub recovery UUID validation does not reject text order references on collaboration routes', async () => {
    const app = buildApp();

    await withServer(app, async (baseUrl) => {
        const collaborationResponse = await fetch(
            `${baseUrl}/api/admin/cases/ORDER_EXCEPTION/${encodeURIComponent(orderReference)}/rfis`,
            { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' },
        );
        assert.equal(collaborationResponse.status, 401);
        assert.deepEqual(await collaborationResponse.json(), { message: 'Authentication required' });

        const invalidRecoveryResponse = await fetch(
            `${baseUrl}/api/admin/store-hub/manager-recovery/not-a-uuid`,
        );
        assert.equal(invalidRecoveryResponse.status, 400);
        assert.deepEqual(await invalidRecoveryResponse.json(), { message: 'Invalid storeHubRecoveryCaseId.' });

        const validRecoveryResponse = await fetch(
            `${baseUrl}/api/admin/store-hub/manager-recovery/${uuidCaseId}`,
        );
        assert.equal(validRecoveryResponse.status, 401);
    });
});
