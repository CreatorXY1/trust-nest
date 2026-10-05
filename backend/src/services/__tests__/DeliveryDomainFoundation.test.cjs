'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { TransactionContext } = require('../TransactionContext.cjs');
const { ApplicationTransitionBoundary } = require('../ApplicationTransitionBoundary.cjs');
const { OrderStateService } = require('../OrderStateService.cjs');
const { DeliveryAuthorizationService } = require('../DeliveryAuthorizationService.cjs');
const { DeliveryCapabilityService } = require('../DeliveryCapabilityService.cjs');
const { registerDeliveryCapabilityRoutes } = require('../../routes/deliveryCapability.routes.cjs');

test('TransactionContext permits domain queries but denies transaction lifecycle control', async () => {
    const calls = [];
    const tx = new TransactionContext({ query: async (...args) => { calls.push(args); return { rows: [] }; } });
    await tx.query('SELECT 1');
    await assert.rejects(() => tx.query('COMMIT'), /TRANSACTION_LIFECYCLE_OWNED_BY_APPLICATION_BOUNDARY/);
    await assert.rejects(() => tx.query('/*x*/ BEGIN'), /TRANSACTION_LIFECYCLE_OWNED_BY_APPLICATION_BOUNDARY/);
    await assert.rejects(() => tx.query('SELECT 1; COMMIT'), /TRANSACTION_LIFECYCLE_OWNED_BY_APPLICATION_BOUNDARY/);
    tx.close();
    await assert.rejects(() => tx.query('SELECT 2'), /TRANSACTION_CONTEXT_CLOSED/);
    assert.equal(calls.length, 1);
});

test('ApplicationTransitionBoundary owns begin, commit and release around one context', async () => {
    const calls = [];
    const client = {
        query: async (sql) => { calls.push(String(sql).trim()); return { rows: [] }; },
        release: () => calls.push('RELEASE'),
    };
    const boundary = new ApplicationTransitionBoundary({ db: { connect: async () => client } });
    const result = await boundary.execute(async (tx) => {
        await tx.query('SELECT 1');
        return 'committed';
    });
    assert.equal(result, 'committed');
    assert.deepEqual(calls, ['BEGIN', 'SELECT 1', 'COMMIT', 'RELEASE']);
});

test('Order State Service refuses delivery completion while its runtime gate is closed', async () => {
    let transitioned = false;
    const service = new OrderStateService({ repository: {
        lockOrder: async () => ({ id: 'order-1', status: 'SHIPPED', version: 3 }),
        isRuntimeGateOpen: async () => false,
        transitionToDelivered: async () => { transitioned = true; },
    } });
    const result = await service.validateDeliveryCompletion('order-1', 3, { query: async () => ({ rows: [] }) });
    assert.deepEqual(result, { eligible: false, error: 'DELIVERY_COMPLETION_GATE_CLOSED' });
    await assert.rejects(() => service.transitionToDelivered('order-1', 3, { query: async () => ({ rows: [] }) }),
        (error) => error.code === 'DELIVERY_COMPLETION_GATE_CLOSED');
    assert.equal(transitioned, false);
});

test('assigned execution and seller management are distinct authorization predicates', async () => {
    const auth = new DeliveryAuthorizationService();
    const calls = [];
    const tx = { query: async (sql) => {
        calls.push(sql);
        return { rows: String(sql).includes('bm.business_role') ? [{ business_role: 'MANAGER' }] : [{ ok: true }] };
    } };
    const task = { id: 'task-1', business_id: 'business-1', status: 'IN_PROGRESS' };
    const assignment = {
        id: 'assignment-1', task_id: 'task-1', business_id: 'business-1', status: 'ACCEPTED',
        actor_subject_type: 'INTERNAL_USER', actor_user_id: 'user-1', provider_subject_id: null,
    };
    const execution = await auth.assignedActorTaskExecution(tx, {
        task, assignment, actor: { type: 'INTERNAL_USER', userId: 'user-1' },
    });
    const management = await auth.sellerManagementIntervention(tx, {
        businessId: 'business-1', userId: 'manager-1', task,
    });
    assert.equal(execution.predicate, 'ASSIGNED_ACTOR_TASK_EXECUTION');
    assert.equal(management.predicate, 'SELLER_MANAGEMENT_GOVERNED_INTERVENTION');
    assert.equal(calls.length, 3);
    await assert.rejects(() => auth.assignedActorTaskExecution(tx, {
        task, assignment, actor: { type: 'INTERNAL_USER', userId: 'manager-1' },
    }), (error) => error.code === 'DELIVERY_AUTHORIZATION_DENIED');
});

