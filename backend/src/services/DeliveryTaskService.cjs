'use strict';

function taskError(code, status = 409) {
    const error = new Error(code);
    error.code = code;
    error.status = status;
    return error;
}

const ACTIVE_ASSIGNMENT_STATES = new Set(['PROPOSED', 'ASSIGNED', 'ACCEPTED']);
const NON_TERMINAL_TASK_STATES = new Set(['NOT_STARTED', 'IN_PROGRESS', 'FAILED']);
const ASSIGNABLE_TASK_STATES = new Set(['NOT_STARTED', 'IN_PROGRESS']);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

class DeliveryTaskService {
    constructor({ db, boundary, repository, authorizationService, idempotencyService, auditRepository,
        evidenceService, orderStateService, createNotification }) {
        this.db = db;
        this.boundary = boundary;
        this.repository = repository;
        this.authorizationService = authorizationService;
        this.idempotencyService = idempotencyService;
        this.auditRepository = auditRepository;
        this.evidenceService = evidenceService;
        this.orderStateService = orderStateService;
        this.createNotification = createNotification;
    }

    async resolveStakeholderUserIds(tx, task) {
        const ids = new Set();
        if (task?.created_by) ids.add(task.created_by);
        if (task?.business_id) {
            try {
                const managers = await tx.query(
                    `SELECT user_id FROM business_memberships WHERE business_id = $1 AND authority_model = 'STORE_HUB' AND business_role = 'MANAGER' AND status = 'ACTIVE'`,
                    [task.business_id]
                );
                for (const row of managers.rows) {
                    if (row.user_id) ids.add(row.user_id);
                }
            } catch (_) {}
        }
        return [...ids];
    }

    // Internal application-boundary operation. It is called only after
    // OrderStateService has approved the seller delivery transition within the
    // caller-owned transaction; no route exposes this command directly.
    async createTaskForObligation(tx, { orderId, obligationKey, transition, actorUserId }) {
        if (!tx || !transition || transition.orderId !== orderId
            || transition.transitioned !== true || transition.status !== 'SHIPPED'
            || !Number.isInteger(Number(transition.version)) || Number(transition.version) < 1) {
            throw taskError('DELIVERY_OBLIGATION_UNSUPPORTED');
        }
        if (!actorUserId) throw taskError('AUTHORIZATION_DENIED', 403);
        if (obligationKey !== 'standard_delivery') throw taskError('DELIVERY_OBLIGATION_UNSUPPORTED');

        const businessId = await this.resolveOrderBusiness(tx, orderId);
        const created = await this.repository.insertTask(tx, {
            orderId, businessId, obligationKey, createdBy: actorUserId,
        });
        if (!created) {
            const existing = await this.repository.findTaskForObligation(tx, orderId, obligationKey);
            const creationAudit = existing
                ? await this.repository.findTaskCreationAudit(tx, existing.id)
                : null;
            if (!existing || existing.business_id !== businessId
                || Number(creationAudit?.source_transition_version) !== Number(transition.version)) {
                throw taskError('DELIVERY_TASK_IDENTITY_CONFLICT');
            }
            return this.taskResult(existing, true);
        }

        await this.auditRepository.insertOperationalAudit(tx, {
            eventType: 'TASK_CREATED',
            actorSubjectType: 'INTERNAL_USER',
            actorUserId,
            businessId,
            taskId: created.id,
            orderId,
            commandType: 'CREATE_TASK_FOR_OBLIGATION',
            priorState: transition.sourceStatus,
            resultingState: 'NOT_STARTED',
            correlationId: transition.correlationId ?? null,
            governanceContext: {
                initiatingSurface: 'SELLER_ORDER_DELIVERY_HANDOFF',
                obligationKey,
                sourceTransitionVersion: Number(transition.version),
            },
        });
        return this.taskResult(created, false);
    }

    async findExistingTaskForDelivery(tx, { orderId }) {
        const existing = await this.repository.findTaskForObligation(tx, orderId, 'standard_delivery');
        if (!existing) return null;
        const businessId = await this.resolveOrderBusiness(tx, orderId);
        const creationAudit = await this.repository.findTaskCreationAudit(tx, existing.id);
        if (existing.business_id !== businessId || !creationAudit?.source_transition_version) {
            throw taskError('DELIVERY_TASK_IDENTITY_CONFLICT');
        }
        return this.taskResult(existing, true);
    }

    async proposeAssignment({ businessId, taskId, actorUserId, targetUserId, predecessorAssignmentId = null,
        expectedTaskVersion, idempotencyKey, correlationId }) {
        this.validateCommand({ businessId, actorUserId, taskId, expectedTaskVersion, idempotencyKey, correlationId });
        if (typeof targetUserId !== 'string' || !UUID_PATTERN.test(targetUserId)) throw taskError('ASSIGNMENT_TARGET_INVALID', 422);
        const normalizedTargetUserId = targetUserId.toLowerCase();
        if (normalizedTargetUserId === String(actorUserId).toLowerCase()) throw taskError('ASSIGNMENT_TARGET_INVALID', 422);
        const request = { businessId, taskId, targetUserId: normalizedTargetUserId,
            predecessorAssignmentId: predecessorAssignmentId?.toLowerCase() ?? null,
            expectedTaskVersion: Number(expectedTaskVersion) };
        return this.command({
            actorUserId, commandType: 'PROPOSE_DELIVERY_ASSIGNMENT', idempotencyKey, request,
            audit: { businessId, taskId, correlationId },
            handler: async (tx) => {
                const task = await this.repository.lockTask(tx, taskId);
                if (!task || task.business_id !== businessId) throw taskError('NOT_FOUND', 404);
                const assignments = await this.repository.listTaskAssignments(tx, taskId, { forUpdate: true });
                await this.assertSellerManager(tx, businessId, actorUserId, task);
                this.assertTaskVersion(task, expectedTaskVersion);
                if (!ASSIGNABLE_TASK_STATES.has(task.status)) throw taskError('INVALID_STATE');
                if (assignments.some((assignment) => ACTIVE_ASSIGNMENT_STATES.has(assignment.status) && assignment.is_primary)) {
                    throw taskError('ACTIVE_ASSIGNMENT_EXISTS');
                }
                const predecessor = this.validateProposalPredecessor(assignments, request.predecessorAssignmentId);
                await this.assertEligibleInternalActor(tx, businessId, normalizedTargetUserId);
                const created = await this.repository.insertInternalAssignment(tx, {
                    taskId, businessId, actorUserId: normalizedTargetUserId, createdBy: actorUserId,
                    predecessorAssignmentId: predecessor?.id ?? null,
                });
                await this.writeAudit(tx, {
                    eventType: 'ASSIGNMENT_CREATED', actorUserId, businessId, taskId,
                    assignmentId: created.id, orderId: task.order_id,
                    commandType: 'PROPOSE_DELIVERY_ASSIGNMENT', resultingState: 'PROPOSED',
                    correlationId,
                    governanceContext: { targetUserId: normalizedTargetUserId, predecessorAssignmentId: predecessor?.id ?? null,
                        authorityClass: 'SELLER_MANAGEMENT_GOVERNED_INTERVENTION' },
                });
                if (this.createNotification) {
                    void this.createNotification(
                        normalizedTargetUserId,
                        'DELIVERY_ASSIGNED',
                        'New Delivery Assignment',
                        `You have been assigned a delivery for Order ${task.order_id}.`,
                        { taskId, orderId: task.order_id, assignmentId: created.id, path: '/delivery?view=tasks' }
                    );
                }
                return this.assignmentResult(task, created, false);
            },
        });
    }

