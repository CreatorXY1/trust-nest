'use strict';

const { EscrowRepository } = require('../repositories/EscrowRepository.cjs');
const { EscrowService } = require('../services/EscrowService.cjs');
const { EscrowController } = require('../controllers/EscrowController.cjs');
const { PlatformEscrowFeePolicyRepository } = require('../repositories/PlatformEscrowFeePolicyRepository.cjs');
const { PlatformEscrowFeePolicyController } = require('../controllers/PlatformEscrowFeePolicyController.cjs');

function createEscrowController(deps) {
    const escrowService = deps.escrowService || new EscrowService({
        escrowRepository: new EscrowRepository({ db: deps.db }),
        uuid: deps.uuid,
        autoReleaseHours: deps.autoReleaseHours,
        appendOrderTrackingEvent: deps.appendOrderTrackingEvent,
        largeTransactionThreshold: deps.largeTransactionThreshold,
    });
    return new EscrowController({
        escrowService,
        formatError: deps.formatError,
        toInteger: deps.toInteger,
        io: deps.io,
    });
}

function registerSellerEscrowRoutes(app, deps) {
    const controller = createEscrowController(deps);
    const { auth, requireSellerType } = deps;
    const requireLegacySellerOnly = deps.requireLegacySellerOnly || ((_req, _res, next) => next());

    app.get('/api/seller/escrow', auth, requireSellerType('business'), requireLegacySellerOnly, controller.getSellerEscrow);
    app.get('/api/seller/escrow/transactions', auth, requireSellerType('business'), requireLegacySellerOnly, controller.getSellerEscrowTransactions);
    app.get('/api/seller/escrow/settlements', auth, requireSellerType('business'), requireLegacySellerOnly, controller.getSellerEscrowSettlements);
    app.get('/api/seller/reports/escrow', auth, requireSellerType('business'), requireLegacySellerOnly, controller.getSellerEscrowReports);
}

function registerAdminEscrowRoutes(app, deps) {
    const controller = createEscrowController(deps);
    const { auth } = deps;
    const requireModuleAccess = deps.requireModuleAccess || require('../../middleware/auth.cjs').requireModuleAccess;
    const requirePermissionCheck = deps.requirePermissionCheck || require('../../middleware/auth.cjs').requirePermissionCheck;

    const paymentsModuleGuard = requireModuleAccess('payments');
    const paymentsViewGuard = requirePermissionCheck('payments.view', 'FINANCE_AND_ESCROW');
    const feePolicyController = new PlatformEscrowFeePolicyController({
        repository:new PlatformEscrowFeePolicyRepository({db:deps.db}),
        formatError:deps.formatError,
    });

    app.get('/api/admin/escrow', auth, paymentsModuleGuard, paymentsViewGuard, controller.getAdminEscrowOverview);
    app.get('/api/admin/escrow/ledger', auth, paymentsModuleGuard, paymentsViewGuard, controller.getAdminEscrowLedger);
    app.get('/api/admin/escrow/settlements', auth, paymentsModuleGuard, paymentsViewGuard, controller.getAdminEscrowSettlements);
    app.get('/api/admin/escrow/monitoring', auth, paymentsModuleGuard, paymentsViewGuard, controller.getAdminEscrowMonitoring);
    app.get('/api/admin/escrow/audit', auth, paymentsModuleGuard, paymentsViewGuard, controller.getAdminEscrowAudit);
    const productsModuleGuard = requireModuleAccess('products');
    app.get('/api/admin/marketplace/escrow-fee-policy', auth, productsModuleGuard,
        requirePermissionCheck('products.view', 'MARKETPLACE_AND_CATALOG'), feePolicyController.get);
    app.put('/api/admin/marketplace/escrow-fee-policy', auth, productsModuleGuard,
        requirePermissionCheck('escrow.settings.update', 'MARKETPLACE_AND_CATALOG'), feePolicyController.update);
    app.get('/api/admin/reports/escrow', auth, paymentsModuleGuard, paymentsViewGuard, controller.getAdminEscrowReports);

    app.post(
        '/api/admin/escrow/release',
        auth,
        paymentsModuleGuard,
        requirePermissionCheck('escrow.release', 'FINANCE_AND_ESCROW'),
        controller.postAdminEscrowRelease
    );
    app.post(
        '/api/admin/escrow/refund',
        auth,
        paymentsModuleGuard,
        requirePermissionCheck('escrow.refund', 'FINANCE_AND_ESCROW'),
        controller.postAdminEscrowRefund
    );
    app.post(
        '/api/admin/escrow/partial-refund',
        auth,
        paymentsModuleGuard,
        requirePermissionCheck('escrow.partial_refund', 'FINANCE_AND_ESCROW'),
        controller.postAdminEscrowPartialRefund
    );
    app.post(
        '/api/admin/escrow/freeze',
        auth,
        paymentsModuleGuard,
        requirePermissionCheck('escrow.freeze', 'FINANCE_AND_ESCROW'),
        controller.postAdminEscrowFreeze
    );
    app.post(
        '/api/admin/escrow/adjustment',
        auth,
        paymentsModuleGuard,
        requirePermissionCheck('escrow.adjustment', 'FINANCE_AND_ESCROW'),
        controller.postAdminEscrowAdjustment
    );
}

module.exports = {
    createEscrowController,
    registerSellerEscrowRoutes,
    registerAdminEscrowRoutes,
};
