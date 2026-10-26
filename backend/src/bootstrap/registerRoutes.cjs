'use strict';

const { EscrowRepository } = require('../repositories/EscrowRepository.cjs');
const { EscrowService } = require('../services/EscrowService.cjs');
const { registerSystemRoutes } = require('../routes/system.routes.cjs');
const { registerAuthRoutes } = require('../routes/auth.routes.cjs');
const { registerProductRoutes } = require('../routes/product.routes.cjs');
const { registerCommentRoutes } = require('../routes/comment.routes.cjs');
const { registerHomepageRoutes } = require('../routes/homepage.routes.cjs');
const { registerBuyerRoutes } = require('../routes/buyer.routes.cjs');
const { registerOrderRoutes } = require('../routes/order.routes.cjs');
const { registerSellerRoutes } = require('../routes/seller.routes.cjs');
const { registerStoreHubRoutes } = require('../routes/storeHub.routes.cjs');
const { registerSellerEscrowRoutes, registerAdminEscrowRoutes } = require('../routes/escrow.routes.cjs');
const { registerWalletRoutes } = require('../routes/wallet.routes.cjs');
const { registerAdminDisputeRoutes, registerUserDisputeRoutes } = require('../routes/dispute.routes.cjs');
const { registerVerificationRoutes } = require('../routes/verification.routes.cjs');
const { registerAnalyticsAdminRoutes, registerAnalyticsRiskRoutes } = require('../routes/analytics.routes.cjs');
const { registerAdminAssignmentRoutes } = require('../routes/adminAssignment.routes.cjs');
const { registerEnrollmentRoutes } = require('../routes/enrollment.routes.cjs');
const { registerNotificationRoutes } = require('../routes/notification.routes.cjs');
const { registerChatRoutes } = require('../routes/chat.routes.cjs');
const { registerCollaborationRoutes } = require('../routes/collaboration.routes.cjs');
const { registerDeliveryCapabilityRoutes } = require('../routes/deliveryCapability.routes.cjs');
const { registerDeliveryTaskRoutes } = require('../routes/deliveryTask.routes.cjs');
const { registerDeliveryEvidenceRoutes } = require('../routes/deliveryEvidence.routes.cjs');
const { registerDeliveryRuntimeGateRoutes } = require('../routes/deliveryRuntimeGate.routes.cjs');
const { DeliveryCapabilityRepository } = require('../repositories/DeliveryCapabilityRepository.cjs');
const { DeliveryTaskRepository } = require('../repositories/DeliveryTaskRepository.cjs');
const { DeliveryFoundationRepository } = require('../repositories/DeliveryFoundationRepository.cjs');
const { DeliveryIdempotencyRepository } = require('../repositories/DeliveryIdempotencyRepository.cjs');
const { ApplicationTransitionBoundary } = require('../services/ApplicationTransitionBoundary.cjs');
const { DeliveryAuthorizationService } = require('../services/DeliveryAuthorizationService.cjs');
const { DeliveryIdempotencyService } = require('../services/DeliveryIdempotencyService.cjs');
const { DeliveryTaskService } = require('../services/DeliveryTaskService.cjs');
const { DeliveryEvidenceService } = require('../services/DeliveryEvidenceService.cjs');
const { OrderStateRepository } = require('../repositories/OrderStateRepository.cjs');
const { OrderStateService } = require('../services/OrderStateService.cjs');
const { StoreHubReadiness, requireFeatureReadiness, requireStoreHubFeatureReadiness,
    requireStoreHubFeaturesReadiness } = require('../database/storeHubReadiness.cjs');
const { createStoreHubReadinessContracts } = require('../database/storeHubReadinessContracts.cjs');
const {
    requireActiveAssignment,
    requireModuleAccess,
    requirePermissionCheck,
    getActiveAdminAssignment,
} = require('../../middleware/auth.cjs');

function createEscrowService(deps) {
    return new EscrowService({
        escrowRepository: new EscrowRepository({ db: deps.db }),
        uuid: deps.uuid,
        autoReleaseHours: deps.autoReleaseHours,
        appendOrderTrackingEvent: deps.appendOrderTrackingEvent,
        largeTransactionThreshold: deps.largeTransactionThreshold,
    });
}

/**
 * Composition root for every curated e-commerce HTTP domain.
 *
 * Domain services are instantiated once, then passed to the routes that share
 * transactional financial behavior. This keeps HTTP adapters independent while
 * ensuring buyer, order, dispute, admin, and scheduled flows use one escrow
 * implementation.
 */