    async activateAssignment({ businessId, assignmentId, actorUserId, expectedTaskVersion,
        expectedAssignmentVersion, idempotencyKey, correlationId }) {
        this.validateCommand({ businessId, actorUserId, assignmentId, expectedTaskVersion,
            expectedAssignmentVersion, idempotencyKey, correlationId });
        const request = { businessId, assignmentId, expectedTaskVersion: Number(expectedTaskVersion),
            expectedAssignmentVersion: Number(expectedAssignmentVersion) };
        return this.command({
            actorUserId, commandType: 'ACTIVATE_DELIVERY_ASSIGNMENT', idempotencyKey, request,
            audit: { businessId, assignmentId, correlationId },
            handler: async (tx) => {
                const current = await this.repository.findAssignment(tx, assignmentId);
                if (!current || current.business_id !== businessId) throw taskError('NOT_FOUND', 404);
                const task = await this.repository.lockTask(tx, current.task_id);
                if (!task || task.business_id !== businessId) throw taskError('NOT_FOUND', 404);
                const assignments = await this.repository.listTaskAssignments(tx, task.id, { forUpdate: true });
                const assignment = assignments.find((entry) => entry.id.toLowerCase() === assignmentId.toLowerCase());
                await this.assertSellerManager(tx, businessId, actorUserId, task);
                this.assertVersions(task, assignment, expectedTaskVersion, expectedAssignmentVersion);
                if (!['NOT_STARTED', 'IN_PROGRESS'].includes(task.status)
                    || assignment.status !== 'PROPOSED') throw taskError('INVALID_STATE');
                if (assignments.some((entry) => entry.id !== assignment.id && entry.is_primary
                    && ACTIVE_ASSIGNMENT_STATES.has(entry.status))) throw taskError('ACTIVE_ASSIGNMENT_EXISTS');
                if (assignment.actor_subject_type !== 'INTERNAL_USER') {
                    throw taskError('EXTERNAL_PROVIDER_AUTHENTICATION_GATE_CLOSED', 503);
                }
                await this.assertEligibleInternalActor(tx, businessId, assignment.actor_user_id);
                const changed = await this.repository.transitionAssignment(tx, assignment, { status: 'ASSIGNED' });
                if (!changed) throw taskError('VERSION_CONFLICT');
                await this.writeAudit(tx, {
                    eventType: 'ASSIGNMENT_ACTIVATED', actorUserId, businessId, taskId: task.id,
                    assignmentId, orderId: task.order_id, commandType: 'ACTIVATE_DELIVERY_ASSIGNMENT',
                    priorState: 'PROPOSED', resultingState: 'ASSIGNED', correlationId,
                    governanceContext: { targetUserId: assignment.actor_user_id,
                        authorityClass: 'SELLER_MANAGEMENT_GOVERNED_INTERVENTION' },
                });
                return this.assignmentResult(task, changed, false);
            },
        });
    }

    async acceptAssignment({ taskId, actorUserId, expectedTaskVersion, expectedAssignmentVersion,
        idempotencyKey, correlationId }) {
        return this.respondToAssignment({ taskId, actorUserId, expectedTaskVersion,
            expectedAssignmentVersion, idempotencyKey, correlationId, action: 'ACCEPT' });
    }

    async declineAssignment({ taskId, actorUserId, expectedTaskVersion, expectedAssignmentVersion,
        reason, idempotencyKey, correlationId }) {
        const normalizedReason = String(reason ?? '').trim();
        if (Array.from(normalizedReason).length < 1 || Array.from(normalizedReason).length > 1024) {
            throw taskError('REASON_REQUIRED', 422);
        }
        return this.respondToAssignment({ taskId, actorUserId, expectedTaskVersion,
            expectedAssignmentVersion, reason: normalizedReason, idempotencyKey, correlationId, action: 'DECLINE' });
    }

    async respondToAssignment({ taskId, actorUserId, expectedTaskVersion, expectedAssignmentVersion,
        reason = null, idempotencyKey, correlationId, action }) {
        this.validateCommand({ taskId, actorUserId, expectedTaskVersion,
            expectedAssignmentVersion, requireAssignmentVersion: true, idempotencyKey, correlationId });
        const commandType = action === 'ACCEPT' ? 'ACCEPT_DELIVERY_ASSIGNMENT' : 'DECLINE_DELIVERY_ASSIGNMENT';
        const request = { taskId, expectedTaskVersion: Number(expectedTaskVersion),
            expectedAssignmentVersion: Number(expectedAssignmentVersion), ...(reason ? { reason } : {}) };
        return this.command({
            actorUserId, commandType, idempotencyKey, request,
            audit: { taskId, correlationId },
            handler: async (tx) => {
                const task = await this.repository.lockTask(tx, taskId);
                if (!task) throw taskError('NOT_FOUND', 404);
                const assignments = await this.repository.listTaskAssignments(tx, taskId, { forUpdate: true });
                const assignment = assignments.find((item) => item.actor_subject_type === 'INTERNAL_USER'
                    && item.actor_user_id === actorUserId && item.status === 'ASSIGNED');
                if (!assignment) throw taskError('INVALID_ASSIGNMENT_STATE');
                this.assertVersions(task, assignment, expectedTaskVersion, expectedAssignmentVersion);
                await this.authorizationService.assignmentOfferResponse(tx, {
                    task, assignment, actorUserId, action,
                });
                if (action === 'ACCEPT' && !['NOT_STARTED', 'IN_PROGRESS'].includes(task.status)) {
                    throw taskError('INVALID_STATE');
                }
                const next = action === 'ACCEPT' ? 'ACCEPTED' : 'DECLINED';
                const declineContactPhone = action === 'DECLINE'
                    ? await this.repository.findWorkerContact(tx, task.business_id, actorUserId)
                    : null;
                if (action === 'DECLINE' && !declineContactPhone) throw taskError('DECLINE_CONTACT_REQUIRED', 409);
                const changed = await this.repository.transitionAssignment(tx, assignment, {
                    status: next, reason, declineContactPhone,
                });
                if (!changed) throw taskError('VERSION_CONFLICT');
                await this.writeAudit(tx, {
                    eventType: action === 'ACCEPT' ? 'ASSIGNMENT_ACCEPTED' : 'ASSIGNMENT_DECLINED',
                    actorUserId, businessId: task.business_id, taskId, assignmentId: assignment.id,
                    orderId: task.order_id, commandType, priorState: 'ASSIGNED', resultingState: next,
                    reason, correlationId,
                });
                if (this.createNotification) {
                    const notifType = action === 'ACCEPT' ? 'DELIVERY_ACCEPTED' : 'DELIVERY_DECLINED';
                    const notifTitle = action === 'ACCEPT' ? 'Delivery Accepted' : 'Delivery Declined';
                    const notifMsg = action === 'ACCEPT'
                        ? `Delivery partner accepted assignment for Order ${task.order_id}.`
                        : `Delivery partner declined assignment for Order ${task.order_id}.${reason ? ` Reason: ${reason}` : ''}`;
                    const stakeholders = await this.resolveStakeholderUserIds(tx, task);
                    for (const recipientId of stakeholders) {
                        void this.createNotification(
                            recipientId,
                            notifType,
                            notifTitle,
                            notifMsg,
                            { taskId, orderId: task.order_id, assignmentId: assignment.id, path: '/manager' }
                        );
                    }
                }
                return this.assignmentResult(task, changed, false);
            },
        });
    }

