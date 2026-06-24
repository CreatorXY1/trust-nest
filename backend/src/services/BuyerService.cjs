'use strict';

class BuyerServiceError extends Error {
    constructor(message, status = 500) {
        super(message);
        this.status = status;
    }
}

class BuyerService {
    constructor({
        buyerRepository,
        uuid,
        stripe,
        redis,
        normalizeMoney,
        normalizeOrderPaymentMethod,
        buildSyntheticTrackingPoint,
        appendOrderTrackingEvent,
        recordPaymentHeld,
        releaseOrderEscrow,
        uploadFile,
        sanitizeText,
        resolveSenderRole,
        updateTrustScoreOnEvent,
    }) {
        this.buyerRepository = buyerRepository;
        this.uuid = uuid;
        this.stripe = stripe;
        this.redis = redis;
        this.normalizeMoney = normalizeMoney;
        this.normalizeOrderPaymentMethod = normalizeOrderPaymentMethod;
        this.buildSyntheticTrackingPoint = buildSyntheticTrackingPoint;
        this.appendOrderTrackingEvent = appendOrderTrackingEvent;
        this.recordPaymentHeld = recordPaymentHeld;
        this.releaseOrderEscrow = releaseOrderEscrow;
        this.uploadFile = uploadFile;
        this.sanitizeText = sanitizeText;
        this.resolveSenderRole = resolveSenderRole;
        this.updateTrustScoreOnEvent = updateTrustScoreOnEvent;
    }

    listCart() {
        return { items: [] };
    }

    async listOrders(userId) {
        return { orders: await this.buyerRepository.listOrders(userId) };
    }

    async getOrderDetail(orderId, userId) {
        const result = await this.buyerRepository.getOrderDetail(orderId, userId);
        if (!result.order) throw new BuyerServiceError('Order not found', 404);
        const order = result.order;
        order.items = result.items;
        order.tracking = result.tracking;
        return { order };
    }

    async getOrderEscrow(orderId, userId) {
        const order = await this.buyerRepository.findBuyerOrder(orderId, userId);
        if (!order) throw new BuyerServiceError('Order not found', 404);

        const [payments, releases] = await Promise.all([
            this.buyerRepository.listEscrowPayments(orderId),
            this.buyerRepository.listSettlementReleases(orderId),
        ]);

        return {
            escrow: {
                orderId,
                protected: true,
                payments: payments.map((row) => ({
                    id: row.id,
                    sellerId: row.seller_id,
                    amount: this.normalizeMoney(row.amount),
                    refundedAmount: this.normalizeMoney(row.refunded_amount),
                    financialState: row.financial_state,
                    availableBalance: this.normalizeMoney(row.available_balance),
                    heldBalance: this.normalizeMoney(row.held_balance),
                    releasedBalance: this.normalizeMoney(row.released_balance),
                    refundedBalance: this.normalizeMoney(row.refunded_balance),
                    createdAt: row.created_at,
                    updatedAt: row.updated_at,
                })),
                settlements: releases.map((row) => ({
                    id: row.id,
                    sellerId: row.seller_id,
                    amount: this.normalizeMoney(row.amount),
                    releaseMethod: row.release_method,
                    status: row.status,
                    releasedAt: row.released_at,
                    createdAt: row.created_at,
                })),
            },
        };
    }

    async getTrackingMap(orderId, userId) {
        const order = await this.buyerRepository.getOrderForTrackingMap(orderId, userId);
        if (!order) throw new BuyerServiceError('Order not found', 404);

        const [locations, fallbackTracking] = await Promise.all([
            this.buyerRepository.listTrackingLocations(orderId),
            this.buyerRepository.listTrackingEvents(orderId),
        ]);

        let points = locations.map((row) => ({
            id: row.id,
            status: row.status,
            label: row.label || row.status,
            latitude: Number(row.latitude),
            longitude: Number(row.longitude),
            createdAt: row.created_at,
        }));

        if (!points.length) {
            points = fallbackTracking.map((row) => {
                const synthetic = this.buildSyntheticTrackingPoint(orderId, row.status, row.note);
                return {
                    id: row.id,
                    status: row.status,
                    label: synthetic.label,
                    latitude: synthetic.latitude,
                    longitude: synthetic.longitude,
                    createdAt: row.created_at,
                };
            });
        }

        const latestPoint = points[points.length - 1] ?? null;
        return {
            trackingMap: {
                orderId: order.id,
                currentStatus: order.status,
                latestPoint,
                points,
                count: points.length,
            },
        };
    }

