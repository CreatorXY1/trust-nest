'use strict';

const { BuyerServiceError } = require('../services/BuyerService.cjs');

class BuyerController {
    constructor({ buyerService, formatError, mapDbError, io }) {
        this.buyerService = buyerService;
        this.formatError = formatError;
        this.mapDbError = mapDbError;
        this.io = io;
    }

    listCart = (req, res) => res.json(this.buyerService.listCart());

    listOrders = async (req, res) => {
        try {
            return res.json(await this.buyerService.listOrders(req.user.id));
        } catch {
            return res.status(500).json({ orders: [] });
        }
    };

    getOrderDetail = async (req, res) => {
        try {
            return res.json(await this.buyerService.getOrderDetail(req.params.id, req.user.id));
        } catch (err) {
            if (err instanceof BuyerServiceError && err.status === 404) return res.status(404).json({ message: err.message });
            return res.status(500).json({ message: 'Server error' });
        }
    };

    getOrderEscrow = async (req, res) => {
        try {
            return res.json(await this.buyerService.getOrderEscrow(req.params.id, req.user.id));
        } catch (err) {
            if (err instanceof BuyerServiceError && err.status === 404) return res.status(404).json({ message: err.message });
            console.error('[BuyerEscrow]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to load escrow details' });
        }
    };

    getTrackingMap = async (req, res) => {
        try {
            return res.json(await this.buyerService.getTrackingMap(req.params.id, req.user.id));
        } catch (err) {
            if (err instanceof BuyerServiceError && err.status === 404) return res.status(404).json({ message: err.message });
            console.error('[OrderTrackingMap]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to load delivery tracking map.' });
        }
    };

    createOrder = async (req, res) => {
        try {
            const { items, shippingAddress, paymentMethod, checkoutKey } = req.body;
            const payload = await this.buyerService.createOrder({
                userId: req.user.id,
                items,
                shippingAddress,
                paymentMethod,
                checkoutKey,
                ip: req.ip,
                userAgent: req.get('user-agent'),
            });
            this.io.to(`order:${payload.orderId}`).emit('order:updated', { orderId: payload.orderId, status: payload.status });
            return res.status(201).json(payload);
        } catch (err) {
            console.error('[CreateOrder]', err.message);
            const status = err instanceof BuyerServiceError && err.status === 409 ? 409 : 400;
            return res.status(status).json({ message: err.message ?? 'Failed to create order' });
        }
    };

    confirmReceipt = async (req, res) => {
        try {
            const payload = await this.buyerService.confirmReceipt({
                orderId: req.params.id,
                userId: req.user.id,
                ip: req.ip,
                userAgent: req.get('user-agent'),
            });
            this.io.to(`order:${req.params.id}`).emit('order:updated', { orderId: req.params.id, status: payload.status });
            return res.json(payload);
        } catch (err) {
            if (err instanceof BuyerServiceError) return res.status(err.status).json({ message: err.message });
            return res.status(500).json({ message: 'Server error' });
        }
    };

    listAddresses = async (req, res) => {
        try {
            return res.json(await this.buyerService.listAddresses(req.user.id));
        } catch {
            return res.status(500).json({ addresses: [] });
        }
    };

    createAddress = async (req, res) => {
        try {
            return res.status(201).json(await this.buyerService.createAddress(req.user.id, req.body));
        } catch {
            return res.status(500).json({ message: 'Failed to save address' });
        }
    };

    updateAddress = async (req, res) => {
        try {
            return res.json(await this.buyerService.updateAddress(req.user.id, req.params.id, req.body));
        } catch {
            return res.status(500).json({ message: 'Failed to update address' });
        }
    };

    deleteAddress = async (req, res) => {
        try {
            return res.json(await this.buyerService.deleteAddress(req.user.id, req.params.id));
        } catch {
            return res.status(500).json({ message: 'Failed to delete address' });
        }
    };

    setDefaultAddress = async (req, res) => {
        try {
            return res.json(await this.buyerService.setDefaultAddress(req.user.id, req.params.id));
        } catch {
            return res.status(500).json({ message: 'Failed to set default' });
        }
    };

    createPaymentIntent = async (req, res) => {
        try {
            return res.json(await this.buyerService.createPaymentIntent({
                orderId: req.body.orderId,
                userId: req.user.id,
            }));
        } catch (err) {
            if (err instanceof BuyerServiceError) return res.status(err.status).json({ message: err.message });
            console.error('[Stripe]', err.message);
            return res.status(500).json({ message: 'Payment setup failed' });
        }
    };

    createXenditPayment = async (req, res) => {
        try {
            return res.json(await this.buyerService.createXenditPayment({ orderId: req.body.orderId, userId: req.user.id }));
        } catch (err) {
            if (err instanceof BuyerServiceError) return res.status(err.status).json({ message: err.message });
            console.error('[Xendit]', this.formatError(err));
            return res.status(500).json({ message: 'Xendit payment setup failed' });
        }
    };

    handleXenditWebhook = async (req, res) => {
        try {
            return res.json(await this.buyerService.handleXenditWebhook({
                body: req.body,
                callbackToken: req.headers['x-callback-token'],
            }));
        } catch (err) {
            if (err instanceof BuyerServiceError) return res.status(err.status).json({ message: err.message });
            console.error('[XenditWebhook]', this.formatError(err));
            return res.status(500).json({ message: 'Webhook processing failed' });
        }
    };

    confirmPayment = async (req, res) => {
        try {
            return res.json(await this.buyerService.confirmPayment({
                paymentIntentId: req.body.paymentIntentId,
                orderId: req.body.orderId,
                userId: req.user.id,
                ip: req.ip,
                userAgent: req.get('user-agent'),
            }));
        } catch (err) {
            if (err instanceof BuyerServiceError) return res.status(err.status).json({ message: err.message });
            console.error('[PaymentsConfirm]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to confirm payment' });
        }
    };

    cancelPayment = async (req, res) => {
        try {
            return res.json(await this.buyerService.cancelPayment({
                orderId: req.body.orderId,
                userId: req.user.id,
            }));
        } catch (err) {
            if (err instanceof BuyerServiceError) return res.status(err.status).json({ message: err.message });
            console.error('[PaymentsCancel]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to cancel payment' });
        }
    };

    handleStripeWebhook = async (req, res) => {
        try {
            return res.json(await this.buyerService.handleStripeWebhook({
                body: req.body,
                signature: req.headers['stripe-signature'],
                webhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
            }));
        } catch (err) {
            return res.status(400).json({ message: err.message });
        }
    };

    uploadEvidence = async (req, res) => {
        try {
            return res.json(await this.buyerService.uploadEvidence({
                orderId: req.params.id,
                userId: req.user.id,
                file: req.file,
            }));
        } catch (err) {
            if (err instanceof BuyerServiceError) return res.status(err.status).json({ message: err.message });
            console.error('[Upload]', err.message);
            return res.status(500).json({ message: 'Upload failed' });
        }
    };

    listEvidence = async (req, res) => {
        try {
            return res.json(await this.buyerService.listEvidence(req.params.orderId, req.user.id));
        } catch (err) {
            if (err instanceof BuyerServiceError) return res.status(err.status).json({ message: err.message });
            return res.status(500).json({ message: 'Failed to fetch evidence' });
        }
    };

    getEvidenceFile = async (req, res) => {
        try {
            const file = await this.buyerService.getEvidenceFile({
                orderId: req.params.orderId,
                evidenceId: req.params.evidenceId,
                userId: req.user.id,
            });
            res.set('Cache-Control', 'private, no-store');
            res.type(file.contentType);
            return res.send(file.body);
        } catch (err) {
            if (err instanceof BuyerServiceError) return res.status(err.status).json({ message: err.message });
            return res.status(404).json({ message: 'Evidence not found' });
        }
    };

    getQr = async (req, res) => {
        try {
            return res.json(await this.buyerService.getQr(req.params.id, req.user.id));
        } catch (err) {
            if (err instanceof BuyerServiceError && err.status === 404) return res.status(404).json({ message: err.message });
            return res.status(500).json({ message: 'QR generation failed' });
        }
    };

    verifyQr = async (req, res) => {
        try {
            const payload = await this.buyerService.verifyQr({
                qrPayload: req.body.qrPayload,
                userId: req.user.id,
                ip: req.ip,
                userAgent: req.get('user-agent'),
            });
            this.io.to(`order:${payload.orderId}`).emit('order:updated', { orderId: payload.orderId, status: 'HANDOVER_VERIFIED' });
            return res.json(payload);
        } catch (err) {
            if (err instanceof BuyerServiceError) return res.status(err.status).json({ message: err.message });
            console.error('[VerifyQR]', this.formatError(err));
            return res.status(500).json({ message: 'QR verification failed' });
        }
    };

    createFeedback = async (req, res) => {
        try {
            return res.status(201).json(await this.buyerService.createFeedback({ user: req.user, body: req.body }));
        } catch (err) {
            if (err instanceof BuyerServiceError) return res.status(err.status).json({ message: err.message });
            const mapped = this.mapDbError(err, 'Failed to submit feedback');
            return res.status(mapped.status).json({ message: mapped.message });
        }
    };

    listMyFeedback = async (req, res) => {
        try {
            return res.json(await this.buyerService.listMyFeedback(req.user.id));
        } catch (err) {
            const mapped = this.mapDbError(err, 'Failed to load feedback');
            return res.status(mapped.status).json({ message: mapped.message });
        }
    };

    createReview = async (req, res) => {
        try {
            const { rating, body, productId } = req.body;
            return res.status(201).json(await this.buyerService.createReview({
                orderId: req.params.orderId,
                userId: req.user.id,
                rating,
                body,
                productId,
            }));
        } catch (err) {
            if (err instanceof BuyerServiceError) return res.status(err.status).json({ message: err.message });
            console.error('[ReviewSubmit]', err);
            return res.status(500).json({ message: 'Failed to submit review' });
        }
    };
}

module.exports = { BuyerController };
