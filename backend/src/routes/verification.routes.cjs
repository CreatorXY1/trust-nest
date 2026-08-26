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
        businessRepository: deps.businessRepository,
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
        requireAdminRoles,
    } = deps;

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

    const verificationAdmins = requireAdminRoles(
        'SELLER_VERIFICATION_SPECIALIST',
        'TRUST_AND_SAFETY_ANALYST',
        'ACCESS_CONTROL_ADMIN'
    );
    app.get('/api/admin/verifications', auth, requireRoles('admin'), verificationAdmins, verificationController.listAdminVerifications);
    app.get('/api/admin/verifications/:id', auth, requireRoles('admin'), verificationAdmins, verificationController.getAdminVerificationById);
    app.patch('/api/admin/verifications/:id/review', auth, requireRoles('admin'), verificationAdmins, verificationController.reviewVerification);
    app.patch(
        '/api/admin/verifications/:id/suspend',
        auth,
        requireRoles('admin'),
        requireAdminRoles('TRUST_AND_SAFETY_ANALYST', 'ACCESS_CONTROL_ADMIN'),
        verificationController.suspendVerification
    );
    app.post('/api/admin/verifications/:id/reinstate', auth, requireRoles('admin'), verificationAdmins, verificationController.reinstateVerification);

    app.get('/api/trust/score/me', auth, requireSellerType('business'), verificationController.getOwnTrustScore);
    app.get('/api/trust/score/:sellerId', verificationController.getPublicTrustScore);
    app.post(
        '/api/trust/score/:sellerId/recalculate',
        auth,
        requireRoles('admin'),
        requireAdminRoles('TRUST_AND_SAFETY_ANALYST', 'ACCESS_CONTROL_ADMIN'),
        verificationController.recalculateTrustScore
    );
}

module.exports = { registerVerificationRoutes };