    async revokeAssignment({ businessId, assignmentId, actorUserId, expectedTaskVersion,
        expectedAssignmentVersion, reason, idempotencyKey, correlationId }) {
        const normalizedReason = this.validateReason(reason);
        this.validateCommand({ businessId, actorUserId, assignmentId, expectedTaskVersion,
            expectedAssignmentVersion, idempotencyKey, correlationId });
        const request = { businessId, assignmentId, expectedTaskVersion: Number(expectedTaskVersion),
            expectedAssignmentVersion: Number(expectedAssignmentVersion), reason: normalizedReason };
        return this.command({
            actorUserId, commandType: 'REVOKE_DELIVERY_ASSIGNMENT', idempotencyKey, request,
            audit: { businessId, assignmentId, correlationId },
            handler: async (tx) => {
                const existing = await this.repository.findAssignment(tx, assignmentId);
                if (!existing || existing.business_id !== businessId) throw taskError('NOT_FOUND', 404);
                const task = await this.repository.lockTask(tx, existing.task_id);
                const assignments = task ? await this.repository.listTaskAssignments(tx, task.id, { forUpdate: true }) : [];
                const assignment = assignments.find((item) => item.id.toLowerCase() === assignmentId.toLowerCase());
                if (!task || !assignment || task.business_id !== businessId) throw taskError('NOT_FOUND', 404);
                await this.assertSellerManager(tx, businessId, actorUserId, task);
                this.assertVersions(task, assignment, expectedTaskVersion, expectedAssignmentVersion);
                if (!['ASSIGNED', 'ACCEPTED'].includes(assignment.status)
                    || !NON_TERMINAL_TASK_STATES.has(task.status)) throw taskError('INVALID_STATE');
                const changed = await this.repository.transitionAssignment(tx, assignment, {
                    status: 'REVOKED', reason: normalizedReason,
                });
                if (!changed) throw taskError('VERSION_CONFLICT');
                await this.writeAudit(tx, {
                    eventType: 'ASSIGNMENT_REVOKED', actorUserId, businessId, taskId: task.id,
                    assignmentId, orderId: task.order_id, commandType: 'REVOKE_DELIVERY_ASSIGNMENT',
                    priorState: assignment.status, resultingState: 'REVOKED',
                    reason: normalizedReason, correlationId,
                    governanceContext: { authorityClass: 'SELLER_MANAGEMENT_GOVERNED_INTERVENTION' },
                });
                if (this.createNotification && assignment.actor_user_id) {
                    void this.createNotification(
                        assignment.actor_user_id,
                        'DELIVERY_CANCELLED',
                        'Assignment Revoked',
                        `Delivery assignment for Order ${task.order_id} was revoked.${normalizedReason ? ` Reason: ${normalizedReason}` : ''}`,
                        { taskId: task.id, orderId: task.order_id, path: '/delivery?view=tasks' }
                    );
                }
                return this.assignmentResult(task, changed, false);
            },
        });
    }

    async cancelAssignment({ businessId, assignmentId, actorUserId, expectedTaskVersion,
        expectedAssignmentVersion, reason, idempotencyKey, correlationId }) {
        const normalizedReason = this.validateReason(reason);
        this.validateCommand({ businessId, actorUserId, assignmentId, expectedTaskVersion,
            expectedAssignmentVersion, idempotencyKey, correlationId });
        const request = { businessId, assignmentId, expectedTaskVersion: Number(expectedTaskVersion),
            expectedAssignmentVersion: Number(expectedAssignmentVersion), reason: normalizedReason };
        return this.command({
            actorUserId, commandType: 'CANCEL_DELIVERY_ASSIGNMENT', idempotencyKey, request,
            audit: { businessId, assignmentId, correlationId },
            handler: async (tx) => {
                const existing = await this.repository.findAssignment(tx, assignmentId);
                if (!existing || existing.business_id !== businessId) throw taskError('NOT_FOUND', 404);
                const task = await this.repository.lockTask(tx, existing.task_id);
                const assignments = task ? await this.repository.listTaskAssignments(tx, task.id, { forUpdate: true }) : [];
                const assignment = assignments.find((item) => item.id.toLowerCase() === assignmentId.toLowerCase());
                if (!task || !assignment || task.business_id !== businessId) throw taskError('NOT_FOUND', 404);
                await this.assertSellerManager(tx, businessId, actorUserId, task);
                this.assertVersions(task, assignment, expectedTaskVersion, expectedAssignmentVersion);
                if (!['ASSIGNED', 'ACCEPTED'].includes(assignment.status)
                    || !NON_TERMINAL_TASK_STATES.has(task.status)) throw taskError('INVALID_STATE');
                const changed = await this.repository.transitionAssignment(tx, assignment, {
                    status: 'CANCELLED', reason: normalizedReason,
                });
                if (!changed) throw taskError('VERSION_CONFLICT');
                await this.writeAudit(tx, {
                    eventType: 'ASSIGNMENT_CANCELLED', actorUserId, businessId, taskId: task.id,
                    assignmentId, orderId: task.order_id, commandType: 'CANCEL_DELIVERY_ASSIGNMENT',
                    priorState: assignment.status, resultingState: 'CANCELLED',
                    reason: normalizedReason, correlationId,
                    governanceContext: { authorityClass: 'SELLER_MANAGEMENT_GOVERNED_INTERVENTION' },
                });
                if (this.createNotification && assignment.actor_user_id) {
                    void this.createNotification(
                        assignment.actor_user_id,
                        'DELIVERY_CANCELLED',
                        'Assignment Cancelled',
                        `Delivery assignment for Order ${task.order_id} was cancelled.${normalizedReason ? ` Reason: ${normalizedReason}` : ''}`,
                        { taskId: task.id, orderId: task.order_id, path: '/delivery?view=tasks' }
                    );
                }
                return this.assignmentResult(task, changed, false);
            },
        });
    }

    async reassignAssignment({ businessId, taskId, assignmentId, actorUserId, targetUserId,
        expectedTaskVersion, expectedAssignmentVersion, reason, idempotencyKey, correlationId }) {
        const normalizedReason = this.validateReason(reason);
        this.validateCommand({ businessId, actorUserId, taskId, assignmentId,
            expectedTaskVersion, expectedAssignmentVersion, idempotencyKey, correlationId });
        if (typeof targetUserId !== 'string' || !UUID_PATTERN.test(targetUserId)) throw taskError('ASSIGNMENT_TARGET_INVALID', 422);
        const normalizedTargetUserId = targetUserId.toLowerCase();
        if (normalizedTargetUserId === String(actorUserId).toLowerCase()) throw taskError('ASSIGNMENT_TARGET_INVALID', 422);
        const request = { businessId, taskId, assignmentId: assignmentId.toLowerCase(), targetUserId: normalizedTargetUserId,
            expectedTaskVersion: Number(expectedTaskVersion), expectedAssignmentVersion: Number(expectedAssignmentVersion),
            reason: normalizedReason };
        return this.command({
            actorUserId, commandType: 'REASSIGN_DELIVERY_ASSIGNMENT', idempotencyKey, request,
            audit: { businessId, taskId, assignmentId, correlationId },
            handler: async (tx) => {
                const task = await this.repository.lockTask(tx, taskId);
                if (!task || task.business_id !== businessId) throw taskError('NOT_FOUND', 404);
                const assignments = await this.repository.listTaskAssignments(tx, taskId, { forUpdate: true });
                const predecessor = assignments.find((item) => item.id.toLowerCase() === assignmentId.toLowerCase());
                await this.assertSellerManager(tx, businessId, actorUserId, task);
                this.assertVersions(task, predecessor, expectedTaskVersion, expectedAssignmentVersion);
                if (!ASSIGNABLE_TASK_STATES.has(task.status)
                    || !['ASSIGNED', 'ACCEPTED'].includes(predecessor.status)) throw taskError('INVALID_STATE');
                if (assignments.some((item) => item.predecessor_assignment_id?.toLowerCase() === predecessor.id.toLowerCase())) {
                    throw taskError('ASSIGNMENT_SUCCESSOR_EXISTS');
                }
                await this.assertEligibleInternalActor(tx, businessId, normalizedTargetUserId);
                const changedPredecessor = await this.repository.transitionAssignment(tx, predecessor, {
                    status: 'REASSIGNED', reason: normalizedReason,
                });
                if (!changedPredecessor) throw taskError('VERSION_CONFLICT');
                const successor = await this.repository.insertInternalAssignment(tx, {
                    taskId, businessId, actorUserId: normalizedTargetUserId, createdBy: actorUserId,
                    predecessorAssignmentId: predecessor.id,
                });
                await this.writeAudit(tx, {
                    eventType: 'ASSIGNMENT_REASSIGNED', actorUserId, businessId, taskId,
                    assignmentId: predecessor.id, orderId: task.order_id,
                    commandType: 'REASSIGN_DELIVERY_ASSIGNMENT', priorState: predecessor.status,
                    resultingState: 'REASSIGNED', reason: normalizedReason, correlationId,
                    governanceContext: { successorAssignmentId: successor.id, targetUserId: normalizedTargetUserId,
                        authorityClass: 'SELLER_MANAGEMENT_GOVERNED_INTERVENTION' },
                });
                return { ...this.assignmentResult(task, successor, false), predecessorAssignmentId: predecessor.id };
            },
        });
    }

