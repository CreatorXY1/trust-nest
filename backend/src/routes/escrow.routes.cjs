'use strict';

const { EscrowRepository } = require('../repositories/EscrowRepository.cjs');
const { EscrowService } = require('../services/EscrowService.cjs');
const { EscrowController } = require('../controllers/EscrowController.cjs');

function createEscrowController(deps) {
    const escrowRepository = new EscrowRepository({ db: deps.db });
    const escrowService = new EscrowService({
        escrowRepository,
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
    const { auth, requireRoles, requireAdminRoles } = deps;

    app.get('/api/admin/escrow', auth, requireRoles('admin'), controller.getAdminEscrowOverview);
    app.get('/api/admin/escrow/ledger', auth, requireRoles('admin'), controller.getAdminEscrowLedger);
    app.get('/api/admin/escrow/settlements', auth, requireRoles('admin'), controller.getAdminEscrowSettlements);
    app.get('/api/admin/escrow/monitoring', auth, requireRoles('admin'), controller.getAdminEscrowMonitoring);
    app.get('/api/admin/escrow/audit', auth, requireRoles('admin'), controller.getAdminEscrowAudit);
    app.get('/api/admin/reports/escrow', auth, requireRoles('admin'), controller.getAdminEscrowReports);

    app.post(
        '/api/admin/escrow/release',
        auth,
        requireRoles('admin'),
        requireAdminRoles('ACCESS_CONTROL_ADMIN', 'PAYMENT_SETTLEMENT_OFFICER', 'ESCROW_RELEASE_OFFICER'),
        controller.postAdminEscrowRelease
    );
    app.post(
        '/api/admin/escrow/refund',
        auth,
        requireRoles('admin'),
        requireAdminRoles('ACCESS_CONTROL_ADMIN', 'PAYMENT_SETTLEMENT_OFFICER', 'DISPUTE_RESOLUTION_SPECIALIST', 'COMPLIANCE_AUDITOR'),
        controller.postAdminEscrowRefund
    );
    app.post(
        '/api/admin/escrow/partial-refund',
        auth,
        requireRoles('admin'),
        requireAdminRoles('ACCESS_CONTROL_ADMIN', 'PAYMENT_SETTLEMENT_OFFICER', 'DISPUTE_RESOLUTION_SPECIALIST', 'COMPLIANCE_AUDITOR'),
        controller.postAdminEscrowPartialRefund
    );
    app.post(
        '/api/admin/escrow/freeze',
        auth,
        requireRoles('admin'),
        requireAdminRoles('ACCESS_CONTROL_ADMIN', 'ESCROW_RELEASE_OFFICER', 'DISPUTE_RESOLUTION_SPECIALIST', 'TRUST_AND_SAFETY_ANALYST', 'COMPLIANCE_AUDITOR'),
        controller.postAdminEscrowFreeze
    );
    app.post(
        '/api/admin/escrow/adjustment',
        auth,
        requireRoles('admin'),
        requireAdminRoles('ACCESS_CONTROL_ADMIN', 'PAYMENT_SETTLEMENT_OFFICER', 'COMPLIANCE_AUDITOR'),
        controller.postAdminEscrowAdjustment
    );
}

module.exports = {
    createEscrowController,
    registerSellerEscrowRoutes,
    registerAdminEscrowRoutes,
};