    async createOrder({ userId, items, shippingAddress, paymentMethod, ip, userAgent }) {
        if (!items?.length) throw new BuyerServiceError('Order must have at least one item', 400);
        const normalizedPaymentMethod = this.normalizeOrderPaymentMethod(paymentMethod);
        if (!normalizedPaymentMethod) {
            throw new BuyerServiceError('Payment method must be Card Payment, Bank Account, E-wallet, or Cash on Delivery (COD).', 400);
        }

        return this.buyerRepository.withTransaction(async (client) => {
            const productIds = items.map((i) => i.productId);
            const products = await this.buyerRepository.findActiveProductsForOrder(client, productIds);
            const productsMap = Object.fromEntries(products.map((p) => [p.id, p]));

            let subtotal = 0, escrowFee = 0;
            for (const item of items) {
                const p = productsMap[item.productId];
                if (!p) throw new BuyerServiceError(`Product ${item.productId} not found`, 400);
                if (p.stock < item.quantity) throw new BuyerServiceError(`Insufficient stock for ${p.name}`, 400);
                const itemUnitPrice = parseFloat(p.seller_price ?? p.price);
                subtotal += itemUnitPrice * item.quantity;
                const itemPrice = itemUnitPrice * item.quantity;
                const feePercent = parseFloat(p.escrow_fee ?? 2.5);
                escrowFee += itemPrice * (feePercent / 100);
            }

            const shipping = 0;
            const total = subtotal + shipping + escrowFee;
            const orderId = `ORD-${Date.now().toString(36).toUpperCase()}`;

            await this.buyerRepository.createOrder(client, {
                orderId,
                buyerId: userId,
                subtotal,
                shipping,
                escrowFee,
                total,
                shippingAddress,
                paymentMethod: normalizedPaymentMethod,
            });

            for (const item of items) {
                const p = productsMap[item.productId];
                await this.buyerRepository.createOrderItem(client, {
                    id: this.uuid(),
                    orderId,
                    productId: item.productId,
                    sellerId: p.seller_id,
                    quantity: item.quantity,
                    price: p.seller_price ?? p.price,
                });
                await this.buyerRepository.decrementProductStock(client, item.productId, item.quantity);
            }

            await this.appendOrderTrackingEvent(client, {
                orderId,
                status: 'PAYMENT_HELD',
                note: 'Payment secured in escrow',
            });

            await this.recordPaymentHeld(client, { id: orderId, buyer_id: userId }, {
                performedBy: userId,
                ip,
                userAgent,
            });

            return { orderId, total, status: 'PAYMENT_HELD' };
        });
    }

    async confirmReceipt({ orderId, userId, ip, userAgent }) {
        return this.buyerRepository.withTransaction(async (client) => {
            const order = await this.buyerRepository.findBuyerOrderOnClient(client, orderId, userId);
            if (!order) throw new BuyerServiceError('Order not found', 404);
            if (!['DELIVERED', 'HANDOVER_VERIFIED'].includes(order.status)) {
                throw new BuyerServiceError('Order is not in a deliverable state', 400);
            }

            await this.releaseOrderEscrow(client, order, 'MANUAL', {
                performedBy: userId,
                ip,
                userAgent,
            });
            await this.buyerRepository.updateOrderStatus(client, orderId, 'COMPLETED');
            await this.appendOrderTrackingEvent(client, {
                orderId,
                status: 'COMPLETED',
                note: 'Buyer confirmed receipt. Funds released to seller.',
            });
            return { success: true, status: 'COMPLETED' };
        });
    }

    async listAddresses(userId) {
        return { addresses: await this.buyerRepository.listAddresses(userId) };
    }