    async startDeliveryTask({ taskId, actorUserId, expectedTaskVersion, expectedAssignmentVersion,
        idempotencyKey, correlationId }) {
        this.validateCommand({ taskId, actorUserId, expectedTaskVersion,
            expectedAssignmentVersion, requireAssignmentVersion: true, idempotencyKey, correlationId });
        return this.command({
            actorUserId, commandType: 'START_DELIVERY_TASK', idempotencyKey,
            request: { taskId, expectedTaskVersion: Number(expectedTaskVersion),
                expectedAssignmentVersion: Number(expectedAssignmentVersion) },
            audit: { taskId, correlationId },
            handler: async (tx) => {
                // The approved StartDeliveryTask protocol revalidates the owner
                // and execution authority before taking Task then Assignment locks.
                const taskSnapshot = await this.repository.findTask(tx, taskId);
                const assignmentSnapshot = taskSnapshot
                    ? await this.repository.findAcceptedAssignmentForActor(tx, taskId, actorUserId)
                    : null;
                if (!taskSnapshot || !assignmentSnapshot) throw taskError('NOT_FOUND', 404);
                this.assertVersions(taskSnapshot, assignmentSnapshot, expectedTaskVersion, expectedAssignmentVersion);
                await this.authorizationService.assignedActorTaskExecution(tx, {
                    task: taskSnapshot, assignment: assignmentSnapshot,
                    actor: { type: 'INTERNAL_USER', userId: actorUserId },
                });
                if (!['NOT_STARTED', 'IN_PROGRESS'].includes(taskSnapshot.status)
                    || (taskSnapshot.status === 'IN_PROGRESS' && !taskSnapshot.started_at)) {
                    throw taskError('INVALID_STATE');
                }

                const task = await this.repository.lockTask(tx, taskId);
                if (!task) throw taskError('NOT_FOUND', 404);
                const assignment = await this.repository.lockAssignment(tx, taskId, assignmentSnapshot.id);
                this.assertVersions(task, assignment, expectedTaskVersion, expectedAssignmentVersion);
                if (assignment.actor_subject_type !== 'INTERNAL_USER'
                    || assignment.actor_user_id !== actorUserId || assignment.status !== 'ACCEPTED'
                    || !['NOT_STARTED', 'IN_PROGRESS'].includes(task.status)
                    || (task.status === 'IN_PROGRESS' && !task.started_at)) throw taskError('STALE_ASSIGNMENT');
                const changed = task.status === 'NOT_STARTED'
                    ? await this.repository.startTask(tx, task) : task;
                if (!changed) throw taskError('VERSION_CONFLICT');
                const order = await this.orderStateService.lockOrder(task.order_id, tx);
                if (!order) throw taskError('ORDER_NOT_FOUND', 404);
                let orderTransition;
                if (order.status === 'SHIPPED') {
                    orderTransition = await this.orderStateService.transitionLockedOrderToOutForDelivery(
                        order, task.business_id, tx
                    );
                    await this.writeAudit(tx, {
                        eventType: task.status === 'NOT_STARTED' ? 'TASK_STARTED' : 'TASK_ORDER_RECONCILED',
                        actorUserId, businessId: task.business_id,
                        taskId, assignmentId: assignment.id, orderId: task.order_id,
                        commandType: 'START_DELIVERY_TASK',
                        priorState: task.status === 'NOT_STARTED' ? 'NOT_STARTED' : 'IN_PROGRESS',
                        resultingState: 'OUT_FOR_DELIVERY', correlationId,
                    });
                } else if (order.status === 'OUT_FOR_DELIVERY') {
                    orderTransition = { orderId: order.id, status: order.status, version: Number(order.version) };
                } else {
                    throw taskError('ORDER_DELIVERY_SOURCE_INVALID');
                }
                if (this.createNotification) {
                    if (order.buyer_id) {
                        void this.createNotification(
                            order.buyer_id,
                            'ORDER_OUT_FOR_DELIVERY',
                            'Order Out for Delivery',
                            `Your order ${task.order_id} is now out for delivery!`,
                            { taskId, orderId: task.order_id, path: `/orders/${task.order_id}` }
                        );
                    }
                    const stakeholders = await this.resolveStakeholderUserIds(tx, task);
                    for (const recipientId of stakeholders) {
                        void this.createNotification(
                            recipientId,
                            'DELIVERY_IN_PROGRESS',
                            'Order In Transit',
                            `Order ${task.order_id} is out for delivery with the delivery partner.`,
                            { taskId, orderId: task.order_id, path: '/manager' }
                        );
                    }
                }
                return {
                    taskId, assignmentId: assignment.id, orderId: task.order_id,
                    taskState: changed.status, orderState: orderTransition.status,
                    orderVersion: orderTransition.version,
                    assignmentState: assignment.status, taskVersion: Number(changed.version),
                    assignmentVersion: Number(assignment.version), correlationId: correlationId ?? null,
                    replayed: false,
                };
            },
        });
    }

