'use strict';

const { VerificationController } = require('../controllers/VerificationController.cjs');
const { VerificationRepository } = require('../repositories/VerificationRepository.cjs');
const { VerificationService } = require('../services/VerificationService.cjs');
const { SellerOnboardingRepository } = require('../repositories/SellerOnboardingRepository.cjs');
const { requireStoreHubFeatureReadiness: createStoreHubReadinessGuard } = require('../database/storeHubReadiness.cjs');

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
    const storeHubTrustReadiness = deps.requireStoreHubFeatureReadiness?.('SELLER_VERIFICATION')
        ?? createStoreHubReadinessGuard(null, 'SELLER_VERIFICATION');
    const adminGuard = requireAdmin || requireRoles('admin');

    const requireModuleAccess = deps.requireModuleAccess || require('../../middleware/auth.cjs').requireModuleAccess;
    const requirePermissionCheck = deps.requirePermissionCheck || require('../../middleware/auth.cjs').requirePermissionCheck;
    const sellersModuleGuard = requireModuleAccess('sellers');
    const sellersViewGuard = requirePermissionCheck('sellers.view', 'MARKETPLACE_AND_CATALOG');

    app.post(
        '/api/verification/submit',
        auth,
        requireSellerType('business'),
        requireSellerMembershipRole('OWNER'),
        storeHubTrustReadiness,
        verificationController.submitVerification
    );
    app.get('/api/verification/status', auth, requireSellerType('business'), storeHubTrustReadiness, verificationController.getVerificationStatus);
    app.get('/api/verification/:id', auth, requireSellerContextIfSeller, storeHubTrustReadiness, verificationController.getVerificationById);
    app.post(
        '/api/verification/:id/resubmit',
        auth,
        requireSellerType('business'),
        requireSellerMembershipRole('OWNER'),
        storeHubTrustReadiness,
        verificationController.resubmitVerification
    );

    app.get('/api/admin/verifications', auth, sellersModuleGuard, sellersViewGuard, verificationController.listAdminVerifications);
    app.get('/api/admin/verifications/:id', auth, sellersModuleGuard, sellersViewGuard, verificationController.getAdminVerificationById);
    app.get('/api/admin/verifications/:id/documents/:documentId', auth, sellersModuleGuard, sellersViewGuard, verificationController.getAdminVerificationDocument);
    app.patch('/api/admin/verifications/:id/review', auth, sellersModuleGuard, requirePermissionCheck('sellers.review_verification', 'MARKETPLACE_AND_CATALOG'), verificationController.reviewVerification);
    app.patch(
        '/api/admin/verifications/:id/suspend',
        auth,
        sellersModuleGuard,
        requirePermissionCheck('sellers.suspend_verification', 'MARKETPLACE_AND_CATALOG'),
        verificationController.suspendVerification
    );
    app.post(
        '/api/admin/verifications/:id/reinstate',
        auth,
        sellersModuleGuard,
        requirePermissionCheck('sellers.reinstate_verification', 'MARKETPLACE_AND_CATALOG'),
        verificationController.reinstateVerification
    );

    app.get('/api/trust/score/me', auth, requireSellerType('business'), storeHubTrustReadiness, verificationController.getOwnTrustScore);
    app.get('/api/trust/score/:sellerId', verificationController.getPublicTrustScore);
    app.post(
        '/api/trust/score/:sellerId/recalculate',
        auth,
        sellersModuleGuard,
        sellersViewGuard,
        verificationController.recalculateTrustScore
    );
}

module.exports = { registerVerificationRoutes };
