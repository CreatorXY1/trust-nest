/**
 * Integration Tests: Avatar URLs in API Responses
 * 
 * Tests that avatar_url fields are correctly included in API responses:
 * - GET /api/seller/messages/conversations (seller conversations list)
 * - GET /api/messages/conversations/:id (buyer conversation messages)
 * - GET /api/seller/messages/conversations/:id (seller conversation messages)
 * - GET /api/products/:id/reviews (product reviews)
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Pool } from 'pg';
import { v4 as uuid } from 'uuid';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
import { TEST_DATABASE_URL, TEST_HTTP_BASE_URL, TEST_JWT_SECRET } from './testRuntimeConfig.js';

dotenv.config();

const dbSSL = process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false;
const db = new Pool({ connectionString: TEST_DATABASE_URL, ssl: dbSSL, max: 1 });
const JWT_SECRET = TEST_JWT_SECRET;
const API_BASE = TEST_HTTP_BASE_URL;

let testData = {
    seller: null,
    sellerEmail: null,
    business: null,
    buyer: null,
    product: null,
    conversation: null,
};

// Pre-computed bcrypt hash of 'testpass123' to bypass slow hashing in tests
const PRECOMPUTED_HASH = '$2a$12$R9hKbRTzJfYoD.dTu8V3buY.7wVJ4aUaOw9t6/5/S8ZGPpT3S.K7G';

async function createTestUser({ name, email, role, sellerType, sellerCanSell, avatarUrl }) {
    const id = uuid();
    const passwordHash = PRECOMPUTED_HASH;

    await db.query(
        `INSERT INTO users (
            id, name, email, password_hash, role, seller_type, seller_can_sell, avatar_url, verification_status
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'PENDING')`,
        [id, name, email, passwordHash, role, sellerType, sellerCanSell, avatarUrl]
    );

    return id;
}

async function createTestProduct({ sellerId, name, price }) {
    const id = uuid();

    await db.query(
        `INSERT INTO products (
            id, seller_id, name, description, price, stock, category, condition, is_active
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [id, sellerId, name, 'Test product', price, 10, 'Electronics', 'NEW', true]
    );

    return id;
}

async function createTestConversation({ buyerId, sellerId, productId }) {
    const id = uuid();

    await db.query(
        `INSERT INTO conversations (
            id, buyer_id, seller_id, product_id
        ) VALUES ($1, $2, $3, $4)`,
        [id, buyerId, sellerId, productId]
    );

    return id;
}

async function createTestBusiness({ sellerId, sellerEmail }) {
    const businessId = uuid();

    await db.query(
        `INSERT INTO businesses (
            id, seller_account_id, display_name, legal_name, verification_status, status
        ) VALUES ($1, $2, $3, $4, 'UNVERIFIED', 'ACTIVE')`,
        [businessId, sellerId, 'Test Seller Business', 'Test Seller Business']
    );

    await db.query(
        `INSERT INTO business_memberships (
            business_id, user_id, company_email, business_role, status, joined_at
        ) VALUES ($1, $2, $3, 'OWNER', 'ACTIVE', NOW())`,
        [businessId, sellerId, sellerEmail]
    );

    return businessId;
}

function generateToken(userId) {
    return jwt.sign({ id: userId }, JWT_SECRET, { expiresIn: '1h' });
}

async function apiRequest(endpoint, token) {
    const response = await fetch(`${API_BASE}${endpoint}`, {
        headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json',
        },
    });

    if (!response.ok) {
        throw new Error(`API request failed: ${response.status} ${response.statusText}`);
    }

    return response.json();
}

async function apiRequestPublic(endpoint) {
    const response = await fetch(`${API_BASE}${endpoint}`, {
        headers: {
            'Content-Type': 'application/json',
        },
    });

    if (!response.ok) {
        throw new Error(`API request failed: ${response.status} ${response.statusText}`);
    }

    return response.json();
}

describe('Avatar URLs Integration Tests', () => {
    beforeAll(async () => {
        // Create test seller (business)
        testData.sellerEmail = `seller-${uuid()}@test.com`;
        testData.seller = await createTestUser({
            name: 'Test Seller',
            email: testData.sellerEmail,
            role: 'seller',
            sellerType: 'business',
            sellerCanSell: true,
            avatarUrl: null,
        });

        testData.business = await createTestBusiness({
            sellerId: testData.seller,
            sellerEmail: testData.sellerEmail,
        });

        // Create test buyer with avatar
        testData.buyer = await createTestUser({
            name: 'Test Buyer',
            email: `buyer-${uuid()}@test.com`,
            role: 'buyer',
            sellerType: null,
            sellerCanSell: false,
            avatarUrl: 'https://example.com/avatar.jpg',
        });

        // Create test product
        testData.product = await createTestProduct({
            sellerId: testData.seller,
            name: 'Test Product',
            price: 100,
        });

        // Create test conversation
        testData.conversation = await createTestConversation({
            buyerId: testData.buyer,
            sellerId: testData.seller,
            productId: testData.product,
        });
    });

    afterAll(async () => {
        // Cleanup test data
        const userIds = [testData.seller, testData.buyer].filter(Boolean);

        if (userIds.length > 0) {
            await db.query('DELETE FROM conversations WHERE buyer_id = ANY($1) OR seller_id = ANY($1)', [userIds]);
            await db.query(
                `DELETE FROM order_items
                 WHERE order_id IN (SELECT id FROM orders WHERE buyer_id = ANY($1))
                    OR seller_id = ANY($1)
                    OR product_id IN (SELECT id FROM products WHERE seller_id = ANY($1))`,
                [userIds]
            );
            await db.query('DELETE FROM reviews WHERE buyer_id = ANY($1)', [userIds]);
            await db.query('DELETE FROM orders WHERE buyer_id = ANY($1)', [userIds]);
            await db.query('DELETE FROM products WHERE seller_id = ANY($1)', [userIds]);
            await db.query('DELETE FROM users WHERE id = ANY($1)', [userIds]);
        }

        if (testData.business) {
            await db.query('DELETE FROM businesses WHERE id = $1', [testData.business]);
        }

        await db.end();
    });

    describe('GET /api/seller/messages/conversations', () => {
        it('should include buyer_avatar_url in seller conversations list', async () => {
            const sellerToken = generateToken(testData.seller);
            const response = await apiRequest('/api/seller/messages/conversations', sellerToken);

            expect(response.conversations).toBeDefined();
            expect(Array.isArray(response.conversations)).toBe(true);

            const conversation = response.conversations.find(c => c.id === testData.conversation);
            expect(conversation).toBeDefined();
            expect(conversation).toHaveProperty('buyer_avatar_url');
            expect(conversation.buyer_avatar_url).toBe('https://example.com/avatar.jpg');
        });

        it('should handle NULL buyer_avatar_url gracefully', async () => {
            // Create buyer without avatar
            const buyerWithoutAvatar = await createTestUser({
                name: 'Buyer No Avatar',
                email: `buyer-no-avatar-${uuid()}@test.com`,
                role: 'buyer',
                sellerType: null,
                sellerCanSell: false,
                avatarUrl: null,
            });

            const conversationWithoutAvatar = await createTestConversation({
                buyerId: buyerWithoutAvatar,
                sellerId: testData.seller,
                productId: testData.product,
            });

            const sellerToken = generateToken(testData.seller);
            const response = await apiRequest('/api/seller/messages/conversations', sellerToken);

            const conversation = response.conversations.find(c => c.id === conversationWithoutAvatar);
            expect(conversation).toBeDefined();
            expect(conversation).toHaveProperty('buyer_avatar_url');
            expect(conversation.buyer_avatar_url).toBeNull();

            // Cleanup
            await db.query('DELETE FROM conversations WHERE id = $1', [conversationWithoutAvatar]);
            await db.query('DELETE FROM users WHERE id = $1', [buyerWithoutAvatar]);
        });
    });

    describe('GET /api/messages/conversations/:id (Buyer)', () => {
        let messageId;

        beforeAll(async () => {
            // Create a test message from seller
            messageId = uuid();
            await db.query(
                `INSERT INTO messages (id, conversation_id, sender_id, content) VALUES ($1, $2, $3, $4)`,
                [messageId, testData.conversation, testData.seller, 'Test message from seller']
            );
        });

        afterAll(async () => {
            await db.query('DELETE FROM messages WHERE id = $1', [messageId]);
        });

        it('should include sender_avatar_url and sender_name in messages', async () => {
            const buyerToken = generateToken(testData.buyer);
            const response = await apiRequest(`/api/messages/conversations/${testData.conversation}`, buyerToken);

            expect(response.messages).toBeDefined();
            expect(Array.isArray(response.messages)).toBe(true);

            const message = response.messages.find(m => m.id === messageId);
            expect(message).toBeDefined();
            expect(message).toHaveProperty('sender_avatar_url');
            expect(message).toHaveProperty('sender_name');
            expect(message.sender_name).toBe('Test Seller');
            expect(message.sender_avatar_url).toBeNull(); // Seller has no avatar
        });
    });

    describe('GET /api/seller/messages/conversations/:id', () => {
        let messageId;

        beforeAll(async () => {
            // Create a test message from buyer
            messageId = uuid();
            await db.query(
                `INSERT INTO messages (id, conversation_id, sender_id, content) VALUES ($1, $2, $3, $4)`,
                [messageId, testData.conversation, testData.buyer, 'Test message from buyer']
            );
        });

        afterAll(async () => {
            await db.query('DELETE FROM messages WHERE id = $1', [messageId]);
        });

        it('should include sender_avatar_url and sender_name in messages', async () => {
            const sellerToken = generateToken(testData.seller);
            const response = await apiRequest(`/api/seller/messages/conversations/${testData.conversation}`, sellerToken);

            expect(response.messages).toBeDefined();
            expect(Array.isArray(response.messages)).toBe(true);

            const message = response.messages.find(m => m.id === messageId);
            expect(message).toBeDefined();
            expect(message).toHaveProperty('sender_avatar_url');
            expect(message).toHaveProperty('sender_name');
            expect(message.sender_name).toBe('Test Buyer');
            expect(message.sender_avatar_url).toBe('https://example.com/avatar.jpg');
        });
    });

    describe('GET /api/products/:id/reviews', () => {
        let reviewId, orderId;

        beforeAll(async () => {
            // Create a test order first (required for review)
            orderId = `ORD-${Date.now()}-${Math.random().toString(36).substring(7)}`;
            await db.query(
                `INSERT INTO orders (id, buyer_id, subtotal, shipping, escrow_fee, total, status, shipping_address) 
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
                [orderId, testData.buyer, 100.00, 0, 0, 100.00, 'DELIVERED', JSON.stringify({ address: 'Test Address' })]
            );

            // Create a test order item
            await db.query(
                `INSERT INTO order_items (id, order_id, product_id, seller_id, quantity, price) 
                 VALUES ($1, $2, $3, $4, $5, $6)`,
                [uuid(), orderId, testData.product, testData.seller, 1, 100.00]
            );

            // Create a test review from buyer
            reviewId = uuid();
            await db.query(
                `INSERT INTO reviews (id, product_id, order_id, buyer_id, rating, body) VALUES ($1, $2, $3, $4, $5, $6)`,
                [reviewId, testData.product, orderId, testData.buyer, 5, 'Great product!']
            );
        });

        afterAll(async () => {
            await db.query('DELETE FROM reviews WHERE id = $1', [reviewId]);
            await db.query('DELETE FROM order_items WHERE order_id = $1', [orderId]);
            await db.query('DELETE FROM orders WHERE id = $1', [orderId]);
        });

        it('should include avatar_url in product reviews', async () => {
            const response = await apiRequestPublic(`/api/products/${testData.product}/reviews`);

            expect(response.reviews).toBeDefined();
            expect(Array.isArray(response.reviews)).toBe(true);

            const review = response.reviews.find(r => r.id === reviewId);
            expect(review).toBeDefined();
            expect(review).toHaveProperty('avatar_url');
            expect(review).toHaveProperty('userName');
            expect(review.userName).toBe('Test Buyer');
            expect(review.avatar_url).toBe('https://example.com/avatar.jpg');
        });

        it('should handle NULL avatar_url in reviews gracefully', async () => {
            // Create buyer without avatar
            const buyerWithoutAvatar = await createTestUser({
                name: 'Reviewer No Avatar',
                email: `reviewer-no-avatar-${uuid()}@test.com`,
                role: 'buyer',
                sellerType: null,
                sellerCanSell: false,
                avatarUrl: null,
            });

            const orderWithoutAvatar = `ORD-${Date.now()}-${Math.random().toString(36).substring(7)}`;
            await db.query(
                `INSERT INTO orders (id, buyer_id, subtotal, shipping, escrow_fee, total, status, shipping_address) 
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
                [orderWithoutAvatar, buyerWithoutAvatar, 100.00, 0, 0, 100.00, 'DELIVERED', JSON.stringify({ address: 'Test Address' })]
            );

            await db.query(
                `INSERT INTO order_items (id, order_id, product_id, seller_id, quantity, price) 
                 VALUES ($1, $2, $3, $4, $5, $6)`,
                [uuid(), orderWithoutAvatar, testData.product, testData.seller, 1, 100.00]
            );

            const reviewWithoutAvatar = uuid();
            await db.query(
                `INSERT INTO reviews (id, product_id, order_id, buyer_id, rating, body) VALUES ($1, $2, $3, $4, $5, $6)`,
                [reviewWithoutAvatar, testData.product, orderWithoutAvatar, buyerWithoutAvatar, 4, 'Good product']
            );

            const response = await apiRequestPublic(`/api/products/${testData.product}/reviews`);

            const review = response.reviews.find(r => r.id === reviewWithoutAvatar);
            expect(review).toBeDefined();
            expect(review).toHaveProperty('avatar_url');
            expect(review.avatar_url).toBeNull();

            // Cleanup
            await db.query('DELETE FROM reviews WHERE id = $1', [reviewWithoutAvatar]);
            await db.query('DELETE FROM order_items WHERE order_id = $1', [orderWithoutAvatar]);
            await db.query('DELETE FROM orders WHERE id = $1', [orderWithoutAvatar]);
            await db.query('DELETE FROM users WHERE id = $1', [buyerWithoutAvatar]);
        });
    });
});
