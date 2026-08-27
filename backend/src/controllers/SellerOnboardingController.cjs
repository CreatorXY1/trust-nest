'use strict';

const { SellerOnboardingServiceError } = require('../services/SellerOnboardingService.cjs');

function auditContext(req) {
    return {
        ipAddress: req.ip ?? req.socket?.remoteAddress ?? null,
        userAgent: req.get?.('user-agent') ?? null,
    };
}

class SellerOnboardingController {
    constructor({ service, formatError, securityLogger }) {
        this.service = service;
        this.formatError = formatError;
        this.securityLogger = securityLogger;
    }

    handleError(res, error, fallback) {
        if (error instanceof SellerOnboardingServiceError) {
            return res.status(error.status).json({ message: error.message, ...(error.payload ? { details: error.payload } : {}) });
        }
        console.error(`[SellerOnboarding] ${fallback}`, this.formatError(error));
        return res.status(500).json({ message: fallback });
    }

    get = async (req, res) => {
        try {
            return res.json(await this.service.getOnboarding(req.user.id, req.user));
        } catch (error) {
            return this.handleError(res, error, 'Failed to load seller onboarding.');
        }
    };

    save = async (req, res) => {
        try {
            const result = await this.service.saveStep({
                userId: req.user.id,
                user: req.user,
                step: req.body?.step,
                data: req.body ?? {},
                auditContext: auditContext(req),
            });
            this.securityLogger?.info('seller_onboarding_step_saved', req, { step: req.body?.step });
            return res.json(result);
        } catch (error) {
            return this.handleError(res, error, 'Failed to save seller onboarding.');
        }
    };

    upload = (req, res) => {
        this.service.uploadDocument({
            userId: req.user.id,
            user: req.user,
            file: req.file,
            documentType: req.body?.documentType,
            auditContext: auditContext(req),
        }).then((result) => {
            this.securityLogger?.info('seller_onboarding_document_uploaded', req, { documentType: req.body?.documentType });
            return res.status(201).json(result);
        }).catch((error) => this.handleError(res, error, 'Failed to upload verification document.'));
    };

    submit = async (req, res) => {
        try {
            const result = await this.service.submit({ userId: req.user.id, user: req.user, auditContext: auditContext(req) });
            this.securityLogger?.info('seller_onboarding_submitted', req, { status: result.onboarding?.complianceStatus });
            return res.status(201).json(result);
        } catch (error) {
            return this.handleError(res, error, 'Failed to submit seller onboarding.');
        }
    };

    reviewPayout = async (req, res) => {
        try {
            const result = await this.service.reviewPayout({
                payoutId: req.params.id,
                adminId: req.user.id,
                status: req.body?.status,
                reason: req.body?.reason,
                auditContext: auditContext(req),
            });
            this.securityLogger?.warn('admin_seller_payout_reviewed', req, { payoutId: req.params.id, status: req.body?.status });
            return res.json(result);
        } catch (error) {
            return this.handleError(res, error, 'Failed to review seller payout.');
        }
    };
}

module.exports = { SellerOnboardingController };
