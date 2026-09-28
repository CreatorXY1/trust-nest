'use strict';

const { DeliveryCapabilityRepository } = require('../repositories/DeliveryCapabilityRepository.cjs');
const { DeliveryCapabilityService } = require('../services/DeliveryCapabilityService.cjs');

function createDeliveryCapabilityService({ db, boundary, capabilityRepository, auditRepository, idempotencyService }) {
    return new DeliveryCapabilityService({
        db,
        boundary,
        repository: capabilityRepository,
        idempotencyService,
        auditRepository,
    });
}

function registerDeliveryCapabilityRoutes(app, deps) {
    const { db, auth, requireSellerType } = deps;
    const requireLegacySellerOnly = deps.requireLegacySellerOnly || ((_req, _res, next) => next());
    const repository = deps.deliveryCapabilityRepository || new DeliveryCapabilityRepository();
    const auditRepository = deps.deliveryAuditRepository;
    const boundary = deps.applicationTransitionBoundary;
    const idempotencyService = deps.deliveryIdempotencyService;
    const service = createDeliveryCapabilityService({ db, boundary, capabilityRepository: repository, auditRepository, idempotencyService });
    const sellerBusiness = requireSellerType('business');

    const businessId = (req) => req.currentBusiness?.business_id ?? null;
    const actorUserId = (req) => req.currentUser?.id ?? req.user?.id ?? null;
    const respondError = (res, error) => res.status(Number(error?.status) || 500).json({
        code: error?.code ?? 'DELIVERY_CAPABILITY_FAILED',
        message: error?.message ?? 'Delivery capability operation failed.',
        ...(error?.payload ?? {}),
    });

    app.get('/api/seller/delivery/capabilities', auth, sellerBusiness, requireLegacySellerOnly, async (req, res) => {
        try {
            const capabilities = await service.list({ businessId: businessId(req), userId: actorUserId(req) });
            return res.json({ capabilities });
        } catch (error) { return respondError(res, error); }
    });

    app.post('/api/seller/delivery/capabilities', auth, sellerBusiness, requireLegacySellerOnly, async (req, res) => {
        try {
            const result = await service.grant({
                businessId: businessId(req), actorUserId: actorUserId(req), targetUserId: req.body?.targetUserId,
                expectedCapabilityVersion: req.body?.expectedCapabilityVersion, reason: req.body?.reason,
                idempotencyKey: req.body?.idempotencyKey, correlationId: req.body?.correlationId,
            });
            return res.status(result.replayed ? 200 : 201).json(result);
        } catch (error) { return respondError(res, error); }
    });

    for (const [action, method] of [['suspend', 'suspend'], ['restore', 'restore'], ['revoke', 'revoke']]) {
        app.post(`/api/seller/delivery/capabilities/:id/${action}`, auth, sellerBusiness, requireLegacySellerOnly, async (req, res) => {
            try {
                const result = await service[method]({
                    businessId: businessId(req), actorUserId: actorUserId(req), capabilityId: req.params.id,
                    expectedCapabilityVersion: req.body?.expectedCapabilityVersion, reason: req.body?.reason,
                    idempotencyKey: req.body?.idempotencyKey, correlationId: req.body?.correlationId,
                });
                return res.json(result);
            } catch (error) { return respondError(res, error); }
        });
    }

    return { service, boundary, idempotencyService };
}

module.exports = { createDeliveryCapabilityService, registerDeliveryCapabilityRoutes };