    async createAddress(userId, body) {
        if (body.isDefault) await this.buyerRepository.clearDefaultAddresses(userId);
        const address = await this.buyerRepository.createAddress({
            id: this.uuid(),
            userId,
            fullName: body.fullName,
            phone: body.phone,
            line1: body.line1,
            line2: body.line2,
            city: body.city,
            province: body.province,
            zip: body.zip,
            country: body.country,
            isDefault: body.isDefault,
        });
        return { address };
    }

    async updateAddress(userId, addressId, body) {
        const address = await this.buyerRepository.updateAddress({
            id: addressId,
            userId,
            fullName: body.fullName,
            phone: body.phone,
            line1: body.line1,
            line2: body.line2,
            city: body.city,
            province: body.province,
            zip: body.zip,
            country: body.country,
        });
        return { address };
    }

    async deleteAddress(userId, addressId) {
        await this.buyerRepository.deleteAddress(addressId, userId);
        return { success: true };
    }

    async setDefaultAddress(userId, addressId) {
        await this.buyerRepository.setDefaultAddress(addressId, userId);
        return { success: true };
    }

    async createPaymentIntent({ orderId, userId }) {
        const order = await this.buyerRepository.findBuyerOrder(orderId, userId);
        if (!order) throw new BuyerServiceError('Order not found', 404);

        if (this.stripe) {
            const intent = await this.stripe.paymentIntents.create({
                amount: Math.round(parseFloat(order.total) * 100),
                currency: 'usd',
                metadata: { orderId, buyerId: userId },
                automatic_payment_methods: { enabled: true },
            });
            await this.buyerRepository.updateOrderPaymentIntent(orderId, intent.id);
            return { clientSecret: intent.client_secret, amount: parseFloat(order.total) };
        }

        return { clientSecret: `pi_mock_${this.uuid()}_secret_${this.uuid()}`, amount: parseFloat(order.total), mock: true };
    }

    async confirmPayment({ paymentIntentId, orderId, userId, ip, userAgent }) {
        return this.buyerRepository.withTransaction(async (client) => {
            const order = await this.buyerRepository.findBuyerOrderOnClient(client, orderId, userId);
            if (!order) throw new BuyerServiceError('Order not found', 404);
            await this.buyerRepository.markPaymentHeld(client, { orderId, buyerId: userId, paymentIntentId });
            await this.recordPaymentHeld(client, order, {
                performedBy: userId,
                ip,
                userAgent,
            });
            await this.appendOrderTrackingEvent(client, {
                orderId,
                status: 'PAYMENT_HELD',
                note: 'Payment secured in escrow',
            });
            return { success: true, status: 'PAYMENT_HELD' };
        });
    }

    async handleStripeWebhook({ body, signature, webhookSecret }) {
        if (!this.stripe || !webhookSecret) return { received: true };
        const event = this.stripe.webhooks.constructEvent(body, signature, webhookSecret);
        if (event.type === 'payment_intent.succeeded') {
            const { orderId } = event.data.object.metadata ?? {};
            if (orderId) {
                await this.buyerRepository.withTransaction(async (client) => {
                    const order = await this.buyerRepository.findOrderByIdOnClient(client, orderId);
                    if (order) {
                        await this.buyerRepository.markPendingOrderPaymentHeld(client, orderId);
                        await this.recordPaymentHeld(client, order, {
                            performedBy: null,
                            ip: null,
                            userAgent: 'stripe-webhook',
                        });
                    }
                });
            }
        }
        return { received: true };
    }

    async uploadEvidence({ orderId, userId, file }) {
        if (!file) throw new BuyerServiceError('No file uploaded', 400);
        const order = await this.buyerRepository.findBuyerOrder(orderId, userId);
        if (!order) throw new BuyerServiceError('Order not found', 404);

        const key = `evidence/${orderId}/${this.uuid()}`;
        const url = await this.uploadFile(file.buffer, file.mimetype, key);
        const isVideo = file.mimetype.startsWith('video/');
        await this.buyerRepository.insertEvidenceFile({
            id: this.uuid(),
            orderId,
            uploaderId: userId,
            fileUrl: url,
            fileType: isVideo ? 'video' : 'image',
            s3Key: key,
        });
        return { success: true, url, type: isVideo ? 'video' : 'image' };
    }

