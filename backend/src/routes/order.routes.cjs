'use strict';

const { OrderController } = require('../controllers/OrderController.cjs');
const { OrderRepository } = require('../repositories/OrderRepository.cjs');
const { OrderService } = require('../services/OrderService.cjs');

function createOrderController(deps) {
    const orderRepository = new OrderRepository({ db: deps.db });
    const orderService = new OrderService({
        orderRepository,
        appendOrderTrackingEvent: deps.appendOrderTrackingEvent,
        releaseOrderEscrow: deps.releaseOrderEscrow,
        freezeOrderEscrow: deps.freezeOrderEscrow,
        refundOrderPayments: deps.refundOrderPayments,
        ensureAdminRole: deps.ensureAdminRole,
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
    const { auth, requireRoles, requireAdminRoles } = deps;

    app.get('/api/admin/orders', auth, requireRoles('admin'), controller.listAdminOrders);
    app.patch(
        '/api/admin/orders/:id/status',
        auth,
        requireRoles('admin'),
        requireAdminRoles(
            'ACCESS_CONTROL_ADMIN',
            'PAYMENT_SETTLEMENT_OFFICER',
            'ESCROW_RELEASE_OFFICER',
            'DISPUTE_RESOLUTION_SPECIALIST',
            'TRUST_AND_SAFETY_ANALYST',
            'CUSTOMER_SUPPORT_SPECIALIST'
        ),
        controller.updateAdminOrderStatus
    );
}

function registerAdminLogisticsRoutes(app, deps) {
    const controller = createOrderController(deps);
    const { auth, requireRoles } = deps;

    app.get('/api/admin/logistics/summary', auth, requireRoles('admin'), controller.getLogisticsSummary);
    app.post('/api/admin/orders/:id/logistics', auth, requireRoles('admin'), controller.updateOrderLogistics);
}

function registerSellerOrderRoutes(app, deps) {
    const controller = createOrderController(deps);
    const { auth, requireSellerType } = deps;

    app.get('/api/seller/orders', auth, requireSellerType('business'), controller.listSellerOrders);
    app.patch('/api/seller/orders/:id/status', auth, requireSellerType('business'), controller.updateSellerOrderStatus);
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
