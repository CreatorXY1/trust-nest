import { describe, expect, it, vi } from 'vitest';
import { BuyerService, BuyerServiceError } from '../../../backend/src/services/BuyerService.cjs';

function makeRepository() {
  const repo = {
    orders: new Map(),
    products: [{ id: 'product-1', seller_id: 'seller-1', product_origin: 'LEGACY_SELLER', business_id: null, stock: 3, price: '100.00', escrow_fee: '2.5', is_active: true }],
    lockSellerAccountsForBusinessIdentity: async () => [{ id: 'seller-1', role: 'seller', seller_can_sell: true, verification_status: 'VERIFIED', deleted_at: null }],
    findBusinessCandidatesForSeller: async () => [{ id: 'business-1', seller_account_id: 'seller-1', status: 'ACTIVE', verification_status: 'VERIFIED' }],
    lockBusinessesForOrderIdentity: async (_client, { sellerIds, businessIds }) => [
      ...(sellerIds.includes('seller-1') ? [{ id: 'business-1', seller_account_id: 'seller-1', status: 'ACTIVE', verification_status: 'VERIFIED' }] : []),
      ...(businessIds.includes('business-1') ? [{ id: 'business-1', seller_account_id: null, status: 'ACTIVE', verification_status: 'VERIFIED' }] : []),
    ],
    lockStoreHubOrderAuthorities: async () => ({ memberships: [], catalog: [] }),
    orderItems: new Map(),
    withTransaction: (work) => work(repo),
    findOrderByCheckoutKey: async (_client, buyerId, checkoutKey) => [...repo.orders.values()].find((order) => order.buyer_id === buyerId && order.checkout_key === checkoutKey) ?? null,
    findActiveProductsForOrder: async () => repo.products,
    createOrder: async (_client, data) => repo.orders.set(data.orderId, { id: data.orderId, buyer_id: data.buyerId, total: String(data.total), status: data.status ?? 'PENDING', payment_method: data.paymentMethod, payment_intent_id: null, checkout_key: data.checkoutKey }),
    createOrderItem: async (_client, data) => repo.orderItems.set(data.orderId, [{ product_id: data.productId, quantity: data.quantity, seller_id: data.sellerId, business_id: data.businessId }]),
    decrementProductStock: async (_client, productId, quantity) => { repo.products.find((product) => product.id === productId).stock -= quantity; },
    findBuyerOrder: async (orderId, buyerId) => { const order = repo.orders.get(orderId); return order?.buyer_id === buyerId ? { ...order } : null; },
    findBuyerOrderOnClient: async (_client, orderId, buyerId) => { const order = repo.orders.get(orderId); return order?.buyer_id === buyerId ? { ...order } : null; },
    findOrderByIdOnClient: async (_client, orderId) => repo.orders.get(orderId) ?? null,
    updateOrderPaymentIntent: async (orderId, paymentIntentId) => { repo.orders.get(orderId).payment_intent_id = paymentIntentId; },
    markPaymentHeld: async (_client, { orderId, paymentIntentId }) => {
      const order = repo.orders.get(orderId);
      if (!order || order.status !== 'PENDING') return null;
      order.status = 'PAYMENT_HELD';
      order.payment_intent_id = paymentIntentId;
      return { ...order };
    },
    markPendingOrderPaymentHeld: async (_client, { orderId, paymentIntentId }) => {
      const order = repo.orders.get(orderId);
      if (!order || order.status !== 'PENDING' || order.payment_intent_id !== paymentIntentId) return null;
      order.status = 'PAYMENT_HELD';
      return { ...order };
    },
    updateOrderStatus: vi.fn(),
    cancelPendingOrder: async (_client, orderId) => { const order = repo.orders.get(orderId); order.status = 'CANCELLED'; return { ...order }; },
  };
  return repo;
}

function makeService({ stripe = null } = {}) {
  const buyerRepository = makeRepository();
  const recordPaymentHeld = vi.fn(async () => [{ sellerId: 'seller-1', amount: 102.5 }]);
  const appendOrderTrackingEvent = vi.fn();
  const service = new BuyerService({
    buyerRepository,
    uuid: vi.fn(() => 'uuid-1'),
    stripe,
    redis: { get: vi.fn(), setex: vi.fn(), del: vi.fn() },
    normalizeMoney: (value) => Number(value),
    normalizeOrderPaymentMethod: (value) => value,
    buildSyntheticTrackingPoint: vi.fn(),
    appendOrderTrackingEvent,
    recordPaymentHeld,
    releaseOrderEscrow: vi.fn(),
    uploadFile: vi.fn(),
    sanitizeText: (value) => value,
    resolveSenderRole: vi.fn(),
    updateTrustScoreOnEvent: vi.fn(),
  });
  return { service, buyerRepository, recordPaymentHeld, appendOrderTrackingEvent };
}

