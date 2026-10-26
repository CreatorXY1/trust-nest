'use strict';

const { toMoneyMinorUnits } = require('../utils/escrowHelpers.cjs');
const { createQrToken, verifyQrToken, hashQrToken } = require('../utils/qrToken.cjs');

const REUSABLE_PAYMENT_INTENT_STATUSES = new Set([
    'requires_payment_method',
    'requires_confirmation',
    'requires_action',
    'processing',
    'succeeded',
]);

class BuyerServiceError extends Error {
    constructor(message, status = 500) {
        super(message);
        this.status = status;
    }
}

function createXenditReturnUrl(envName, orderId, fallbackEnvName = null) {
    const configuredUrl = process.env[envName] ?? (fallbackEnvName ? process.env[fallbackEnvName] : null);
    if (!configuredUrl) {
        throw new BuyerServiceError(`Xendit return URL is not configured: ${envName}.`, 503);
    }

    let url;
    try {
        url = new URL(configuredUrl);
    } catch {
        throw new BuyerServiceError(`Xendit return URL is invalid: ${envName}.`, 503);
    }

    if (!['https:', 'http:'].includes(url.protocol)
        || url.username
        || url.password
        || (process.env.NODE_ENV === 'production' && url.protocol !== 'https:')) {
        throw new BuyerServiceError(`Xendit return URL is invalid: ${envName}.`, 503);
    }

    url.searchParams.set('orderId', orderId);
    return url.toString();
}

function getXenditErrorDetails(payload) {
    const rawMessage = typeof payload?.message === 'string' ? payload.message : '';
    const message = rawMessage
        .replace(/[\n\t]+/g, ' ')
        .replace(/\bBearer\s+\S+/gi, 'Bearer [redacted]')
        .replace(/\b(sk|rk)_[A-Za-z0-9_-]+\b/g, '[redacted]')
        .slice(0, 300);
    const rawCode = payload?.error_code ?? payload?.code ?? null;

    return {
        errorCode: typeof rawCode === 'string' || typeof rawCode === 'number' ? String(rawCode).slice(0, 100) : null,
        message: message || null,
    };
}

function getXenditHostedCheckoutUrl(value) {
    let url;
    try { url = new URL(value); } catch { return null; }
    const allowedHosts = new Set([
        'checkout.xendit.co',
        'checkout-staging.xendit.co',
        'xen.to',
        'dev.xen.to',
    ]);
    return url.protocol === 'https:' && allowedHosts.has(url.hostname.toLowerCase())
        && !url.username && !url.password ? url : null;
}