    async recordDeliveryOutcome({ taskId, actorUserId, expectedTaskVersion, expectedAssignmentVersion,
        outcome, reason, evidence = [], files = [], idempotencyKey, correlationId }) {
        if (!['FAILED', 'RETURNED', 'CANCELLED'].includes(outcome)) {
            throw taskError('DELIVERY_OUTCOME_NOT_SUPPORTED', 422);
        }
        const normalizedReason = this.validateReason(reason);
        const normalizedEvidence = this.evidenceService
            ? this.evidenceService.normalizeManifest(evidence, files)
            : { items: [], fingerprintItems: [], manifestHash: null };
        this.validateCommand({ taskId, actorUserId, expectedTaskVersion,
            expectedAssignmentVersion, requireAssignmentVersion: true, idempotencyKey, correlationId });
        return this.command({
            actorUserId, commandType: 'RECORD_DELIVERY_OUTCOME', idempotencyKey,
            request: { taskId, expectedTaskVersion: Number(expectedTaskVersion),
                expectedAssignmentVersion: Number(expectedAssignmentVersion),
                outcome, reason: normalizedReason, evidence: normalizedEvidence.fingerprintItems },
            audit: { taskId, correlationId },
            prepare: this.evidenceService
                ? ({ reservationId }) => this.evidenceService.prepareObjects(normalizedEvidence, { reservationId })
                : undefined,
            onCommitted: this.evidenceService
                ? (prepared) => this.evidenceService.markReferenced(prepared)
                : undefined,
            handler: async (tx, _reservation, preparedEvidence) => {
                const task = await this.repository.lockTask(tx, taskId);
                if (!task) throw taskError('NOT_FOUND', 404);
                const accepted = await this.repository.findAcceptedAssignmentForActor(tx, taskId, actorUserId);
                if (!accepted) throw taskError('NOT_FOUND', 404);
                const assignment = await this.repository.lockAssignment(tx, taskId, accepted.id);
                this.assertVersions(task, assignment, expectedTaskVersion, expectedAssignmentVersion);
                if (task.status !== 'IN_PROGRESS' || assignment.status !== 'ACCEPTED'
                    || assignment.actor_subject_type !== 'INTERNAL_USER'
                    || assignment.actor_user_id !== actorUserId || !task.started_at) {
                    throw taskError('INVALID_STATE');
                }
                await this.authorizationService.assignedActorTaskExecution(tx, {
                    task, assignment, actor: { type: 'INTERNAL_USER', userId: actorUserId },
                });
                const finalized = await this.repository.finalizeTaskWithAttempt(tx, {
                    task, assignment, actorUserId, outcome, reason: normalizedReason, correlationId,
                    boundedEvidenceReference: normalizedEvidence.items.length
                        ? `manifest-sha256:${normalizedEvidence.manifestHash}` : null,
                });
                if (this.evidenceService) {
                    await this.evidenceService.persistForAttempt(tx, {
                        attemptId: finalized.attempt.id,
                        task: { ...task, terminalAt: finalized.task.terminal_at,
                            executionActorUserId: actorUserId, correlationId },
                        evidence: preparedEvidence,
                    });
                }
                const eventType = outcome === 'FAILED' ? 'TASK_FAILED'
                    : outcome === 'RETURNED' ? 'TASK_RETURNED' : 'TASK_CANCELLED';
                await this.writeAudit(tx, {
                    eventType, actorUserId, businessId: task.business_id,
                    taskId, assignmentId: assignment.id, attemptId: finalized.attempt.id,
                    orderId: task.order_id, commandType: 'RECORD_DELIVERY_OUTCOME',
                    priorState: 'IN_PROGRESS', resultingState: outcome,
                    reason: normalizedReason, correlationId,
                    governanceContext: { attemptNumber: Number(finalized.attempt.attempt_number) },
                });
                if (this.createNotification) {
                    const stakeholders = await this.resolveStakeholderUserIds(tx, task);
                    for (const recipientId of stakeholders) {
                        void this.createNotification(
                            recipientId,
                            'DELIVERY_FAILED',
                            'Delivery Issue Reported',
                            `Delivery partner recorded an issue for Order ${task.order_id}: ${normalizedReason}.`,
                            { taskId, orderId: task.order_id, outcome, path: '/manager' }
                        );
                    }
                }
                return {
                    taskId, assignmentId: assignment.id, taskState: outcome,
                    assignmentState: finalized.assignment.status,
                    taskVersion: Number(finalized.task.version),
                    assignmentVersion: Number(finalized.assignment.version),
                    attemptId: finalized.attempt.id,
                    attemptNumber: Number(finalized.attempt.attempt_number),
                    outcome, correlationId: correlationId ?? null, replayed: false,
                };
            },
        });
    }

    async recordFailedOutcome(input) {
        return this.recordDeliveryOutcome({ ...input, outcome: 'FAILED' });
    }

    async completeDeliveryTask({ taskId, actorUserId, expectedTaskVersion, expectedAssignmentVersion,
        expectedOrderVersion, evidence, files = [], idempotencyKey, correlationId }) {
        if (!this.evidenceService) throw taskError('EVIDENCE_SERVICE_UNAVAILABLE', 503);
        const normalizedEvidence = this.evidenceService.normalizeManifest(evidence, files);
        if (normalizedEvidence.items.length < 1) throw taskError('EVIDENCE_INVALID', 422);
        this.validateCommand({ taskId, actorUserId, expectedTaskVersion, expectedAssignmentVersion,
            requireAssignmentVersion: true, idempotencyKey, correlationId });
        if (!Number.isInteger(Number(expectedOrderVersion)) || Number(expectedOrderVersion) < 1) {
            throw taskError('ORDER_VERSION_INVALID', 422);
        }
        await this.assertCompletionGateBeforeReservation();
        return this.command({
            actorUserId, commandType: 'COMPLETE_DELIVERY_TASK', idempotencyKey,
            request: { taskId, expectedTaskVersion: Number(expectedTaskVersion),
                expectedAssignmentVersion: Number(expectedAssignmentVersion),
                expectedOrderVersion: Number(expectedOrderVersion), evidence: normalizedEvidence.fingerprintItems },
            audit: { taskId, correlationId },
            prepare: ({ reservationId }) => this.evidenceService.prepareObjects(normalizedEvidence, { reservationId }),
            onCommitted: (prepared) => this.evidenceService.markReferenced(prepared),
            handler: async (tx, _reservation, preparedEvidence) => {
                const task = await this.repository.lockTask(tx, taskId);
                if (!task) throw taskError('NOT_FOUND', 404);
                const assignments = await this.repository.listTaskAssignments(tx, taskId, { forUpdate: true });
                const assignment = assignments.find((item) => item.status === 'ACCEPTED'
                    && item.actor_subject_type === 'INTERNAL_USER' && item.actor_user_id === actorUserId);
                if (!assignment) throw taskError('NOT_FOUND', 404);
                this.assertVersions(task, assignment, expectedTaskVersion, expectedAssignmentVersion);
                if (task.status !== 'IN_PROGRESS' || !task.started_at) throw taskError('INVALID_STATE');
                await this.authorizationService.assignedActorTaskExecution(tx, {
                    task, assignment, actor: { type: 'INTERNAL_USER', userId: actorUserId },
                });
                const order = await this.boundary.lockEligibleDeliveryOrder({
                    orderStateService: this.orderStateService, tx, orderId: task.order_id,
                    expectedVersion: Number(expectedOrderVersion), businessId: task.business_id,
                });
                const finalized = await this.repository.finalizeTaskWithAttempt(tx, {
                    task, assignment, actorUserId, outcome: 'SUCCEEDED', reason: null, correlationId,
                    boundedEvidenceReference: `manifest-sha256:${normalizedEvidence.manifestHash}`,
                });
                await this.evidenceService.persistForAttempt(tx, {
                    attemptId: finalized.attempt.id,
                    task: { ...task, terminalAt: finalized.task.terminal_at,
                        executionActorUserId: actorUserId, correlationId },
                    evidence: preparedEvidence,
                });
                const orderTransition = await this.boundary.transitionEligibleDeliveryOrder({
                    orderStateService: this.orderStateService, tx, order,
                    expectedVersion: Number(expectedOrderVersion),
                });
                await this.writeAudit(tx, {
                    eventType: 'TASK_COMPLETED', actorUserId, businessId: task.business_id,
                    taskId, assignmentId: assignment.id, attemptId: finalized.attempt.id,
                    orderId: task.order_id, commandType: 'COMPLETE_DELIVERY_TASK',
                    priorState: 'IN_PROGRESS', resultingState: 'COMPLETED', correlationId,
                    governanceContext: { attemptNumber: Number(finalized.attempt.attempt_number),
                        orderTransition: orderTransition.status },
                });
                if (this.createNotification) {
                    if (order.buyer_id) {
                        void this.createNotification(
                            order.buyer_id,
                            'ORDER_DELIVERED',
                            'Order Delivered',
                            `Your order ${task.order_id} has been delivered. Please inspect and confirm receipt.`,
                            { taskId, orderId: task.order_id, path: `/orders/${task.order_id}` }
                        );
                    }
                    const stakeholders = await this.resolveStakeholderUserIds(tx, task);
                    for (const recipientId of stakeholders) {
                        void this.createNotification(
                            recipientId,
                            'DELIVERY_COMPLETED',
                            'Delivery Completed',
                            `Order ${task.order_id} was marked delivered by the delivery partner.`,
                            { taskId, orderId: task.order_id, path: '/manager' }
                        );
                    }
                }
                return { taskId, assignmentId: assignment.id, orderId: task.order_id,
                    taskState: 'COMPLETED', assignmentState: finalized.assignment.status,
                    orderState: orderTransition.status, taskVersion: Number(finalized.task.version),
                    assignmentVersion: Number(finalized.assignment.version),
                    orderVersion: orderTransition.version, attemptId: finalized.attempt.id,
                    attemptNumber: Number(finalized.attempt.attempt_number),
                    correlationId: correlationId ?? null, replayed: false };
            },
        });
    }

