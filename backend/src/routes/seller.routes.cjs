'use strict';

const { SellerController } = require('../controllers/SellerController.cjs');
const { SellerRepository } = require('../repositories/SellerRepository.cjs');
const { SellerService } = require('../services/SellerService.cjs');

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
        resolveSenderRole: deps.resolveSenderRole,
        io: deps.io,
    });
}

function registerSellerCoreRoutes(app, deps) {
    const controller = createSellerController(deps);
    const { auth, requireSellerType, requireQualifiedSeller } = deps;

    app.get('/api/auth/seller-onboarding', auth, controller.getSellerOnboarding);
    app.put('/api/auth/seller-onboarding', auth, controller.updateSellerOnboarding);

    app.post('/api/seller/activate', auth, controller.activateSeller);
    app.get('/api/seller/dashboard', auth, requireSellerType('business'), controller.getDashboard);
    app.get('/api/seller/products', auth, requireSellerType('business'), controller.listProducts);
    app.post('/api/seller/products/photos', auth, requireSellerType('business'), requireQualifiedSeller, controller.uploadProductPhotos);
    app.post('/api/seller/products', auth, requireSellerType('business'), requireQualifiedSeller, controller.createProduct);
    app.put('/api/seller/products/:id', auth, requireSellerType('business'), requireQualifiedSeller, controller.updateProduct);
    app.patch('/api/seller/products/:id/active', auth, requireSellerType('business'), requireQualifiedSeller, controller.updateProductActive);
    app.delete('/api/seller/products/:id', auth, requireSellerType('business'), requireQualifiedSeller, controller.archiveProduct);
    app.post('/api/seller/products/:id/restore', auth, requireSellerType('business'), requireQualifiedSeller, controller.restoreProduct);

    app.get('/api/sellers/:id/profile', controller.getPublicProfile);
}

function registerSellerEngagementRoutes(app, deps) {
    const controller = createSellerController(deps);
    const { auth, requireSellerType } = deps;

    app.get('/api/seller/customers', auth, requireSellerType('business'), controller.listCustomers);
    app.get('/api/seller/reviews', auth, requireSellerType('business'), controller.listReviews);
    app.get('/api/seller/messages/conversations', auth, requireSellerType('business'), controller.listMessageConversations);
    app.get('/api/seller/messages/conversations/:id', auth, requireSellerType('business'), controller.getConversationMessages);
    app.post('/api/seller/messages/conversations/:id', auth, requireSellerType('business'), controller.sendConversationMessage);
}

function registerSellerRoutes(app, deps) {
    registerSellerCoreRoutes(app, deps);
    registerSellerEngagementRoutes(app, deps);
}

module.exports = {
    createSellerController,
    registerSellerRoutes,
    registerSellerCoreRoutes,
    registerSellerEngagementRoutes,
};
