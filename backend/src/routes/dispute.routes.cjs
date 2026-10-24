'use strict';

const { DisputeRepository } = require('../repositories/DisputeRepository.cjs');
const {
    DisputeService,
    DISPUTE_RESOLUTION_ADMIN_ROLES,
} = require('../services/DisputeService.cjs');
const { DisputeController } = require('../controllers/DisputeController.cjs');
const { requireStoreHubFeatureReadiness: createStoreHubReadinessGuard } = require('../database/storeHubReadiness.cjs');
const { OrderStateService } = require('../services/OrderStateService.cjs');
const { OrderStateRepository } = require('../repositories/OrderStateRepository.cjs');
const { DeliveryTaskRepository } = require('../repositories/DeliveryTaskRepository.cjs');
const { DeliveryCorrectionAuditRepository } = require('../repositories/DeliveryCorrectionAuditRepository.cjs');

function createDisputeController(deps) {
    const disputeRepository = new DisputeRepository({ db: deps.db });
    const disputeService = new DisputeService({
        disputeRepository,
        escrowService: deps.escrowService,
        appendOrderTrackingEvent: deps.appendOrderTrackingEvent,
        uploadFile: deps.uploadFile,
        uploadSensitiveFile: deps.uploadSensitiveFile,
        downloadSensitiveFile: deps.downloadSensitiveFile,
        uuid: deps.uuid,
        io: deps.io,
        orderStateService: new OrderStateService({ repository: new OrderStateRepository() }),
        deliveryTaskRepository: new DeliveryTaskRepository(),
        deliveryCorrectionAuditRepository: new DeliveryCorrectionAuditRepository(),
        createNotification: deps.createNotification,
    });
    return new DisputeController({
        disputeService,
        formatError: deps.formatError,
        toInteger: deps.toInteger
    });
}

function registerAdminDisputeRoutes(app, deps) {
    const controller = createDisputeController(deps);
    const { auth } = deps;
    const hasExplicitModuleAccess = Boolean(deps.requireModuleAccess);
    const requireModuleAccess = deps.requireModuleAccess || require('../../middleware/auth.cjs').requireModuleAccess;
    const requirePermissionCheck = deps.requirePermissionCheck || require('../../middleware/auth.cjs').requirePermissionCheck;
    const adminGuard = deps.requireAdmin || (deps.requireRoles ? deps.requireRoles('admin') : null);

    if (!hasExplicitModuleAccess && adminGuard) {
        app.get(
            '/api/admin/disputes/analytics',
            auth,
            adminGuard,
            controller.getDisputeAnalytics
        );

        app.get(
            '/api/admin/disputes',
            auth,
            adminGuard,
            controller.listAdminDisputes
        );

        app.get(
            '/api/admin/disputes/:id',
            auth,
            adminGuard,
            controller.getDisputeDetails
        );

        app.patch(
            '/api/admin/disputes/:id',
            auth,
            adminGuard,
            controller.updateDisputeAdminStatus
        );

        app.post(
            '/api/admin/disputes/:id/resolve',
            auth,
            adminGuard,
            controller.resolveDispute
        );

        app.post(
            '/api/admin/disputes/:id/appeal/resolve',
            auth,
            adminGuard,
            controller.resolveAppeal
        );
        return;
    }

    const disputesModuleGuard = requireModuleAccess('disputes');
    const disputesViewGuard = requirePermissionCheck('disputes.view', 'TRUST_SAFETY_AND_RESOLUTION');

    app.get(
        '/api/admin/disputes/analytics',
        auth,
        disputesModuleGuard,
        disputesViewGuard,
        controller.getDisputeAnalytics
    );

    app.get(
        '/api/admin/disputes',
        auth,
        disputesModuleGuard,
        disputesViewGuard,
        controller.listAdminDisputes
    );

    app.get(
        '/api/admin/disputes/:id',
        auth,
        disputesModuleGuard,
        disputesViewGuard,
        controller.getDisputeDetails
    );

    app.patch(
        '/api/admin/disputes/:id',
        auth,
        disputesModuleGuard,
        requirePermissionCheck('disputes.update_status', 'TRUST_SAFETY_AND_RESOLUTION'),
        controller.updateDisputeAdminStatus
    );

    app.post(
        '/api/admin/disputes/:id/resolve',
        auth,
        disputesModuleGuard,
        requirePermissionCheck('disputes.resolve', 'TRUST_SAFETY_AND_RESOLUTION'),
        controller.resolveDispute
    );

    app.post(
        '/api/admin/disputes/:id/appeal/resolve',
        auth,
        disputesModuleGuard,
        requirePermissionCheck('disputes.resolve_appeal', 'TRUST_SAFETY_AND_RESOLUTION'),
        controller.resolveAppeal
    );
}

function registerUserDisputeRoutes(app, deps) {
    const controller = createDisputeController(deps);
    const {
        auth,
        requireBuyerAccount,
        requireSellerType,
        requireSellerContextIfSeller,
        disputeEvidenceUpload
    } = deps;
    const storeHubDisputeReadiness = deps.requireStoreHubFeatureReadiness?.('SELLER_DISPUTES')
        ?? createStoreHubReadinessGuard(null, 'SELLER_DISPUTES');

    app.get(
        '/api/disputes',
        auth,
        requireSellerContextIfSeller,
        storeHubDisputeReadiness,
        controller.listDisputes
    );

    app.post(
        '/api/disputes',
        auth,
        requireBuyerAccount,
        controller.createDispute
    );

    app.get(
        '/api/disputes/:id',
        auth,
        requireSellerContextIfSeller,
        storeHubDisputeReadiness,
        controller.getDisputeDetails
    );

    app.get(
        '/api/disputes/:id/evidence/:evidenceId',
        auth,
        requireSellerContextIfSeller,
        storeHubDisputeReadiness,
        controller.getEvidenceFile
    );

    app.post(
        '/api/disputes/:id/evidence',
        auth,
        requireSellerContextIfSeller,
        storeHubDisputeReadiness,
        disputeEvidenceUpload.single('file'),
        controller.uploadEvidence
    );

    app.post(
        '/api/disputes/:id/response',
        auth,
        requireSellerType('business'),
        storeHubDisputeReadiness,
        controller.submitSellerResponse
    );

    app.post(
        '/api/disputes/:id/messages',
        auth,
        requireSellerContextIfSeller,
        storeHubDisputeReadiness,
        controller.sendDisputeMessage
    );

    app.post(
        '/api/disputes/:id/appeal',
        auth,
        requireSellerContextIfSeller,
        storeHubDisputeReadiness,
        controller.submitAppeal
    );
}

module.exports = {
    createDisputeController,
    registerAdminDisputeRoutes,
    registerUserDisputeRoutes
};