    async assertCompletionGateBeforeReservation() {
        try {
            const result = await this.db.query(
                "SELECT state FROM delivery_runtime_gates WHERE gate_id = 'DELIVERY_COMPLETION'"
            );
            if (result.rows[0]?.state === 'OPEN') return;
            throw taskError('DELIVERY_COMPLETION_NOT_ENABLED', 409);
        } catch (error) {
            if (error?.code === 'DELIVERY_COMPLETION_NOT_ENABLED') throw error;
            throw taskError('DELIVERY_COMPLETION_UNAVAILABLE', 503);
        }
    }

    async disposeDeliveryTask({ taskId, businessId, actorUserId, authorityContext,
        disposition, expectedTaskVersion, reason, idempotencyKey, correlationId }) {
        if (authorityContext !== 'SELLER_MANAGEMENT'
            || !['RETURNED', 'CANCELLED'].includes(disposition)) throw taskError('INTERVENTION_INVALID', 422);
        const normalizedReason = this.validateReason(reason);
        this.validateCommand({ taskId, businessId, actorUserId, expectedTaskVersion,
            idempotencyKey, correlationId });
        return this.command({
            actorUserId, commandType: 'GOVERNED_DELIVERY_DISPOSITION', idempotencyKey,
            request: { taskId, businessId, authorityContext, disposition,
                expectedTaskVersion: Number(expectedTaskVersion), reason: normalizedReason },
            audit: { taskId, businessId, correlationId },
            handler: async (tx) => {
                const task = await this.repository.lockTask(tx, taskId);
                if (!task || (businessId && task.business_id !== businessId)) throw taskError('NOT_FOUND', 404);
                const targetBusinessId = task.business_id;
                const assignments = await this.repository.listTaskAssignments(tx, taskId, { forUpdate: true });
                this.assertTaskVersion(task, expectedTaskVersion);
                if (disposition === 'RETURNED' && task.status !== 'FAILED') throw taskError('INVALID_STATE');
                if (disposition === 'CANCELLED' && !NON_TERMINAL_TASK_STATES.has(task.status)) {
                    throw taskError('INVALID_STATE');
                }
                const authority = await this.authorizationService.sellerManagementIntervention(tx, {
                    businessId: targetBusinessId, userId: actorUserId, task,
                    allowedRoles: ['SELLER', 'OWNER', 'MANAGER'],
                });
                const changed = await this.repository.finalizeTaskDisposition(tx, {
                    task, status: disposition, reason: normalizedReason,
                });
                if (!changed) throw taskError('VERSION_CONFLICT');
                let closedAssignment = null;
                for (const assignment of assignments) {
                    if (!ACTIVE_ASSIGNMENT_STATES.has(assignment.status)) continue;
                    const closed = await this.repository.transitionAssignment(tx, assignment, {
                        status: 'CLOSED', reason: normalizedReason,
                    });
                    if (!closed) throw taskError('VERSION_CONFLICT');
                    if (assignment.status === 'ACCEPTED') closedAssignment = closed;
                }
                const retainUntil = new Date(new Date(changed.terminal_at).getTime() + 180 * 86400000);
                await this.repository.insertDispositionRetention(tx, taskId, retainUntil);
                await this.writeAudit(tx, {
                    eventType: disposition === 'RETURNED' ? 'TASK_RETURNED' : 'TASK_CANCELLED',
                    actorUserId, businessId: targetBusinessId, taskId, orderId: task.order_id,
                    commandType: 'GOVERNED_DELIVERY_DISPOSITION', priorState: task.status,
                    resultingState: disposition, reason: normalizedReason, correlationId,
                    governanceContext: { authorityContext, predicate: authority.predicate },
                });
                return { taskId, orderId: task.order_id, taskState: disposition,
                    taskVersion: Number(changed.version), assignmentId: closedAssignment?.id ?? null,
                    correlationId: correlationId ?? null, replayed: false };
            },
        });
    }

    async retryFailedDeliveryTask({ taskId, assignmentId, actorUserId, authorityContext,
        expectedTaskVersion, expectedAssignmentVersion, reason, idempotencyKey, correlationId }) {
        if (!['EXECUTION', 'MANAGEMENT'].includes(authorityContext)) {
            throw taskError('RETRY_AUTHORITY_CONTEXT_INVALID', 403);
        }
        if (authorityContext === 'MANAGEMENT') this.validateReason(reason);
        this.validateCommand({ taskId, assignmentId, actorUserId, expectedTaskVersion,
            expectedAssignmentVersion, requireAssignmentVersion: true, idempotencyKey, correlationId });
        const normalizedReason = authorityContext === 'MANAGEMENT' ? this.validateReason(reason) : null;
        const request = { taskId, assignmentId, authorityContext,
            expectedTaskVersion: Number(expectedTaskVersion),
            expectedAssignmentVersion: Number(expectedAssignmentVersion),
            ...(normalizedReason ? { reason: normalizedReason } : {}) };
        return this.command({
            actorUserId, commandType: 'RETRY_FAILED_DELIVERY_TASK', idempotencyKey, request,
            audit: { taskId, assignmentId, correlationId },
            handler: async (tx) => {
                const task = await this.repository.lockTask(tx, taskId);
                if (!task) throw taskError('NOT_FOUND', 404);
                const assignments = await this.repository.listTaskAssignments(tx, taskId, { forUpdate: true });
                const assignment = assignments.find((item) => item.id === assignmentId);
                if (!assignment || assignment.status !== 'ACCEPTED') throw taskError('INVALID_ASSIGNMENT_STATE');
                this.assertVersions(task, assignment, expectedTaskVersion, expectedAssignmentVersion);
                if (task.status !== 'FAILED') throw taskError('INVALID_STATE');
                if (authorityContext === 'EXECUTION') {
                    await this.authorizationService.assignedActorTaskExecution(tx, {
                        task, assignment, actor: { type: 'INTERNAL_USER', userId: actorUserId },
                        allowFailedTask: true,
                    });
                } else {
                    await this.assertSellerManager(tx, task.business_id, actorUserId, task);
                }
                const changed = await this.repository.transitionFailedTaskForRetry(tx, task);
                if (!changed) throw taskError('VERSION_CONFLICT');
                await this.writeAudit(tx, {
                    eventType: 'TASK_RETRIED', actorUserId, businessId: task.business_id,
                    taskId, assignmentId: assignment.id, orderId: task.order_id,
                    commandType: 'RETRY_FAILED_DELIVERY_TASK', priorState: 'FAILED',
                    resultingState: 'IN_PROGRESS', reason: normalizedReason, correlationId,
                    governanceContext: { authorityContext, attemptCountUnchanged: true },
                });
                return {
                    taskId, assignmentId: assignment.id, taskState: changed.status,
                    assignmentState: assignment.status, taskVersion: Number(changed.version),
                    assignmentVersion: Number(assignment.version), correlationId: correlationId ?? null,
                    replayed: false,
                };
            },
        });
    }

    async listAssignmentOffers({ actorUserId }) {
        if (!actorUserId) throw taskError('AUTHORIZATION_DENIED', 403);
        return this.boundary.execute(async (tx) => {
            const rows = await this.repository.listOffersForActor(tx, actorUserId);
            for (const row of rows) {
                await this.writeAudit(tx, {
                    eventType: 'ASSIGNMENT_OFFER_VIEWED', actorUserId,
                    businessId: row.business_id, taskId: row.task_id, assignmentId: row.id,
                    commandType: 'LIST_DELIVERY_ASSIGNMENT_OFFERS',
                    resultingState: row.status,
                });
            }
            return rows.map((row) => this.offerResult(row));
        });
    }