class BuyerService {
    constructor({
        buyerRepository,
        uuid,
        stripe,
        xendit,
        redis,
        qrSigningSecret,
        qrTtlSeconds = 3600,
        normalizeMoney,
        normalizeOrderPaymentMethod,
        buildSyntheticTrackingPoint,
        appendOrderTrackingEvent,
        recordPaymentHeld,
        uploadFile,
        uploadSensitiveFile = uploadFile,
        downloadSensitiveFile = async () => {
            const error = new Error('Private evidence storage is unavailable; uploads are disabled.');
            error.status = 503;
            throw error;
        },
        sanitizeText,
        resolveSenderRole,
        updateTrustScoreOnEvent,
        createNotification,
    }) {
        this.buyerRepository = buyerRepository;
        this.uuid = uuid;
        this.stripe = stripe;
        this.xendit = xendit;
        this.redis = redis;
        this.qrSigningSecret = qrSigningSecret;
        this.qrTtlSeconds = qrTtlSeconds;
        this.normalizeMoney = normalizeMoney;
        this.normalizeOrderPaymentMethod = normalizeOrderPaymentMethod;
        this.buildSyntheticTrackingPoint = buildSyntheticTrackingPoint;
        this.appendOrderTrackingEvent = appendOrderTrackingEvent;
        this.recordPaymentHeld = recordPaymentHeld;
        this.uploadSensitiveFile = uploadSensitiveFile;
        this.downloadSensitiveFile = downloadSensitiveFile;
        this.sanitizeText = sanitizeText;
        this.resolveSenderRole = resolveSenderRole;
        this.updateTrustScoreOnEvent = updateTrustScoreOnEvent;
        this.createNotification = createNotification;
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
                protected: order.payment_method !== 'COD',
                paymentMethod: order.payment_method,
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

    async createOrder({ userId, items, shippingAddress, paymentMethod, checkoutKey, ip, userAgent }) {
        if (!items?.length) throw new BuyerServiceError('Order must have at least one item', 400);
        if (!checkoutKey || typeof checkoutKey !== 'string' || checkoutKey.length < 16 || checkoutKey.length > 200) {
            throw new BuyerServiceError('A valid checkout idempotency key is required', 400);
        }
        const normalizedPaymentMethod = this.normalizeOrderPaymentMethod(paymentMethod);
        if (!normalizedPaymentMethod) {
            throw new BuyerServiceError('Payment method must be Card, GCash, Maya, or Cash on Delivery (COD).', 400);
        }
        if (!['CARD', 'GCASH', 'MAYA', 'COD'].includes(normalizedPaymentMethod)) {
            throw new BuyerServiceError('Only card payment, GCash, Maya, or cash on delivery is available at checkout.', 400);
        }

        const seenProductIds = new Set();
        for (const item of items) {
            if (!item?.productId || seenProductIds.has(item.productId)) {
                throw new BuyerServiceError('Cart contains an invalid or duplicate product', 400);
            }
            const quantity = Number(item.quantity);
            if (!Number.isInteger(quantity) || quantity < 1) {
                throw new BuyerServiceError('Cart quantity must be a positive whole number', 400);
            }
            seenProductIds.add(item.productId);
        }

        const orderResult = await this.buyerRepository.withTransaction(async (client) => {
            const existingOrder = await this.buyerRepository.findOrderByCheckoutKey(client, userId, checkoutKey);
            if (existingOrder) {
                return {
                    orderId: existingOrder.id,
                    total: parseFloat(existingOrder.total),
                    status: existingOrder.status,
                    existing: true,
                };
            }

            const productIds = items.map((i) => i.productId);
            const products = await this.buyerRepository.findActiveProductsForOrder(client, productIds);
            const productsMap = Object.fromEntries(products.map((p) => [p.id, p]));

            const productBusinessIds = new Map();
            const legacySellerIds = new Set();
            const storeHubBusinessIds = new Set();
            const storeHubSaleIdentities = [];
            for (const product of products) {
                const origin = String(product.product_origin ?? '').toUpperCase();
                if (origin === 'STORE_HUB_BUSINESS') {
                    if (!product.business_id) {
                        throw new BuyerServiceError('Store Hub product business identity is unresolved; order cannot be placed.', 409);
                    }
                    storeHubBusinessIds.add(product.business_id);
                    storeHubSaleIdentities.push({businessId:product.business_id,sellerId:product.seller_id,catalogProductId:product.catalog_product_id});
                } else if (origin === 'LEGACY_SELLER') {
                    if (product.business_id) {
                        throw new BuyerServiceError('Legacy product business identity is inconsistent; order cannot be placed.', 409);
                    }
                    legacySellerIds.add(product.seller_id);
                } else {
                    throw new BuyerServiceError('Product business identity is unresolved; order cannot be placed.', 409);
                }
            }

            const sellerIds = [...legacySellerIds].sort();
            const lockedSellers = await this.buyerRepository.lockSellerAccountsForBusinessIdentity(client, sellerIds);
            const sellerMap = new Map(lockedSellers.map((seller) => [seller.id, seller]));
            if (sellerMap.size !== sellerIds.length) {
                throw new BuyerServiceError('Seller business identity is unresolved; order cannot be placed.', 409);
            }

            for (const sellerId of sellerIds) {
                const seller = sellerMap.get(sellerId);
                if (
                    seller.role !== 'seller'
                    || seller.seller_can_sell !== true
                    || seller.deleted_at !== null
                    || String(seller.verification_status ?? '').toUpperCase() !== 'VERIFIED'
                ) {
                    throw new BuyerServiceError('Seller is not currently eligible for a new order.', 409);
                }
            }

            const lockedBusinesses = await this.buyerRepository.lockBusinessesForOrderIdentity(client, {
                sellerIds,
                businessIds: [...storeHubBusinessIds].sort(),
            });
            const businessesById = new Map(lockedBusinesses.map((business) => [business.id, business]));
            for (const sellerId of sellerIds) {
                const candidates = lockedBusinesses.filter((business) => business.seller_account_id === sellerId);
                if (candidates.length !== 1) {
                    throw new BuyerServiceError('Seller business identity is unresolved; order cannot be placed.', 409);
                }
                const business = candidates[0];
                if (
                    business.seller_account_id !== sellerId
                    || business.status !== 'ACTIVE'
                    || business.verification_status !== 'VERIFIED'
                ) {
                    throw new BuyerServiceError('Seller business is not currently eligible for a new order.', 409);
                }
                for (const product of products) {
                    if (product.product_origin === 'LEGACY_SELLER' && product.seller_id === sellerId) {
                        productBusinessIds.set(product.id, business.id);
                    }
                }
            }

            for (const businessId of storeHubBusinessIds) {
                const business = businessesById.get(businessId);
                if (!business || business.status !== 'ACTIVE' || business.verification_status !== 'VERIFIED') {
                    throw new BuyerServiceError('Store Hub business is not currently eligible for a new order.', 409);
                }
            }

            const storeHubAuthority=await this.buyerRepository.lockStoreHubOrderAuthorities(client,storeHubSaleIdentities);
            const activeSellerKeys=new Set(storeHubAuthority.memberships.filter((row)=>row.business_role==='SELLER').map((row)=>`${row.business_id}:${row.user_id}`));
            const activeCatalog=new Map(storeHubAuthority.catalog.filter((row)=>row.status==='ACTIVE').map((row)=>[`${row.business_id}:${row.id}`,row]));
            for(const product of products.filter((row)=>row.product_origin==='STORE_HUB_BUSINESS')){
                if(!activeSellerKeys.has(`${product.business_id}:${product.seller_id}`)){
                    throw new BuyerServiceError('The Seller associated with this Store Hub listing is no longer active in the Business.',409);
                }
                if(!activeCatalog.has(`${product.business_id}:${product.catalog_product_id}`)){
                    throw new BuyerServiceError('Store Hub listing is not authorized by an active Business catalog product.',409);
                }
                productBusinessIds.set(product.id,product.business_id);
            }

            // C-17: Single-business checkout constraint (Option A)
            // Each order is strictly scoped to one business tenant to prevent
            // cross-tenant dispute attribution and escrow freeze leakage.
            const distinctBusinesses = new Set(productBusinessIds.values());
            if (distinctBusinesses.size > 1) {
                throw new BuyerServiceError('An order can only contain products from a single business. Please check out items from different businesses separately.', 400);
            }

            let subtotal = 0, escrowFee = 0;
            for (const item of items) {
                const p = productsMap[item.productId];
                if (!p) throw new BuyerServiceError(`Product ${item.productId} not found`, 400);
                if (p.stock < item.quantity) throw new BuyerServiceError(`Insufficient stock for ${p.name}`, 400);
                const itemUnitPrice = parseFloat(p.effective_seller_price ?? p.seller_price ?? p.price);
                subtotal += itemUnitPrice * item.quantity;
                const itemPrice = itemUnitPrice * item.quantity;
                if (normalizedPaymentMethod !== 'COD') {
                    const feePercent = parseFloat(p.escrow_fee ?? 2.5);
                    escrowFee += itemPrice * (feePercent / 100);
                }
            }

            const shipping = 0;
            const total = subtotal + shipping + escrowFee;
            const orderId = `ORD-${Date.now().toString(36).toUpperCase()}-${this.uuid()}`;
            const initialStatus = normalizedPaymentMethod === 'COD' ? 'CONFIRMED' : 'PENDING';

            await this.buyerRepository.createOrder(client, {
                orderId,
                buyerId: userId,
                checkoutKey,
                subtotal,
                shipping,
                escrowFee,
                total,
                shippingAddress,
                paymentMethod: normalizedPaymentMethod,
                status: initialStatus,
            });

            const stockAlerts = [];
            for (const item of items) {
                const p = productsMap[item.productId];
                await this.buyerRepository.createOrderItem(client, {
                    id: this.uuid(),
                    orderId,
                    productId: item.productId,
                    sellerId: p.seller_id,
                    businessId: productBusinessIds.get(p.id),
                    quantity: item.quantity,
                    price: p.effective_seller_price ?? p.seller_price ?? p.price,
                });
                const updated = await this.buyerRepository.decrementProductStock(client, item.productId, item.quantity);
                if (updated && Number(updated.stock) <= 5) {
                    stockAlerts.push({
                        productId: item.productId,
                        productName: updated.name ?? p.name,
                        remainingStock: Number(updated.stock),
                        sellerId: p.seller_id,
                    });
                }
            }

            await this.appendOrderTrackingEvent(client, {
                orderId,
                status: initialStatus,
                note: normalizedPaymentMethod === 'COD'
                    ? 'Cash on delivery order placed; payment is due on delivery'
                    : 'Order created; awaiting payment confirmation',
            });

            const productSellerIds = items.map((item) => productsMap[item.productId]?.seller_id).filter(Boolean);
            const storeHubSellerUserIds = (storeHubAuthority?.memberships ?? [])
                .filter((membership) => membership.business_role === 'SELLER')
                .map((membership) => membership.user_id);
            const storeHubManagerUserIds = (storeHubAuthority?.memberships ?? [])
                .filter((membership) => membership.business_role === 'MANAGER')
                .map((membership) => membership.user_id);
            const sellerUserIds = [...new Set([
                ...productSellerIds,
                ...legacySellerIds,
                ...storeHubSellerUserIds,
            ].filter(Boolean))];
            const managerUserIds = [...new Set(storeHubManagerUserIds.filter(Boolean))];
            const notificationItems = items.map((item) => {
                const product = productsMap[item.productId];
                return {
                    name: String(product.name ?? 'Product').replace(/\s+/g, ' ').trim().slice(0, 100),
                    quantity: item.quantity,
                };
            });

            return {
                order: { orderId, total, status: initialStatus },
                sellerUserIds,
                managerUserIds,
                stockAlerts,
                notificationDetails: {
                    items: notificationItems,
                    subtotal: Number(subtotal).toFixed(2),
                    paymentMethod: normalizedPaymentMethod,
                    status: initialStatus,
                },
            };
        });

        if (this.createNotification) {
            const details = orderResult.notificationDetails;
            const visibleItems = details?.items?.slice(0, 4).map(({ name, quantity }) => `${quantity} × ${name}`) ?? [];
            const remainingCount = (details?.items?.length ?? 0) - visibleItems.length;
            const itemSummary = `${visibleItems.join(', ')}${remainingCount > 0 ? `, and ${remainingCount} more` : ''}`;
            const message = `Order ${orderResult.order.orderId}: ${itemSummary}. Items subtotal PHP ${details?.subtotal}. Payment: ${details?.paymentMethod}; status: ${details?.status}.`;

            if (orderResult.sellerUserIds?.length) {
                await Promise.all(orderResult.sellerUserIds.map((sellerUserId) => this.createNotification(
                    sellerUserId,
                    'ORDER_CREATED',
                    'New order received',
                    message,
                    {
                        orderId: orderResult.order.orderId,
                        items: details?.items?.slice(0, 20),
                        itemCount: details?.items?.length,
                        subtotal: details?.subtotal,
                        currency: 'PHP',
                        paymentMethod: details?.paymentMethod,
                        orderStatus: details?.status,
                        path: '/seller/orders',
                    }
                )));
            }

            if (orderResult.managerUserIds?.length) {
                await Promise.all(orderResult.managerUserIds.map((managerUserId) => this.createNotification(
                    managerUserId,
                    'ORDER_CREATED',
                    'New order received',
                    `New order received for your Store Hub: ${message}`,
                    {
                        orderId: orderResult.order.orderId,
                        items: details?.items?.slice(0, 20),
                        itemCount: details?.items?.length,
                        subtotal: details?.subtotal,
                        currency: 'PHP',
                        paymentMethod: details?.paymentMethod,
                        orderStatus: details?.status,
                        path: '/manager',
                    }
                )));
            }

            if (userId && orderResult?.order?.orderId) {
                void this.createNotification(
                    userId,
                    'ORDER_PLACED',
                    'Order Placed Successfully',
                    `Your order ${orderResult.order.orderId} has been placed.`,
                    {
                        orderId: orderResult.order.orderId,
                        total: orderResult.order.total,
                        path: `/orders/${orderResult.order.orderId}`,
                    }
                );
            }

            if (orderResult.stockAlerts?.length) {
                for (const alert of orderResult.stockAlerts) {
                    const isOutOfStock = alert.remainingStock <= 0;
                    const notifType = isOutOfStock ? 'OUT_OF_STOCK' : 'INVENTORY_LOW';
                    const notifTitle = isOutOfStock ? 'Product Out of Stock' : 'Low Inventory Alert';
                    const notifMsg = isOutOfStock
                        ? `${alert.productName} is now out of stock.`
                        : `${alert.productName} has only ${alert.remainingStock} units left in stock.`;

                    const recipients = [...new Set([
                        alert.sellerId,
                        ...(orderResult.managerUserIds ?? []),
                    ].filter(Boolean))];

                    for (const recipientId of recipients) {
                        void this.createNotification(
                            recipientId,
                            notifType,
                            notifTitle,
                            notifMsg,
                            { productId: alert.productId, remainingStock: alert.remainingStock, path: '/manager' }
                        );
                    }
                }
            }
        }

        return orderResult.order ?? orderResult;
    }

    async confirmReceipt({ orderId, userId, ip, userAgent }) {
        return this.buyerRepository.withTransaction(async (client) => {
            const order = await this.buyerRepository.findBuyerOrderOnClient(client, orderId, userId);
            if (!order) throw new BuyerServiceError('Order not found', 404);
            if (!['DELIVERED', 'HANDOVER_VERIFIED'].includes(order.status)) {
                throw new BuyerServiceError('Order is not in a deliverable state', 400);
            }

            if (order.payment_method === 'COD') {
                if (order.status === 'DELIVERED') {
                    await this.buyerRepository.updateOrderStatus(client, orderId, 'HANDOVER_VERIFIED');
                    await this.appendOrderTrackingEvent(client, {
                        orderId,
                        status: 'HANDOVER_VERIFIED',
                        note: 'Buyer confirmed receipt of cash-on-delivery order.',
                    });
                }
                await this.buyerRepository.updateOrderStatus(client, orderId, 'COMPLETED');
                await this.appendOrderTrackingEvent(client, {
                    orderId,
                    status: 'COMPLETED',
                    note: 'Cash-on-delivery order completed after buyer receipt confirmation.',
                });
                return { success: true, status: 'COMPLETED' };
            }

            if (order.status === 'DELIVERED') {
                await this.buyerRepository.updateOrderStatus(client, orderId, 'HANDOVER_VERIFIED');
                await this.appendOrderTrackingEvent(client, {
                    orderId,
                    status: 'HANDOVER_VERIFIED',
                    note: 'Buyer confirmed receipt. Escrow is awaiting Finance & Escrow release.',
                });
            }
            return { success: true, status: 'HANDOVER_VERIFIED' };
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
        if (order.payment_method !== 'CARD') throw new BuyerServiceError('This order does not require online card payment.', 400);
        if (order.status === 'PAYMENT_HELD') {
            return {
                paymentIntentId: order.payment_intent_id,
                clientSecret: null,
                amount: parseFloat(order.total),
                status: order.status,
            };
        }

            if (order.status !== 'PENDING') throw new BuyerServiceError(`Cannot pay an order in status: ${order.status}`, 400);

        if (this.stripe) {
            let intent = null;
            if (order.payment_intent_id) {
                intent = await this.stripe.paymentIntents.retrieve(order.payment_intent_id);
                if (
                    intent.metadata?.orderId !== orderId
                    || intent.metadata?.buyerId !== userId
                    || intent.amount !== Number(toMoneyMinorUnits(order.total))
                    || intent.currency !== 'usd'
                ) {
                    throw new BuyerServiceError('Payment intent does not belong to this order', 400);
                }
                if (intent.status === 'succeeded') {
                    return {
                        paymentIntentId: intent.id,
                        clientSecret: intent.client_secret,
                        amount: parseFloat(order.total),
                        status: intent.status,
                    };
                }
                if (REUSABLE_PAYMENT_INTENT_STATUSES.has(intent.status)) {
                    return {
                        paymentIntentId: intent.id,
                        clientSecret: intent.client_secret,
                        amount: parseFloat(order.total),
                        status: intent.status,
                    };
                }
                if (intent.status !== 'canceled') {
                    throw new BuyerServiceError(`Payment intent cannot be reused in status: ${intent.status}`, 400);
                }
            }

            intent = await this.stripe.paymentIntents.create({
                amount: Number(toMoneyMinorUnits(order.total)),
                currency: 'usd',
                metadata: { orderId, buyerId: userId },
                automatic_payment_methods: { enabled: true },
            }, { idempotencyKey: order.payment_intent_id
                ? `trustnest-order-${orderId}-retry-${this.uuid()}`
                : `trustnest-order-${orderId}` });
            await this.buyerRepository.updateOrderPaymentIntent(orderId, intent.id);
            return {
                paymentIntentId: intent.id,
                clientSecret: intent.client_secret,
                amount: parseFloat(order.total),
                status: intent.status,
            };
        }

        const paymentIntentId = order.payment_intent_id ?? `pi_mock_${this.uuid()}`;
        await this.buyerRepository.updateOrderPaymentIntent(orderId, paymentIntentId);
        return {
            paymentIntentId,
            clientSecret: `${paymentIntentId}_secret_${this.uuid()}`,
            amount: parseFloat(order.total),
            status: 'succeeded',
            mock: true,
        };
    }

    async createXenditPayment({ orderId, userId }) {
        const order = await this.buyerRepository.findBuyerOrder(orderId, userId);
        if (!order) throw new BuyerServiceError('Order not found', 404);
        if (order.payment_method === 'CARD') {
            return this.createXenditCardSession({ order, userId });
        }
        const channelCode = order.payment_method === 'GCASH' ? 'GCASH'
            : order.payment_method === 'MAYA' ? 'PAYMAYA' : null;
        if (!channelCode) throw new BuyerServiceError('This order does not use GCash or Maya.', 400);
        if (!this.xendit?.secretKey) throw new BuyerServiceError('Xendit payments are not configured.', 503);
        if (order.status !== 'PENDING') throw new BuyerServiceError(`Cannot pay an order in status: ${order.status}`, 400);
        const successReturnUrl = createXenditReturnUrl('XENDIT_SUCCESS_RETURN_URL', orderId);
        const failureReturnUrl = createXenditReturnUrl('XENDIT_FAILURE_RETURN_URL', orderId);
        const channelProperties = {
            success_return_url: successReturnUrl,
            failure_return_url: failureReturnUrl,
        };
        if (channelCode === 'PAYMAYA') {
            channelProperties.cancel_return_url = createXenditReturnUrl(
                'XENDIT_CANCEL_RETURN_URL',
                orderId,
                'XENDIT_FAILURE_RETURN_URL',
            );
        }

        const response = await fetch('https://api.xendit.co/v3/payment_requests', {
            method: 'POST',
            headers: {
                Authorization: `Basic ${Buffer.from(`${this.xendit.secretKey}:`).toString('base64')}`,
                'Content-Type': 'application/json',
                'api-version': '2024-11-11',
            },
            body: JSON.stringify({
                reference_id: orderId,
                type: 'PAY',
                country: 'PH',
                currency: 'PHP',
                request_amount: Number(order.total),
                capture_method: 'AUTOMATIC',
                channel_properties: channelProperties,
                channel_code: channelCode,
                metadata: { orderId, buyerId: userId },
            }),
        });
        const payload = await response.json().catch(() => null);
        const paymentRequestId = payload?.payment_request_id ?? payload?.id;
        if (!response.ok || !paymentRequestId) {
            const providerError = getXenditErrorDetails(payload);
            console.warn(JSON.stringify({
                event: 'xendit_payment_request_rejected',
                channelCode,
                httpStatus: response.status,
                ...providerError,
            }));
            throw new BuyerServiceError(providerError.message ?? 'Xendit payment setup failed.', 502);
        }

        const action = (payload.actions ?? []).find((item) => (
            item.type === 'REDIRECT_CUSTOMER' || item.action === 'REDIRECT_CUSTOMER'
        ));
        const redirectUrl = action?.value ?? action?.url;
        let parsedRedirectUrl;
        try {
            parsedRedirectUrl = new URL(redirectUrl);
        } catch {
            parsedRedirectUrl = null;
        }
        if (!parsedRedirectUrl || parsedRedirectUrl.protocol !== 'https:') {
            console.warn(JSON.stringify({
                event: 'xendit_payment_request_invalid_redirect',
                channelCode,
                httpStatus: response.status,
                hasPaymentRequestId: true,
                actionType: action?.type ?? action?.action ?? null,
            }));
            throw new BuyerServiceError('Xendit did not return a valid payment redirect.', 502);
        }

        await this.buyerRepository.updateOrderPaymentIntent(orderId, paymentRequestId);
        return { paymentIntentId: paymentRequestId, redirectUrl: parsedRedirectUrl.toString(), provider: 'XENDIT', channelCode };
    }

    async createXenditCardSession({ order, userId }) {
        if (!this.xendit?.secretKey) throw new BuyerServiceError('Xendit payments are not configured.', 503);
        if (order.status === 'PAYMENT_HELD') {
            return { paymentIntentId: order.payment_intent_id, status: order.status, provider: 'XENDIT' };
        }
        if (order.status !== 'PENDING') throw new BuyerServiceError(`Cannot pay an order in status: ${order.status}`, 400);

        const headers = {
            Authorization: `Basic ${Buffer.from(`${this.xendit.secretKey}:`).toString('base64')}`,
            'Content-Type': 'application/json',
        };
        const validateSession = (session) => (
            session?.reference_id === order.id
            && session?.session_type === 'PAY'
            && session?.mode === 'PAYMENT_LINK'
            && session?.country === 'PH'
            && session?.currency === 'PHP'
            && Number(session?.amount) === Number(order.total)
            && Array.isArray(session?.allowed_payment_channels)
            && session.allowed_payment_channels.length === 1
            && session.allowed_payment_channels[0] === 'CARDS'
        );

        if (order.payment_intent_id?.startsWith('ps-')) {
            const existingResponse = await fetch(`https://api.xendit.co/sessions/${encodeURIComponent(order.payment_intent_id)}`, { headers });
            const existingSession = await existingResponse.json().catch(() => null);
            if (!existingResponse.ok) {
                const providerError = getXenditErrorDetails(existingSession);
                console.warn(JSON.stringify({ event: 'xendit_card_session_lookup_failed', httpStatus: existingResponse.status, ...providerError }));
                throw new BuyerServiceError(providerError.message ?? 'Xendit could not retrieve the existing card checkout.', 502);
            }
            if (!validateSession(existingSession)) throw new BuyerServiceError('Xendit card checkout does not match this order.', 409);
            if (existingSession.status === 'COMPLETED') {
                const result = await this.completeXenditCardSession(existingSession);
                return { paymentIntentId: result.paymentIntentId, status: result.status, provider: 'XENDIT' };
            }
            if (existingSession.status === 'ACTIVE') {
                const existingRedirectUrl = getXenditHostedCheckoutUrl(existingSession.payment_link_url);
                if (!existingRedirectUrl) throw new BuyerServiceError('Xendit did not return a valid card checkout link.', 502);
                return { paymentIntentId: existingSession.payment_session_id, redirectUrl: existingRedirectUrl.toString(), provider: 'XENDIT', channelCode: 'CARDS' };
            }
            if (!['EXPIRED', 'CANCELED'].includes(existingSession.status)) {
                throw new BuyerServiceError(`Xendit card checkout cannot be reused in status: ${existingSession.status}`, 409);
            }
        } else if (order.payment_intent_id) {
            throw new BuyerServiceError('This order has a previous payment attempt that needs reconciliation before another card payment can be started.', 409);
        }

        const successReturnUrl = createXenditReturnUrl('XENDIT_SUCCESS_RETURN_URL', order.id);
        const cancelReturnUrl = createXenditReturnUrl('XENDIT_CANCEL_RETURN_URL', order.id, 'XENDIT_FAILURE_RETURN_URL');
        const response = await fetch('https://api.xendit.co/sessions', {
            method: 'POST',
            headers,
            body: JSON.stringify({
                reference_id: order.id,
                session_type: 'PAY',
                mode: 'PAYMENT_LINK',
                amount: Number(order.total),
                currency: 'PHP',
                country: 'PH',
                capture_method: 'AUTOMATIC',
                allow_save_payment_method: 'DISABLED',
                allowed_payment_channels: ['CARDS'],
                locale: 'en',
                description: `TrustNest order ${order.id}`,
                success_return_url: successReturnUrl,
                cancel_return_url: cancelReturnUrl,
            }),
        });
        const payload = await response.json().catch(() => null);
        const sessionId = payload?.payment_session_id;
        const redirectUrl = getXenditHostedCheckoutUrl(payload?.payment_link_url);
        if (!response.ok || !sessionId || !redirectUrl || !validateSession(payload)) {
            const providerError = getXenditErrorDetails(payload);
            console.warn(JSON.stringify({ event: 'xendit_card_session_rejected', httpStatus: response.status, ...providerError }));
            throw new BuyerServiceError(providerError.message ?? 'Xendit card checkout could not be started.', 502);
        }

        await this.buyerRepository.updateOrderPaymentIntent(order.id, sessionId);
        return { paymentIntentId: sessionId, redirectUrl: redirectUrl.toString(), provider: 'XENDIT', channelCode: 'CARDS' };
    }

    async completeXenditCardSession(session) {
        const orderId = session?.reference_id;
        const sessionId = session?.payment_session_id;
        const paymentIntentId = session?.payment_request_id ?? session?.latest_payment_request_id ?? session?.payment_id;
        if (!orderId || !sessionId || !paymentIntentId) throw new BuyerServiceError('Invalid Xendit card-session completion payload', 400);
        if (session.status !== 'COMPLETED' || session.session_type !== 'PAY' || session.mode !== 'PAYMENT_LINK'
            || session.country !== 'PH' || session.currency !== 'PHP') {
            throw new BuyerServiceError('Xendit card session is not a completed Philippines card payment.', 400);
        }

        return this.buyerRepository.withTransaction(async (client) => {
            const order = await this.buyerRepository.findOrderByIdOnClient(client, orderId);
            if (!order) throw new BuyerServiceError('Payment does not match an order', 400);
            if (order.status === 'PAYMENT_HELD') {
                if (order.payment_intent_id === paymentIntentId) return { received: true, status: 'PAYMENT_HELD', paymentIntentId, idempotent: true };
                throw new BuyerServiceError('Completed payment does not match this order', 400);
            }
            if (order.status !== 'PENDING' || order.payment_method !== 'CARD'
                || order.payment_intent_id !== sessionId
                || Number(session.amount) !== Number(order.total)) {
                throw new BuyerServiceError('Completed payment does not match this order', 400);
            }
            const markedOrder = await this.buyerRepository.markPaymentHeld(client, {
                orderId,
                buyerId: order.buyer_id,
                paymentIntentId,
            });
            if (!markedOrder) return { received: true, status: 'PAYMENT_HELD', paymentIntentId, idempotent: true };
            await this.recordPaymentHeld(client, order, { performedBy: order.buyer_id, ip: null, userAgent: 'xendit-session-webhook' });
            await this.appendOrderTrackingEvent(client, { orderId, status: 'PAYMENT_HELD', note: 'Payment secured in escrow' });
            return { received: true, status: 'PAYMENT_HELD', paymentIntentId };
        });
    }

    async handleXenditWebhook({ body, callbackToken }) {
        const data = body?.data ?? body;
        const event = body?.event ?? body?.event_type;
        const expectedCallbackToken = event?.startsWith('payment_session.')
            ? process.env.XENDIT_SESSION_CALLBACK_TOKEN ?? process.env.XENDIT_CALLBACK_TOKEN
            : process.env.XENDIT_CALLBACK_TOKEN;
        if (!callbackToken || callbackToken !== expectedCallbackToken) throw new BuyerServiceError('Invalid Xendit callback token', 401);
        if (event === 'payment_session.completed') return this.completeXenditCardSession(data);
        if (event === 'payment_session.expired') return { received: true, ignored: true };
        if (!['payment.capture', 'payment_request.payment.capture'].includes(event)) return { received: true, ignored: true };
        const paymentId = data?.payment_request_id ?? data?.id;
        const orderId = data?.reference_id ?? data?.metadata?.orderId;
        if (!paymentId || !orderId) throw new BuyerServiceError('Invalid Xendit webhook payload', 400);
        return this.buyerRepository.withTransaction(async (client) => {
            const order = await this.buyerRepository.findOrderByIdOnClient(client, orderId);
            if (!order) throw new BuyerServiceError('Payment does not match an order', 400);
            if (order.payment_method === 'CARD' && order.payment_intent_id?.startsWith('ps-')
                && order.payment_intent_id !== paymentId) {
                return { received: true, ignored: true };
            }
            if (order.payment_intent_id !== paymentId) throw new BuyerServiceError('Payment does not match an order', 400);
            if (Number(data.amount ?? data.request_amount) !== Number(order.total)) throw new BuyerServiceError('Payment amount does not match order', 400);
            if (order.status === 'PAYMENT_HELD') return { received: true, idempotent: true };
            if (order.status !== 'PENDING') throw new BuyerServiceError('Order is not payable', 409);
            const markedOrder = await this.buyerRepository.markPaymentHeld(client, { orderId, buyerId: order.buyer_id, paymentIntentId: paymentId });
            if (!markedOrder) return { received: true, idempotent: true };
            await this.recordPaymentHeld(client, order, { performedBy: order.buyer_id, ip: null, userAgent: 'xendit-webhook' });
            await this.appendOrderTrackingEvent(client, { orderId, status: 'PAYMENT_HELD', note: 'Payment secured in escrow' });
            return { received: true, status: 'PAYMENT_HELD' };
        });
    }

    async confirmPayment({ paymentIntentId, orderId, userId, ip, userAgent }) {
        if (!paymentIntentId || !orderId) throw new BuyerServiceError('Payment intent and order are required', 400);

        const initialOrder = await this.buyerRepository.findBuyerOrder(orderId, userId);
        if (!initialOrder) throw new BuyerServiceError('Order not found', 404);
        if (initialOrder.status === 'PAYMENT_HELD') {
            if (initialOrder.payment_intent_id !== paymentIntentId) throw new BuyerServiceError('Payment intent does not belong to this order', 400);
            return { success: true, status: 'PAYMENT_HELD', idempotent: true };
        }
        if (initialOrder.status !== 'PENDING') throw new BuyerServiceError(`Cannot confirm payment for order in status: ${initialOrder.status}`, 400);

        if (this.stripe) {
            const intent = await this.stripe.paymentIntents.retrieve(paymentIntentId);
            if (
                intent.id !== initialOrder.payment_intent_id
                || intent.metadata?.orderId !== orderId
                || intent.metadata?.buyerId !== userId
                || intent.amount !== Number(toMoneyMinorUnits(initialOrder.total))
                || intent.currency !== 'usd'
            ) {
                throw new BuyerServiceError('Payment intent does not match this order', 400);
            }
            if (intent.status !== 'succeeded') {
                throw new BuyerServiceError('Payment has not been successfully confirmed', 400);
            }
        } else if (initialOrder.payment_intent_id !== paymentIntentId || !paymentIntentId.startsWith('pi_mock_')) {
            throw new BuyerServiceError('Payment intent does not match this order', 400);
        }

        return this.buyerRepository.withTransaction(async (client) => {
            const order = await this.buyerRepository.findBuyerOrderOnClient(client, orderId, userId);
            if (!order) throw new BuyerServiceError('Order not found', 404);
            if (order.status === 'PAYMENT_HELD') return { success: true, status: 'PAYMENT_HELD', idempotent: true };
            if (order.payment_intent_id !== paymentIntentId) throw new BuyerServiceError('Payment intent does not match this order', 400);
            const markedOrder = await this.buyerRepository.markPaymentHeld(client, { orderId, buyerId: userId, paymentIntentId });
            if (!markedOrder) return { success: true, status: 'PAYMENT_HELD', idempotent: true };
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

    async cancelPayment({ orderId, userId }) {
        const order = await this.buyerRepository.findBuyerOrder(orderId, userId);
        if (!order) throw new BuyerServiceError('Order not found', 404);
        if (order.status !== 'PENDING') throw new BuyerServiceError(`Cannot cancel order in status: ${order.status}`, 400);
        if (this.stripe && order.payment_intent_id) {
            const intent = await this.stripe.paymentIntents.retrieve(order.payment_intent_id);
            if (intent.status === 'succeeded') throw new BuyerServiceError('A successful payment cannot be cancelled', 400);
            if (!['canceled', 'requires_payment_method'].includes(intent.status)) {
                await this.stripe.paymentIntents.cancel(order.payment_intent_id);
            }
        }
        return this.buyerRepository.withTransaction(async (client) => {
            const lockedOrder = await this.buyerRepository.findBuyerOrderOnClient(client, orderId, userId);
            if (!lockedOrder) throw new BuyerServiceError('Order not found', 404);
            if (lockedOrder.status !== 'PENDING') throw new BuyerServiceError(`Cannot cancel order in status: ${lockedOrder.status}`, 400);
            await this.buyerRepository.cancelPendingOrder(client, orderId);
            return { success: true, status: 'CANCELLED' };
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
                    if (
                        order
                        && (order.payment_intent_id == null || order.payment_intent_id === event.data.object.id)
                        && event.data.object.metadata?.buyerId === order.buyer_id
                        && event.data.object.amount === Number(toMoneyMinorUnits(order.total))
                        && event.data.object.currency === 'usd'
                    ) {
                        const markedOrder = await this.buyerRepository.markPendingOrderPaymentHeld(client, {
                            orderId,
                            paymentIntentId: event.data.object.id,
                        });
                        if (!markedOrder) return;
                        await this.recordPaymentHeld(client, markedOrder, {
                            performedBy: null,
                            ip: null,
                            userAgent: 'stripe-webhook',
                        });
                        await this.appendOrderTrackingEvent(client, {
                            orderId,
                            status: 'PAYMENT_HELD',
                            note: 'Payment secured in escrow by Stripe webhook',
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

        const evidenceId = this.uuid();
        const key = `evidence/${orderId}/${this.uuid()}`;
        try {
            await this.uploadSensitiveFile(file.buffer, file.mimetype, key);
        } catch (err) {
            throw new BuyerServiceError(
                err?.status === 503
                    ? 'Private evidence storage is unavailable; evidence uploads are disabled.'
                    : 'Evidence upload failed',
                err?.status === 503 ? 503 : 500
            );
        }
        const isVideo = file.mimetype.startsWith('video/');
        await this.buyerRepository.insertEvidenceFile({
            id: evidenceId,
            orderId,
            uploaderId: userId,
            fileUrl: `/api/evidence/${orderId}/${evidenceId}`,
            fileType: isVideo ? 'video' : 'image',
            s3Key: key,
        });
        return { success: true, url: `/api/evidence/${orderId}/${evidenceId}`, type: isVideo ? 'video' : 'image' };
    }

    async listEvidence(orderId, userId) {
        const order = await this.buyerRepository.findBuyerOrder(orderId, userId);
        if (!order) throw new BuyerServiceError('Order not found', 404);

        const files = await this.buyerRepository.listEvidenceFiles(orderId);
        return {
            files: files.map((file) => ({
                ...file,
                file_url: `/api/evidence/${orderId}/${file.id}`,
            })),
        };
    }

    async getEvidenceFile({ orderId, evidenceId, userId }) {
        const order = await this.buyerRepository.findBuyerOrder(orderId, userId);
        if (!order) throw new BuyerServiceError('Evidence not found', 404);

        const file = await this.buyerRepository.getEvidenceFile(orderId, evidenceId);
        if (!file) throw new BuyerServiceError('Evidence not found', 404);

        try {
            const object = await this.downloadSensitiveFile(file.s3_key);
            return {
                body: object.Body,
                contentType: object.ContentType || (file.file_type === 'video' ? 'video/mp4' : 'image/jpeg'),
            };
        } catch (err) {
            throw new BuyerServiceError(
                err?.status === 503
                    ? 'Private evidence storage is unavailable.'
                    : 'Evidence could not be retrieved',
                err?.status === 503 ? 503 : 404
            );
        }
    }

    async getQr(orderId, userId) {
        const order = await this.buyerRepository.findBuyerOrder(orderId, userId);
        if (!order) throw new BuyerServiceError('Order not found', 404);

        const qrData = createQrToken({
            orderId,
            buyerId: userId,
            secret: this.qrSigningSecret,
            ttlSeconds: this.qrTtlSeconds,
        });
        const payload = verifyQrToken(qrData, { secret: this.qrSigningSecret });
        await this.buyerRepository.withTransaction(async (client) => {
            await this.buyerRepository.issueHandoverToken(client, {
                id: this.uuid(),
                orderId,
                buyerId: userId,
                tokenHash: hashQrToken(qrData),
                expiresAt: new Date(payload.exp * 1000),
            });
        });
        return { qrData, orderId };
    }

    async verifyQr({ qrPayload, userId, ip, userAgent }) {
        let decoded;
        try {
            decoded = verifyQrToken(qrPayload, { secret: this.qrSigningSecret });
        } catch (err) {
            if (err instanceof BuyerServiceError) throw err;
            throw new BuyerServiceError('Invalid QR payload', 400);
        }

        if (decoded.buyerId !== String(userId)) {
            throw new BuyerServiceError('You are not authorized to verify this order', 403);
        }

        return this.buyerRepository.withTransaction(async (client) => {
            const order = await this.buyerRepository.findOrderForUpdate(client, decoded.orderId);
            if (!order) throw new BuyerServiceError('Order not found', 404);
            if (String(order.buyer_id) !== String(userId) || String(order.buyer_id) !== decoded.buyerId) {
                throw new BuyerServiceError('You are not authorized to verify this order', 403);
            }
            if (!['DELIVERED', 'OUT_FOR_DELIVERY', 'SHIPPED'].includes(order.status)) {
                throw new BuyerServiceError(`Cannot verify order in status: ${order.status}`, 400);
            }

            const token = await this.buyerRepository.findHandoverTokenForUpdate(client, {
                orderId: decoded.orderId,
                buyerId: decoded.buyerId,
                tokenHash: hashQrToken(qrPayload),
            });
            if (!token) throw new BuyerServiceError('QR token is expired or has already been used', 409);

            const consumed = await this.buyerRepository.consumeHandoverToken(client, token.id);
            if (!consumed) throw new BuyerServiceError('QR token is expired or has already been used', 409);

            await this.buyerRepository.updateOrderStatus(client, decoded.orderId, 'HANDOVER_VERIFIED');
            await this.appendOrderTrackingEvent(client, {
                orderId: decoded.orderId,
                status: 'HANDOVER_VERIFIED',
                note: 'Buyer verified handover via QR. Finance & Escrow release is pending when applicable.',
            });

            return { success: true, status: 'HANDOVER_VERIFIED', orderId: decoded.orderId };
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
        if (!rating || rating < 1 || rating > 5) throw new BuyerServiceError('Rating must be 1-5', 400);

        const sanitizedBody = (body ?? '').trim();
        if (sanitizedBody.length > 2000) throw new BuyerServiceError('Review body must not exceed 2000 characters.', 400);

        // Security: verify order ownership, completion, product membership, and duplicate guard
        const eligibility = await this.buyerRepository.verifyReviewEligibility(orderId, productId, userId);
        if (!eligibility.eligible) {
            const messages = {
                ORDER_NOT_FOUND:     'Order not found or does not belong to you.',
                ORDER_NOT_COMPLETED: 'You may only review products from completed orders.',
                ALREADY_REVIEWED:    'You have already submitted a review for this product on this order.',
            };
            throw new BuyerServiceError(messages[eligibility.reason] ?? 'Review not allowed.', 403);
        }

        await this.buyerRepository.createReview({
            id: this.uuid(),
            productId,
            orderId,
            buyerId: userId,
            rating,
            body: sanitizedBody || null,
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
