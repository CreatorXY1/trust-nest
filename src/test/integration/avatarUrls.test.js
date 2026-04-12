/**
 * Integration Tests: Avatar URLs in API Responses
 * 
 * Tests that avatar_url fields are correctly included in API responses:
 * - GET /api/seller/messages/conversations (seller conversations list)
 * - GET /api/messages/conversations/:id (buyer conversation messages)
 * - GET /api/seller/messages/conversations/:id (seller conversation messages)
 * - GET /api/reseller/messages/conversations/:id (reseller conversation messages)
 * - GET /api/products/:id/reviews (product reviews)
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Pool } from 'pg';
import { v4 as uuid } from 'uuid';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';

dotenv.config();

const dbSSL = process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false;
const hasDatabaseUrl = Boolean(process.env.DATABASE_URL?.trim());

const db = new Pool(
    hasDatabaseUrl
        ? {
            connectionString: process.env.DATABASE_URL,
            ssl: dbSSL,
        }
        : {
            host: process.env.PGHOST ?? process.env.DB_HOST ?? 'localhost',
            port: parseInt(process.env.PGPORT ?? process.env.DB_PORT ?? '5432', 10),
            user: process.env.PGUSER ?? process.env.DB_USER ?? 'postgres',
            password: process.env.PGPASSWORD ?? process.env.DB_PASSWORD ?? '',
            database: process.env.PGDATABASE ?? process.env.DB_NAME ?? 'trustnestDB',
            ssl: dbSSL,
        }
);

const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-in-prod';
const API_BASE = process.env.API_BASE || 'http://localhost:4000';

let testData = {
    seller: null,
    buyer: null,
    product: null,
    conversation: null,
};

async function createTestUser({ name, email, role, sellerType, sellerCanSell, avatarUrl }) {
    const id = uuid();
    const passwordHash = await bcrypt.hash('testpass123', 12);

    await db.query(
        `INSERT INTO users (
            id, name, email, password_hash, role, seller_type, seller_can_sell, avatar_url
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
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
        testData.seller = await createTestUser({
            name: 'Test Seller',
            email: `seller-${uuid()}@test.com`,
            role: 'seller',
            sellerType: 'business',
            sellerCanSell: true,
            avatarUrl: null,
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
            await db.query('DELETE FROM products WHERE seller_id = ANY($1)', [userIds]);
            await db.query('DELETE FROM users WHERE id = ANY($1)', [userIds]);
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

    describe('GET /api/reseller/messages/conversations/:id', () => {
        let resellerId, resellerProduct, resellerConversation, messageId;

        beforeAll(async () => {
            // Create test reseller
            resellerId = await createTestUser({
                name: 'Test Reseller',
                email: `reseller-${uuid()}@test.com`,
                role: 'seller',
                sellerType: 'reseller',
                sellerCanSell: true,
                avatarUrl: 'https://example.com/reseller-avatar.jpg',
            });

            // Create reseller product
            resellerProduct = await createTestProduct({
                sellerId: resellerId,
                name: 'Reseller Product',
                price: 50,
            });

            // Create conversation with reseller
            resellerConversation = await createTestConversation({
                buyerId: testData.buyer,
                sellerId: resellerId,
                productId: resellerProduct,
            });

            // Create a test message from buyer
            messageId = uuid();
            await db.query(
                `INSERT INTO messages (id, conversation_id, sender_id, content) VALUES ($1, $2, $3, $4)`,
                [messageId, resellerConversation, testData.buyer, 'Test message to reseller']
            );
        });

        afterAll(async () => {
            await db.query('DELETE FROM messages WHERE id = $1', [messageId]);
            await db.query('DELETE FROM conversations WHERE id = $1', [resellerConversation]);
            await db.query('DELETE FROM products WHERE id = $1', [resellerProduct]);
            await db.query('DELETE FROM users WHERE id = $1', [resellerId]);
        });

        it('should include sender_avatar_url and sender_name in messages', async () => {
            const resellerToken = generateToken(resellerId);
            const response = await apiRequest(`/api/reseller/messages/conversations/${resellerConversation}`, resellerToken);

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
                `INSERT INTO orders (id, buyer_id, seller_id, product_id, quantity, total_price, status) 
                 VALUES ($1, $2, $3, $4, $5, $6, $7)`,
                [orderId, testData.buyer, testData.seller, testData.product, 1, 100, 'delivered']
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
                `INSERT INTO orders (id, buyer_id, seller_id, product_id, quantity, total_price, status) 
                 VALUES ($1, $2, $3, $4, $5, $6, $7)`,
                [orderWithoutAvatar, buyerWithoutAvatar, testData.seller, testData.product, 1, 100, 'delivered']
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
            await db.query('DELETE FROM orders WHERE id = $1', [orderWithoutAvatar]);
            await db.query('DELETE FROM users WHERE id = $1', [buyerWithoutAvatar]);
        });
    });
});
