'use strict';

const { StoreHubPayoutError } = require('../services/StoreHubPayoutService.cjs');

class StoreHubPayoutController {
    constructor({ service, formatError = (error) => error?.message }) { this.service = service; this.formatError = formatError; }

    async run(res, label, fallback, operation, successStatus = 200) {
        try { return res.status(successStatus).json(await operation()); }
        catch (error) {
            if (error instanceof StoreHubPayoutError) return res.status(error.status).json({ message: error.message });
            console.error(`[${label}]`, this.formatError(error));
            return res.status(500).json({ message: fallback });
        }
    }

    getOverview = (req,res) => this.run(res,'StoreHubPayoutOverview','Failed to load business payout status.',
        () => this.service.getOverview(req.storeHubContext?.businessId));

    requestChange = (req,res) => this.run(res,'StoreHubPayoutRequest','Failed to request payout destination change.',
        () => this.service.requestChange({ businessId:req.storeHubContext?.businessId, actorId:req.user.id,
            reason:req.body?.reason, requestId:req.id ?? req.requestId }),201);

    listRequests = (req,res) => this.run(res,'StoreHubPayoutRequests','Failed to load payout change requests.',
        () => this.service.listChangeRequests(req.storeHubContext?.businessId,
            req.storeHubContext?.relationshipType === 'SELLER' ? req.user.id : null));

    reviewRequest = (req,res) => this.run(res,'StoreHubPayoutRequestReview','Failed to review payout change request.',
        () => this.service.reviewChangeRequest({ businessId:req.storeHubContext?.businessId, requestId:req.params.requestId,
            actorId:req.user.id, decision:req.body?.decision, reason:req.body?.reason, traceId:req.id ?? req.requestId }));

    submitDestination = (req,res) => this.run(res,'StoreHubPayoutDestinationSubmit','Failed to submit payout destination.',
        () => this.service.submitDestination({ businessId:req.storeHubContext?.businessId, actorId:req.user.id,
            requestId:req.body?.requestId, body:req.body, traceId:req.id ?? req.requestId }),201);

    reviewDestination = (req,res) => this.run(res,'StoreHubPayoutDestinationReview','Failed to review payout destination.',
        () => this.service.reviewDestination({ destinationId:req.params.destinationId, actorId:req.user.id,
            status:req.body?.status, reason:req.body?.reason, traceId:req.id ?? req.requestId }));

    listAdminSubmittedDestinations = (req,res) => this.run(res,'StoreHubPayoutDestinationList','Failed to list payout destinations.',
        async () => ({ destinations: await this.service.listAdminSubmittedDestinations() }));
}

module.exports = { StoreHubPayoutController };
