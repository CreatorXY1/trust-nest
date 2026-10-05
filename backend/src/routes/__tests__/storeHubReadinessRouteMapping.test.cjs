'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { registerSellerCoreRoutes, registerSellerEngagementRoutes } = require('../seller.routes.cjs');
const { registerSellerOrderRoutes } = require('../order.routes.cjs');
const { registerWalletRoutes } = require('../wallet.routes.cjs');
const { registerChatRoutes } = require('../chat.routes.cjs');
const { registerVerificationRoutes } = require('../verification.routes.cjs');
const { registerUserDisputeRoutes } = require('../dispute.routes.cjs');
const { registerDeliveryTaskRoutes } = require('../deliveryTask.routes.cjs');

function routeHarness() {
    const routes = [];
    const app = Object.fromEntries(['get', 'post', 'put', 'patch', 'delete'].map((method) => [method,
        (path, ...handlers) => routes.push({ method: method.toUpperCase(), path, handlers })]));
    const middleware = (label, group) => Object.assign((_req, _res, next) => next(), { label, group });
    const auth = middleware('auth');
    const deps = {
        db: {}, auth,
        requireSellerType: (type) => middleware('seller-type', type),
        requireQualifiedSeller: middleware('qualified-seller'),
        requireBuyerAccount: middleware('buyer-account'),
        requireSellerContextIfSeller: middleware('seller-context'),
        requireSellerMembershipRole: () => middleware('seller-membership-role'),
        requireRoles: () => middleware('roles'),
        requireModuleAccess: () => middleware('module'),
        requirePermissionCheck: () => middleware('permission'),
        requireAdmin: middleware('admin'),
        requireStoreHubFeatureReadiness: (group) => middleware('readiness', group),
        requireStoreHubFeaturesReadiness: (groups) => Object.assign(middleware('readiness'), { groups }),
        uuid: () => 'test-id', io: {}, uploadFile: async () => {}, uploadSensitiveFile: async () => {},
        messageAttachmentUpload: { single: () => middleware('attachment-upload') },
        disputeEvidenceUpload: { single: () => middleware('dispute-evidence-upload') },
        createNotification: async () => {}, formatError: (error) => error?.message,
        resolveSenderRole: () => 'seller',
    };
    return { app, deps, routes };
}

test('Seller commerce reads, catalog writes, and order mutation use their distinct readiness groups', () => {
    const { app, deps, routes } = routeHarness();
    registerSellerCoreRoutes(app, deps);
    registerSellerEngagementRoutes(app, deps);
    registerSellerOrderRoutes(app, deps);
    const find = (method, path) => routes.find((route) => route.method === method && route.path === path);
    assert.equal(find('GET', '/api/seller/dashboard').handlers[2].group, 'SELLER_COMMERCE');
    assert.equal(find('GET', '/api/seller/customers').handlers[2].group, 'SELLER_COMMERCE');
    assert.equal(find('GET', '/api/seller/reviews').handlers[2].group, 'SELLER_COMMERCE');
    assert.equal(find('GET', '/api/seller/orders').handlers[2].group, 'SELLER_COMMERCE');
    for (const [method, path] of [
        ['GET', '/api/seller/products'], ['POST', '/api/seller/products/photos'], ['POST', '/api/seller/products'],
        ['PUT', '/api/seller/products/:id'], ['PATCH', '/api/seller/products/:id/active'],
        ['DELETE', '/api/seller/products/:id'], ['POST', '/api/seller/products/:id/restore'],
    ]) assert.deepEqual(find(method, path).handlers[2].groups, ['CATALOG', 'WORKFORCE', 'SELLER_CATALOG'],
        `${method} ${path} must require catalog, workforce, and compatibility product readiness`);
    assert.equal(find('POST', '/api/seller/products').handlers[3].label, 'qualified-seller',
        'feature readiness must precede the dependent seller-qualification check');
    assert.equal(find('POST', '/api/seller/products/photos').handlers[2].groups.includes('SELLER_CATALOG'), true,
        'photo route readiness must precede its upload/handler side effects');
    assert.deepEqual(find('PATCH', '/api/seller/orders/:id/status').handlers[2].groups,
        ['SELLER_COMMERCE', 'SELLER_ORDER_MUTATION']);
});

