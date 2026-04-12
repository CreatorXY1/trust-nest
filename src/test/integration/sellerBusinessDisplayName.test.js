/**
 * Integration Tests: Seller Business Display Name
 * 
 * Tests all 4 modified routes to verify correct seller name resolution:
 * - GET /api/products (listing)
 * - GET /api/products/:id (detail)
 * - GET /api/orders/:id (order items)
 * - GET /api/messages/conversations (conversation list)
 * 
 * Test scenarios:
 * - Qualified business seller with store_name → displays store_name
 * - Unqualified business seller with store_name → displays personal name
 * - Qualified business seller with empty/whitespace store_name → displays personal name
 * - Qualified reseller → displays personal name (no store_name field)
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Pool } from 'pg';
import { v4 as uuid } from 'uuid';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';

// Load environment variables
dotenv.config();

// Database connection - use same config as server.cjs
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

// Test data IDs
let testData = {
    qualifiedBusinessSeller: null,
    unqualifiedBusinessSeller: null,
    qualifiedReseller: null,
    buyer: null,
    products: {},
    orders: {},
    conversations: {},
};

/**
 * Helper: Create a test user
 */
async function createTestUser({ name, email, role, sellerType, sellerCanSell, storeName }) {
    const id = uuid();
    const passwordHash = await bcrypt.hash('testpass123', 12);

    await db.query(
        `INSERT INTO users (
            id, name, email, password_hash, role, seller_type, seller_can_sell, store_name
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [id, name, email, passwordHash, role, sellerType, sellerCanSell, storeName]
    );

    return id;
}

/**
 * Helper: Create a test product
 */
async function createTestProduct({ sellerId, name, price }) {
    const id = uuid();

    await db.query(
        `INSERT INTO products (
            id, seller_id, name, description, price, stock, category, condition, is_active
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [id, sellerId, name, 'Test product description', price, 10, 'Electronics', 'NEW', true]
    );

    return id;
}

/**
 * Helper: Create a test order with items
 */
async function createTestOrder({ buyerId, sellerId, productId }) {
    const orderId = uuid();
    const orderItemId = uuid();

    // Create order
    await db.query(
        `INSERT INTO orders (
            id, buyer_id, subtotal, shipping, escrow_fee, total, status, payment_intent_id, shipping_address
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [orderId, buyerId, 100.00, 0, 0, 100.00, 'PENDING', 'test_pi_' + uuid(), JSON.stringify({ address: 'Test Address' })]
    );

    // Create order item
    await db.query(
        `INSERT INTO order_items (
            id, order_id, product_id, seller_id, quantity, price
        ) VALUES ($1, $2, $3, $4, $5, $6)`,
        [orderItemId, orderId, productId, sellerId, 1, 100.00]
    );

    return orderId;
}

/**
 * Helper: Create a test conversation
 */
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

/**
 * Helper: Generate JWT token for a user
 */
function generateToken(userId, email, role) {
    return jwt.sign(
        { id: userId, email, role },
        JWT_SECRET,
        { expiresIn: '7d' }
    );
}

/**
 * Helper: Make authenticated API request
 */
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

describe('Seller Business Display Name - Integration Tests', () => {
    beforeAll(async () => {
        // Create test users
        testData.qualifiedBusinessSeller = await createTestUser({
            name: 'John Doe',
            email: `qualified-seller-${Date.now()}@test.com`,
            role: 'seller',
            sellerType: 'business',
            sellerCanSell: true,
            storeName: 'TechCorp Store',
        });

        testData.unqualifiedBusinessSeller = await createTestUser({
            name: 'Jane Smith',
            email: `unqualified-seller-${Date.now()}@test.com`,
            role: 'seller',
            sellerType: 'business',
            sellerCanSell: false,
            storeName: 'SmithCo Store',
        });

        testData.qualifiedReseller = await createTestUser({
            name: 'Bob Reseller',
            email: `qualified-reseller-${Date.now()}@test.com`,
            role: 'seller',
            sellerType: 'reseller',
            sellerCanSell: true,
            storeName: null, // Resellers don't have store names
        });

        testData.buyer = await createTestUser({
            name: 'Alice Buyer',
            email: `buyer-${Date.now()}@test.com`,
            role: 'buyer',
            sellerType: null,
            sellerCanSell: false,
            storeName: null,
        });

        // Create test products
        testData.products.qualifiedBusiness = await createTestProduct({
            sellerId: testData.qualifiedBusinessSeller,
            name: 'Product from Qualified Business',
            price: 100.00,
        });

        testData.products.unqualifiedBusiness = await createTestProduct({
            sellerId: testData.unqualifiedBusinessSeller,
            name: 'Product from Unqualified Business',
            price: 150.00,
        });

        testData.products.qualifiedReseller = await createTestProduct({
            sellerId: testData.qualifiedReseller,
            name: 'Product from Qualified Reseller',
            price: 75.00,
        });

        // Create test orders
        testData.orders.qualifiedBusiness = await createTestOrder({
            buyerId: testData.buyer,
            sellerId: testData.qualifiedBusinessSeller,
            productId: testData.products.qualifiedBusiness,
        });

        testData.orders.unqualifiedBusiness = await createTestOrder({
            buyerId: testData.buyer,
            sellerId: testData.unqualifiedBusinessSeller,
            productId: testData.products.unqualifiedBusiness,
        });

        testData.orders.qualifiedReseller = await createTestOrder({
            buyerId: testData.buyer,
            sellerId: testData.qualifiedReseller,
            productId: testData.products.qualifiedReseller,
        });

        // Create test conversations
        testData.conversations.qualifiedBusiness = await createTestConversation({
            buyerId: testData.buyer,
            sellerId: testData.qualifiedBusinessSeller,
            productId: testData.products.qualifiedBusiness,
        });

        testData.conversations.unqualifiedBusiness = await createTestConversation({
            buyerId: testData.buyer,
            sellerId: testData.unqualifiedBusinessSeller,
            productId: testData.products.unqualifiedBusiness,
        });

        testData.conversations.qualifiedReseller = await createTestConversation({
            buyerId: testData.buyer,
            sellerId: testData.qualifiedReseller,
            productId: testData.products.qualifiedReseller,
        });
    });

    afterAll(async () => {
        // Clean up test data
        const userIds = [
            testData.qualifiedBusinessSeller,
            testData.unqualifiedBusinessSeller,
            testData.qualifiedReseller,
            testData.buyer,
        ].filter(Boolean);

        if (userIds.length > 0) {
            await db.query('DELETE FROM conversations WHERE buyer_id = ANY($1) OR seller_id = ANY($1)', [userIds]);
            await db.query('DELETE FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE buyer_id = ANY($1))', [userIds]);
            await db.query('DELETE FROM orders WHERE buyer_id = ANY($1)', [userIds]);
            await db.query('DELETE FROM products WHERE seller_id = ANY($1)', [userIds]);
            await db.query('DELETE FROM users WHERE id = ANY($1)', [userIds]);
        }

        await db.end();
    });

    describe('Route 1: GET /api/products (Product Listing)', () => {
        it('should display store_name for qualified business seller', async () => {
            const response = await apiRequest('/api/products?limit=100', null);

            const product = response.products.find(p => p.id === testData.products.qualifiedBusiness);
            expect(product).toBeDefined();
            expect(product.sellerName).toBe('TechCorp Store');
            expect(product.sellerName).not.toBe('John Doe');
        });

        it('should display personal name for unqualified business seller', async () => {
            const response = await apiRequest('/api/products?limit=100', null);

            const product = response.products.find(p => p.id === testData.products.unqualifiedBusiness);
            expect(product).toBeDefined();
            expect(product.sellerName).toBe('Jane Smith');
            expect(product.sellerName).not.toBe('SmithCo Store');
        });

        it('should display personal name for qualified reseller', async () => {
            const response = await apiRequest('/api/products?limit=100', null);

            const product = response.products.find(p => p.id === testData.products.qualifiedReseller);
            expect(product).toBeDefined();
            expect(product.sellerName).toBe('Bob Reseller');
        });
    });

    describe('Route 2: GET /api/products/:id (Product Detail)', () => {
        it('should display store_name for qualified business seller', async () => {
            const response = await apiRequest(`/api/products/${testData.products.qualifiedBusiness}`, null);

            expect(response.product).toBeDefined();
            expect(response.product.sellerName).toBe('TechCorp Store');
            expect(response.product.sellerName).not.toBe('John Doe');
        });

        it('should display personal name for unqualified business seller', async () => {
            const response = await apiRequest(`/api/products/${testData.products.unqualifiedBusiness}`, null);

            expect(response.product).toBeDefined();
            expect(response.product.sellerName).toBe('Jane Smith');
            expect(response.product.sellerName).not.toBe('SmithCo Store');
        });

        it('should display personal name for qualified reseller', async () => {
            const response = await apiRequest(`/api/products/${testData.products.qualifiedReseller}`, null);

            expect(response.product).toBeDefined();
            expect(response.product.sellerName).toBe('Bob Reseller');
        });
    });

    describe('Route 3: GET /api/orders/:id (Order Detail)', () => {
        let buyerToken;

        beforeAll(() => {
            buyerToken = generateToken(testData.buyer, `buyer-${Date.now()}@test.com`, 'buyer');
        });

        it('should display store_name for qualified business seller in order items', async () => {
            const response = await apiRequest(`/api/orders/${testData.orders.qualifiedBusiness}`, buyerToken);

            expect(response.order).toBeDefined();
            expect(response.order.items).toHaveLength(1);
            expect(response.order.items[0].seller_name).toBe('TechCorp Store');
            expect(response.order.items[0].seller_name).not.toBe('John Doe');
        });

        it('should display personal name for unqualified business seller in order items', async () => {
            const response = await apiRequest(`/api/orders/${testData.orders.unqualifiedBusiness}`, buyerToken);

            expect(response.order).toBeDefined();
            expect(response.order.items).toHaveLength(1);
            expect(response.order.items[0].seller_name).toBe('Jane Smith');
            expect(response.order.items[0].seller_name).not.toBe('SmithCo Store');
        });

        it('should display personal name for qualified reseller in order items', async () => {
            const response = await apiRequest(`/api/orders/${testData.orders.qualifiedReseller}`, buyerToken);

            expect(response.order).toBeDefined();
            expect(response.order.items).toHaveLength(1);
            expect(response.order.items[0].seller_name).toBe('Bob Reseller');
        });
    });

    describe('Route 4: GET /api/messages/conversations (Conversation List)', () => {
        let buyerToken;

        beforeAll(() => {
            buyerToken = generateToken(testData.buyer, `buyer-${Date.now()}@test.com`, 'buyer');
        });

        it('should display store_name for qualified business seller in conversations', async () => {
            const response = await apiRequest('/api/messages/conversations', buyerToken);

            const conversation = response.conversations.find(c => c.id === testData.conversations.qualifiedBusiness);
            expect(conversation).toBeDefined();
            expect(conversation.seller_name).toBe('TechCorp Store');
            expect(conversation.seller_name).not.toBe('John Doe');
        });

        it('should display personal name for unqualified business seller in conversations', async () => {
            const response = await apiRequest('/api/messages/conversations', buyerToken);

            const conversation = response.conversations.find(c => c.id === testData.conversations.unqualifiedBusiness);
            expect(conversation).toBeDefined();
            expect(conversation.seller_name).toBe('Jane Smith');
            expect(conversation.seller_name).not.toBe('SmithCo Store');
        });

        it('should display personal name for qualified reseller in conversations', async () => {
            const response = await apiRequest('/api/messages/conversations', buyerToken);

            const conversation = response.conversations.find(c => c.id === testData.conversations.qualifiedReseller);
            expect(conversation).toBeDefined();
            expect(conversation.seller_name).toBe('Bob Reseller');
        });
    });

    describe('Edge Case: Whitespace-only store_name', () => {
        let whitespaceSellerId;
        let whitespaceProductId;

        beforeAll(async () => {
            // Create seller with whitespace-only store_name
            whitespaceSellerId = await createTestUser({
                name: 'Whitespace Seller',
                email: `whitespace-seller-${Date.now()}@test.com`,
                role: 'seller',
                sellerType: 'business',
                sellerCanSell: true,
                storeName: '   ', // Whitespace only
            });

            whitespaceProductId = await createTestProduct({
                sellerId: whitespaceSellerId,
                name: 'Product with Whitespace Store Name',
                price: 200.00,
            });
        });

        afterAll(async () => {
            if (whitespaceProductId) {
                await db.query('DELETE FROM products WHERE id = $1', [whitespaceProductId]);
            }
            if (whitespaceSellerId) {
                await db.query('DELETE FROM users WHERE id = $1', [whitespaceSellerId]);
            }
        });

        it('should fall back to personal name when store_name is whitespace-only', async () => {
            const response = await apiRequest(`/api/products/${whitespaceProductId}`, null);

            expect(response.product).toBeDefined();
            expect(response.product.sellerName).toBe('Whitespace Seller');
            expect(response.product.sellerName.trim()).not.toBe('');
        });
    });
});
