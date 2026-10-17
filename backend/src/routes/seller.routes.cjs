'use strict';

const { SellerController } = require('../controllers/SellerController.cjs');
const { SellerRepository } = require('../repositories/SellerRepository.cjs');
const { SellerService } = require('../services/SellerService.cjs');
const { SellerOnboardingRepository } = require('../repositories/SellerOnboardingRepository.cjs');
const { VerificationRepository } = require('../repositories/VerificationRepository.cjs');
const { SellerOnboardingService } = require('../services/SellerOnboardingService.cjs');
const { SellerOnboardingController } = require('../controllers/SellerOnboardingController.cjs');
const { requireStoreHubFeatureReadiness, requireStoreHubFeaturesReadiness } = require('../database/storeHubReadiness.cjs');

const storeHubCommerceGate = (deps) => deps.requireStoreHubFeatureReadiness?.('SELLER_COMMERCE')
    ?? requireStoreHubFeatureReadiness(null, 'SELLER_COMMERCE');

function createSellerController(deps) {
    const sellerRepository = new SellerRepository({ db: deps.db });
    const sellerService = new SellerService({
        sellerRepository,
        uuid: deps.uuid,
        signToken: deps.signToken,
        userPublicSelect: deps.userPublicSelect,
        evaluateSellerQualification: deps.evaluateSellerQualification,
        normalizeCurrencyCode: deps.normalizeCurrencyCode,
        normalizeProductTextList: deps.normalizeProductTextList,
        normalizeImageUrls: deps.normalizeImageUrls,
        toInteger: deps.toInteger,
        toMoney: deps.toMoney,
        toBoolean: deps.toBoolean,
        toDiscountPercent: deps.toDiscountPercent,
        sanitizeText: deps.sanitizeText,
        getBaseExchangeRates: deps.getBaseExchangeRates,
        convertAmountToBase: deps.convertAmountToBase,
        uploadFile: deps.uploadFile,
        maxProductImages: deps.maxProductImages,
        productArchiveGraceDays: deps.productArchiveGraceDays,
        normalizeAccountType: deps.normalizeAccountType,
        updateTrustScoreOnEvent: deps.updateTrustScoreOnEvent,
    });
    return new SellerController({
        sellerService,
        formatError: deps.formatError,
        mapDbError: deps.mapDbError,
        productImageUpload: deps.productImageUpload,
        maxProductImages: deps.maxProductImages,
        mapProductPhotoUploadError: deps.mapProductPhotoUploadError,
    });
}

function registerSellerCoreRoutes(app, deps) {
    const controller = createSellerController(deps);
    const { auth, requireSellerType, requireQualifiedSeller } = deps;
    const readiness = storeHubCommerceGate(deps);
    const catalogReadiness = deps.requireStoreHubFeaturesReadiness?.(['CATALOG', 'WORKFORCE', 'SELLER_CATALOG'])
        ?? requireStoreHubFeaturesReadiness(null, ['CATALOG', 'WORKFORCE', 'SELLER_CATALOG']);

    // Retain a clear response for legacy clients without allowing a buyer
    // session to self-promote into a seller account outside the Seller Portal.
    app.post('/api/seller/activate', auth, (_req, res) => res.status(410).json({
        message: 'Direct seller activation is no longer available. Use the Seller Portal registration flow.',
    }));
    app.get('/api/seller/dashboard', auth, requireSellerType('business'), readiness, controller.getDashboard);
    app.get('/api/seller/products', auth, requireSellerType('business'), catalogReadiness, controller.listProducts);
    app.post('/api/seller/products/photos', auth, requireSellerType('business'), catalogReadiness, requireQualifiedSeller, controller.uploadProductPhotos);
    app.post('/api/seller/products', auth, requireSellerType('business'), catalogReadiness, requireQualifiedSeller, controller.createProduct);
    app.put('/api/seller/products/:id', auth, requireSellerType('business'), catalogReadiness, requireQualifiedSeller, controller.updateProduct);
    app.patch('/api/seller/products/:id/active', auth, requireSellerType('business'), catalogReadiness, requireQualifiedSeller, controller.updateProductActive);
    app.delete('/api/seller/products/:id', auth, requireSellerType('business'), catalogReadiness, requireQualifiedSeller, controller.archiveProduct);
    app.post('/api/seller/products/:id/restore', auth, requireSellerType('business'), catalogReadiness, requireQualifiedSeller, controller.restoreProduct);

    app.get('/api/sellers/:id/profile', controller.getPublicProfile);
    app.get('/api/stores/directory', controller.listPublicStoreDirectory);
}

function registerSellerEngagementRoutes(app, deps) {
    const controller = createSellerController(deps);
    const { auth, requireSellerType } = deps;
    const readiness = storeHubCommerceGate(deps);

    app.get('/api/seller/customers', auth, requireSellerType('business'), readiness, controller.listCustomers);
    app.get('/api/seller/reviews', auth, requireSellerType('business'), readiness, controller.listReviews);
}

function registerSellerOnboardingRoutes(app, deps) {
    const repository = new SellerOnboardingRepository({ db: deps.db, uuid: deps.uuid });
    const verificationRepository = new VerificationRepository({ db: deps.db });
    const service = new SellerOnboardingService({
        repository,
        businessRepository: deps.businessRepository,
        verificationRepository,
        uuid: deps.uuid,
        uploadSensitiveFile: deps.uploadSensitiveFile,
        downloadSensitiveFile: deps.downloadSensitiveFile,
        deleteSensitiveFile: deps.deleteSensitiveFile,
        sensitiveDataKey: deps.sensitiveDataKey,
        securityLogger: deps.securityLogger,
    });
    const controller = new SellerOnboardingController({
        service,
        formatError: deps.formatError,
        securityLogger: deps.securityLogger,
    });
    const { auth, requireSellerAccount } = deps;
    const requireModuleAccess = deps.requireModuleAccess || require('../../middleware/auth.cjs').requireModuleAccess;
    const requirePermissionCheck = deps.requirePermissionCheck || require('../../middleware/auth.cjs').requirePermissionCheck;

    app.get('/api/seller/onboarding', auth, requireSellerAccount, controller.get);
    app.put('/api/seller/onboarding', auth, requireSellerAccount, controller.save);
    const documentUpload = deps.sellerOnboardingDocumentUpload
        ? deps.sellerOnboardingDocumentUpload.single('file')
        : (_req, _res, next) => next();
    app.post(
        '/api/seller/onboarding/documents',
        auth,
        requireSellerAccount,
        documentUpload,
        controller.upload
    );
    app.post('/api/seller/onboarding/submit', auth, requireSellerAccount, controller.submit);

    app.patch(
        '/api/admin/seller-payouts/:id/review',
        auth,
        requireModuleAccess('payments'),
        requirePermissionCheck('payments.view', 'FINANCE_AND_ESCROW'),
        controller.reviewPayout
    );
}

function registerSellerRoutes(app, deps) {
    registerSellerOnboardingRoutes(app, deps);
    registerSellerCoreRoutes(app, deps);
    registerSellerEngagementRoutes(app, deps);
}

module.exports = {
    createSellerController,
    registerSellerRoutes,
    registerSellerCoreRoutes,
    registerSellerEngagementRoutes,
    registerSellerOnboardingRoutes,
};
