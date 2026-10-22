'use strict';

const express = require('express');
const { BuyerController } = require('../controllers/BuyerController.cjs');
const { BuyerRepository } = require('../repositories/BuyerRepository.cjs');
const { BuyerService } = require('../services/BuyerService.cjs');

function createBuyerController(deps) {
    const buyerRepository = new BuyerRepository({ db: deps.db });
    const buyerService = new BuyerService({
        buyerRepository,
        uuid: deps.uuid,
        stripe: deps.stripe,
        xendit: deps.xendit,
        redis: deps.redis,
        qrSigningSecret: deps.qrSigningSecret,
        qrTtlSeconds: deps.qrTtlSeconds,
        normalizeMoney: deps.normalizeMoney,
        normalizeOrderPaymentMethod: deps.normalizeOrderPaymentMethod,
        buildSyntheticTrackingPoint: deps.buildSyntheticTrackingPoint,
        appendOrderTrackingEvent: deps.appendOrderTrackingEvent,
        recordPaymentHeld: deps.recordPaymentHeld,
        uploadFile: deps.uploadFile,
        uploadSensitiveFile: deps.uploadSensitiveFile,
        downloadSensitiveFile: deps.downloadSensitiveFile,
        sanitizeText: deps.sanitizeText,
        resolveSenderRole: deps.resolveSenderRole,
        updateTrustScoreOnEvent: deps.updateTrustScoreOnEvent,
        createNotification: deps.createNotification,
    });
    return new BuyerController({
        buyerService,
        formatError: deps.formatError,
        mapDbError: deps.mapDbError,
        io: deps.io,
    });
}

function registerBuyerRoutes(app, deps) {
    registerBuyerOrderRoutes(app, deps);
    registerBuyerFeedbackRoutes(app, deps);
    registerBuyerAddressPaymentRoutes(app, deps);
    registerBuyerEvidenceQrRoutes(app, deps);
    registerBuyerReviewRoutes(app, deps);
}

function registerBuyerOrderRoutes(app, deps) {
    const controller = createBuyerController(deps);
    const { auth, requireBuyerAccount } = deps;

    app.get('/api/cart', auth, requireBuyerAccount, controller.listCart);
    app.get('/api/orders', auth, requireBuyerAccount, controller.listOrders);
    app.get('/api/orders/:id', auth, requireBuyerAccount, controller.getOrderDetail);
    app.get('/api/orders/:id/escrow', auth, requireBuyerAccount, controller.getOrderEscrow);
    app.get('/api/orders/:id/tracking-map', auth, requireBuyerAccount, controller.getTrackingMap);
    app.post('/api/orders', auth, requireBuyerAccount, controller.createOrder);
    app.post('/api/orders/:id/confirm-receipt', auth, requireBuyerAccount, controller.confirmReceipt);
}

function registerBuyerFeedbackRoutes(app, deps) {
    const controller = createBuyerController(deps);
    const { auth, requireBuyerAccount } = deps;

    app.post('/api/feedback', auth, requireBuyerAccount, controller.createFeedback);
    app.get('/api/feedback/mine', auth, requireBuyerAccount, controller.listMyFeedback);
}

function registerBuyerAddressPaymentRoutes(app, deps) {
    const controller = createBuyerController(deps);
    const { auth, requireBuyerAccount } = deps;

    app.get('/api/addresses', auth, requireBuyerAccount, controller.listAddresses);
    app.post('/api/addresses', auth, requireBuyerAccount, controller.createAddress);
    app.put('/api/addresses/:id', auth, requireBuyerAccount, controller.updateAddress);
    app.delete('/api/addresses/:id', auth, requireBuyerAccount, controller.deleteAddress);
    app.post('/api/payments/intent', auth, requireBuyerAccount, controller.createPaymentIntent);
    app.post('/api/payments/xendit', auth, requireBuyerAccount, controller.createXenditPayment);
    app.post('/api/payments/confirm', auth, requireBuyerAccount, controller.confirmPayment);
    app.post('/api/payments/cancel', auth, requireBuyerAccount, controller.cancelPayment);
    app.post('/api/webhooks/stripe', express.raw({ type: 'application/json' }), controller.handleStripeWebhook);
    app.post('/api/webhooks/xendit', controller.handleXenditWebhook);
}

function registerBuyerEvidenceQrRoutes(app, deps) {
    const controller = createBuyerController(deps);
    const { auth, requireBuyerAccount, upload } = deps;

    app.post('/api/orders/:id/evidence', auth, requireBuyerAccount, upload.single('file'), controller.uploadEvidence);
    app.get('/api/evidence/:orderId', auth, requireBuyerAccount, controller.listEvidence);
    app.get('/api/evidence/:orderId/:evidenceId', auth, requireBuyerAccount, controller.getEvidenceFile);
    app.get('/api/orders/:id/qr', auth, requireBuyerAccount, controller.getQr);
    app.post('/api/orders/verify-qr', auth, requireBuyerAccount, controller.verifyQr);
    app.patch('/api/addresses/:id/default', auth, requireBuyerAccount, controller.setDefaultAddress);
}

function registerBuyerReviewRoutes(app, deps) {
    const controller = createBuyerController(deps);
    const { auth, requireBuyerAccount } = deps;

    app.post('/api/orders/:orderId/review', auth, requireBuyerAccount, controller.createReview);
}

module.exports = {
    createBuyerController,
    registerBuyerRoutes,
    registerBuyerOrderRoutes,
    registerBuyerFeedbackRoutes,
    registerBuyerAddressPaymentRoutes,
    registerBuyerEvidenceQrRoutes,
    registerBuyerReviewRoutes,
};
