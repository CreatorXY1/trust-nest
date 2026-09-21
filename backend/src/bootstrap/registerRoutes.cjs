'use strict';

const { EscrowRepository } = require('../repositories/EscrowRepository.cjs');
const { EscrowService } = require('../services/EscrowService.cjs');
const { registerSystemRoutes } = require('../routes/system.routes.cjs');
const { registerAuthRoutes } = require('../routes/auth.routes.cjs');
const { registerProductRoutes } = require('../routes/product.routes.cjs');
const { registerBuyerRoutes } = require('../routes/buyer.routes.cjs');
const { registerOrderRoutes } = require('../routes/order.routes.cjs');
const { registerSellerRoutes } = require('../routes/seller.routes.cjs');
const { registerSellerEscrowRoutes, registerAdminEscrowRoutes } = require('../routes/escrow.routes.cjs');
const { registerWalletRoutes } = require('../routes/wallet.routes.cjs');
const { registerAdminDisputeRoutes, registerUserDisputeRoutes } = require('../routes/dispute.routes.cjs');
const { registerVerificationRoutes } = require('../routes/verification.routes.cjs');
const { registerAnalyticsAdminRoutes, registerAnalyticsRiskRoutes } = require('../routes/analytics.routes.cjs');
const { registerAdminAssignmentRoutes } = require('../routes/adminAssignment.routes.cjs');
const { registerNotificationRoutes } = require('../routes/notification.routes.cjs');
const { registerChatRoutes } = require('../routes/chat.routes.cjs');
const { registerCollaborationRoutes } = require('../routes/collaboration.routes.cjs');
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
    const escrowService = createEscrowService(deps);
    const routeDeps = {
        ...deps,
        escrowService,
        recordPaymentHeld: escrowService.recordPaymentHeld.bind(escrowService),
        releaseOrderEscrow: escrowService.releaseOrderEscrow.bind(escrowService),
        refundOrderPayments: escrowService.refundOrderPayments.bind(escrowService),
        freezeOrderEscrow: escrowService.freezeOrderEscrow.bind(escrowService),
        requireActiveAssignment: deps.requireActiveAssignment || requireActiveAssignment,
        requireModuleAccess: deps.requireModuleAccess || requireModuleAccess,
        requirePermissionCheck: deps.requirePermissionCheck || requirePermissionCheck,
        getActiveAdminAssignment: deps.getActiveAdminAssignment || getActiveAdminAssignment,
    };

    registerSystemRoutes(app, routeDeps);
    registerAuthRoutes(app, routeDeps);
    registerAdminAssignmentRoutes(app, routeDeps);
    registerAnalyticsAdminRoutes(app, routeDeps);
    registerProductRoutes(app, routeDeps);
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

    return { escrowService, routeDeps };
}

module.exports = { createEscrowService, registerModularRoutes };
