'use strict';

const { OrderController } = require('../controllers/OrderController.cjs');
const { OrderRepository } = require('../repositories/OrderRepository.cjs');
const { OrderService } = require('../services/OrderService.cjs');
const { OrderStateService } = require('../services/OrderStateService.cjs');
const { OrderStateRepository } = require('../repositories/OrderStateRepository.cjs');
const { DeliveryTaskRepository } = require('../repositories/DeliveryTaskRepository.cjs');
const { DeliveryCorrectionAuditRepository } = require('../repositories/DeliveryCorrectionAuditRepository.cjs');
const { requireStoreHubFeatureReadiness, requireStoreHubFeaturesReadiness } = require('../database/storeHubReadiness.cjs');

function createOrderController(deps) {
    const orderRepository = new OrderRepository({ db: deps.db });
    const orderService = new OrderService({
        orderRepository,
        appendOrderTrackingEvent: deps.appendOrderTrackingEvent,
        releaseOrderEscrow: deps.releaseOrderEscrow,
        freezeOrderEscrow: deps.freezeOrderEscrow,
        refundOrderPayments: deps.refundOrderPayments,
        ensureAdminRole: deps.ensureAdminRole,
        orderStateService: deps.orderStateService || new OrderStateService({ repository: new OrderStateRepository() }),
        applicationTransitionBoundary: deps.applicationTransitionBoundary,
        deliveryTaskService: deps.deliveryTaskService,
        deliveryTaskRepository: deps.deliveryTaskRepository || new DeliveryTaskRepository(),
        deliveryCorrectionAuditRepository: new DeliveryCorrectionAuditRepository(),
        uuid: deps.uuid,
    });
    return new OrderController({
        orderService,
        formatError: deps.formatError,
        io: deps.io,
    });
}

function registerAdminOrderRoutes(app, deps) {
    const controller = createOrderController(deps);
    const { auth } = deps;
    const requireModuleAccess = deps.requireModuleAccess || require('../../middleware/auth.cjs').requireModuleAccess;
    const requirePermissionCheck = deps.requirePermissionCheck || require('../../middleware/auth.cjs').requirePermissionCheck;

    const ordersModuleGuard = requireModuleAccess('orders');

    app.get(
        '/api/admin/orders',
        auth,
        ordersModuleGuard,
        requirePermissionCheck('orders.view', 'FULFILLMENT_AND_LOGISTICS'),
        controller.listAdminOrders
    );
    app.patch(
        '/api/admin/orders/:id/status',
        auth,
        ordersModuleGuard,
        requirePermissionCheck('orders.update_status', 'FULFILLMENT_AND_LOGISTICS'),
        controller.updateAdminOrderStatus
    );
}

function registerAdminLogisticsRoutes(app, deps) {
    const controller = createOrderController(deps);
    const { auth } = deps;
    const requireModuleAccess = deps.requireModuleAccess || require('../../middleware/auth.cjs').requireModuleAccess;
    const requirePermissionCheck = deps.requirePermissionCheck || require('../../middleware/auth.cjs').requirePermissionCheck;

    const logisticsModuleGuard = requireModuleAccess('logistics');

    app.get(
        '/api/admin/logistics/summary',
        auth,
        logisticsModuleGuard,
        requirePermissionCheck('logistics.view', 'FULFILLMENT_AND_LOGISTICS'),
        controller.getLogisticsSummary
    );
    app.post(
        '/api/admin/orders/:id/logistics',
        auth,
        logisticsModuleGuard,
        requirePermissionCheck('logistics.update', 'FULFILLMENT_AND_LOGISTICS'),
        controller.updateOrderLogistics
    );
}

function registerSellerOrderRoutes(app, deps) {
    const controller = createOrderController(deps);
    const { auth, requireSellerType } = deps;
    const readiness = deps.requireStoreHubFeatureReadiness?.('SELLER_COMMERCE')
        ?? requireStoreHubFeatureReadiness(null, 'SELLER_COMMERCE');
    const mutationReadiness = deps.requireStoreHubFeaturesReadiness?.(['SELLER_COMMERCE', 'SELLER_ORDER_MUTATION'])
        ?? requireStoreHubFeaturesReadiness(null, ['SELLER_COMMERCE', 'SELLER_ORDER_MUTATION']);

    app.get('/api/seller/orders', auth, requireSellerType('business'), readiness, controller.listSellerOrders);
    app.patch('/api/seller/orders/:id/status', auth, requireSellerType('business'), mutationReadiness, controller.updateSellerOrderStatus);
}

function registerOrderRoutes(app, deps) {
    registerAdminOrderRoutes(app, deps);
    registerAdminLogisticsRoutes(app, deps);
    registerSellerOrderRoutes(app, deps);
}

module.exports = {
    createOrderController,
    registerOrderRoutes,
    registerAdminOrderRoutes,
    registerAdminLogisticsRoutes,
    registerSellerOrderRoutes,
};