    async listActorTasks({ actorUserId }) {
        if (!actorUserId) throw taskError('AUTHORIZATION_DENIED', 403);
        return this.boundary.execute(async (tx) => {
            const rows = await this.repository.listActorTasks(tx, actorUserId);
            const completionGate = await tx.query(
                "SELECT state FROM delivery_runtime_gates WHERE gate_id = 'DELIVERY_COMPLETION'"
            );
            const deliveryCompletionEnabled = completionGate.rows[0]?.state === 'OPEN';
            const tasks = [];
            for (const row of rows) {
                const task = { id: row.task_id, order_id: row.order_id,
                    business_id: row.business_id, status: row.task_status };
                const assignment = { id: row.assignment_id, task_id: row.task_id,
                    business_id: row.business_id, status: row.assignment_status,
                    version: row.assignment_version, actor_subject_type: 'INTERNAL_USER',
                    actor_user_id: actorUserId };
                const isCompletedHistory = row.assignment_status === 'CLOSED' && row.task_status === 'COMPLETED';
                let canExecute = !isCompletedHistory;
                if (!isCompletedHistory && row.assignment_status === 'ASSIGNED') {
                    try {
                        await this.authorizationService.assignmentOfferResponse(tx, {
                            task, assignment, actorUserId, action: 'ACCEPT',
                        });
                    } catch (error) {
                        if (error?.code !== 'AUTHORIZATION_REVOKED') throw error;
                        await this.authorizationService.assignmentOfferResponse(tx, {
                            task, assignment, actorUserId, action: 'DECLINE',
                        });
                        canExecute = false;
                    }
                } else if (!isCompletedHistory) {
                    await this.authorizationService.assignedActorTaskExecution(tx, {
                        task, assignment, actor: { type: 'INTERNAL_USER', userId: actorUserId },
                        allowFailedTask: true,
                    });
                }
                await this.writeAudit(tx, {
                    eventType: 'ASSIGNED_TASK_VIEWED', actorUserId,
                    businessId: row.business_id, taskId: row.task_id,
                    assignmentId: row.assignment_id, orderId: row.order_id,
                    commandType: 'LIST_ASSIGNED_DELIVERY_TASKS',
                    resultingState: row.task_status,
                });
                const address = {
                    line1: row.address_line1,
                    line2: row.address_line2,
                    city: row.address_city,
                    province: row.address_province,
                    postalCode: row.address_postal_code,
                    country: row.address_country,
                };
                tasks.push({
                    taskId: row.task_id,
                    businessId: row.business_id,
                    obligationKey: row.obligation_key,
                    taskState: row.task_status,
                    deliveryCompletionEnabled,
                    taskVersion: Number(row.task_version),
                    assignmentId: row.assignment_id,
                    assignmentState: row.assignment_status,
                    assignmentVersion: Number(row.assignment_version),
                    workerContactPhone: row.worker_contact_phone,
                    canExecute,
                    businessName: row.business_name,
                    ...(canExecute || isCompletedHistory ? {
                        orderId: row.order_id,
                        ...(canExecute ? {
                            orderVersion: Number(row.order_version),
                            orderState: row.order_status,
                            recipientName: row.recipient_name ?? null,
                            maskedContact: row.recipient_phone_last_four ? {
                                kind: 'MASKED_PHONE',
                                display: `•••• ${row.recipient_phone_last_four}`,
                                relayAvailable: false,
                            } : null,
                            address: Object.fromEntries(Object.entries(address).filter(([, value]) => value != null && value !== '')),
                            items: Array.isArray(row.items) ? row.items : [],
                        } : {}),
                    } : {}),
                    assignedAt: row.assigned_at,
                    acceptedAt: row.accepted_at,
                    startedAt: row.started_at,
                    createdAt: row.task_created_at,
                });
            }
            return tasks;
        });
    }

    async getAssignmentOffer({ assignmentId, actorUserId }) {
        if (!actorUserId || !assignmentId) throw taskError('AUTHORIZATION_DENIED', 403);
        if (!UUID_PATTERN.test(String(assignmentId))) throw taskError('NOT_FOUND', 404);
        return this.boundary.execute(async (tx) => {
            const row = await this.repository.findOfferForActor(tx, assignmentId, actorUserId);
            if (!row) throw taskError('NOT_FOUND', 404);
            await this.writeAudit(tx, {
                eventType: 'ASSIGNMENT_OFFER_VIEWED', actorUserId,
                businessId: row.business_id, taskId: row.task_id, assignmentId: row.id,
                commandType: 'GET_DELIVERY_ASSIGNMENT_OFFER', resultingState: row.status,
            });
            return this.offerResult(row);
        });
    }

    async listSellerTasks({ businessId, actorUserId }) {
        if (!businessId || !actorUserId) throw taskError('SELLER_SCOPE_REQUIRED', 403);
        return this.boundary.execute(async (tx) => {
            const membership = await this.authorizationService.sellerBusinessManagement(tx, {
                businessId, userId: actorUserId, allowedRoles: ['SELLER', 'OWNER', 'MANAGER'],
            });
            if (!membership) throw taskError('SELLER_MANAGEMENT_DENIED', 403);
            const tasks = await this.repository.listTasksByBusiness(tx, businessId);
            for (const task of tasks) {
                await this.writeAudit(tx, {
                    eventType: 'SELLER_TASK_VIEWED', actorUserId, businessId,
                    taskId: task.id, orderId: task.order_id,
                    commandType: 'LIST_SELLER_DELIVERY_TASKS', resultingState: task.status,
                    governanceContext: { authorityClass: 'SELLER_MANAGEMENT_GOVERNED_INTERVENTION' },
                });
            }
            return Promise.all(tasks.map(async (task) => ({
                ...this.sellerTaskResult(task),
                assignments: (await this.repository.listTaskAssignments(tx, task.id)).map((assignment) => ({
                    assignmentId: assignment.id, actorSubjectType: assignment.actor_subject_type,
                    actorUserId: assignment.actor_user_id, status: assignment.status,
                    ...(assignment.status === 'DECLINED' ? {
                        declineReason: assignment.reason ?? null,
                        declineContactPhone: assignment.decline_contact_phone ?? null,
                    } : {}),
                    isPrimary: assignment.is_primary, version: Number(assignment.version),
                    predecessorAssignmentId: assignment.predecessor_assignment_id,
                })),
            })));
        });
    }

    async listEligibleDeliveryWorkers({ businessId, actorUserId }) {
        if (!businessId || !actorUserId) throw taskError('SELLER_SCOPE_REQUIRED', 403);
        return this.boundary.execute(async (tx) => {
            const membership = await this.authorizationService.sellerBusinessManagement(tx, {
                businessId, userId: actorUserId, allowedRoles: ['SELLER'],
            });
            if (!membership) throw taskError('SELLER_MANAGEMENT_DENIED', 403);
            const workers = await this.repository.listEligibleInternalActors(tx, businessId);
            await this.writeAudit(tx, {
                eventType: 'SELLER_DELIVERY_ELIGIBLE_WORKERS_VIEWED', actorUserId, businessId,
                commandType: 'LIST_SELLER_DELIVERY_ELIGIBLE_WORKERS',
                governanceContext: { authorityClass: 'SELLER_MANAGEMENT_GOVERNED_INTERVENTION' },
            });
            return workers.map((worker) => ({ userId: worker.user_id, displayName: worker.name ?? null }));
        });
    }