function registerModularRoutes(app, deps) {
    const storeHubReadiness = new StoreHubReadiness({
        db: deps.db,
        groups: createStoreHubReadinessContracts(),
        logger: (event) => console.info(JSON.stringify(event)),
        releaseId: process.env.RENDER_GIT_COMMIT ?? process.env.GIT_COMMIT_SHA ?? null,
    });
    const escrowService = createEscrowService(deps);
    const applicationTransitionBoundary = new ApplicationTransitionBoundary({ db: deps.db });
    const deliveryAuditRepository = new DeliveryFoundationRepository();
    const deliveryIdempotencyService = new DeliveryIdempotencyService({
        boundary: applicationTransitionBoundary,
        repository: new DeliveryIdempotencyRepository(),
        auditRepository: deliveryAuditRepository,
    });
    const deliveryCapabilityRepository = new DeliveryCapabilityRepository();
    const deliveryAuthorizationService = new DeliveryAuthorizationService();
    const deliveryTaskRepository = new DeliveryTaskRepository();
    const deliveryEvidenceService = new DeliveryEvidenceService({
        boundary: applicationTransitionBoundary,
        repository: deliveryAuditRepository,
        authorizationService: deliveryAuthorizationService,
        storage: deps.privateEvidenceStorage,
        redis: deps.redis,
    });
    const orderStateService = new OrderStateService({ repository: new OrderStateRepository() });
    const routeDeps = {
        ...deps,
        allowTestDocumentPurge: process.env.STORE_HUB_TEST_DOCUMENT_PURGE_ENABLED === 'true',
        storeHubReadiness,
        requireFeatureReadiness: (group) => requireFeatureReadiness(storeHubReadiness, group),
        requireStoreHubFeatureReadiness: (group) => requireStoreHubFeatureReadiness(storeHubReadiness, group),
        requireStoreHubFeaturesReadiness: (groups) => requireStoreHubFeaturesReadiness(storeHubReadiness, groups),
        applicationTransitionBoundary,
        deliveryAuditRepository,
        deliveryIdempotencyService,
        deliveryCapabilityRepository,
        deliveryTaskRepository,
        orderStateService,
        deliveryAuthorizationService,
        deliveryEvidenceService,
        escrowService,
        storeHubReadiness,
        recordPaymentHeld: escrowService.recordPaymentHeld.bind(escrowService),
        refundOrderPayments: escrowService.refundOrderPayments.bind(escrowService),
        freezeOrderEscrow: escrowService.freezeOrderEscrow.bind(escrowService),
        requireActiveAssignment: deps.requireActiveAssignment || requireActiveAssignment,
        requireModuleAccess: deps.requireModuleAccess || requireModuleAccess,
        requirePermissionCheck: deps.requirePermissionCheck || requirePermissionCheck,
        getActiveAdminAssignment: deps.getActiveAdminAssignment || getActiveAdminAssignment,
    };
    const deliveryTaskService = new DeliveryTaskService({
        db: deps.db,
        boundary: applicationTransitionBoundary,
        repository: deliveryTaskRepository,
        authorizationService: deliveryAuthorizationService,
        idempotencyService: deliveryIdempotencyService,
        auditRepository: deliveryAuditRepository,
        evidenceService: deliveryEvidenceService,
        orderStateService,
        createNotification: deps.createNotification,
    });
    routeDeps.deliveryTaskService = deliveryTaskService;

    registerSystemRoutes(app, routeDeps);
    const authRuntime = registerAuthRoutes(app, routeDeps);
    routeDeps.authService = authRuntime.authService;
    registerStoreHubRoutes(app, routeDeps);
    registerAdminAssignmentRoutes(app, routeDeps);
    registerEnrollmentRoutes(app, routeDeps);
    registerAnalyticsAdminRoutes(app, routeDeps);
    registerProductRoutes(app, routeDeps);
    registerCommentRoutes(app, routeDeps);
    registerHomepageRoutes(app, routeDeps);
    registerOrderRoutes(app, routeDeps);
    registerSellerRoutes(app, routeDeps);
    registerWalletRoutes(app, routeDeps);
    registerSellerEscrowRoutes(app, routeDeps);
    registerAdminEscrowRoutes(app, routeDeps);
    registerBuyerRoutes(app, routeDeps);
    registerAdminDisputeRoutes(app, routeDeps);
    registerUserDisputeRoutes(app, routeDeps);
    registerVerificationRoutes(app, routeDeps);
    registerAnalyticsRiskRoutes(app, routeDeps);
    registerNotificationRoutes(app, routeDeps);
    registerChatRoutes(app, routeDeps);
    registerCollaborationRoutes(app, routeDeps);
    const deliveryCapabilityRuntime = registerDeliveryCapabilityRoutes(app, routeDeps);
    const deliveryTaskRuntime = registerDeliveryTaskRoutes(app, routeDeps);
    const deliveryEvidenceRuntime = registerDeliveryEvidenceRoutes(app, routeDeps);
    const deliveryRuntimeGateRuntime = registerDeliveryRuntimeGateRoutes(app, routeDeps);

    return {
        escrowService,
        routeDeps,
        deliveryCapabilityRuntime,
        deliveryTaskRuntime,
        deliveryEvidenceRuntime,
        deliveryRuntimeGateRuntime,
        applicationTransitionBoundary,
        deliveryIdempotencyService,
        deliveryAuthorizationService,
    };
}

module.exports = { createEscrowService, registerModularRoutes };