async function createPending(service, checkoutKey = 'checkout-key-123456') {
  return service.createOrder({
    userId: 'buyer-1',
    checkoutKey,
    items: [{ productId: 'product-1', quantity: 1 }],
    shippingAddress: { id: 'address-1' },
    paymentMethod: 'CARD',
  });
}

describe('buyer payment/order boundary', () => {
  it('keeps order creation pending and makes repeated checkout submissions idempotent', async () => {
    const { service, buyerRepository } = makeService();
    const first = await createPending(service);
    const second = await createPending(service);

    expect(first).toMatchObject({ status: 'PENDING' });
    expect(second).toMatchObject({ orderId: first.orderId, existing: true });
    expect(buyerRepository.orders.get(first.orderId).status).toBe('PENDING');
    expect(buyerRepository.orderItems.get(first.orderId)[0].business_id).toBe('business-1');
    expect(buyerRepository.products[0].stock).toBe(2);
  });

  it('fails closed when seller-to-business identity is ambiguous before creating an order or decrementing stock', async () => {
    const { service, buyerRepository } = makeService();
    buyerRepository.lockBusinessesForOrderIdentity = async () => [
      { id: 'business-1', seller_account_id: 'seller-1', status: 'ACTIVE', verification_status: 'VERIFIED' },
      { id: 'business-2', seller_account_id: 'seller-1', status: 'ACTIVE', verification_status: 'VERIFIED' },
    ];

    await expect(createPending(service)).rejects.toMatchObject({ status: 409 });
    expect(buyerRepository.orders.size).toBe(0);
    expect(buyerRepository.products[0].stock).toBe(3);
  });

  it('snapshots Store Hub product business identity without using the acting Seller as the legacy owner', async () => {
    const { service, buyerRepository } = makeService();
    buyerRepository.products[0] = {
      ...buyerRepository.products[0],
      seller_id: 'store-hub-employee',
      product_origin: 'STORE_HUB_BUSINESS',
      business_id: 'business-1',
      catalog_product_id: 'catalog-product-1',
    };
    buyerRepository.lockStoreHubOrderAuthorities = vi.fn(async () => ({
      memberships: [{ business_id: 'business-1', user_id: 'store-hub-employee' }],
      catalog: [{ business_id: 'business-1', id: 'catalog-product-1', status: 'ACTIVE' }],
    }));
    buyerRepository.lockSellerAccountsForBusinessIdentity = vi.fn(async () => []);

    const order = await createPending(service, 'store-hub-checkout-123456');

    expect(order.status).toBe('PENDING');
    expect(buyerRepository.lockSellerAccountsForBusinessIdentity).toHaveBeenCalledWith(expect.anything(), []);
    expect(buyerRepository.orderItems.get(order.orderId)[0]).toMatchObject({
      seller_id: 'store-hub-employee',
      business_id: 'business-1',
    });
  });

  it('fails closed on unresolved product origin before order creation or stock decrement', async () => {
    const { service, buyerRepository } = makeService();
    buyerRepository.products[0].product_origin = 'UNRESOLVED';

    await expect(createPending(service, 'unresolved-origin-123456')).rejects.toMatchObject({ status: 409 });
    expect(buyerRepository.orders.size).toBe(0);
    expect(buyerRepository.products[0].stock).toBe(3);
  });

  it('fails closed when a Store Hub business is not eligible for checkout', async () => {
    const { service, buyerRepository } = makeService();
    buyerRepository.products[0] = {
      ...buyerRepository.products[0],
      product_origin: 'STORE_HUB_BUSINESS',
      business_id: 'business-1',
    };
    buyerRepository.lockBusinessesForOrderIdentity = async () => [
      { id: 'business-1', seller_account_id: null, status: 'ACTIVE', verification_status: 'PENDING' },
    ];

    await expect(createPending(service, 'ineligible-hub-123456')).rejects.toMatchObject({ status: 409 });
    expect(buyerRepository.orders.size).toBe(0);
    expect(buyerRepository.products[0].stock).toBe(3);
  });

  it('confirms cash-on-delivery orders without creating a payment intent', async () => {
    const { service, buyerRepository, appendOrderTrackingEvent } = makeService();
    const order = await service.createOrder({
      userId: 'buyer-1',
      checkoutKey: 'checkout-cod-123456',
      items: [{ productId: 'product-1', quantity: 1 }],
      shippingAddress: { id: 'address-1' },
      paymentMethod: 'COD',
    });

    expect(order).toMatchObject({ status: 'CONFIRMED' });
    expect(buyerRepository.orders.get(order.orderId).status).toBe('CONFIRMED');
    expect(appendOrderTrackingEvent).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      status: 'CONFIRMED',
      note: expect.stringContaining('Cash on delivery'),
    }));
    await expect(service.createPaymentIntent({ orderId: order.orderId, userId: 'buyer-1' }))
      .rejects.toThrow('does not require online card payment');
  });

  it('holds escrow only after a matching mock payment is confirmed and is idempotent', async () => {
    const { service, recordPaymentHeld } = makeService();
    const order = await createPending(service);
    const intent = await service.createPaymentIntent({ orderId: order.orderId, userId: 'buyer-1' });

    await expect(service.confirmPayment({ orderId: order.orderId, userId: 'buyer-1', paymentIntentId: intent.paymentIntentId })).resolves.toMatchObject({ status: 'PAYMENT_HELD' });
    await expect(service.confirmPayment({ orderId: order.orderId, userId: 'buyer-1', paymentIntentId: intent.paymentIntentId })).resolves.toMatchObject({ idempotent: true });
    expect(recordPaymentHeld).toHaveBeenCalledTimes(1);
  });

  it('requires Stripe to report a matching succeeded intent before holding escrow', async () => {
    let intent;
    const stripe = {
      paymentIntents: {
        create: vi.fn(async (params) => {
          intent = { id: 'pi_live_test', client_secret: 'pi_live_test_secret', status: 'succeeded', ...params };
          return intent;
        }),
        retrieve: vi.fn(async () => intent),
      },
    };
    const { service, recordPaymentHeld } = makeService({ stripe });
    const order = await createPending(service);
    const payment = await service.createPaymentIntent({ orderId: order.orderId, userId: 'buyer-1' });

    await expect(service.confirmPayment({ orderId: order.orderId, userId: 'buyer-1', paymentIntentId: payment.paymentIntentId })).resolves.toMatchObject({ status: 'PAYMENT_HELD' });
    expect(recordPaymentHeld).toHaveBeenCalledTimes(1);
  });

  it('reuses a requires_payment_method intent after a failed payment attempt', async () => {
    let intent;
    const stripe = {
      paymentIntents: {
        create: vi.fn(async (params) => {
          intent = { id: 'pi_retry_same', client_secret: 'secret_retry', status: 'requires_payment_method', ...params };
          return intent;
        }),
        retrieve: vi.fn(async () => intent),
      },
    };
    const { service } = makeService({ stripe });
    const order = await createPending(service);
    const first = await service.createPaymentIntent({ orderId: order.orderId, userId: 'buyer-1' });

    await expect(service.confirmPayment({ orderId: order.orderId, userId: 'buyer-1', paymentIntentId: first.paymentIntentId }))
      .rejects.toThrow('Payment has not been successfully confirmed');
    const retry = await service.createPaymentIntent({ orderId: order.orderId, userId: 'buyer-1' });

    expect(retry.paymentIntentId).toBe(first.paymentIntentId);
    expect(stripe.paymentIntents.create).toHaveBeenCalledTimes(1);
    expect(stripe.paymentIntents.retrieve).toHaveBeenCalledTimes(2);
  });

  it.each(['requires_confirmation', 'requires_action', 'processing'])('reuses a %s intent', async (status) => {
    let intent;
    const stripe = {
      paymentIntents: {
        create: vi.fn(async (params) => {
          intent = { id: `pi_${status}`, client_secret: `secret_${status}`, status, ...params };
          return intent;
        }),
        retrieve: vi.fn(async () => intent),
      },
    };
    const { service } = makeService({ stripe });
    const order = await createPending(service);
    const first = await service.createPaymentIntent({ orderId: order.orderId, userId: 'buyer-1' });
    const second = await service.createPaymentIntent({ orderId: order.orderId, userId: 'buyer-1' });

    expect(second).toMatchObject({ paymentIntentId: first.paymentIntentId, status });
    expect(stripe.paymentIntents.create).toHaveBeenCalledTimes(1);
  });

  it('creates a new intent only when the stored intent is canceled', async () => {
    let createCount = 0;
    let intent;
    const stripe = {
      paymentIntents: {
        create: vi.fn(async (params) => {
          createCount += 1;
          intent = {
            id: `pi_canceled_retry_${createCount}`,
            client_secret: `secret_${createCount}`,
            status: createCount === 1 ? 'canceled' : 'requires_payment_method',
            ...params,
          };
          return intent;
        }),
        retrieve: vi.fn(async () => intent),
      },
    };
    const { service } = makeService({ stripe });
    const order = await createPending(service);
    const first = await service.createPaymentIntent({ orderId: order.orderId, userId: 'buyer-1' });
    const retry = await service.createPaymentIntent({ orderId: order.orderId, userId: 'buyer-1' });

    expect(first.paymentIntentId).not.toBe(retry.paymentIntentId);
    expect(stripe.paymentIntents.create).toHaveBeenCalledTimes(2);
  });

  it('reuses a succeeded intent without creating another one', async () => {
    let intent;
    const stripe = {
      paymentIntents: {
        create: vi.fn(async (params) => {
          intent = { id: 'pi_succeeded_existing', client_secret: 'secret_succeeded', status: 'succeeded', ...params };
          return intent;
        }),
        retrieve: vi.fn(async () => intent),
      },
    };
    const { service } = makeService({ stripe });
    const order = await createPending(service);
    const first = await service.createPaymentIntent({ orderId: order.orderId, userId: 'buyer-1' });
    const second = await service.createPaymentIntent({ orderId: order.orderId, userId: 'buyer-1' });

    expect(second).toMatchObject({ paymentIntentId: first.paymentIntentId, status: 'succeeded' });
    expect(stripe.paymentIntents.create).toHaveBeenCalledTimes(1);
  });

  it('rejects stored intents with an incorrect amount or currency', async () => {
    let intent;
    const stripe = {
      paymentIntents: {
        create: vi.fn(async (params) => {
          intent = { id: 'pi_validation', client_secret: 'secret_validation', status: 'requires_payment_method', ...params };
          return intent;
        }),
        retrieve: vi.fn(async () => intent),
      },
    };
    const { service } = makeService({ stripe });
    const order = await createPending(service);
    await service.createPaymentIntent({ orderId: order.orderId, userId: 'buyer-1' });

    intent.amount = 999;
    await expect(service.createPaymentIntent({ orderId: order.orderId, userId: 'buyer-1' })).rejects.toThrow('does not belong');
    intent.amount = 10250;
    intent.currency = 'eur';
    await expect(service.createPaymentIntent({ orderId: order.orderId, userId: 'buyer-1' })).rejects.toThrow('does not belong');
  });

  it('processes a successful Stripe webhook once even when delivered repeatedly', async () => {
    let event;
    const stripe = {
      paymentIntents: {
        create: vi.fn(async () => ({ id: 'pi_webhook_test', client_secret: 'secret', status: 'requires_payment_method' })),
      },
      webhooks: { constructEvent: vi.fn(() => event) },
    };
    const { service, recordPaymentHeld } = makeService({ stripe });
    const order = await createPending(service);
    await service.createPaymentIntent({ orderId: order.orderId, userId: 'buyer-1' });
    event = {
      type: 'payment_intent.succeeded',
      data: { object: {
        id: 'pi_webhook_test',
        amount: 10250,
        currency: 'usd',
        metadata: { orderId: order.orderId, buyerId: 'buyer-1' },
      } },
    };

    await service.handleStripeWebhook({ body: Buffer.from('{}'), signature: 'sig', webhookSecret: 'whsec_test' });
    await service.handleStripeWebhook({ body: Buffer.from('{}'), signature: 'sig', webhookSecret: 'whsec_test' });
    expect(recordPaymentHeld).toHaveBeenCalledTimes(1);
  });

  it('rejects unauthorized, invalid, and failed payment attempts without a hold', async () => {
    const stripe = {
      paymentIntents: {
        create: vi.fn(async () => ({
          id: 'pi_1',
          client_secret: 'pi_1_secret_test',
          status: 'requires_payment_method',
          metadata: { orderId: 'ORD-1', buyerId: 'buyer-1' },
        })),
        retrieve: vi.fn(async () => ({ id: 'pi_1', status: 'requires_payment_method' })),
      },
    };
    const { service, buyerRepository, recordPaymentHeld } = makeService({ stripe });
    const order = await createPending(service);

    await expect(service.createPaymentIntent({ orderId: order.orderId, userId: 'buyer-2' })).rejects.toBeInstanceOf(BuyerServiceError);
    await expect(service.confirmPayment({ orderId: order.orderId, userId: 'buyer-1', paymentIntentId: 'pi_wrong' })).rejects.toThrow();
    expect(buyerRepository.orders.get(order.orderId).status).toBe('PENDING');
    expect(recordPaymentHeld).not.toHaveBeenCalled();
  });

  it('rejects invalid cart quantities before reserving stock', async () => {
    const { service, buyerRepository } = makeService();
    await expect(service.createOrder({
      userId: 'buyer-1',
      checkoutKey: 'checkout-key-invalid',
      items: [{ productId: 'product-1', quantity: 0 }],
      shippingAddress: { id: 'address-1' },
      paymentMethod: 'CARD',
    })).rejects.toThrow('positive whole number');
    expect(buyerRepository.products[0].stock).toBe(3);
  });
});
