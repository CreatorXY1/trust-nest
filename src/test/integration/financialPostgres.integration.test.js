import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { EscrowRepository } from '../../../backend/src/repositories/EscrowRepository.cjs';
import { DisputeRepository } from '../../../backend/src/repositories/DisputeRepository.cjs';
import { BuyerRepository } from '../../../backend/src/repositories/BuyerRepository.cjs';
import { EscrowService } from '../../../backend/src/services/EscrowService.cjs';
import { DisputeService } from '../../../backend/src/services/DisputeService.cjs';
import { BuyerService } from '../../../backend/src/services/BuyerService.cjs';
import { normalizeMoney } from '../../../backend/src/utils/escrowHelpers.cjs';

const { Pool } = pg;
const databaseUrl = String(process.env.TEST_DATABASE_URL ?? '').trim();
const suite = databaseUrl ? describe.sequential : describe.skip;
const runPrefix = `phase0d-${randomUUID()}`;
let db;
const createdUsers = [];

function assertSafeTestDatabase(url) {
    const parsed = new URL(url);
    const hostAllowed = new Set(['localhost', '127.0.0.1', '::1', 'postgres']).has(parsed.hostname);
    const databaseName = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
    if (!['postgres:', 'postgresql:'].includes(parsed.protocol) || !hostAllowed || !/trustnest[_-]test$/i.test(databaseName)) {
        throw new Error('Financial PostgreSQL tests require an isolated local trustnest_test database.');
    }
    if (url === String(process.env.DATABASE_URL ?? '').trim()) {
        throw new Error('Financial PostgreSQL tests refuse to use DATABASE_URL as TEST_DATABASE_URL.');
    }
}

function createRedisStub() {
    const values = new Map();
    return {
        async get(key) { return values.get(key) ?? null; },
        async setex(key, _ttl, value) { values.set(key, value); return 'OK'; },
        async del(key) { return values.delete(key) ? 1 : 0; },
    };
}

function createRuntime() {
    const escrowRepository = new EscrowRepository({ db });
    const escrowService = new EscrowService({
        escrowRepository,
        uuid: randomUUID,
        autoReleaseHours: 72,
        largeTransactionThreshold: 50000,
    });
    const appendOrderTrackingEvent = async (client, { orderId, status, note }) => {
        await client.query(
            'INSERT INTO order_tracking (id, order_id, status, note) VALUES ($1, $2, $3, $4)',
            [randomUUID(), orderId, status, note ?? null]
        );
    };
    const buyerRepository = new BuyerRepository({ db });
    const buyerService = new BuyerService({
        buyerRepository,
        uuid: randomUUID,
        stripe: null,
        redis: createRedisStub(),
        qrSigningSecret: 'test-only-qr-signing-secret',
        qrTtlSeconds: 3600,
        normalizeMoney,
        normalizeOrderPaymentMethod: (value) => value,
        buildSyntheticTrackingPoint: () => null,
        appendOrderTrackingEvent,
        recordPaymentHeld: escrowService.recordPaymentHeld.bind(escrowService),
        releaseOrderEscrow: escrowService.releaseOrderEscrow.bind(escrowService),
        uploadFile: async () => 'https://example.invalid/test-file',
        sanitizeText: (value) => String(value ?? ''),
        resolveSenderRole: (user) => user.role,
        updateTrustScoreOnEvent: async () => undefined,
    });
    const disputeService = new DisputeService({
        disputeRepository: new DisputeRepository({ db }),
        escrowService,
        appendOrderTrackingEvent,
        uploadFile: async () => 'https://example.invalid/test-file',
        uuid: randomUUID,
        io: { to: () => ({ emit: () => undefined }) },
    });
    return { escrowRepository, escrowService, buyerService, disputeService };
}

