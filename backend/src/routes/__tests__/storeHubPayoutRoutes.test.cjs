'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { registerStoreHubRoutes } = require('../storeHub.routes.cjs');

test('Store Hub payout routes keep Seller, Manager, and Admin/Finance authorities separate', () => {
    const routes = [];
    const app = {
        param() {},
        get(path, ...handlers) { routes.push({ method: 'GET', path, handlers }); },
        post(path, ...handlers) { routes.push({ method: 'POST', path, handlers }); },
        put(path, ...handlers) { routes.push({ method: 'PUT', path, handlers }); },
        patch(path, ...handlers) { routes.push({ method: 'PATCH', path, handlers }); },
        delete(path, ...handlers) { routes.push({ method: 'DELETE', path, handlers }); },
    };
    const roleGuard = (...roles) => Object.assign((_req,_res,next) => next(), { roles });
    const middleware = (label) => Object.assign((_req,_res,next) => next(), { label });
    registerStoreHubRoutes(app, {
        db: { query: async () => ({ rows: [] }), connect: async () => ({ query: async () => ({ rows: [] }), release() {} }) },
        uuid: () => '00000000-0000-4000-8000-000000000001',
        auth: middleware('auth'), requireStoreHubRole: roleGuard, requireStoreHubManagerSetup: middleware('manager-setup'),
        requireModuleAccess: (module) => middleware(`module:${module}`),
        requirePermissionCheck: (permission, team) => Object.assign(middleware(`permission:${permission}`), { team }),
        sensitiveDataKey: 'test-only-key',
    });
    const route = (method, path) => routes.find((entry) => entry.method === method && entry.path === path);
    assert.deepEqual(route('GET','/api/store-hub/payout').handlers[1].roles, ['MANAGER','SELLER']);
    assert.deepEqual(route('POST','/api/store-hub/payout-change-requests').handlers[1].roles, ['SELLER']);
    assert.deepEqual(route('GET','/api/store-hub/payout-change-requests').handlers[1].roles, ['MANAGER']);
    assert.deepEqual(route('PATCH','/api/store-hub/payout-change-requests/:requestId').handlers[1].roles, ['MANAGER']);
    assert.deepEqual(route('POST','/api/store-hub/payout-destinations').handlers[1].roles, ['MANAGER']);
    const adminReview = route('PATCH','/api/admin/store-hub/payout-destinations/:destinationId/review');
    assert.equal(adminReview.handlers[1].label, 'module:payments');
    assert.equal(adminReview.handlers[2].label, 'permission:payments.view');
});
