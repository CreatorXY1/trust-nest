'use strict';

const { OrderController } = require('../controllers/OrderController.cjs');
const { OrderRepository } = require('../repositories/OrderRepository.cjs');
const { OrderService } = require('../services/OrderService.cjs');
const { OrderStateService } = require('../services/OrderStateService.cjs');
const { OrderStateRepository } = require('../repositories/OrderStateRepository.cjs');
const { requireStoreHubFeatureReadiness, requireStoreHubFeaturesReadiness } = require('../database/storeHubReadiness.cjs');

function createOrderController(deps) {
    const orderRepository = new OrderRepository({ db: deps.db });
    const orderService = new OrderService({
        orderRepository,
        appendOrderTrackingEvent: deps.appendOrderTrackingEvent,
        orderStateService: deps.orderStateService || new OrderStateService({ repository: new OrderStateRepository() }),
        applicationTransitionBoundary: deps.applicationTransitionBoundary,
        deliveryTaskService: deps.deliveryTaskService,
        createNotification: deps.createNotification,
    });
    return new OrderController({
        orderService,
        formatError: deps.formatError,
        io: deps.io,
    });
}

function registerSellerOrderRoutes(app, deps) {
    const controller = createOrderController(deps);
    const { auth, requireSellerType } = deps;
    const readiness = deps.requireStoreHubFeatureReadiness?.('SELLER_COMMERCE')
        ?? requireStoreHubFeatureReadiness(null, 'SELLER_COMMERCE');
    const mutationReadiness = deps.requireStoreHubFeaturesReadiness?.(['SELLER_COMMERCE', 'SELLER_ORDER_MUTATION'])
        ?? requireStoreHubFeaturesReadiness(null, ['SELLER_COMMERCE', 'SELLER_ORDER_MUTATION']);
    const deliveryReadiness = deps.requireStoreHubFeaturesReadiness?.([
        'SELLER_COMMERCE', 'SELLER_ORDER_MUTATION', 'DELIVERY_MANAGEMENT',
    ]) ?? requireStoreHubFeaturesReadiness(null, ['SELLER_COMMERCE', 'SELLER_ORDER_MUTATION', 'DELIVERY_MANAGEMENT']);

    app.get('/api/seller/orders', auth, requireSellerType('business'), readiness, controller.listSellerOrders);
    app.patch('/api/seller/orders/:id/status', auth, requireSellerType('business'), mutationReadiness, controller.updateSellerOrderStatus);
    app.post('/api/seller/orders/:id/delivery', auth, requireSellerType('business'), deliveryReadiness, controller.startSellerOrderDelivery);
}

function registerOrderRoutes(app, deps) {
    registerSellerOrderRoutes(app, deps);
}

module.exports = {
    createOrderController,
    registerOrderRoutes,
    registerSellerOrderRoutes,
};