    async listEvidence(orderId) {
        return { files: await this.buyerRepository.listEvidenceFiles(orderId) };
    }

    async getQr(orderId, userId) {
        const order = await this.buyerRepository.findBuyerOrder(orderId, userId);
        if (!order) throw new BuyerServiceError('Order not found', 404);

        const cacheKey = `qr:${orderId}`;
        const cached = await this.redis.get(cacheKey);
        if (cached) return { qrData: cached, orderId };
        const payload = JSON.stringify({ orderId, buyerId: userId, ts: Date.now() });
        const qrData = Buffer.from(payload).toString('base64');
        await this.redis.setex(cacheKey, 3600, qrData);
        return { qrData, orderId };
    }

    async verifyQr({ qrPayload, userId, ip, userAgent }) {
        let decoded;
        try {
            decoded = JSON.parse(Buffer.from(qrPayload, 'base64').toString());
        } catch {
            throw new BuyerServiceError('Invalid QR payload', 400);
        }
        const { orderId } = decoded ?? {};
        if (!orderId) throw new BuyerServiceError('Invalid QR payload', 400);

        return this.buyerRepository.withTransaction(async (client) => {
            const order = await this.buyerRepository.findOrderForUpdate(client, orderId);
            if (!order) throw new BuyerServiceError('Order not found', 404);
            if (!['DELIVERED', 'OUT_FOR_DELIVERY', 'SHIPPED'].includes(order.status)) {
                throw new BuyerServiceError(`Cannot verify order in status: ${order.status}`, 400);
            }

            await this.buyerRepository.updateOrderStatus(client, orderId, 'HANDOVER_VERIFIED');
            const updatedOrder = { ...order, status: 'HANDOVER_VERIFIED' };

            await this.releaseOrderEscrow(client, updatedOrder, 'MANUAL', {
                performedBy: userId,
                ip,
                userAgent,
            });

            await this.appendOrderTrackingEvent(client, {
                orderId,
                status: 'HANDOVER_VERIFIED',
                note: 'Verified via QR scan',
            });

            await this.redis.del(`qr:${orderId}`);
            return { success: true, status: 'HANDOVER_VERIFIED', orderId };
        });
    }

    async createFeedback({ user, body }) {
        const title = this.sanitizeText(body?.title, 150);
        const category = this.sanitizeText(body?.category, 80);
        const message = this.sanitizeText(body?.message, 3000);

        if (!title) throw new BuyerServiceError('Feedback title is required.', 400);
        if (!message) throw new BuyerServiceError('Feedback details are required.', 400);

        const entry = await this.buyerRepository.createFeedback({
            id: this.uuid(),
            userId: user.id,
            role: this.resolveSenderRole(user),
            title,
            category,
            message,
        });

        return {
            feedback: {
                id: entry.id,
                role: entry.role,
                title: entry.title,
                category: entry.category,
                message: entry.message,
                status: entry.status,
                createdAt: entry.created_at,
                updatedAt: entry.updated_at,
            },
        };
    }

    async listMyFeedback(userId) {
        const rows = await this.buyerRepository.listFeedback(userId);
        return {
            feedback: rows.map((row) => ({
                id: row.id,
                role: row.role,
                title: row.title,
                category: row.category,
                message: row.message,
                status: row.status,
                createdAt: row.created_at,
                updatedAt: row.updated_at,
            })),
        };
    }

    async createReview({ orderId, userId, rating, body, productId }) {
        if (!rating || rating < 1 || rating > 5) throw new BuyerServiceError('Rating must be 1â€“5', 400);

        await this.buyerRepository.createReview({
            id: this.uuid(),
            productId,
            orderId,
            buyerId: userId,
            rating,
            body,
        });
        await this.buyerRepository.refreshProductRating(productId);

        const sellerId = await this.buyerRepository.findProductSeller(productId);
        if (sellerId) {
            await this.buyerRepository.refreshSellerRating(sellerId);
            await this.updateTrustScoreOnEvent(sellerId, 'REVIEW_RECEIVED');
        }

        return { success: true };
    }
}

module.exports = { BuyerService, BuyerServiceError };
