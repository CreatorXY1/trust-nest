'use strict';

const ADMIN_ORDER_STATUSES = new Set([
    'PENDING',
    'PAYMENT_HELD',
    'CONFIRMED',
    'PROCESSING',
    'SHIPPED',
    'OUT_FOR_DELIVERY',
    'DELIVERED',
    'HANDOVER_VERIFIED',
    'COMPLETED',
    'DISPUTED',
    'CANCELLED',
    'REFUNDED',
]);

const FINANCE_ORDER_STATUSES = new Set(['PAYMENT_HELD', 'COMPLETED', 'REFUNDED', 'CANCELLED']);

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
        releaseOrderEscrow,
        freezeOrderEscrow,
        refundOrderPayments,
        ensureAdminRole,
        orderStateService,
        applicationTransitionBoundary,
        deliveryTaskService,
        deliveryTaskRepository,
        deliveryCorrectionAuditRepository,
        uuid,
    }) {
        this.orderRepository = orderRepository;
        this.appendOrderTrackingEvent = appendOrderTrackingEvent;
        this.releaseOrderEscrow = releaseOrderEscrow;
        this.freezeOrderEscrow = freezeOrderEscrow;
        this.refundOrderPayments = refundOrderPayments;
        this.ensureAdminRole = ensureAdminRole;
        this.orderStateService = orderStateService;
        this.applicationTransitionBoundary = applicationTransitionBoundary;
        this.deliveryTaskService = deliveryTaskService;
        this.deliveryTaskRepository = deliveryTaskRepository;
        this.deliveryCorrectionAuditRepository = deliveryCorrectionAuditRepository;
        this.uuid = uuid;
    }

    async listAdminOrders(query) {
        const status = String(query?.status ?? '').trim().toUpperCase();
        const q = String(query?.q ?? '').trim();
        const requestedLimit = parseInt(query?.limit ?? '100', 10);
        const limit = Math.min(Math.max(Number.isFinite(requestedLimit) ? requestedLimit : 100, 1), 200);
        const rows = await this.orderRepository.listAdminOrders({ status, q, limit });

        return {
            orders: rows.map((row) => ({
                id: row.id,
                status: row.status,
                total: parseFloat(row.total ?? 0),
                createdAt: row.created_at,
                updatedAt: row.updated_at,
                buyerId: row.buyer_id,
                buyerName: row.buyer_name,
                buyerEmail: row.buyer_email,
                itemCount: parseInt(row.item_count ?? 0, 10),
                sellerCount: parseInt(row.seller_count ?? 0, 10),
                sellerNames: row.seller_names,
                courierPartner: row.courier_partner || null,
                courierTrackingId: row.courier_tracking_id || null,
                courierLabelUrl: row.courier_label_url || null,
                pickupRequestedAt: row.pickup_requested_at,
                estimatedDeliveryDate: row.estimated_delivery_date,
            })),
        };
    }

    async updateAdminOrderStatus({ orderId, status, note, user, ip, userAgent, requestId }) {
        const normalizedStatus = String(status ?? '').trim().toUpperCase();
        const normalizedNote = String(note ?? '').trim();

        if (!ADMIN_ORDER_STATUSES.has(normalizedStatus)) {
            throw new OrderServiceError('Unsupported order status for admin update', 400);
        }
        if (normalizedStatus === 'DELIVERED' && !this.isBoundedReason(normalizedNote)) {
            throw new OrderServiceError('A correction reason between 1 and 1024 characters is required.', 422);
        }

        // Model A: All authenticated administrators have full capability across all approved admin order statuses.

        return this.orderRepository.withTransaction(async (client) => {
            const order = normalizedStatus === 'DELIVERED'
                ? await this.orderStateService.lockOrder(client, orderId)
                : await this.orderRepository.findOrderById(client, orderId);
            if (!order) throw new OrderServiceError('Order not found', 404);

            if (normalizedStatus === 'DELIVERED') {
                if (await this.deliveryTaskRepository.hasTaskForOrder(client, orderId)) {
                    throw new OrderServiceError('Administrative DELIVERED correction is unavailable after a delivery task exists.', 409);
                }
                await this.deliveryCorrectionAuditRepository.insertCorrection(client, {
                    actorId: user.id,
                    orderId,
                    ip,
                    userAgent,
                    writer: 'A',
                    reason: normalizedNote,
                    requestId,
                });
            }

            await this.orderRepository.updateOrderStatus(client, orderId, normalizedStatus);
            if ((normalizedStatus === 'HANDOVER_VERIFIED' || normalizedStatus === 'COMPLETED') && order.payment_method !== 'COD') {
                await this.releaseOrderEscrow(client, order, 'ADMIN_OVERRIDE', {
                    performedBy: user.id,
                    ip,
                    userAgent,
                });
            }
            if (normalizedStatus === 'DISPUTED') {
                await this.freezeOrderEscrow(client, order, {
                    performedBy: user.id,
                    ip,
                    userAgent,
                    reason: normalizedNote || 'Order disputed by admin',
                });
            }
            if (normalizedStatus === 'REFUNDED' && order.payment_method !== 'COD') {
                await this.refundOrderPayments(client, order, 'FULL', {
                    performedBy: user.id,
                    ip,
                    userAgent,
                    reason: normalizedNote || 'Order refunded by admin',
                });
            }
            await this.appendOrderTrackingEvent(client, {
                orderId,
                status: normalizedStatus,
                note: normalizedNote || `Admin updated order status to ${normalizedStatus.replaceAll('_', ' ')}`,
            });

            return { success: true, status: normalizedStatus };
        });
    }

    isBoundedReason(value) {
        const length = Array.from(String(value ?? '')).length;
        return length >= 1 && length <= 1024 && String(value).trim().length > 0;
    }

    async getLogisticsSummary() {
        const { counts, lowStock, recent } = await this.orderRepository.getLogisticsSummary();
        return {
            metrics: {
                awaitingPickup: counts.awaiting_pickup ?? 0,
                inTransit: counts.in_transit ?? 0,
                delivered: counts.delivered ?? 0,
                handoverVerified: counts.handover_verified ?? 0,
                exceptionOrders: counts.exception_orders ?? 0,
                lowStockProducts: lowStock.low_stock_products ?? 0,
            },
            recentOrders: recent.map((row) => ({
                id: row.id,
                status: row.status,
                createdAt: row.created_at,
                buyerName: row.buyer_name,
                sellerNames: row.seller_names,
                courierPartner: row.courier_partner || null,
                courierTrackingId: row.courier_tracking_id || null,
            })),
        };
    }

    async updateOrderLogistics({ orderId, action, courierPartner, trackingId, actorUserId, correlationId }) {
        const normalizedAction = String(action ?? '').trim().toLowerCase();
        const normalizedCourierPartner = String(courierPartner ?? 'TrustNest Logistics').trim();
        const requestedTrackingId = String(trackingId ?? '').trim() || null;

        if (!['pickup_request', 'shipping_label'].includes(normalizedAction)) {
            throw new OrderServiceError('Unsupported logistics action', 400);
        }

        if (normalizedAction === 'pickup_request') {
            if (!this.applicationTransitionBoundary || !this.deliveryTaskService || !this.orderStateService) {
                const error = new Error('DELIVERY_PICKUP_NOT_CONFIGURED');
                error.code = 'DELIVERY_PICKUP_NOT_CONFIGURED';
                error.status = 503;
                throw error;
            }
            const generatedTrackingId = requestedTrackingId || `TN-${this.uuid().slice(0, 8).toUpperCase()}`;
            const estimatedDeliveryDate = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
            const result = await this.applicationTransitionBoundary.requestPickup({
                orderStateService: this.orderStateService,
                deliveryTaskService: this.deliveryTaskService,
                orderId,
                pickupInput: {
                    courierPartner: normalizedCourierPartner,
                    trackingId: requestedTrackingId,
                    generatedTrackingId,
                    labelUrl: null,
                    estimatedDeliveryDate,
                },
                actorUserId,
                correlationId,
            });
            return {
                success: true,
                logistics: {
                    courierPartner: result.transition.courierPartner ?? normalizedCourierPartner,
                    courierTrackingId: result.transition.trackingId ?? generatedTrackingId,
                    courierLabelUrl: null,
                    estimatedDeliveryDate: result.transition.estimatedDeliveryDate ?? estimatedDeliveryDate,
                },
                status: 'SHIPPED',
                deliveryTask: result.task,
                replayed: result.replayed,
            };
        }
        if (!this.applicationTransitionBoundary || !this.orderStateService) {
            const error = new Error('ORDER_STATE_SERVICE_NOT_CONFIGURED');
            error.code = 'ORDER_STATE_SERVICE_NOT_CONFIGURED';
            error.status = 503;
            throw error;
        }
        const generatedTrackingId = requestedTrackingId || `TN-${this.uuid().slice(0, 8).toUpperCase()}`;
        const labelUrl = `https://trustnest-589r.onrender.com/labels/${orderId}.pdf`;
        const estimatedDeliveryDate = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
        const result = await this.applicationTransitionBoundary.updateShippingLabel({
            orderStateService: this.orderStateService,
            orderId,
            labelInput: {
                courierPartner: normalizedCourierPartner,
                trackingId: requestedTrackingId,
                generatedTrackingId,
                labelUrl,
                estimatedDeliveryDate,
            },
        });
        return {
            success: true,
            logistics: {
                courierPartner: result.courierPartner,
                courierTrackingId: result.trackingId,
                courierLabelUrl: result.labelUrl,
                estimatedDeliveryDate: result.estimatedDeliveryDate,
            },
            status: result.status,
        };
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
                seller_subtotal: parseFloat(row.seller_subtotal ?? 0),
                items: Array.isArray(row.items) ? row.items : [],
            })),
        };
    }

    async updateSellerOrderStatus({ orderId, sellerId, businessId, status, note }) {
        const normalizedStatus = String(status ?? '').trim().toUpperCase();
        const normalizedNote = String(note ?? '').trim();

        if (normalizedStatus !== 'CONFIRMED') {
            throw new OrderServiceError(
                'Sellers can only confirm orders. Logistics & Fulfillment handles later status updates.',
                400
            );
        }

        if (!this.applicationTransitionBoundary?.execute || !this.orderStateService?.confirmSellerOrder) {
            throw new OrderServiceError('Order confirmation is temporarily unavailable.', 503);
        }

        return this.applicationTransitionBoundary.execute(async (client) => {
            const ownership = await this.orderRepository.getSellerOrderOwnership(client, { orderId, sellerId, businessId });

            if (!ownership?.item_count) throw new OrderServiceError('Order not found', 404);
            if (!ownership.has_access) throw new OrderServiceError('You do not have access to this order', 403);
            if (ownership.seller_count > 1) {
                throw new OrderServiceError('This order has multiple sellers and requires admin handling', 400);
            }

            const transition = await this.orderStateService.confirmSellerOrder(orderId, client);
            if (!transition.found) throw new OrderServiceError('Order not found', 404);
            if (transition.status === 'CONFIRMED' && !transition.transitioned) {
                return { success: true, status: 'CONFIRMED', broadcast: false };
            }
            if (!transition.eligible && !transition.transitioned) {
                throw new OrderServiceError(
                    'This order has already moved beyond seller confirmation. Logistics & Fulfillment must handle the next status.',
                    400
                );
            }

            await this.appendOrderTrackingEvent(client, {
                orderId,
                status: normalizedStatus,
                note: normalizedNote || `Seller updated order status to ${normalizedStatus.replaceAll('_', ' ')}`,
            });

            return { success: true, status: normalizedStatus, broadcast: true };
        });
    }
}

module.exports = {
    ADMIN_ORDER_STATUSES,
    FINANCE_ORDER_STATUSES,
    OrderService,
    OrderServiceError,
};
