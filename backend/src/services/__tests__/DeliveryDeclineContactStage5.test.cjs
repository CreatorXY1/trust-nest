'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { DeliveryTaskService } = require('../DeliveryTaskService.cjs');

const taskId = '11111111-1111-4111-8111-111111111111';
const assignmentId = '22222222-2222-4222-8222-222222222222';
const businessId = '33333333-3333-4333-8333-333333333333';
const workerId = '44444444-4444-4444-8444-444444444444';
const sellerId = '55555555-5555-4555-8555-555555555555';

function makeService({ contactPhone = '+639171234567', assignmentOverrides = {} } = {}) {
    const task = { id: taskId, order_id: 'order-1', business_id: businessId, status: 'NOT_STARTED', version: 3 };
    const assignment = {
        id: assignmentId, task_id: taskId, business_id: businessId,
        actor_subject_type: 'INTERNAL_USER', actor_user_id: workerId,
        status: 'ASSIGNED', version: 2, ...assignmentOverrides,
    };
    const state = { changed: null, audit: [], idempotencyRequest: null };
    const tx = {};
    const service = new DeliveryTaskService({
        db: {}, boundary: { execute: (handler) => handler(tx) },
        repository: {
            lockTask: async () => task,
            listTaskAssignments: async () => [assignment],
            findWorkerContact: async () => contactPhone,
            transitionAssignment: async (_tx, _assignment, update) => {
                state.changed = update;
                return { ...assignment, status: update.status, reason: update.reason,
                    decline_contact_phone: update.declineContactPhone, version: 3 };
            },
            findTask: async () => task,
        },
        authorizationService: {
            sellerBusinessManagement: async (_tx, args) => ({ business_role: args.allowedRoles[0] }),
            assignmentOfferResponse: async (_tx, args) => {
                assert.equal(args.actorUserId, workerId);
                assert.equal(args.action, 'DECLINE');
            },
            sellerManagementIntervention: async () => ({ predicate: 'SELLER_MANAGEMENT_GOVERNED_INTERVENTION' }),
        },
        idempotencyService: { execute: async ({ request, handler }) => {
            state.idempotencyRequest = request;
            return handler(tx);
        } },
        auditRepository: { insertOperationalAudit: async (_tx, entry) => state.audit.push(entry) },
        evidenceService: {}, orderStateService: {},
    });
    return { service, state, task, assignment };
}

test('worker decline snapshots the server-recorded membership contact; client contact is ignored', async () => {
    const { service, state } = makeService();
    const result = await service.declineAssignment({
        taskId, actorUserId: workerId, expectedTaskVersion: 3, expectedAssignmentVersion: 2,
        reason: 'Vehicle issue', contactPhone: '+639000000000',
        idempotencyKey: 'stage5-decline-contact-0001', correlationId: 'stage5-test',
    });

    assert.equal(state.changed.status, 'DECLINED');
    assert.equal(state.changed.reason, 'Vehicle issue');
    assert.equal(state.changed.declineContactPhone, '+639171234567');
    assert.equal(result.assignmentState, 'DECLINED');
    assert.equal(JSON.stringify(state.audit).includes('+639171234567'), false,
        'Private contact must not be copied into the broad operational audit record.');
    assert.equal(JSON.stringify(state.idempotencyRequest).includes('+639000000000'), false,
        'A client-supplied contact must not enter the idempotency request.');
});

test('worker decline fails closed when no active membership contact is available', async () => {
    const { service, state } = makeService({ contactPhone: null });
    await assert.rejects(() => service.declineAssignment({
        taskId, actorUserId: workerId, expectedTaskVersion: 3, expectedAssignmentVersion: 2,
        reason: 'Vehicle issue', idempotencyKey: 'stage5-decline-contact-0002',
    }), (error) => error.code === 'DECLINE_CONTACT_REQUIRED');
    assert.equal(state.changed, null);
    assert.equal(state.audit.length, 0);
});

test('Seller task projection exposes decline contact only on a declined assignment', async () => {
    const { service, task } = makeService();
    const declined = { assignmentId, actor_subject_type: 'INTERNAL_USER', actor_user_id: workerId,
        status: 'DECLINED', reason: 'Vehicle issue', decline_contact_phone: '+639171234567', version: 3 };
    const pending = { ...declined, id: '66666666-6666-4666-8666-666666666666', status: 'ASSIGNED' };
    service.repository.listTaskAssignments = async () => [declined, pending];
    const result = await service.getSellerTask({ businessId, taskId, actorUserId: sellerId });

    assert.equal(result.taskId, task.id);
    assert.equal(result.assignments[0].declineReason, 'Vehicle issue');
    assert.equal(result.assignments[0].declineContactPhone, '+639171234567');
    assert.equal(Object.hasOwn(result.assignments[1], 'declineContactPhone'), false);
});

test('Seller eligible-worker projection is business-scoped and does not return contact data', async () => {
    const { service, state } = makeService();
    let scopedBusinessId = null;
    service.repository.listEligibleInternalActors = async (_tx, requestedBusinessId) => {
        scopedBusinessId = requestedBusinessId;
        return [{ user_id: workerId, name: 'Delivery Worker' }];
    };
    const result = await service.listEligibleDeliveryWorkers({ businessId, actorUserId: sellerId });

    assert.equal(scopedBusinessId, businessId);
    assert.deepEqual(result, [{ userId: workerId, displayName: 'Delivery Worker' }]);
    assert.equal(JSON.stringify(result).includes('+639171234567'), false);
    assert.equal(state.audit[0].eventType, 'SELLER_DELIVERY_ELIGIBLE_WORKERS_VIEWED');
});