test('Seller messaging and wallet use independent readiness groups; messaging gates before upload', () => {
    const { app, deps, routes } = routeHarness();
    registerChatRoutes(app, deps);
    registerWalletRoutes(app, deps);
    const find = (method, path) => routes.find((route) => route.method === method && route.path === path);
    const messageRead = find('GET', '/api/seller/messages/conversations');
    const messageUpload = find('POST', '/api/seller/messages/conversations/:id/attachments');
    const wallet = find('GET', '/api/seller/wallet');
    assert.equal(messageRead.handlers[2].group, 'SELLER_MESSAGING');
    assert.equal(messageUpload.handlers[2].group, 'SELLER_MESSAGING');
    assert.equal(typeof messageUpload.handlers[3], 'function', 'attachment handler must follow messaging readiness');
    assert.equal(wallet.handlers[2].group, 'SELLER_WALLET');
});

test('verification and disputes use independent Store Hub readiness groups', () => {
    const { app, deps, routes } = routeHarness();
    registerVerificationRoutes(app, deps);
    registerUserDisputeRoutes(app, deps);
    const find = (method, path) => routes.find((route) => route.method === method && route.path === path);
    assert.equal(find('GET', '/api/verification/status').handlers[2].group, 'SELLER_VERIFICATION');
    assert.equal(find('GET', '/api/verification/:id').handlers[2].group, 'SELLER_VERIFICATION');
    assert.equal(find('GET', '/api/trust/score/me').handlers[2].group, 'SELLER_VERIFICATION');
    assert.equal(find('POST', '/api/verification/submit').handlers[3].group, 'SELLER_VERIFICATION');
    assert.equal(find('POST', '/api/verification/:id/resubmit').handlers[3].group, 'SELLER_VERIFICATION',
        'resubmit readiness must precede the verification write handler');
    assert.equal(find('GET', '/api/disputes').handlers[2].group, 'SELLER_DISPUTES');
    assert.equal(find('GET', '/api/disputes/:id').handlers[2].group, 'SELLER_DISPUTES');
    assert.equal(find('GET', '/api/disputes/:id/evidence/:evidenceId').handlers[2].group, 'SELLER_DISPUTES');
    const evidenceUpload = find('POST', '/api/disputes/:id/evidence');
    assert.equal(evidenceUpload.handlers[2].group, 'SELLER_DISPUTES');
    assert.equal(evidenceUpload.handlers[3].label, 'dispute-evidence-upload');
    const sellerResponse = find('POST', '/api/disputes/:id/response');
    assert.equal(sellerResponse.handlers[2].group, 'SELLER_DISPUTES',
        'seller response readiness must precede the response write handler');
    assert.equal(find('POST', '/api/disputes/:id/messages').handlers[2].group, 'SELLER_DISPUTES');
    const appeal = find('POST', '/api/disputes/:id/appeal');
    assert.equal(appeal.handlers[2].group, 'SELLER_DISPUTES',
        'appeal readiness must precede the appeal write handler');
    assert.equal(find('POST', '/api/disputes').handlers.some((handler) => handler.group === 'SELLER_DISPUTES'), false,
        'buyer dispute creation is outside the Seller disputes group');
});

test('Seller delivery management routes use independent DELIVERY_MANAGEMENT readiness group', () => {
    const { app, deps, routes } = routeHarness();
    deps.requireStoreHubRole = (role) => Object.assign((_req, _res, next) => next(), { label: 'store-hub-role', role, group: role === 'DELIVERY_WORKER' ? 'DELIVERY_EXECUTION' : undefined });
    deps.deliveryTaskService = {};
    registerDeliveryTaskRoutes(app, deps);
    const find = (method, path) => routes.find((route) => route.method === method && route.path === path);

    for (const [method, path] of [
        ['GET', '/api/seller/delivery/tasks'],
        ['GET', '/api/seller/delivery/eligible-workers'],
        ['GET', '/api/seller/delivery/tasks/:taskId'],
        ['POST', '/api/seller/delivery/tasks/:taskId/assignments'],
        ['POST', '/api/seller/delivery/assignments/:assignmentId/activate'],
        ['POST', '/api/seller/delivery/assignments/:assignmentId/revoke'],
        ['POST', '/api/seller/delivery/assignments/:assignmentId/cancel'],
        ['POST', '/api/seller/delivery/tasks/:taskId/reassign'],
        ['POST', '/api/seller/delivery/tasks/:taskId/disposition'],
    ]) {
        const route = find(method, path);
        assert.ok(route, `route ${method} ${path} must be registered`);
        assert.equal(route.handlers[2].group, 'DELIVERY_MANAGEMENT',
            `${method} ${path} must be guarded by DELIVERY_MANAGEMENT readiness`);
    }

    const workerTasks = find('GET', '/api/delivery/tasks');
    assert.equal(workerTasks.handlers[2].group, 'DELIVERY_EXECUTION',
        'worker routes must use DELIVERY_EXECUTION, not DELIVERY_MANAGEMENT');
});
