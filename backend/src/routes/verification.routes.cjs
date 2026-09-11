'use strict';

const { VerificationController } = require('../controllers/VerificationController.cjs');
const { VerificationRepository } = require('../repositories/VerificationRepository.cjs');
const { VerificationService } = require('../services/VerificationService.cjs');
const { SellerOnboardingRepository } = require('../repositories/SellerOnboardingRepository.cjs');

function registerVerificationRoutes(app, deps) {
    const verificationRepository = new VerificationRepository({ db: deps.db });
    const verificationService = new VerificationService({
        verificationRepository,
        uuid: deps.uuid,
        createNotification: deps.createNotification,
        formatError: deps.formatError,
        businessRepository: deps.businessRepository,
        onboardingRepository: new SellerOnboardingRepository({ db: deps.db, uuid: deps.uuid }),
        downloadSensitiveFile: deps.downloadSensitiveFile,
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

    const {
        auth,
        requireRoles,
        requireSellerType,
        requireSellerContextIfSeller,
        requireSellerMembershipRole,
        requireAdmin,
    } = deps;
    const adminGuard = requireAdmin || requireRoles('admin');

    app.post(
        '/api/verification/submit',
        auth,
        requireSellerType('business'),
        requireSellerMembershipRole('OWNER'),
        verificationController.submitVerification
    );
    app.get('/api/verification/status', auth, requireSellerType('business'), verificationController.getVerificationStatus);
    app.get('/api/verification/:id', auth, requireSellerContextIfSeller, verificationController.getVerificationById);
    app.post(
        '/api/verification/:id/resubmit',
        auth,
        requireSellerType('business'),
        requireSellerMembershipRole('OWNER'),
        verificationController.resubmitVerification
    );

    app.get('/api/admin/verifications', auth, adminGuard, verificationController.listAdminVerifications);
    app.get('/api/admin/verifications/:id', auth, adminGuard, verificationController.getAdminVerificationById);
    app.get('/api/admin/verifications/:id/documents/:documentId', auth, adminGuard, verificationController.getAdminVerificationDocument);
    app.patch('/api/admin/verifications/:id/review', auth, adminGuard, verificationController.reviewVerification);
    app.patch(
        '/api/admin/verifications/:id/suspend',
        auth,
        adminGuard,
        verificationController.suspendVerification
    );
    app.post('/api/admin/verifications/:id/reinstate', auth, adminGuard, verificationController.reinstateVerification);

    app.get('/api/trust/score/me', auth, requireSellerType('business'), verificationController.getOwnTrustScore);
    app.get('/api/trust/score/:sellerId', verificationController.getPublicTrustScore);
    app.post(
        '/api/trust/score/:sellerId/recalculate',
        auth,
        adminGuard,
        verificationController.recalculateTrustScore
    );
}

module.exports = { registerVerificationRoutes };
