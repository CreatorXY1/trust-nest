'use strict';

const { requireStoreHubFeatureReadiness: createStoreHubReadinessGuard } = require('../database/storeHubReadiness.cjs');

function registerDeliveryEvidenceRoutes(app, deps) {
    const service = deps.deliveryEvidenceService;
    if (!service) return { service: null };
    const { auth, requireSellerType, requireBuyerAccount, requireStoreHubRole } = deps;
    const sellerBusiness = requireSellerType('business');
    const deliveryWorker = requireStoreHubRole('DELIVERY_WORKER');
    const storeHubEvidenceReadiness = deps.requireStoreHubFeatureReadiness?.('DELIVERY_EVIDENCE')
        ?? createStoreHubReadinessGuard(null, 'DELIVERY_EVIDENCE');
    const actorUserId = (req) => req.user?.id ?? req.currentUser?.id ?? null;
    const context = (req) => ({ requestId: String(req.id ?? '').slice(0, 128) || null,
        correlationId: String(req.id ?? '').slice(0, 128) || null,
        ip: req.ip, userAgent: String(req.get?.('user-agent') ?? '').slice(0, 512) || null });
    const respond = (res, error) => res.status(Number(error?.status) || 500).json({
        code: error?.code ?? 'DELIVERY_EVIDENCE_FAILED',
        message: error?.message ?? 'Delivery evidence operation failed.',
    });
    const sendEvidence = (res, evidence) => {
        res.set('Cache-Control', 'private, no-store');
        res.set('X-Content-Type-Options', 'nosniff');
        res.set('Content-Type', evidence.contentType);
        res.set('Content-Disposition', 'attachment');
        return res.status(200).send(evidence.buffer);
    };

    app.get('/api/delivery/evidence/:evidenceId', auth, deliveryWorker, storeHubEvidenceReadiness, async (req, res) => {
        try {
            const evidence = await service.getActorEvidence({
                evidenceId: req.params.evidenceId, actorUserId: actorUserId(req), auditContext: context(req),
            });
            return res.json({ evidence });
        } catch (error) { return respond(res, error); }
    });

    app.get('/api/seller/delivery/evidence/:evidenceId', auth, sellerBusiness, storeHubEvidenceReadiness, async (req, res) => {
        try {
            const evidence = await service.getSellerEvidence({
                evidenceId: req.params.evidenceId,
                businessId: req.currentBusiness?.business_id,
                actorUserId: actorUserId(req), auditContext: context(req),
            });
            return res.json({ evidence });
        } catch (error) { return respond(res, error); }
    });

    app.post('/api/delivery/evidence/retrieve', auth, deliveryWorker, storeHubEvidenceReadiness, async (req, res) => {
        if (!req.body || Object.keys(req.body).some((key) => key !== 'retrievalToken')
            || typeof req.body.retrievalToken !== 'string') {
            return respond(res, Object.assign(new Error('Request fields are invalid.'), {
                code: 'VALIDATION_FAILED', status: 422,
            }));
        }
        try {
            const evidence = await service.redeemReadToken({
                token: req.body.retrievalToken,
                principal: { type: 'ACTOR', actorUserId: actorUserId(req) },
                auditContext: context(req),
            });
            return sendEvidence(res, evidence);
        } catch (error) { return respond(res, error); }
    });

    app.post('/api/seller/delivery/evidence/retrieve', auth, sellerBusiness, storeHubEvidenceReadiness, async (req, res) => {
        if (!req.body || Object.keys(req.body).some((key) => key !== 'retrievalToken')
            || typeof req.body.retrievalToken !== 'string') {
            return respond(res, Object.assign(new Error('Request fields are invalid.'), {
                code: 'VALIDATION_FAILED', status: 422,
            }));
        }
        try {
            const evidence = await service.redeemReadToken({
                token: req.body.retrievalToken,
                principal: { type: 'SELLER', actorUserId: actorUserId(req),
                    businessId: req.currentBusiness?.business_id },
                auditContext: context(req),
            });
            return sendEvidence(res, evidence);
        } catch (error) { return respond(res, error); }
    });

    if (typeof requireBuyerAccount === 'function') {
        app.get('/api/orders/:orderId/delivery/evidence-summary', auth, requireBuyerAccount, async (req, res) => {
            try {
                const evidence = await service.buyerEvidenceSummary({
                    orderId: req.params.orderId, buyerUserId: actorUserId(req), auditContext: context(req),
                });
                return res.json({ evidence });
            } catch (error) { return respond(res, error); }
        });
    }
    return { service };
}

module.exports = { registerDeliveryEvidenceRoutes };
