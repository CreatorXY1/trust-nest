'use strict';

const { OrderServiceError } = require('../services/OrderService.cjs');

class OrderController {
    constructor({ orderService, formatError, io }) {
        this.orderService = orderService;
        this.formatError = formatError;
        this.io = io;
    }

    listSellerOrders = async (req, res) => {
        try {
            return res.json(await this.orderService.listSellerOrders({
                sellerId: req.sellerResourceOwnerId ?? req.user.id,
                businessId: req.storeHubContext?.businessId ?? null,
                status: req.query?.status,
            }));
        } catch (err) {
            console.error('[SellerOrdersList]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to load seller orders' });
        }
    };

    updateSellerOrderStatus = async (req, res) => {
        try {
            const payload = await this.orderService.updateSellerOrderStatus({
                orderId: req.params.id,
                sellerId: req.sellerResourceOwnerId ?? req.user.id,
                businessId: req.storeHubContext?.businessId ?? null,
                status: req.body?.status,
                note: req.body?.note,
            });
            if (payload.status && payload.broadcast !== false) {
                this.io.to(`order:${req.params.id}`).emit('order:updated', { orderId: req.params.id, status: payload.status });
            }
            delete payload.broadcast;
            return res.json(payload);
        } catch (err) {
            if (err instanceof OrderServiceError) return res.status(err.status).json({ message: err.message });
            console.error('[SellerOrdersStatus]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to update order status' });
        }
    };

    startSellerOrderDelivery = async (req, res) => {
        try {
            const payload = await this.orderService.startSellerOrderDelivery({
                orderId: req.params.id,
                sellerId: req.sellerResourceOwnerId ?? req.user.id,
                businessId: req.currentBusiness?.business_id ?? null,
                actorUserId: req.user?.id,
                correlationId: req.id,
            });
            this.io.to(`order:${req.params.id}`).emit('order:updated', { orderId: req.params.id, status: payload.status });
            return res.json(payload);
        } catch (err) {
            if (err instanceof OrderServiceError) return res.status(err.status).json({ message: err.message, code: err.payload?.code });
            if (Number.isInteger(Number(err?.status)) && err.status >= 400 && err.status < 600) {
                return res.status(err.status).json({ code: err.code ?? 'SELLER_DELIVERY_START_FAILED', message: err.message });
            }
            console.error('[SellerOrderDeliveryStart]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to start order delivery' });
        }
    };
}

module.exports = { OrderController };