test('assigned execution rejects an assignment whose business differs from the task business before querying membership', async () => {
    const auth = new DeliveryAuthorizationService();
    let queries = 0;
    const tx = { query: async () => { queries += 1; return { rows: [{ ok: true }] }; } };
    const task = { id: 'task-1', business_id: 'business-1', status: 'IN_PROGRESS' };
    const assignment = {
        id: 'assignment-1', task_id: 'task-1', business_id: 'business-2', status: 'ACCEPTED',
        actor_subject_type: 'INTERNAL_USER', actor_user_id: 'worker-1', provider_subject_id: null,
    };
    await assert.rejects(() => auth.assignedActorTaskExecution(tx, {
        task, assignment, actor: { type: 'INTERNAL_USER', userId: 'worker-1' },
    }), (error) => error.code === 'DELIVERY_AUTHORIZATION_DENIED');
    assert.equal(queries, 0, 'a cross-business assignment must be rejected before membership lookup');
});

test('capability grant requires owner authority and audits the created record', async () => {
    const audit = [];
    const ownerId = 'owner-1';
    const targetId = 'worker-1';
    const repository = {
        gateState: async () => 'OPEN',
        findOwnerMembership: async (_tx, _business, userId) => ({ business_role: userId === ownerId ? 'OWNER' : 'MANAGER' }),
        findActiveTargetMembership: async () => ({ user_id: targetId }),
        findCurrent: async () => null,
        create: async (_tx, values) => ({ id: 'capability-1', ...values, status: 'ACTIVE', version: 1 }),
    };
    const idempotencyService = {
        execute: async ({ handler }) => ({ ...(await handler({ query: async () => ({ rows: [] }) })), replayed: false }),
    };
    const service = new DeliveryCapabilityService({
        db: { query: async () => ({ rows: [] }) }, boundary: {}, repository, idempotencyService,
        auditRepository: { insertOperationalAudit: async (_tx, entry) => audit.push(entry) },
    });
    const result = await service.grant({
        businessId: 'business-1', actorUserId: ownerId, targetUserId: targetId,
        expectedCapabilityVersion: 0, reason: 'Approved delivery access',
        idempotencyKey: 'capability-grant-test-0001', correlationId: 'corr-1',
    });
    assert.equal(result.status, 'ACTIVE');
    assert.equal(result.version, 1);
    assert.equal(audit.length, 1);
    assert.equal(audit[0].eventType, 'CAPABILITY_GRANTED');
    let denied = false;
    try {
        await service.grant({
            businessId: 'business-1', actorUserId: 'manager-1', targetUserId: targetId,
            expectedCapabilityVersion: 0, reason: 'Manager cannot grant',
            idempotencyKey: 'capability-grant-test-0002',
        });
    } catch (error) { denied = error.code === 'CAPABILITY_MANAGEMENT_DENIED'; }
    assert.equal(denied, true);
    assert.equal(audit.length, 1);
});

test('capability HTTP mutation routes remain registered but fail closed while the persistent gate is CLOSED', async () => {
    const routes = [];
    const app = {
        get: (path, ...handlers) => routes.push({ method: 'GET', path, handlers }),
        post: (path, ...handlers) => routes.push({ method: 'POST', path, handlers }),
    };
    const pass = (_req, _res, next) => next();
    registerDeliveryCapabilityRoutes(app, {
        db: { query: async () => ({ rows: [{ state: 'CLOSED' }] }) },
        auth: pass,
        requireSellerType: () => pass,
        applicationTransitionBoundary: {},
        deliveryIdempotencyService: {},
        deliveryAuditRepository: { insertOperationalAudit: async () => {} },
    });
    assert.equal(routes.filter((route) => route.method === 'POST').length, 4);
    const grantRoute = routes.find((route) => route.method === 'POST' && route.path === '/api/seller/delivery/capabilities');
    const handler = grantRoute.handlers.at(-1);
    const response = {
        statusCode: 200,
        body: null,
        status(code) { this.statusCode = code; return this; },
        json(body) { this.body = body; return this; },
    };
    await handler({
        user: { id: 'owner-1' }, currentBusiness: { business_id: 'business-1' },
        body: { targetUserId: 'target-1', expectedCapabilityVersion: 0, reason: 'Gate check', idempotencyKey: 'capability-route-test-001' },
    }, response);
    assert.equal(response.statusCode, 503);
    assert.equal(response.body.code, 'CAPABILITY_MANAGEMENT_GATE_CLOSED');
});
