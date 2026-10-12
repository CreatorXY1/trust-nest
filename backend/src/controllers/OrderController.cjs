'use strict';

const { OrderServiceError } = require('../services/OrderService.cjs');

class OrderController {
    constructor({ orderService, formatError, io }) {
        this.orderService = orderService;
        this.formatError = formatError;
        this.io = io;
    }

    listAdminOrders = async (req, res) => {
        try {
            return res.json(await this.orderService.listAdminOrders(req.query));
        } catch (err) {
            console.error('[AdminOrdersList]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to load admin orders' });
        }
    };

    updateAdminOrderStatus = async (req, res) => {
        try {
            const payload = await this.orderService.updateAdminOrderStatus({
                orderId: req.params.id,
                status: req.body?.status,
                note: req.body?.note,
                user: req.user,
                ip: req.ip,
                userAgent: req.get('user-agent'),
                requestId: req.id,
            });
            this.io.to(`order:${req.params.id}`).emit('order:updated', { orderId: req.params.id, status: payload.status });
            return res.json(payload);
        } catch (err) {
            if (err instanceof OrderServiceError) {
                return res.status(err.status).json({ message: err.message, ...(err.payload || {}) });
            }
            console.error('[AdminOrdersStatus]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to update order status' });
        }
    };

    getLogisticsSummary = async (req, res) => {
        try {
            return res.json(await this.orderService.getLogisticsSummary());
        } catch (err) {
            console.error('[AdminLogisticsSummary]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to load logistics summary' });
        }
    };

    updateOrderLogistics = async (req, res) => {
        try {
            const payload = await this.orderService.updateOrderLogistics({
                orderId: req.params.id,
                action: req.body?.action,
                courierPartner: req.body?.courierPartner,
                trackingId: req.body?.trackingId,
                actorUserId: req.user?.id,
                correlationId: req.id,
            });
            this.io.to(`order:${req.params.id}`).emit('order:updated', { orderId: req.params.id, status: payload.status });
            return res.json(payload);
        } catch (err) {
            if (err instanceof OrderServiceError) return res.status(err.status).json({ message: err.message });
            if (Number.isInteger(Number(err?.status)) && err.status >= 400 && err.status < 600) {
                return res.status(err.status).json({ code: err.code ?? 'ORDER_LOGISTICS_FAILED', message: err.message });
            }
            console.error('[AdminOrderLogistics]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to update logistics metadata' });
        }
    };

    listSellerOrders = async (req, res) => {
        try {
            return res.json(await this.orderService.listSellerOrders({
                sellerId: req.storeHubContext ? req.user.id : (req.sellerResourceOwnerId ?? req.user.id),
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
                sellerId: req.storeHubContext ? req.user.id : (req.sellerResourceOwnerId ?? req.user.id),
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
}

module.exports = { OrderController };