async function createFixture({ amount = 1000, status = 'PENDING', hold = true } = {}) {
    const buyerId = randomUUID();
    const sellerId = randomUUID();
    const adminId = randomUUID();
    const buyerEmail = `${runPrefix}-${buyerId}@test.invalid`;
    const sellerEmail = `${runPrefix}-${sellerId}@test.invalid`;
    const adminEmail = `${runPrefix}-${adminId}@test.invalid`;
    createdUsers.push(buyerEmail, sellerEmail, adminEmail);

    await db.query(
        `INSERT INTO users (id, name, email, password_hash, role)
         VALUES ($1, 'Phase 0D Buyer', $2, 'test-only', 'buyer')`,
        [buyerId, buyerEmail]
    );
    await db.query(
        `INSERT INTO users (id, name, email, password_hash, role, seller_type, seller_can_sell, store_name)
         VALUES ($1, 'Phase 0D Seller', $2, 'test-only', 'seller', 'business', TRUE, 'Phase 0D Test Store')`,
        [sellerId, sellerEmail]
    );
    await db.query(
        `INSERT INTO users (id, name, email, password_hash, role, admin_role, admin_department)
         VALUES ($1, 'Phase 0D Admin', $2, 'test-only', 'admin', 'DISPUTE_RESOLUTION_SPECIALIST', 'BUYER_SUPPORT_AND_CUSTOMER_SERVICE')`,
        [adminId, adminEmail]
    );

    const productId = randomUUID();
    const orderId = `${runPrefix}-${randomUUID()}`;
    await db.query(
        `INSERT INTO products (id, seller_id, name, price, stock, category, condition, is_active)
         VALUES ($1, $2, 'Phase 0D Test Product', $3, 10, 'Test', 'NEW', TRUE)`,
        [productId, sellerId, amount]
    );
    await db.query(
        `INSERT INTO orders (id, buyer_id, status, subtotal, total, shipping_address, payment_method)
         VALUES ($1, $2, $3, $4, $4, $5::jsonb, 'CARD')`,
        [orderId, buyerId, status, amount, JSON.stringify({ city: 'Test City', country: 'Philippines' })]
    );
    await db.query(
        `INSERT INTO order_items (id, order_id, product_id, seller_id, quantity, price)
         VALUES ($1, $2, $3, $4, 1, $5)`,
        [randomUUID(), orderId, productId, sellerId, amount]
    );

    const runtime = createRuntime();
    const order = (await db.query('SELECT * FROM orders WHERE id = $1', [orderId])).rows[0];
    if (hold) {
        await runtime.escrowRepository.withTransaction((client) => runtime.escrowService.recordPaymentHeld(client, order, {
            performedBy: buyerId,
            ip: '127.0.0.1',
            userAgent: 'phase0d-postgres-test',
        }));
    }
    return { ...runtime, buyerId, sellerId, adminId, order, orderId };
}

async function createAdditionalOrder({ sellerId, buyerId, amount, status = 'PENDING' }) {
    const productId = randomUUID();
    const orderId = `${runPrefix}-${randomUUID()}`;
    await db.query(
        `INSERT INTO products (id, seller_id, name, price, stock, category, condition, is_active)
         VALUES ($1, $2, 'Phase 0D Additional Test Product', $3, 10, 'Test', 'NEW', TRUE)`,
        [productId, sellerId, amount]
    );
    await db.query(
        `INSERT INTO orders (id, buyer_id, status, subtotal, total, shipping_address, payment_method)
         VALUES ($1, $2, $3, $4, $4, $5::jsonb, 'CARD')`,
        [orderId, buyerId, status, amount, JSON.stringify({ city: 'Test City', country: 'Philippines' })]
    );
    await db.query(
        `INSERT INTO order_items (id, order_id, product_id, seller_id, quantity, price)
         VALUES ($1, $2, $3, $4, 1, $5)`,
        [randomUUID(), orderId, productId, sellerId, amount]
    );
    return (await db.query('SELECT * FROM orders WHERE id = $1', [orderId])).rows[0];
}

