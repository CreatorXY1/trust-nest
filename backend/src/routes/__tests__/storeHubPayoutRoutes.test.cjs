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
    const readiness = (group) => middleware(`readiness:${group}`);
    registerStoreHubRoutes(app, {
        db: { query: async () => ({ rows: [] }), connect: async () => ({ query: async () => ({ rows: [] }), release() {} }) },
        uuid: () => '00000000-0000-4000-8000-000000000001',
        auth: middleware('auth'), requireStoreHubRole: roleGuard, requireStoreHubManagerSetup: middleware('manager-setup'),
        requireFeatureReadiness: readiness,
        requireModuleAccess: (module) => middleware(`module:${module}`),
        requirePermissionCheck: (permission, team) => Object.assign(middleware(`permission:${permission}`), { team }),
        sensitiveDataKey: 'test-only-key',
        sellerOnboardingDocumentUpload: { single: () => middleware('document-upload') },
    });
    const route = (method, path) => routes.find((entry) => entry.method === method && entry.path === path);
    assert.deepEqual(route('GET','/api/store-hub/payout').handlers[1].roles, ['MANAGER','SELLER']);
    assert.deepEqual(route('POST','/api/store-hub/payout-change-requests').handlers[1].roles, ['MANAGER']);
    assert.deepEqual(route('GET','/api/store-hub/payout-change-requests').handlers[1].roles, ['MANAGER']);
    assert.deepEqual(route('PATCH','/api/store-hub/payout-change-requests/:requestId').handlers[1].roles, ['MANAGER']);
    assert.deepEqual(route('POST','/api/store-hub/payout-destinations').handlers[1].roles, ['MANAGER']);
    assert.deepEqual(route('POST','/api/store-hub/payout-requests').handlers[1].roles, ['MANAGER']);
    assert.deepEqual(route('GET','/api/store-hub/payout-requests').handlers[1].roles, ['MANAGER','SELLER']);
    assert.equal(route('GET','/api/store-hub/payout').handlers[2].label, 'readiness:PAYOUT');
    assert.equal(route('GET','/api/store-hub/catalog').handlers[2].label, 'readiness:CATALOG');
    const documentUpload = route('POST','/api/store-hub/businesses/:businessId/registration/documents');
    assert.equal(documentUpload.handlers[2].label, 'readiness:REGISTRATION');
    assert.equal(documentUpload.handlers[3].label, 'document-upload', 'readiness must gate before upload side effects');
    const adminReview = route('PATCH','/api/admin/store-hub/payout-destinations/:destinationId/review');
    assert.equal(adminReview.handlers[1].label, 'module:payments');
    assert.equal(adminReview.handlers[2].label, 'permission:store_hub.payout_destinations.review');
    const payoutRequestReview = route('PATCH','/api/admin/store-hub/payout-requests/:payoutRequestId/review');
    assert.equal(payoutRequestReview.handlers[2].label, 'permission:store_hub.payout_requests.review');
    const payoutRequestExecute = route('PATCH','/api/admin/store-hub/payout-requests/:payoutRequestId/execute');
    assert.equal(payoutRequestExecute.handlers[2].label, 'permission:store_hub.payout_requests.execute');
});
