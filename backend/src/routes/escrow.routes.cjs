'use strict';

const { EscrowRepository } = require('../repositories/EscrowRepository.cjs');
const { EscrowService } = require('../services/EscrowService.cjs');
const { EscrowController } = require('../controllers/EscrowController.cjs');

function createEscrowController(deps) {
    const escrowService = deps.escrowService || new EscrowService({
        escrowRepository: new EscrowRepository({ db: deps.db }),
        uuid: deps.uuid,
        autoReleaseHours: deps.autoReleaseHours,
        largeTransactionThreshold: deps.largeTransactionThreshold,
    });
    return new EscrowController({
        escrowService,
        formatError: deps.formatError,
        toInteger: deps.toInteger,
    });
}

function registerSellerEscrowRoutes(app, deps) {
    const controller = createEscrowController(deps);
    const { auth, requireSellerType } = deps;

    app.get('/api/seller/escrow', auth, requireSellerType('business'), controller.getSellerEscrow);
    app.get('/api/seller/escrow/transactions', auth, requireSellerType('business'), controller.getSellerEscrowTransactions);
    app.get('/api/seller/escrow/settlements', auth, requireSellerType('business'), controller.getSellerEscrowSettlements);
    app.get('/api/seller/reports/escrow', auth, requireSellerType('business'), controller.getSellerEscrowReports);
}

function registerAdminEscrowRoutes(app, deps) {
    const controller = createEscrowController(deps);
    const { auth, requireRoles, requireAdmin } = deps;
    const adminGuard = requireAdmin || requireRoles('admin');

    app.get('/api/admin/escrow', auth, adminGuard, controller.getAdminEscrowOverview);
    app.get('/api/admin/escrow/ledger', auth, adminGuard, controller.getAdminEscrowLedger);
    app.get('/api/admin/escrow/settlements', auth, adminGuard, controller.getAdminEscrowSettlements);
    app.get('/api/admin/escrow/monitoring', auth, adminGuard, controller.getAdminEscrowMonitoring);
    app.get('/api/admin/escrow/audit', auth, adminGuard, controller.getAdminEscrowAudit);
    app.get('/api/admin/reports/escrow', auth, adminGuard, controller.getAdminEscrowReports);

    app.post(
        '/api/admin/escrow/release',
        auth,
        adminGuard,
        controller.postAdminEscrowRelease
    );
    app.post(
        '/api/admin/escrow/refund',
        auth,
        adminGuard,
        controller.postAdminEscrowRefund
    );
    app.post(
        '/api/admin/escrow/partial-refund',
        auth,
        adminGuard,
        controller.postAdminEscrowPartialRefund
    );
    app.post(
        '/api/admin/escrow/freeze',
        auth,
        adminGuard,
        controller.postAdminEscrowFreeze
    );
    app.post(
        '/api/admin/escrow/adjustment',
        auth,
        adminGuard,
        controller.postAdminEscrowAdjustment
    );
}

module.exports = {
    createEscrowController,
    registerSellerEscrowRoutes,
    registerAdminEscrowRoutes,
};
