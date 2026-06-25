'use strict';

const { VerificationController } = require('../controllers/VerificationController.cjs');
const { VerificationRepository } = require('../repositories/VerificationRepository.cjs');
const { VerificationService } = require('../services/VerificationService.cjs');

function registerVerificationRoutes(app, deps) {
    const verificationRepository = new VerificationRepository({ db: deps.db });
    const verificationService = new VerificationService({
        verificationRepository,
        uuid: deps.uuid,
        createNotification: deps.createNotification,
        formatError: deps.formatError,
    });
    const verificationController = new VerificationController({
        verificationService,
        formatError: deps.formatError,
        toInteger: deps.toInteger,
    });

    deps.updateTrustScoreOnEvent = (sellerId, eventName) => {
        verificationService.updateTrustScoreOnEvent(sellerId, eventName).catch((err) => {
            console.error('[VerificationRoutes] updateTrustScoreOnEvent failed:', deps.formatError(err));
        });
    };

    const { auth, requireRoles, requireAdminRoles } = deps;

    app.post('/api/verification/submit', auth, requireRoles('seller'), verificationController.submitVerification);
    app.get('/api/verification/status', auth, verificationController.getVerificationStatus);
    app.get('/api/verification/:id', auth, verificationController.getVerificationById);
    app.put('/api/verification/:id/resubmit', auth, requireRoles('seller'), verificationController.resubmitVerification);

    app.get('/api/admin/verifications', auth, requireAdminRoles(), verificationController.listAdminVerifications);
    app.get('/api/admin/verifications/:id', auth, requireAdminRoles(), verificationController.getAdminVerificationById);
    app.post('/api/admin/verifications/:id/review', auth, requireAdminRoles(), verificationController.reviewVerification);
    app.post('/api/admin/verifications/:id/suspend', auth, requireAdminRoles(), verificationController.suspendVerification);
    app.post('/api/admin/verifications/:id/reinstate', auth, requireAdminRoles(), verificationController.reinstateVerification);

    app.get('/api/trust/score/me', auth, verificationController.getOwnTrustScore);
    app.get('/api/trust/score/:sellerId', verificationController.getPublicTrustScore);
    app.post('/api/admin/trust/score/:sellerId/recalculate', auth, requireAdminRoles(), verificationController.recalculateTrustScore);
}

module.exports = { registerVerificationRoutes };