    async getSellerTask({ businessId, taskId, actorUserId }) {
        if (!businessId || !actorUserId) throw taskError('SELLER_SCOPE_REQUIRED', 403);
        if (!UUID_PATTERN.test(String(taskId))) throw taskError('NOT_FOUND', 404);
        return this.boundary.execute(async (tx) => {
            const task = await this.repository.findTask(tx, taskId);
            if (!task || task.business_id !== businessId) throw taskError('NOT_FOUND', 404);
            const membership = await this.authorizationService.sellerManagementIntervention(tx, {
                businessId, userId: actorUserId, task, allowedRoles: ['SELLER', 'OWNER', 'MANAGER'],
            });
            await this.writeAudit(tx, {
                eventType: 'SELLER_TASK_VIEWED', actorUserId, businessId,
                taskId: task.id, orderId: task.order_id,
                commandType: 'GET_SELLER_DELIVERY_TASK', resultingState: task.status,
                governanceContext: { authorityClass: membership.predicate },
            });
            const assignments = await this.repository.listTaskAssignments(tx, task.id);
            return {
                ...this.sellerTaskResult(task),
                assignments: assignments.map((assignment) => ({
                    assignmentId: assignment.id, actorSubjectType: assignment.actor_subject_type,
                    actorUserId: assignment.actor_user_id, status: assignment.status,
                    ...(assignment.status === 'DECLINED' ? {
                        declineReason: assignment.reason ?? null,
                        declineContactPhone: assignment.decline_contact_phone ?? null,
                    } : {}),
                    isPrimary: assignment.is_primary, version: Number(assignment.version),
                    predecessorAssignmentId: assignment.predecessor_assignment_id,
                    createdAt: assignment.created_at, assignedAt: assignment.assigned_at,
                    acceptedAt: assignment.accepted_at, closedAt: assignment.closed_at,
                })),
            };
        });
    }

    async resolveOrderBusiness(tx, orderId) {
        const items = await this.repository.lockOrderItemBusinessIdentities(tx, orderId);
        if (!items.length || items.some((item) => !item.business_id)) {
            throw taskError('DELIVERY_BUSINESS_IDENTITY_UNRESOLVED');
        }
        const businessIds = [...new Set(items.map((item) => item.business_id))];
        if (businessIds.length !== 1) throw taskError('DELIVERY_TASK_NOT_SUPPORTED_FOR_MULTI_SELLER_ORDER');
        const business = await this.repository.findEligibleBusiness(tx, businessIds[0]);
        if (!business || business.status !== 'ACTIVE' || business.verification_status !== 'VERIFIED') {
            throw taskError('DELIVERY_BUSINESS_IDENTITY_UNRESOLVED');
        }
        return business.id;
    }

    async assertEligibleInternalActor(tx, businessId, targetUserId) {
        const result = await tx.query(
            `SELECT dwm.user_id
               FROM delivery_worker_memberships dwm
               JOIN businesses b ON b.id = dwm.business_id
               JOIN users u ON u.id = dwm.user_id
              WHERE dwm.business_id = $1 AND dwm.user_id = $2 AND dwm.status = 'ACTIVE'
                AND b.status = 'ACTIVE' AND b.verification_status = 'VERIFIED'
                AND u.deleted_at IS NULL
                AND u.role = 'store_hub'
                AND LOWER(u.email) = LOWER(dwm.email)
              FOR SHARE OF dwm, b, u`,
            [businessId, targetUserId]
        );
        if (!result.rows[0]) throw taskError('ASSIGNMENT_TARGET_NOT_AUTHORIZED', 403);
    }

    async assertSellerManager(tx, businessId, actorUserId, task) {
        return this.authorizationService.sellerManagementIntervention(tx, {
            businessId, userId: actorUserId, task, allowedRoles: ['SELLER', 'OWNER', 'MANAGER'],
        });
    }

    validateProposalPredecessor(assignments, predecessorAssignmentId) {
        if (!predecessorAssignmentId) {
            if (assignments.length) throw taskError('PREDECESSOR_ASSIGNMENT_REQUIRED');
            return null;
        }
        const predecessor = assignments.find((item) => item.id === predecessorAssignmentId);
        if (!predecessor || !['DECLINED', 'REVOKED', 'CANCELLED', 'CLOSED'].includes(predecessor.status)
            || assignments.some((item) => item.predecessor_assignment_id === predecessor.id)) {
            throw taskError('INVALID_PREDECESSOR_ASSIGNMENT');
        }
        return predecessor;
    }

    async command({ actorUserId, commandType, idempotencyKey, request, audit, prepare, onCommitted, handler }) {
        return this.idempotencyService.execute({
            subject: { type: 'INTERNAL_USER', userId: actorUserId },
            commandType, idempotencyKey, request, audit, prepare, onCommitted, handler,
        });
    }

    async writeAudit(tx, entry) {
        return this.auditRepository.insertOperationalAudit(tx, {
            actorSubjectType: 'INTERNAL_USER', ...entry,
        });
    }

    validateCommand({ businessId, actorUserId, taskId, assignmentId,
        expectedTaskVersion, expectedAssignmentVersion, requireAssignmentVersion = false,
        idempotencyKey, correlationId }) {
        if (!actorUserId) throw taskError('AUTHORIZATION_DENIED', 403);
        if (!taskId && !assignmentId) throw taskError('NOT_FOUND', 404);
        if ((taskId && !UUID_PATTERN.test(String(taskId))) || (assignmentId && !UUID_PATTERN.test(String(assignmentId)))) {
            throw taskError('NOT_FOUND', 404);
        }
        if (!Number.isInteger(Number(expectedTaskVersion)) || Number(expectedTaskVersion) < 1) {
            throw taskError('TASK_VERSION_INVALID', 422);
        }
        if ((assignmentId || requireAssignmentVersion || expectedAssignmentVersion !== undefined)
            && (!Number.isInteger(Number(expectedAssignmentVersion)) || Number(expectedAssignmentVersion) < 1)) {
            throw taskError('ASSIGNMENT_VERSION_INVALID', 422);
        }
        if (typeof idempotencyKey !== 'string' || idempotencyKey.length < 16 || idempotencyKey.length > 128) {
            throw taskError('IDEMPOTENCY_KEY_INVALID', 422);
        }
        if (correlationId != null && (String(correlationId).trim().length < 1 || String(correlationId).length > 128)) {
            throw taskError('CORRELATION_ID_INVALID', 422);
        }
        if (businessId != null && typeof businessId !== 'string') throw taskError('BUSINESS_SCOPE_INVALID', 403);
    }

    validateReason(reason) {
        const normalized = String(reason ?? '').trim();
        if (Array.from(normalized).length < 1 || Array.from(normalized).length > 1024) {
            throw taskError('REASON_REQUIRED', 422);
        }
        return normalized;
    }

    assertTaskVersion(task, expectedVersion) {
        if (Number(task.version) !== Number(expectedVersion)) throw taskError('VERSION_CONFLICT');
    }

    assertVersions(task, assignment, taskVersion, assignmentVersion) {
        if (!task || !assignment) throw taskError('NOT_FOUND', 404);
        if (Number(task.version) !== Number(taskVersion)
            || Number(assignment.version) !== Number(assignmentVersion)) throw taskError('VERSION_CONFLICT');
    }

    taskResult(task, replayed) {
        return { taskId: task.id, orderId: task.order_id, obligationKey: task.obligation_key,
            taskState: task.status, businessId: task.business_id, taskVersion: Number(task.version), replayed };
    }

    assignmentResult(task, assignment, replayed) {
        return { taskId: task.id, assignmentId: assignment.id, taskState: task.status,
            assignmentState: assignment.status, taskVersion: Number(task.version),
            assignmentVersion: Number(assignment.version), replayed };
    }

    offerResult(row) {
        return { assignmentId: row.id, taskId: row.task_id, assignmentState: row.status,
            assignmentVersion: Number(row.version), taskState: row.task_status,
            taskVersion: Number(row.task_version), obligationKey: row.obligation_key,
            createdAt: row.created_at, assignedAt: row.assigned_at };
    }

    sellerTaskResult(task) {
        return { taskId: task.id, orderId: task.order_id, obligationKey: task.obligation_key,
            taskState: task.status, taskVersion: Number(task.version), businessId: task.business_id,
            startedAt: task.started_at, createdAt: task.created_at, updatedAt: task.updated_at };
    }
}

module.exports = { DeliveryTaskService, deliveryTaskError: taskError };
