'use strict';

class OrderServiceError extends Error {
    constructor(message, status = 500, payload = null) {
        super(message);
        this.status = status;
        this.payload = payload;
    }
}

class OrderService {
    constructor({
        orderRepository,
        appendOrderTrackingEvent,
        orderStateService,
        applicationTransitionBoundary,
        deliveryTaskService,
        createNotification,
    }) {
        this.orderRepository = orderRepository;
        this.appendOrderTrackingEvent = appendOrderTrackingEvent;
        this.orderStateService = orderStateService;
        this.applicationTransitionBoundary = applicationTransitionBoundary;
        this.deliveryTaskService = deliveryTaskService;
        this.createNotification = createNotification;
    }

    async listSellerOrders({ sellerId, businessId, status }) {
        const rows = await this.orderRepository.listSellerOrders({ sellerId, businessId, status });
        return {
            orders: rows.map((row) => ({
                id: row.id,
                status: row.status,
                total: parseFloat(row.total ?? 0),
                created_at: row.created_at,
                updated_at: row.updated_at,
                shipping_address: row.shipping_address,
                buyer_name: row.buyer_name,
                buyer_email: row.buyer_email,
                buyer_phone: row.buyer_phone,
                total_items: parseInt(row.total_items ?? 0, 10),
                seller_count: parseInt(row.seller_count ?? 0, 10),
                seller_subtotal: parseFloat(row.seller_subtotal ?? 0),
                items: Array.isArray(row.items) ? row.items : [],
            })),
        };
    }

    async updateSellerOrderStatus({ orderId, sellerId, businessId, status, note }) {
        const normalizedStatus = String(status ?? '').trim().toUpperCase();
        const normalizedNote = String(note ?? '').trim();

        if (normalizedStatus !== 'CONFIRMED') {
            throw new OrderServiceError('Sellers can only confirm eligible orders in this workflow.', 400);
        }
        if (Array.from(normalizedNote).length > 500) throw new OrderServiceError('Tracking note cannot exceed 500 characters.', 422);

        if (!this.applicationTransitionBoundary?.execute || !this.orderStateService?.confirmSellerOrder) {
            throw new OrderServiceError('Order confirmation is temporarily unavailable.', 503);
        }

        return this.applicationTransitionBoundary.execute(async (client) => {
            const ownership = await this.orderRepository.getSellerOrderOwnership(client, { orderId, sellerId, businessId });

            if (!ownership?.item_count) throw new OrderServiceError('Order not found', 404);
            if (!ownership.has_access) throw new OrderServiceError('You do not have access to this order', 403);
            if (ownership.seller_count > 1) throw new OrderServiceError('This order has multiple sellers and requires separate seller orders.', 409);

            const transition = await this.orderStateService.confirmSellerOrder(orderId, client);
            if (!transition.found) throw new OrderServiceError('Order not found', 404);
            if (transition.status === 'CONFIRMED' && !transition.transitioned) {
                return { success: true, status: 'CONFIRMED', broadcast: false };
            }
            if (!transition.eligible && !transition.transitioned) {
                throw new OrderServiceError(
                    'This order is not eligible for seller confirmation.',
                    400
                );
            }

            await this.appendOrderTrackingEvent(client, {
                orderId,
                status: normalizedStatus,
                note: normalizedNote || `Seller updated order status to ${normalizedStatus.replaceAll('_', ' ')}`,
            });

            if (this.createNotification) {
                const orderRow = await this.orderRepository.findOrderStatus(client, orderId);
                if (orderRow?.buyer_id) {
                    void this.createNotification(
                        orderRow.buyer_id,
                        'ORDER_CONFIRMED',
                        'Order Confirmed',
                        `Your order ${orderId} has been confirmed by the seller.`,
                        { orderId, status: normalizedStatus, path: `/orders/${orderId}` }
                    );
                }
            }
            return { success: true, status: normalizedStatus, broadcast: true };
        });
    }

    async startSellerOrderDelivery({ orderId, sellerId, businessId, actorUserId, correlationId }) {
        if (!businessId) throw new OrderServiceError('An active business context is required to start delivery.', 403);
        if (!actorUserId || !this.applicationTransitionBoundary?.startSellerDelivery
            || !this.orderStateService || !this.deliveryTaskService) {
            throw new OrderServiceError('Seller delivery handoff is temporarily unavailable.', 503);
        }
        const result = await this.applicationTransitionBoundary.startSellerDelivery({
            orderStateService: this.orderStateService,
            deliveryTaskService: this.deliveryTaskService,
            orderId,
            actorUserId,
            correlationId,
            validateOwnership: async (tx) => {
                const ownership = await this.orderRepository.getSellerOrderOwnership(tx, { orderId, sellerId, businessId });
                if (!ownership?.item_count) throw new OrderServiceError('Order not found', 404);
                if (!ownership.has_access) throw new OrderServiceError('You do not have access to this order', 403);
                if (Number(ownership.seller_count) !== 1) {
                    throw new OrderServiceError('Delivery can only be started for a single-business order.', 409);
                }
            },
        });
        if (this.createNotification && result.transition?.orderId) {
            const orderRow = await this.orderRepository.findOrderStatus(null, orderId);
            if (orderRow?.buyer_id) {
                void this.createNotification(
                    orderRow.buyer_id,
                    'ORDER_SHIPPED',
                    'Order Dispatched',
                    `Your order ${orderId} has been dispatched for delivery.`,
                    { orderId, status: 'SHIPPED', path: `/orders/${orderId}` }
                );
            }
        }
        return { success: true, status: result.transition.status, deliveryTask: result.task,
            replayed: result.replayed };
    }
}

module.exports = { OrderService, OrderServiceError };
