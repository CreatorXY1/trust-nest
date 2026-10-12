'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { BuyerService, BuyerServiceError } = require('../BuyerService.cjs');

test('C-17: BuyerService.createOrder enforces single-business checkout constraint', async () => {
    const mockRepo = {
        withTransaction: async (fn) => fn({}),
        findOrderByCheckoutKey: async () => null,
        findActiveProductsForOrder: async (_client, productIds) => {
            return [
                {
                    id: 'prod-1',
                    name: 'Product 1',
                    stock: 10,
                    price: '50.00',
                    seller_price: '50.00',
                    escrow_fee: '2.5',
                    product_origin: 'STORE_HUB_BUSINESS',
                    business_id: 'biz-alpha',
                    seller_id: 'seller-1',
                    catalog_product_id: 'cat-1',
                },
                {
                    id: 'prod-2',
                    name: 'Product 2',
                    stock: 10,
                    price: '75.00',
                    seller_price: '75.00',
                    escrow_fee: '2.5',
                    product_origin: 'STORE_HUB_BUSINESS',
                    business_id: 'biz-beta', // Different business tenant!
                    seller_id: 'seller-2',
                    catalog_product_id: 'cat-2',
                },
            ];
        },
        lockSellerAccountsForBusinessIdentity: async () => [],
        lockBusinessesForOrderIdentity: async () => [
            { id: 'biz-alpha', status: 'ACTIVE', verification_status: 'VERIFIED' },
            { id: 'biz-beta', status: 'ACTIVE', verification_status: 'VERIFIED' },
        ],
        lockStoreHubOrderAuthorities: async () => ({
            memberships: [
                { business_id: 'biz-alpha', user_id: 'seller-1' },
                { business_id: 'biz-beta', user_id: 'seller-2' },
            ],
            catalog: [
                { business_id: 'biz-alpha', id: 'cat-1', status: 'ACTIVE' },
                { business_id: 'biz-beta', id: 'cat-2', status: 'ACTIVE' },
            ],
        }),
        createOrder: async () => {},
        createOrderItem: async () => {},
        decrementProductStock: async () => {},
    };

    const normalizeOrderPaymentMethod = (v) => (['CARD', 'COD'].includes(String(v).toUpperCase()) ? String(v).toUpperCase() : '');

    const buyerService = new BuyerService({
        buyerRepository: mockRepo,
        uuid: () => 'test-order-uuid',
        normalizeOrderPaymentMethod,
    });

    // Multi-business cart should be rejected
    await assert.rejects(
        () =>
            buyerService.createOrder({
                userId: 'buyer-1',
                items: [
                    { productId: 'prod-1', quantity: 1 },
                    { productId: 'prod-2', quantity: 1 },
                ],
                shippingAddress: { line1: '123 Test St', city: 'Test City' },
                paymentMethod: 'CARD',
                checkoutKey: 'idempotency-key-1234567890',
            }),
        (err) => {
            assert.ok(err instanceof BuyerServiceError);
            assert.strictEqual(err.status, 400);
            assert.match(err.message, /single business/i);
            return true;
        }
    );
});

test('C-17: BuyerService.createOrder allows order when all items belong to same business', async () => {
    let createdOrderData = null;
    const mockRepo = {
        withTransaction: async (fn) => fn({}),
        findOrderByCheckoutKey: async () => null,
        findActiveProductsForOrder: async (_client, productIds) => {
            return [
                {
                    id: 'prod-1',
                    name: 'Product 1',
                    stock: 10,
                    price: '50.00',
                    seller_price: '50.00',
                    escrow_fee: '2.5',
                    product_origin: 'STORE_HUB_BUSINESS',
                    business_id: 'biz-alpha',
                    seller_id: 'seller-1',
                    catalog_product_id: 'cat-1',
                },
                {
                    id: 'prod-2',
                    name: 'Product 2',
                    stock: 10,
                    price: '30.00',
                    seller_price: '30.00',
                    escrow_fee: '2.5',
                    product_origin: 'STORE_HUB_BUSINESS',
                    business_id: 'biz-alpha', // Same business tenant!
                    seller_id: 'seller-1',
                    catalog_product_id: 'cat-2',
                },
            ];
        },
        lockSellerAccountsForBusinessIdentity: async () => [],
        lockBusinessesForOrderIdentity: async () => [
            { id: 'biz-alpha', status: 'ACTIVE', verification_status: 'VERIFIED' },
        ],
        lockStoreHubOrderAuthorities: async () => ({
            memberships: [
                { business_id: 'biz-alpha', user_id: 'seller-1' },
            ],
            catalog: [
                { business_id: 'biz-alpha', id: 'cat-1', status: 'ACTIVE' },
                { business_id: 'biz-alpha', id: 'cat-2', status: 'ACTIVE' },
            ],
        }),
        createOrder: async (_client, data) => {
            createdOrderData = data;
        },
        createOrderItem: async () => {},
        decrementProductStock: async () => {},
    };

    const normalizeOrderPaymentMethod = (v) => (['CARD', 'COD'].includes(String(v).toUpperCase()) ? String(v).toUpperCase() : '');

    const buyerService = new BuyerService({
        buyerRepository: mockRepo,
        uuid: () => 'test-order-uuid',
        normalizeOrderPaymentMethod,
        appendOrderTrackingEvent: async () => {},
    });

    const result = await buyerService.createOrder({
        userId: 'buyer-1',
        items: [
            { productId: 'prod-1', quantity: 1 },
            { productId: 'prod-2', quantity: 2 },
        ],
        shippingAddress: { line1: '123 Test St', city: 'Test City' },
        paymentMethod: 'CARD',
        checkoutKey: 'idempotency-key-1234567890',
    });

    assert.ok(result.orderId);
    assert.strictEqual(result.total, 112.75); // 50 + (30*2) + escrow fee
    assert.strictEqual(createdOrderData.buyerId, 'buyer-1');
});
