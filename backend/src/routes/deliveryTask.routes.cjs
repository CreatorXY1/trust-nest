'use strict';

const { DeliveryTaskRepository } = require('../repositories/DeliveryTaskRepository.cjs');
const { DeliveryTaskService } = require('../services/DeliveryTaskService.cjs');
const { requireStoreHubFeatureReadiness: createStoreHubReadinessGuard } = require('../database/storeHubReadiness.cjs');

const SELLER_IDEMPOTENT_FIELDS = ['idempotencyKey', 'correlationId'];
const VERSIONED_FIELDS = ['expectedTaskVersion', 'expectedAssignmentVersion', ...SELLER_IDEMPOTENT_FIELDS];

function createDeliveryTaskService(deps) {
    return new DeliveryTaskService({
        db: deps.db,
        boundary: deps.applicationTransitionBoundary,
        repository: deps.deliveryTaskRepository || new DeliveryTaskRepository(),
        authorizationService: deps.deliveryAuthorizationService,
        idempotencyService: deps.deliveryIdempotencyService,
        auditRepository: deps.deliveryAuditRepository,
        evidenceService: deps.deliveryEvidenceService,
        orderStateService: deps.orderStateService,
    });
}

function registerDeliveryTaskRoutes(app, deps) {
    const { auth, requireSellerType, requireStoreHubRole } = deps;
    const service = deps.deliveryTaskService || createDeliveryTaskService(deps);
    const sellerBusiness = requireSellerType('business');
    const deliveryWorker = requireStoreHubRole('DELIVERY_WORKER');
    const storeHubSellerReadiness = deps.requireStoreHubFeatureReadiness?.('DELIVERY_MANAGEMENT')
        ?? createStoreHubReadinessGuard(null, 'DELIVERY_MANAGEMENT');
    const storeHubWorkerReadiness = deps.requireStoreHubFeatureReadiness?.('DELIVERY_EXECUTION')
        ?? createStoreHubReadinessGuard(null, 'DELIVERY_EXECUTION');
    const adminCompletionScope = deps.requireActiveAssignment && deps.requireModuleAccess
        && deps.requirePermissionCheck ? [auth, deps.requireActiveAssignment,
            deps.requireModuleAccess('logistics'),
            deps.requirePermissionCheck('logistics.update', 'FULFILLMENT_AND_LOGISTICS')] : null;
    const actorUserId = (req) => req.user?.id ?? req.currentUser?.id ?? null;
    const businessId = (req) => req.currentBusiness?.business_id ?? null;
    const respond = (res, error) => res.status(Number(error?.status) || 500).json({
        code: error?.code ?? 'DELIVERY_TASK_FAILED',
        message: error?.message ?? 'Delivery task operation failed.',
    });
    const body = (req, res, allowed) => {
        const value = req.body;
        if (!value || typeof value !== 'object' || Array.isArray(value)
            || Object.keys(value).some((key) => !allowed.includes(key))) {
            respond(res, Object.assign(new Error('Request fields are invalid.'), {
                code: 'VALIDATION_FAILED', status: 422,
            }));
            return null;
        }
        return value;
    };

    app.get('/api/delivery/assignments', auth, deliveryWorker, storeHubWorkerReadiness, async (req, res) => {
        try { return res.json({ assignments: await service.listAssignmentOffers({ actorUserId: actorUserId(req) }) }); }
        catch (error) { return respond(res, error); }
    });

    app.get('/api/delivery/assignments/:assignmentId', auth, deliveryWorker, storeHubWorkerReadiness, async (req, res) => {
        try {
            const assignment = await service.getAssignmentOffer({
                assignmentId: req.params.assignmentId, actorUserId: actorUserId(req),
            });
            return res.json({ assignment });
        } catch (error) { return respond(res, error); }
    });

    app.get('/api/delivery/tasks', auth, deliveryWorker, storeHubWorkerReadiness, async (req, res) => {
        try { return res.json({ tasks: await service.listActorTasks({ actorUserId: actorUserId(req) }) }); }
        catch (error) { return respond(res, error); }
    });

    app.get('/api/seller/delivery/tasks', auth, sellerBusiness, storeHubSellerReadiness, async (req, res) => {
        try {
            const tasks = await service.listSellerTasks({
                businessId: businessId(req), actorUserId: actorUserId(req),
            });
            return res.json({ tasks });
        } catch (error) { return respond(res, error); }
    });

    app.get('/api/seller/delivery/eligible-workers', auth, sellerBusiness, storeHubSellerReadiness, async (req, res) => {
        try {
            const workers = await service.listEligibleDeliveryWorkers({
                businessId: businessId(req), actorUserId: actorUserId(req),
            });
            return res.json({ workers });
        } catch (error) { return respond(res, error); }
    });

    app.get('/api/seller/delivery/tasks/:taskId', auth, sellerBusiness, storeHubSellerReadiness, async (req, res) => {
        try {
            const task = await service.getSellerTask({
                businessId: businessId(req), taskId: req.params.taskId, actorUserId: actorUserId(req),
            });
            return res.json({ task });
        } catch (error) { return respond(res, error); }
    });

    app.post('/api/seller/delivery/tasks/:taskId/assignments', auth, sellerBusiness, storeHubSellerReadiness, async (req, res) => {
        const input = body(req, res, ['targetUserId', 'predecessorAssignmentId', 'expectedTaskVersion', ...SELLER_IDEMPOTENT_FIELDS]);
        if (!input) return undefined;
        try {
            const result = await service.proposeAssignment({
                businessId: businessId(req), taskId: req.params.taskId, actorUserId: actorUserId(req),
                targetUserId: input.targetUserId, predecessorAssignmentId: input.predecessorAssignmentId ?? null,
                expectedTaskVersion: input.expectedTaskVersion, idempotencyKey: input.idempotencyKey,
                correlationId: input.correlationId ?? req.id,
            });
            return res.status(result.replayed ? 200 : 201).json(result);
        } catch (error) { return respond(res, error); }
    });

    app.post('/api/seller/delivery/assignments/:assignmentId/activate', auth, sellerBusiness, storeHubSellerReadiness, async (req, res) => {
        const input = body(req, res, VERSIONED_FIELDS);
        if (!input) return undefined;
        try {
            const result = await service.activateAssignment({
                businessId: businessId(req), assignmentId: req.params.assignmentId,
                actorUserId: actorUserId(req), expectedTaskVersion: input.expectedTaskVersion,
                expectedAssignmentVersion: input.expectedAssignmentVersion,
                idempotencyKey: input.idempotencyKey, correlationId: input.correlationId ?? req.id,
            });
            return res.json(result);
        } catch (error) { return respond(res, error); }
    });

    app.post('/api/seller/delivery/assignments/:assignmentId/revoke', auth, sellerBusiness, storeHubSellerReadiness, async (req, res) => {
        const input = body(req, res, [...VERSIONED_FIELDS, 'reason']);
        if (!input) return undefined;
        try {
            const result = await service.revokeAssignment({
                businessId: businessId(req), assignmentId: req.params.assignmentId,
                actorUserId: actorUserId(req), expectedTaskVersion: input.expectedTaskVersion,
                expectedAssignmentVersion: input.expectedAssignmentVersion, reason: input.reason,
                idempotencyKey: input.idempotencyKey, correlationId: input.correlationId ?? req.id,
            });
            return res.json(result);
        } catch (error) { return respond(res, error); }
    });

    app.post('/api/seller/delivery/assignments/:assignmentId/cancel', auth, sellerBusiness, storeHubSellerReadiness, async (req, res) => {
        const input = body(req, res, [...VERSIONED_FIELDS, 'reason']);
        if (!input) return undefined;
        try {
            const result = await service.cancelAssignment({
                businessId: businessId(req), assignmentId: req.params.assignmentId,
                actorUserId: actorUserId(req), expectedTaskVersion: input.expectedTaskVersion,
                expectedAssignmentVersion: input.expectedAssignmentVersion, reason: input.reason,
                idempotencyKey: input.idempotencyKey, correlationId: input.correlationId ?? req.id,
            });
            return res.json(result);
        } catch (error) { return respond(res, error); }
    });

    app.post('/api/seller/delivery/tasks/:taskId/reassign', auth, sellerBusiness, storeHubSellerReadiness, async (req, res) => {
        const input = body(req, res, [...VERSIONED_FIELDS, 'assignmentId', 'targetUserId', 'reason']);
        if (!input) return undefined;
        try {
            const result = await service.reassignAssignment({
                businessId: businessId(req), taskId: req.params.taskId,
                assignmentId: input.assignmentId, targetUserId: input.targetUserId,
                actorUserId: actorUserId(req), expectedTaskVersion: input.expectedTaskVersion,
                expectedAssignmentVersion: input.expectedAssignmentVersion, reason: input.reason,
                idempotencyKey: input.idempotencyKey, correlationId: input.correlationId ?? req.id,
            });
            return res.json(result);
        } catch (error) { return respond(res, error); }
    });

    app.post('/api/delivery/tasks/:taskId/accept', auth, deliveryWorker, storeHubWorkerReadiness, async (req, res) => {
        const input = body(req, res, VERSIONED_FIELDS);
        if (!input) return undefined;
        try {
            return res.json(await service.acceptAssignment({
                taskId: req.params.taskId, actorUserId: actorUserId(req),
                expectedTaskVersion: input.expectedTaskVersion,
                expectedAssignmentVersion: input.expectedAssignmentVersion,
                idempotencyKey: input.idempotencyKey, correlationId: input.correlationId ?? req.id,
            }));
        } catch (error) { return respond(res, error); }
    });

    app.post('/api/delivery/tasks/:taskId/decline', auth, deliveryWorker, storeHubWorkerReadiness, async (req, res) => {
        const input = body(req, res, [...VERSIONED_FIELDS, 'reason']);
        if (!input) return undefined;
        try {
            return res.json(await service.declineAssignment({
                taskId: req.params.taskId, actorUserId: actorUserId(req),
                expectedTaskVersion: input.expectedTaskVersion,
                expectedAssignmentVersion: input.expectedAssignmentVersion, reason: input.reason,
                idempotencyKey: input.idempotencyKey, correlationId: input.correlationId ?? req.id,
            }));
        } catch (error) { return respond(res, error); }
    });

    app.post('/api/delivery/tasks/:taskId/start', auth, deliveryWorker, storeHubWorkerReadiness, async (req, res) => {
        const input = body(req, res, VERSIONED_FIELDS);
        if (!input) return undefined;
        try {
            return res.json(await service.startDeliveryTask({
                taskId: req.params.taskId, actorUserId: actorUserId(req),
                expectedTaskVersion: input.expectedTaskVersion,
                expectedAssignmentVersion: input.expectedAssignmentVersion,
                idempotencyKey: input.idempotencyKey, correlationId: input.correlationId ?? req.id,
            }));
        } catch (error) { return respond(res, error); }
    });

    const uploadEvidence = deps.deliveryEvidenceUpload;
    const maybeUploadEvidence = (req, res, next) => {
        if (!String(req.get('content-type') ?? '').toLowerCase().startsWith('multipart/form-data')) return next();
        if (!uploadEvidence) return next(Object.assign(new Error('Evidence upload is unavailable.'), {
            code: 'EVIDENCE_STORAGE_UNAVAILABLE', status: 503,
        }));
        return uploadEvidence.array('files', 10)(req, res, (error) => {
            if (!error) return next();
            if (error.code === 'LIMIT_FILE_SIZE' || error.code === 'LIMIT_EVIDENCE_AGGREGATE') {
                error.status = 413;
                error.code = 'EVIDENCE_LIMIT_EXCEEDED';
            }
            return respond(res, error);
        });
    };
    app.post('/api/delivery/tasks/:taskId/outcome', auth, deliveryWorker, storeHubWorkerReadiness, maybeUploadEvidence, async (req, res) => {
        const allowed = [...VERSIONED_FIELDS, 'outcome', 'reason', 'evidence'];
        if (!req.body || Object.keys(req.body).some((key) => !allowed.includes(key))) {
            return respond(res, Object.assign(new Error('Request fields are invalid.'), {
                code: 'VALIDATION_FAILED', status: 422,
            }));
        }
        let evidence = req.body.evidence ?? [];
        if (typeof evidence === 'string') {
            try { evidence = JSON.parse(evidence); }
            catch { return respond(res, Object.assign(new Error('Evidence manifest is invalid.'), {
                code: 'EVIDENCE_INVALID', status: 422,
            })); }
        }
        try {
            const result = await service.recordDeliveryOutcome({
                taskId: req.params.taskId, actorUserId: actorUserId(req),
                expectedTaskVersion: req.body.expectedTaskVersion,
                expectedAssignmentVersion: req.body.expectedAssignmentVersion,
                outcome: req.body.outcome, reason: req.body.reason,
                evidence, files: req.files ?? [], idempotencyKey: req.body.idempotencyKey,
                correlationId: req.body.correlationId ?? req.id,
            });
            return res.json(result);
        } catch (error) { return respond(res, error); }
    });

    app.post('/api/delivery/tasks/:taskId/complete', auth, deliveryWorker, storeHubWorkerReadiness, maybeUploadEvidence, async (req, res) => {
        const allowed = [...VERSIONED_FIELDS, 'expectedOrderVersion', 'evidence'];
        if (!req.body || Object.keys(req.body).some((key) => !allowed.includes(key))) {
            return respond(res, Object.assign(new Error('Request fields are invalid.'), {
                code: 'VALIDATION_FAILED', status: 422,
            }));
        }
        let evidence = req.body.evidence ?? [];
        if (typeof evidence === 'string') {
            try { evidence = JSON.parse(evidence); }
            catch { return respond(res, Object.assign(new Error('Evidence manifest is invalid.'), {
                code: 'EVIDENCE_INVALID', status: 422,
            })); }
        }
        try {
            const result = await service.completeDeliveryTask({
                taskId: req.params.taskId, actorUserId: actorUserId(req),
                expectedTaskVersion: req.body.expectedTaskVersion,
                expectedAssignmentVersion: req.body.expectedAssignmentVersion,
                expectedOrderVersion: req.body.expectedOrderVersion,
                evidence, files: req.files ?? [], idempotencyKey: req.body.idempotencyKey,
                correlationId: req.body.correlationId ?? req.id,
            });
            return res.json(result);
        } catch (error) { return respond(res, error); }
    });

    app.post('/api/seller/delivery/tasks/:taskId/disposition', auth, sellerBusiness, storeHubSellerReadiness, async (req, res) => {
        const input = body(req, res, [...VERSIONED_FIELDS.filter((key) => key !== 'expectedAssignmentVersion'),
            'disposition', 'reason']);
        if (!input) return undefined;
        try {
            return res.json(await service.disposeDeliveryTask({
                taskId: req.params.taskId, businessId: businessId(req), actorUserId: actorUserId(req),
                authorityContext: 'SELLER_MANAGEMENT', disposition: input.disposition,
                expectedTaskVersion: input.expectedTaskVersion, reason: input.reason,
                idempotencyKey: input.idempotencyKey, correlationId: input.correlationId ?? req.id,
            }));
        } catch (error) { return respond(res, error); }
    });

    if (adminCompletionScope) {
        app.post('/api/admin/delivery/tasks/:taskId/disposition', ...adminCompletionScope, async (req, res) => {
            const input = body(req, res, ['expectedTaskVersion', ...SELLER_IDEMPOTENT_FIELDS,
                'disposition', 'reason']);
            if (!input) return undefined;
            try {
                return res.json(await service.disposeDeliveryTask({
                    taskId: req.params.taskId, actorUserId: actorUserId(req),
                    authorityContext: 'GOVERNED_ADMIN', disposition: input.disposition,
                    expectedTaskVersion: input.expectedTaskVersion, reason: input.reason,
                    idempotencyKey: input.idempotencyKey, correlationId: input.correlationId ?? req.id,
                }));
            } catch (error) { return respond(res, error); }
        });
    }

    return { service };
}

module.exports = { createDeliveryTaskService, registerDeliveryTaskRoutes };