async function readFinancialState(orderId, sellerId) {
    const [payment, wallet, ledger, audit, settlements] = await Promise.all([
        db.query('SELECT * FROM escrow_payments WHERE order_id=$1 AND seller_id=$2', [orderId, sellerId]),
        db.query('SELECT * FROM seller_wallets WHERE seller_id=$1', [sellerId]),
        db.query('SELECT * FROM escrow_ledger WHERE order_id=$1 ORDER BY created_at, id', [orderId]),
        db.query('SELECT * FROM audit_trail WHERE order_id=$1 ORDER BY created_at, id', [orderId]),
        db.query('SELECT * FROM settlement_releases WHERE order_id=$1 ORDER BY created_at, id', [orderId]),
    ]);
    return {
        payment: payment.rows[0],
        wallet: wallet.rows[0],
        ledger: ledger.rows,
        audit: audit.rows,
        settlements: settlements.rows,
    };
}

suite('Phase 0D PostgreSQL financial integration', () => {
    beforeAll(async () => {
        assertSafeTestDatabase(databaseUrl);
        db = new Pool({ connectionString: databaseUrl, max: 8 });
        await db.query('SELECT 1');
        const schemaCheck = await db.query(`
            SELECT COUNT(*)::int AS count
              FROM information_schema.tables
             WHERE table_schema = 'public'
               AND table_name IN ('orders', 'seller_wallets', 'escrow_payments', 'escrow_ledger', 'audit_trail')
        `);
        expect(schemaCheck.rows[0].count).toBe(5);
    });

    afterEach(async () => {
        const emails = createdUsers.splice(0);
        if (!emails.length) return;

        await db.query('BEGIN');
        try {
            const users = await db.query('SELECT id FROM users WHERE email = ANY($1::text[])', [emails]);
            const userIds = users.rows.map(({ id }) => id);
            if (userIds.length) {
                const orders = await db.query('SELECT id FROM orders WHERE buyer_id = ANY($1::uuid[])', [userIds]);
                const orderIds = orders.rows.map(({ id }) => id);
                if (orderIds.length) {
                    await db.query('DELETE FROM order_items WHERE order_id = ANY($1::text[])', [orderIds]);
                    await db.query('DELETE FROM orders WHERE id = ANY($1::text[])', [orderIds]);
                }
                await db.query('DELETE FROM products WHERE seller_id = ANY($1::uuid[])', [userIds]);
                // dispute_resolutions.resolved_by intentionally uses ON DELETE RESTRICT;
                // remove fixture resolutions before deleting their resolved-by users.
                await db.query('DELETE FROM dispute_resolutions WHERE resolved_by = ANY($1::uuid[])', [userIds]);
                await db.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [userIds]);
            }
            await db.query('COMMIT');
        } catch (error) {
            await db.query('ROLLBACK');
            throw error;
        }
    });

    afterAll(async () => {
        await db?.end();
    });

    it('validates payment hold, partial refunds, multiple partial refunds, full refund, ledger, audit, and wallet integrity', async () => {
        const env = await createFixture({ amount: 1000 });
        await env.escrowRepository.withTransaction((client) => env.escrowService.refundEscrowPayment(client, env.order, env.sellerId, 200, 'PARTIAL', {
            performedBy: env.adminId, ip: '127.0.0.1', userAgent: 'phase0d', reason: 'First partial refund',
        }));
        await env.escrowRepository.withTransaction((client) => env.escrowService.refundEscrowPayment(client, env.order, env.sellerId, 125, 'PARTIAL', {
            performedBy: env.adminId, ip: '127.0.0.1', userAgent: 'phase0d', reason: 'Second partial refund',
        }));
        await env.escrowRepository.withTransaction((client) => env.escrowService.refundEscrowPayment(client, env.order, env.sellerId, 675, 'FULL', {
            performedBy: env.adminId, ip: '127.0.0.1', userAgent: 'phase0d', reason: 'Remaining full refund',
        }));

        const state = await readFinancialState(env.orderId, env.sellerId);
        expect(state.payment).toMatchObject({ financial_state: 'REFUNDED', refunded_amount: '1000.00' });
        expect(state.wallet).toMatchObject({ held_balance: '0.00', refunded_balance: '1000.00' });
        expect(state.ledger.map((row) => row.transaction_type)).toEqual(['PAYMENT_HELD', 'PARTIAL_REFUND', 'PARTIAL_REFUND', 'REFUND']);
        expect(state.audit.map((row) => row.action)).toEqual(['PAYMENT_HELD', 'REFUND_ISSUED', 'REFUND_ISSUED', 'REFUND_ISSUED']);
        expect(state.ledger.at(-1).balance_after).toBe('0.00');
    });

    it('reproduces consecutive PostgreSQL numeric holds without wallet or ledger corruption', async () => {
        const first = await createFixture({ amount: '100.00' });
        const secondOrder = await createAdditionalOrder({ sellerId: first.sellerId, buyerId: first.buyerId, amount: '100.00' });
        const thirdOrder = await createAdditionalOrder({ sellerId: first.sellerId, buyerId: first.buyerId, amount: '50.25' });

        await first.escrowRepository.withTransaction((client) => first.escrowService.recordPaymentHeld(client, secondOrder, {
            performedBy: first.buyerId, ip: '127.0.0.1', userAgent: 'p1.1-fix-two-hold-test',
        }));
        await first.escrowRepository.withTransaction((client) => first.escrowService.recordPaymentHeld(client, thirdOrder, {
            performedBy: first.buyerId, ip: '127.0.0.1', userAgent: 'p1.1-fix-three-hold-test',
        }));

        const walletAfterHolds = (await db.query('SELECT held_balance, available_balance, released_balance, refunded_balance FROM seller_wallets WHERE seller_id=$1', [first.sellerId])).rows[0];
        const secondState = await readFinancialState(secondOrder.id, first.sellerId);
        const thirdState = await readFinancialState(thirdOrder.id, first.sellerId);
        expect(walletAfterHolds).toMatchObject({ held_balance: '250.25', available_balance: '0.00', released_balance: '0.00', refunded_balance: '0.00' });
        expect(secondState.payment).toMatchObject({ amount: '100.00', financial_state: 'HELD' });
        expect(secondState.ledger.find((row) => row.transaction_type === 'PAYMENT_HELD')).toMatchObject({ amount: '100.00', balance_before: '100.00', balance_after: '200.00' });
        expect(secondState.audit.find((row) => row.action === 'PAYMENT_HELD')).toMatchObject({ amount: '100.00' });
        expect(thirdState.payment).toMatchObject({ amount: '50.25', financial_state: 'HELD' });
        expect(thirdState.ledger.find((row) => row.transaction_type === 'PAYMENT_HELD')).toMatchObject({ amount: '50.25', balance_before: '200.00', balance_after: '250.25' });

        await first.escrowRepository.withTransaction((client) => first.escrowService.releaseEscrowPayment(client, thirdOrder, first.sellerId, null, 'MANUAL', {
            performedBy: first.buyerId, ip: '127.0.0.1', userAgent: 'p1.1-fix-release-test',
        }));
        await first.escrowRepository.withTransaction((client) => first.escrowService.refundEscrowPayment(client, first.order, first.sellerId, 0, 'FULL', {
            performedBy: first.adminId, ip: '127.0.0.1', userAgent: 'p1.1-fix-refund-test', reason: 'P1.1-FIX runtime refund',
        }));
        await first.escrowRepository.withTransaction((client) => first.escrowService.refundEscrowPayment(client, secondOrder, first.sellerId, 0, 'FULL', {
            performedBy: first.adminId, ip: '127.0.0.1', userAgent: 'p1.1-fix-refund-test', reason: 'P1.1-FIX runtime refund',
        }));

        const walletAfterSettlement = (await db.query('SELECT held_balance, available_balance, released_balance, refunded_balance FROM seller_wallets WHERE seller_id=$1', [first.sellerId])).rows[0];
        expect(walletAfterSettlement).toMatchObject({ held_balance: '0.00', available_balance: '50.25', released_balance: '50.25', refunded_balance: '200.00' });
    });

    it('validates manual release, QR release, and automatic release', async () => {
        const manual = await createFixture({ amount: 450 });
        await manual.escrowRepository.withTransaction((client) => manual.escrowService.releaseOrderEscrow(client, manual.order, 'MANUAL', {
            performedBy: manual.buyerId, ip: '127.0.0.1', userAgent: 'manual-test',
        }));
        expect((await readFinancialState(manual.orderId, manual.sellerId)).settlements[0].release_method).toBe('MANUAL');

        const qr = await createFixture({ amount: 275, status: 'OUT_FOR_DELIVERY' });
        const { qrData: qrPayload } = await qr.buyerService.getQr(qr.orderId, qr.buyerId);
        await qr.buyerService.verifyQr({ qrPayload, userId: qr.buyerId, ip: '127.0.0.1', userAgent: 'qr-test' });
        const qrState = await readFinancialState(qr.orderId, qr.sellerId);
        expect(qrState.payment.financial_state).toBe('RELEASED');
        expect(qrState.settlements[0].release_method).toBe('MANUAL');

        const automatic = await createFixture({ amount: 700, status: 'DELIVERED' });
        const timestampClient = await db.connect();
        try {
            await timestampClient.query('BEGIN');
            await timestampClient.query('ALTER TABLE orders DISABLE TRIGGER trg_orders_updated_at');
            await timestampClient.query("UPDATE orders SET updated_at = NOW() - INTERVAL '96 hours' WHERE id = $1", [automatic.orderId]);
            await timestampClient.query('ALTER TABLE orders ENABLE TRIGGER trg_orders_updated_at');
            await timestampClient.query('COMMIT');
        } catch (error) {
            await timestampClient.query('ROLLBACK');
            throw error;
        } finally {
            timestampClient.release();
        }
        const eligible = await db.query(
            "SELECT o.id FROM orders o JOIN escrow_payments ep ON ep.order_id = o.id WHERE o.id = $1 AND o.status IN ('DELIVERED', 'HANDOVER_VERIFIED') AND o.updated_at <= NOW() - INTERVAL '72 hours' AND ep.financial_state IN ('HELD', 'PENDING_RELEASE', 'PARTIALLY_REFUNDED')",
            [automatic.orderId]
        );
        expect(eligible.rows).toHaveLength(1);
        const { createReleaseEscrowJob } = await import('../../../backend/jobs/escrowRelease.cjs');
        const job = createReleaseEscrowJob({
            db,
            releaseOrderEscrow: automatic.escrowService.releaseOrderEscrow.bind(automatic.escrowService),
            formatError: (error) => error.message,
            ESCROW_AUTO_RELEASE_HOURS: 72,
        });
        await job();
        expect((await readFinancialState(automatic.orderId, automatic.sellerId)).settlements[0].release_method).toBe('AUTO');
    });

    it('rejects PostgreSQL-backed QR authorization attacks without financial mutation or replay effects', async () => {
        const env = await createFixture({ amount: 325, status: 'OUT_FOR_DELIVERY' });
        const { qrData } = await env.buyerService.getQr(env.orderId, env.buyerId);
        const [signedBody, signature] = qrData.split('.');
        const signedPayload = JSON.parse(Buffer.from(signedBody, 'base64url').toString('utf8'));
        const forgedBuyerQr = `${Buffer.from(JSON.stringify({ ...signedPayload, buyerId: randomUUID() })).toString('base64url')}.${signature}`;
        const forgedOrderQr = `${Buffer.from(JSON.stringify({ ...signedPayload, orderId: `${env.orderId}-forged` })).toString('base64url')}.${signature}`;
        const before = {
            order: (await db.query('SELECT * FROM orders WHERE id = $1', [env.orderId])).rows[0],
            financial: await readFinancialState(env.orderId, env.sellerId),
        };

        await expect(env.buyerService.verifyQr({ qrPayload: qrData, userId: randomUUID() }))
            .rejects.toMatchObject({ status: 403 });
        await expect(env.buyerService.verifyQr({ qrPayload: forgedBuyerQr, userId: env.buyerId }))
            .rejects.toMatchObject({ status: 400 });
        await expect(env.buyerService.verifyQr({ qrPayload: forgedOrderQr, userId: env.buyerId }))
            .rejects.toMatchObject({ status: 400 });
        await expect(env.buyerService.verifyQr({ qrPayload: 'not-a-qr', userId: env.buyerId }))
            .rejects.toMatchObject({ status: 400 });

        expect({
            order: (await db.query('SELECT * FROM orders WHERE id = $1', [env.orderId])).rows[0],
            financial: await readFinancialState(env.orderId, env.sellerId),
        }).toEqual(before);

        await env.buyerService.verifyQr({ qrPayload: qrData, userId: env.buyerId });
        await expect(env.buyerService.verifyQr({ qrPayload: qrData, userId: env.buyerId }))
            .rejects.toMatchObject({ status: expect.any(Number) });
        expect((await readFinancialState(env.orderId, env.sellerId)).settlements).toHaveLength(1);
    });

    it('validates admin force-release and duplicate release idempotency', async () => {
        const env = await createFixture({ amount: 600 });
        const first = await env.escrowService.releaseOrderEscrowFromAdmin({ orderId: env.orderId, sellerId: env.sellerId, userId: env.adminId, ip: '127.0.0.1', userAgent: 'admin-test' });
        const second = await env.escrowService.releaseOrderEscrowFromAdmin({ orderId: env.orderId, sellerId: env.sellerId, userId: env.adminId, ip: '127.0.0.1', userAgent: 'admin-test' });
        expect(first.releases[0].amount).toBe('600.00');
        expect(second.releases[0]).toBeNull();
        expect((await readFinancialState(env.orderId, env.sellerId)).settlements).toHaveLength(1);
    });

    it('validates PostgreSQL row locks under concurrent release', async () => {
        const env = await createFixture({ amount: 900 });
        const context = { performedBy: env.adminId, ip: '127.0.0.1', userAgent: 'concurrency-test' };
        const results = await Promise.all([
            env.escrowRepository.withTransaction((client) => env.escrowService.releaseOrderEscrow(client, env.order, 'MANUAL', context)),
            env.escrowRepository.withTransaction((client) => env.escrowService.releaseOrderEscrow(client, env.order, 'MANUAL', context)),
        ]);
        expect(results.flat()).toHaveLength(1);
        expect((await readFinancialState(env.orderId, env.sellerId)).settlements).toHaveLength(1);
        expect((await readFinancialState(env.orderId, env.sellerId)).wallet.held_balance).toBe('0.00');
    });

    it('validates dispute freeze, seller-wins unfreeze, and buyer-wins refund', async () => {
        const sellerWins = await createFixture({ amount: 500 });
        const dispute = await sellerWins.disputeService.createDispute({ orderId: sellerWins.orderId, category: 'DAMAGED_PRODUCT', description: 'Test dispute', requestedResolution: 'REFUND', userId: sellerWins.buyerId, ip: '127.0.0.1', userAgent: 'dispute-test' });
        expect((await readFinancialState(sellerWins.orderId, sellerWins.sellerId)).payment.financial_state).toBe('FROZEN');
        await sellerWins.disputeService.resolveDispute({ disputeId: dispute.disputeId, resolutionType: 'SELLER_WINS', decisionSummary: 'Seller evidence accepted', refundAmount: 0, adminId: sellerWins.adminId, adminRole: 'DISPUTE_RESOLUTION_SPECIALIST', ip: '127.0.0.1', userAgent: 'dispute-admin' });
        const sellerState = await readFinancialState(sellerWins.orderId, sellerWins.sellerId);
        expect(sellerState.payment.financial_state).toBe('HELD');
        expect(sellerState.ledger.at(-1).transaction_type).toBe('ADJUSTMENT');
        expect(sellerState.audit.at(-1).action).toBe('ESCROW_UNFROZEN');

        const buyerWins = await createFixture({ amount: 800 });
        const buyerDispute = await buyerWins.disputeService.createDispute({ orderId: buyerWins.orderId, category: 'DAMAGED_PRODUCT', description: 'Test refund dispute', requestedResolution: 'REFUND', userId: buyerWins.buyerId, ip: '127.0.0.1', userAgent: 'dispute-test' });
        await buyerWins.disputeService.resolveDispute({ disputeId: buyerDispute.disputeId, resolutionType: 'BUYER_WINS', decisionSummary: 'Buyer evidence accepted', refundAmount: 800, adminId: buyerWins.adminId, adminRole: 'DISPUTE_RESOLUTION_SPECIALIST', ip: '127.0.0.1', userAgent: 'dispute-admin' });
        expect((await readFinancialState(buyerWins.orderId, buyerWins.sellerId)).payment.financial_state).toBe('REFUNDED');
    });

    it('validates admin dispute listing/detail persistence and duplicate resolution safety', async () => {
        const env = await createFixture({ amount: 400 });
        const dispute = await env.disputeService.createDispute({
            orderId: env.orderId,
            category: 'DAMAGED_PRODUCT',
            description: 'Admin listing and detail test',
            requestedResolution: 'REFUND',
            userId: env.buyerId,
        });

        const listed = await env.disputeService.listAdminDisputes('', 100);
        expect(listed.find((row) => row.id === dispute.disputeId)).toMatchObject({
            id: dispute.disputeId,
            order_id: env.orderId,
            status: 'OPEN',
            resolution_note: null,
        });
        const detail = await env.disputeService.getDisputeDetails(dispute.disputeId, env.adminId, 'admin');
        expect(detail.dispute).toMatchObject({ id: dispute.disputeId, order_id: env.orderId, status: 'OPEN' });
        expect(detail.resolutions).toHaveLength(0);

        await env.disputeService.resolveDispute({
            disputeId: dispute.disputeId,
            resolutionType: 'BUYER_WINS',
            decisionSummary: 'PostgreSQL persistence test',
            refundAmount: 400,
            adminId: env.adminId,
            adminRole: 'DISPUTE_RESOLUTION_SPECIALIST',
            ip: '127.0.0.1',
            userAgent: 'dispute-admin',
        });
        const financialCounts = await readFinancialState(env.orderId, env.sellerId);

        await expect(env.disputeService.resolveDispute({
            disputeId: dispute.disputeId,
            resolutionType: 'BUYER_WINS',
            decisionSummary: 'Duplicate PostgreSQL resolution',
            refundAmount: 400,
            adminId: env.adminId,
            adminRole: 'DISPUTE_RESOLUTION_SPECIALIST',
        })).rejects.toMatchObject({ status: 409 });

        expect(await readFinancialState(env.orderId, env.sellerId)).toEqual(financialCounts);
        const resolvedDetail = await env.disputeService.getDisputeDetails(dispute.disputeId, env.adminId, 'admin');
        expect(resolvedDetail.dispute).toMatchObject({ id: dispute.disputeId, status: 'RESOLVED' });
        expect(resolvedDetail.resolutions).toHaveLength(1);
    });

    it('validates transaction rollback without leaving financial rows behind', async () => {
        const env = await createFixture({ amount: 300, hold: false });
        await expect(env.escrowRepository.withTransaction(async (client) => {
            await env.escrowService.recordPaymentHeld(client, env.order, { performedBy: env.buyerId, ip: '127.0.0.1', userAgent: 'rollback-test' });
            throw new Error('intentional rollback');
        })).rejects.toThrow('intentional rollback');
        const state = await readFinancialState(env.orderId, env.sellerId);
        expect(state.payment).toBeUndefined();
        expect(state.wallet).toBeUndefined();
        expect(state.ledger).toHaveLength(0);
        expect(state.audit).toHaveLength(0);
    });
});
