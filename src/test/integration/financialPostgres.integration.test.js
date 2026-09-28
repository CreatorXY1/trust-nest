import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { EscrowRepository } from '../../../backend/src/repositories/EscrowRepository.cjs';
import { DisputeRepository } from '../../../backend/src/repositories/DisputeRepository.cjs';
import { BuyerRepository } from '../../../backend/src/repositories/BuyerRepository.cjs';
import { OrderRepository } from '../../../backend/src/repositories/OrderRepository.cjs';
import { EscrowService } from '../../../backend/src/services/EscrowService.cjs';
import { DisputeService } from '../../../backend/src/services/DisputeService.cjs';
import { OrderService } from '../../../backend/src/services/OrderService.cjs';
import { OrderStateService } from '../../../backend/src/services/OrderStateService.cjs';
import { OrderStateRepository } from '../../../backend/src/repositories/OrderStateRepository.cjs';
import { DeliveryTaskRepository } from '../../../backend/src/repositories/DeliveryTaskRepository.cjs';
import { DeliveryCorrectionAuditRepository } from '../../../backend/src/repositories/DeliveryCorrectionAuditRepository.cjs';
import { BuyerService } from '../../../backend/src/services/BuyerService.cjs';
import { normalizeMoney } from '../../../backend/src/utils/escrowHelpers.cjs';

const { Pool } = pg;
const databaseUrl = String(process.env.TEST_DATABASE_URL ?? '').trim();
const suite = databaseUrl ? describe.sequential : describe.skip;
const runPrefix = `phase0d-${randomUUID()}`;
let db;
const createdUsers = [];
const createdBusinesses = [];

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
        orderStateService: new OrderStateService({ repository: new OrderStateRepository() }),
        deliveryTaskRepository: new DeliveryTaskRepository(),
        deliveryCorrectionAuditRepository: new DeliveryCorrectionAuditRepository(),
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
    await db.query("UPDATE users SET verification_status = 'VERIFIED' WHERE id = $1", [sellerId]);
    await db.query(
        `INSERT INTO users (id, name, email, password_hash, role, admin_role, admin_department)
         VALUES ($1, 'Phase 0D Admin', $2, 'test-only', 'admin', 'ADMIN', NULL)`,
        [adminId, adminEmail]
    );

    const productId = randomUUID();
    const orderId = `${runPrefix}-${randomUUID()}`;
    const businessId = randomUUID();
    createdBusinesses.push(businessId);
    await db.query(
        `INSERT INTO businesses (id, seller_account_id, display_name, verification_status, status)
         VALUES ($1, $2, 'Phase 0D Test Business', 'VERIFIED', 'ACTIVE')`,
        [businessId, sellerId]
    );
    await db.query(
        `INSERT INTO products (id, seller_id, name, price, stock, category, condition, is_active, product_origin)
         VALUES ($1, $2, 'Phase 0D Test Product', $3, 10, 'Test', 'NEW', TRUE, 'LEGACY_SELLER')`,
        [productId, sellerId, amount]
    );
    await db.query(
        `INSERT INTO orders (id, buyer_id, status, subtotal, total, shipping_address, payment_method)
         VALUES ($1, $2, $3, $4, $4, $5::jsonb, 'CARD')`,
        [orderId, buyerId, status, amount, JSON.stringify({ city: 'Test City', country: 'Philippines' })]
    );
    await db.query(
        `INSERT INTO order_items (id, order_id, product_id, seller_id, business_id, quantity, price)
         VALUES ($1, $2, $3, $4, $5, 1, $6)`,
        [randomUUID(), orderId, productId, sellerId, businessId, amount]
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
    return { ...runtime, buyerId, sellerId, adminId, businessId, order, orderId };
}

async function createBuyerIdentityFixture({ businessCount = 1, businessStatus = 'ACTIVE', productOrigin = 'LEGACY_SELLER' } = {}) {
    const buyerId = randomUUID();
    const sellerId = randomUUID();
    const buyerEmail = `${runPrefix}-${buyerId}@test.invalid`;
    const sellerEmail = `${runPrefix}-${sellerId}@test.invalid`;
    createdUsers.push(buyerEmail, sellerEmail);
    await db.query(
        `INSERT INTO users (id,name,email,password_hash,role)
         VALUES ($1,'Job 2.12 Buyer',$2,'test-only','buyer')`,
        [buyerId, buyerEmail]
    );
    await db.query(
        `INSERT INTO users (id,name,email,password_hash,role,seller_type,seller_can_sell,verification_status)
         VALUES ($1,'Job 2.12 Seller',$2,'test-only','seller','business',TRUE,'VERIFIED')`,
        [sellerId, sellerEmail]
    );
    const businessIds = Array.from({ length: businessCount }, () => randomUUID());
    createdBusinesses.push(...businessIds);
    for (const [index, businessId] of businessIds.entries()) {
        await db.query(
            `INSERT INTO businesses (id,seller_account_id,display_name,verification_status,status)
             VALUES ($1,$2,$3,'VERIFIED',$4)`,
            [businessId, sellerId, `Job 2.12 Business ${index + 1}`, businessStatus]
        );
    }
    const productId = randomUUID();
    await db.query(
        `INSERT INTO products (id,seller_id,name,price,stock,category,condition,is_active,product_origin)
         VALUES ($1,$2,'Job 2.12 Product',125,4,'Test','NEW',TRUE,$3)`,
        [productId, sellerId, productOrigin]
    );
    return { ...createRuntime(), buyerId, sellerId, productId, businessIds };
}

function createOrderService({ appendOrderTrackingEvent, orderRepository, orderStateService } = {}) {
    const repository = orderRepository ?? new OrderRepository({ db });
    return new OrderService({
        orderRepository: repository,
        appendOrderTrackingEvent: appendOrderTrackingEvent ?? (async (client, { orderId, status, note }) => {
            await client.query(
                'INSERT INTO order_tracking (id,order_id,status,note) VALUES ($1,$2,$3,$4)',
                [randomUUID(), orderId, status, note ?? null]
            );
        }),
        releaseOrderEscrow: async () => undefined,
        freezeOrderEscrow: async () => undefined,
        refundOrderPayments: async () => undefined,
        orderStateService: orderStateService ?? new OrderStateService({ repository: new OrderStateRepository() }),
        deliveryTaskRepository: new DeliveryTaskRepository(),
        deliveryCorrectionAuditRepository: new DeliveryCorrectionAuditRepository(),
        uuid: randomUUID,
    });
}

function deferred() {
    let resolve;
    let reject;
    const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
    return { promise, resolve, reject };
}

async function waitUntilBlocked(waitingPid, blockerPid) {
    for (let attempt = 0; attempt < 200; attempt += 1) {
        const result = await db.query(
            'SELECT $2::int = ANY(pg_blocking_pids($1::int)) AS blocked',
            [waitingPid, blockerPid]
        );
        if (result.rows[0]?.blocked === true) return;
        await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error(`PostgreSQL backend ${waitingPid} did not block on ${blockerPid}.`);
}

async function insertTaskUnderSharedOrderLock(client, orderId, businessId) {
    const orderStateService = new OrderStateService({ repository: new OrderStateRepository() });
    const taskRepository = new DeliveryTaskRepository();
    const order = await orderStateService.lockOrder(client, orderId);
    if (!order || !['SHIPPED', 'OUT_FOR_DELIVERY'].includes(order.status)) {
        const error = new Error('Order is no longer eligible for task creation.');
        error.status = 409;
        throw error;
    }
    if (await taskRepository.hasTaskForOrder(client, orderId)) {
        const error = new Error('A delivery task already exists for this order.');
        error.status = 409;
        throw error;
    }
    await client.query(
        `INSERT INTO delivery_tasks (business_id, order_id, obligation_key)
         VALUES ($1, $2, 'standard_delivery')`,
        [businessId, orderId]
    );
}

function pauseTransactionCommit(repository) {
    const workFinished = deferred();
    const allowCommit = deferred();
    repository.withTransaction = async (work) => {
        const client = await db.connect();
        try {
            await client.query('BEGIN');
            const pid = Number((await client.query('SELECT pg_backend_pid() AS pid')).rows[0].pid);
            const result = await work(client);
            workFinished.resolve(pid);
            await allowCommit.promise;
            await client.query('COMMIT');
            return result;
        } catch (error) {
            workFinished.reject(error);
            try { await client.query('ROLLBACK'); } catch {}
            throw error;
        } finally {
            client.release();
        }
    };
    return { workFinished, allowCommit };
}

async function createOpenDisputeRow(env) {
    const disputeId = randomUUID();
    await db.query(
        `INSERT INTO disputes (id,order_id,buyer_id,seller_id,status,category,description,requested_resolution)
         VALUES ($1,$2,$3,$4,'OPEN','DAMAGED_PRODUCT','Job 2.12 serialization fixture','REFUND')`,
        [disputeId, env.orderId, env.buyerId, env.sellerId]
    );
    return disputeId;
}

async function runLegacyDeliveredCorrection(env, writer, disputeId, { orderRepository, orderStateService } = {}) {
    if (writer === 'A') {
        return createOrderService({ orderRepository, orderStateService }).updateAdminOrderStatus({
            orderId: env.orderId,
            status: 'DELIVERED',
            note: 'Concurrency correction reason',
            user: { id: env.adminId },
            requestId: randomUUID(),
        });
    }
    if (writer === 'B') {
        return env.disputeService.resolveDispute({
            disputeId,
            resolutionType: 'SELLER_WINS',
            decisionSummary: 'Seller evidence accepted',
            correctionReason: 'Concurrency correction reason',
            refundAmount: 0,
            adminId: env.adminId,
            adminRole: 'ADMIN',
            requestId: randomUUID(),
        });
    }
    return env.disputeService.updateDisputeAdminStatus({
        disputeId,
        status: 'RESOLVED',
        resolutionNote: 'Concurrency dispute resolution',
        reason: 'Concurrency correction reason',
        orderStatus: 'DELIVERED',
        adminId: env.adminId,
        adminRole: 'ADMIN',
        requestId: randomUUID(),
    });
}

async function createAdditionalOrder({ sellerId, buyerId, amount, status = 'PENDING' }) {
    const productId = randomUUID();
    const orderId = `${runPrefix}-${randomUUID()}`;
    await db.query(
        `INSERT INTO products (id, seller_id, name, price, stock, category, condition, is_active, product_origin)
         VALUES ($1, $2, 'Phase 0D Additional Test Product', $3, 10, 'Test', 'NEW', TRUE, 'LEGACY_SELLER')`,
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

    it('persists business identity derived from the locked seller through real PostgreSQL order creation', async () => {
        const env = await createBuyerIdentityFixture();
        const checkoutKey = `${runPrefix}-${randomUUID()}`;
        const created = await env.buyerService.createOrder({
            userId: env.buyerId,
            checkoutKey,
            items: [{ productId: env.productId, quantity: 1 }],
            shippingAddress: { city: 'Davao City', country: 'Philippines' },
            paymentMethod: 'CARD',
        });
        const result = await db.query(
            `SELECT oi.seller_id, oi.business_id, b.seller_account_id
               FROM order_items oi
               JOIN businesses b ON b.id = oi.business_id
              WHERE oi.order_id = $1`,
            [created.orderId]
        );
        expect(result.rows).toEqual([{
            seller_id: env.sellerId,
            business_id: env.businessIds[0],
            seller_account_id: env.sellerId,
        }]);
        expect((await db.query('SELECT stock FROM products WHERE id = $1', [env.productId])).rows[0].stock).toBe(3);
    });

    it.each([
        { businessCount: 0, businessStatus: 'ACTIVE', label: 'missing' },
        { businessCount: 2, businessStatus: 'ACTIVE', label: 'ambiguous' },
        { businessCount: 1, businessStatus: 'SUSPENDED', label: 'ineligible' },
    ])('fails closed for $label seller business identity without order or stock mutation', async ({ businessCount, businessStatus }) => {
        const env = await createBuyerIdentityFixture({ businessCount, businessStatus });
        const checkoutKey = `${runPrefix}-${randomUUID()}`;
        await expect(env.buyerService.createOrder({
            userId: env.buyerId,
            checkoutKey,
            items: [{ productId: env.productId, quantity: 1 }],
            shippingAddress: { city: 'Davao City', country: 'Philippines' },
            paymentMethod: 'CARD',
        })).rejects.toMatchObject({ status: 409 });
        expect((await db.query('SELECT id FROM orders WHERE buyer_id = $1 AND checkout_key = $2', [env.buyerId, checkoutKey])).rowCount).toBe(0);
        expect((await db.query('SELECT stock FROM products WHERE id = $1', [env.productId])).rows[0].stock).toBe(4);
    });

    it('writes a fully attributed Writer A correction audit row in PostgreSQL', async () => {
        const env = await createFixture({ status: 'SHIPPED', hold: false });
        const requestContext = { ip: '127.0.0.1', userAgent: 'job212-audit-test', requestId: randomUUID() };
        await createOrderService().updateAdminOrderStatus({
            orderId: env.orderId,
            status: 'DELIVERED',
            note: 'Verified administrative correction basis',
            user: { id: env.adminId },
            ...requestContext,
        });
        const audit = (await db.query(
            `SELECT user_id, action, order_id, ip_address, user_agent, metadata
               FROM audit_trail WHERE order_id = $1 AND action = 'ORDER_DELIVERED_CORRECTION'`,
            [env.orderId]
        )).rows[0];
        expect(audit).toMatchObject({
            user_id: env.adminId,
            action: 'ORDER_DELIVERED_CORRECTION',
            order_id: env.orderId,
            ip_address: requestContext.ip,
            user_agent: requestContext.userAgent,
            metadata: {
                schema_version: 1,
                writer: 'A',
                reason: 'Verified administrative correction basis',
                request_id: requestContext.requestId,
            },
        });
    });

    it('rolls back Writer A order and correction audit together in PostgreSQL', async () => {
        const env = await createFixture({ status: 'SHIPPED', hold: false });
        const service = createOrderService({
            appendOrderTrackingEvent: async () => { throw new Error('forced post-audit failure'); },
        });
        await expect(service.updateAdminOrderStatus({
            orderId: env.orderId,
            status: 'DELIVERED',
            note: 'Verified rollback correction basis',
            user: { id: env.adminId },
            requestId: randomUUID(),
        })).rejects.toThrow('forced post-audit failure');
        expect((await db.query('SELECT status FROM orders WHERE id = $1', [env.orderId])).rows[0].status).toBe('SHIPPED');
        expect((await db.query(
            `SELECT id FROM audit_trail WHERE order_id = $1 AND action = 'ORDER_DELIVERED_CORRECTION'`,
            [env.orderId]
        )).rowCount).toBe(0);
    });

    it('serializes Writers A/B/C and the task-creation lock contract in both PostgreSQL lock orderings', async () => {
        for (const writer of ['A', 'B', 'C']) {
            const correctionWins = await createFixture({ status: 'SHIPPED', hold: false });
            const disputeId = writer === 'A' ? null : await createOpenDisputeRow(correctionWins);
            if (writer === 'B') correctionWins.disputeService.escrowService.unfreezeEscrowPayment = async () => undefined;

            const correctionRepository = writer === 'A'
                ? new OrderRepository({ db })
                : correctionWins.disputeService.disputeRepository;
            const correctionGate = pauseTransactionCommit(correctionRepository);
            const correctionPromise = runLegacyDeliveredCorrection(correctionWins, writer, disputeId, {
                orderRepository: writer === 'A' ? correctionRepository : undefined,
            });
            const correctionPid = await correctionGate.workFinished.promise;

            const waitingCreator = await db.connect();
            await waitingCreator.query('BEGIN');
            const creatorPid = Number((await waitingCreator.query('SELECT pg_backend_pid() AS pid')).rows[0].pid);
            const taskAfterCorrection = (async () => {
                try {
                    await insertTaskUnderSharedOrderLock(waitingCreator, correctionWins.orderId, correctionWins.businessId);
                    await waitingCreator.query('COMMIT');
                } catch (error) {
                    await waitingCreator.query('ROLLBACK');
                    throw error;
                } finally {
                    waitingCreator.release();
                }
            })();
            await waitUntilBlocked(creatorPid, correctionPid);
            correctionGate.allowCommit.resolve();
            await correctionPromise;
            await expect(taskAfterCorrection).rejects.toMatchObject({ status: 409 });
            expect((await db.query('SELECT status FROM orders WHERE id = $1', [correctionWins.orderId])).rows[0].status).toBe('DELIVERED');
            expect((await db.query('SELECT id FROM delivery_tasks WHERE order_id = $1', [correctionWins.orderId])).rowCount).toBe(0);

            const taskWins = await createFixture({ status: 'SHIPPED', hold: false });
            const taskDisputeId = writer === 'A' ? null : await createOpenDisputeRow(taskWins);
            if (writer === 'B') taskWins.disputeService.escrowService.unfreezeEscrowPayment = async () => undefined;
            const taskClient = await db.connect();
            await taskClient.query('BEGIN');
            const taskPid = Number((await taskClient.query('SELECT pg_backend_pid() AS pid')).rows[0].pid);
            await insertTaskUnderSharedOrderLock(taskClient, taskWins.orderId, taskWins.businessId);

            let correctionWaitingPid;
            const correctionLockStarted = deferred();
            const actualOrderStateRepository = new OrderStateRepository();
            const observingOrderStateService = new OrderStateService({
                repository: {
                    lockOrder: async (client, orderId) => {
                        correctionWaitingPid = Number((await client.query('SELECT pg_backend_pid() AS pid')).rows[0].pid);
                        correctionLockStarted.resolve();
                        return actualOrderStateRepository.lockOrder(client, orderId);
                    },
                },
            });
            if (writer !== 'A') taskWins.disputeService.orderStateService = observingOrderStateService;
            const correctionAfterTask = runLegacyDeliveredCorrection(taskWins, writer, taskDisputeId, {
                orderStateService: writer === 'A' ? observingOrderStateService : undefined,
            });
            await correctionLockStarted.promise;
            await waitUntilBlocked(correctionWaitingPid, taskPid);
            await taskClient.query('COMMIT');
            taskClient.release();
            await expect(correctionAfterTask).rejects.toMatchObject({ status: 409 });
            expect((await db.query('SELECT status FROM orders WHERE id = $1', [taskWins.orderId])).rows[0].status).toBe('SHIPPED');
            expect((await db.query('SELECT id FROM delivery_tasks WHERE order_id = $1', [taskWins.orderId])).rowCount).toBe(1);
            expect((await db.query(
                `SELECT id FROM audit_trail WHERE order_id = $1 AND action = 'ORDER_DELIVERED_CORRECTION'`,
                [taskWins.orderId]
            )).rowCount).toBe(0);
        }
    });

    afterEach(async () => {
        const emails = createdUsers.splice(0);
        if (!emails.length) return;
        const businessIds = createdBusinesses.splice(0);

        await db.query('BEGIN');
        try {
            const users = await db.query('SELECT id FROM users WHERE email = ANY($1::text[])', [emails]);
            const userIds = users.rows.map(({ id }) => id);
            if (userIds.length) {
                const orders = await db.query('SELECT id FROM orders WHERE buyer_id = ANY($1::uuid[])', [userIds]);
                const orderIds = orders.rows.map(({ id }) => id);
                if (orderIds.length) {
                    await db.query('DELETE FROM delivery_tasks WHERE order_id = ANY($1::text[])', [orderIds]);
                    await db.query('DELETE FROM order_items WHERE order_id = ANY($1::text[])', [orderIds]);
                    await db.query('DELETE FROM orders WHERE id = ANY($1::text[])', [orderIds]);
                }
                await db.query('DELETE FROM products WHERE seller_id = ANY($1::uuid[])', [userIds]);
                if (businessIds.length) {
                    await db.query('DELETE FROM businesses WHERE id = ANY($1::uuid[])', [businessIds]);
                }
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
        const sellerWinsRequestId = randomUUID();
        await sellerWins.disputeService.resolveDispute({ disputeId: dispute.disputeId, resolutionType: 'SELLER_WINS', decisionSummary: 'Seller evidence accepted', correctionReason: 'Seller evidence supports the governed correction.', refundAmount: 0, adminId: sellerWins.adminId, adminRole: 'ADMIN', ip: '127.0.0.1', userAgent: 'dispute-admin', requestId: sellerWinsRequestId });
        const sellerState = await readFinancialState(sellerWins.orderId, sellerWins.sellerId);
        expect(sellerState.payment.financial_state).toBe('HELD');
        expect(sellerState.ledger.at(-1).transaction_type).toBe('ADJUSTMENT');
        expect(sellerState.audit.some((entry) => entry.action === 'ESCROW_UNFROZEN')).toBe(true);
        expect(sellerState.audit).toEqual(expect.arrayContaining([
            expect.objectContaining({
                action: 'ORDER_DELIVERED_CORRECTION',
                user_id: sellerWins.adminId,
                order_id: sellerWins.orderId,
                ip_address: '127.0.0.1',
                user_agent: 'dispute-admin',
                metadata: expect.objectContaining({
                    schema_version: 1,
                    writer: 'B',
                    reason: 'Seller evidence supports the governed correction.',
                    dispute_id: dispute.disputeId,
                    request_id: sellerWinsRequestId,
                }),
            }),
        ]));

        const buyerWins = await createFixture({ amount: 800 });
        const buyerDispute = await buyerWins.disputeService.createDispute({ orderId: buyerWins.orderId, category: 'DAMAGED_PRODUCT', description: 'Test refund dispute', requestedResolution: 'REFUND', userId: buyerWins.buyerId, ip: '127.0.0.1', userAgent: 'dispute-test' });
        await buyerWins.disputeService.resolveDispute({ disputeId: buyerDispute.disputeId, resolutionType: 'BUYER_WINS', decisionSummary: 'Buyer evidence accepted', refundAmount: 800, adminId: buyerWins.adminId, adminRole: 'ADMIN', ip: '127.0.0.1', userAgent: 'dispute-admin' });
        expect((await readFinancialState(buyerWins.orderId, buyerWins.sellerId)).payment.financial_state).toBe('REFUNDED');
    });

    it('rolls back Writer B dispute, order, escrow, and correction audit together in PostgreSQL', async () => {
        const env = await createFixture({ amount: 500 });
        const dispute = await env.disputeService.createDispute({
            orderId: env.orderId,
            category: 'DAMAGED_PRODUCT',
            description: 'Rollback transaction test',
            requestedResolution: 'REFUND',
            userId: env.buyerId,
        });
        env.disputeService.appendOrderTrackingEvent = async () => { throw new Error('forced post-audit failure'); };
        await expect(env.disputeService.resolveDispute({
            disputeId: dispute.disputeId,
            resolutionType: 'SELLER_WINS',
            decisionSummary: 'Seller evidence accepted',
            correctionReason: 'Rollback correction reason',
            refundAmount: 0,
            adminId: env.adminId,
            adminRole: 'ADMIN',
            requestId: randomUUID(),
        })).rejects.toThrow('forced post-audit failure');
        expect((await db.query('SELECT status FROM orders WHERE id = $1', [env.orderId])).rows[0].status).toBe('DISPUTED');
        expect((await db.query('SELECT status FROM disputes WHERE id = $1', [dispute.disputeId])).rows[0].status).toBe('OPEN');
        expect((await db.query('SELECT financial_state FROM escrow_payments WHERE order_id = $1', [env.orderId])).rows[0].financial_state).toBe('FROZEN');
        expect((await db.query(
            `SELECT id FROM audit_trail WHERE order_id = $1 AND action = 'ORDER_DELIVERED_CORRECTION'`,
            [env.orderId]
        )).rowCount).toBe(0);
    });

    it('writes and rolls back Writer C correction audit with its separate resolution note in PostgreSQL', async () => {
        const env = await createFixture({ amount: 450 });
        const dispute = await env.disputeService.createDispute({
            orderId: env.orderId,
            category: 'DAMAGED_PRODUCT',
            description: 'Writer C audit contract test',
            requestedResolution: 'REFUND',
            userId: env.buyerId,
        });
        const requestId = randomUUID();
        await env.disputeService.updateDisputeAdminStatus({
            disputeId: dispute.disputeId,
            status: 'RESOLVED',
            resolutionNote: 'Independent dispute resolution record',
            reason: 'Independent correction basis',
            orderStatus: 'DELIVERED',
            adminId: env.adminId,
            adminRole: 'ADMIN',
            ip: '127.0.0.1',
            userAgent: 'writer-c-test',
            requestId,
        });
        const audit = (await db.query(
            `SELECT user_id, action, order_id, ip_address, user_agent, metadata
               FROM audit_trail WHERE order_id = $1 AND action = 'ORDER_DELIVERED_CORRECTION'`,
            [env.orderId]
        )).rows[0];
        expect(audit).toMatchObject({
            user_id: env.adminId,
            action: 'ORDER_DELIVERED_CORRECTION',
            order_id: env.orderId,
            ip_address: '127.0.0.1',
            user_agent: 'writer-c-test',
            metadata: {
                schema_version: 1,
                writer: 'C',
                reason: 'Independent correction basis',
                dispute_id: dispute.disputeId,
                request_id: requestId,
            },
        });
        expect((await db.query('SELECT resolution_note FROM disputes WHERE id = $1', [dispute.disputeId])).rows[0].resolution_note)
            .toBe('Independent dispute resolution record');

        const rollbackEnv = await createFixture({ amount: 455 });
        const rollbackDispute = await rollbackEnv.disputeService.createDispute({
            orderId: rollbackEnv.orderId,
            category: 'DAMAGED_PRODUCT',
            description: 'Writer C rollback contract test',
            requestedResolution: 'REFUND',
            userId: rollbackEnv.buyerId,
        });
        rollbackEnv.disputeService.appendOrderTrackingEvent = async () => { throw new Error('forced post-audit failure'); };
        await expect(rollbackEnv.disputeService.updateDisputeAdminStatus({
            disputeId: rollbackDispute.disputeId,
            status: 'RESOLVED',
            resolutionNote: 'Separate dispute note',
            reason: 'Separate rollback correction reason',
            orderStatus: 'DELIVERED',
            adminId: rollbackEnv.adminId,
            adminRole: 'ADMIN',
            requestId: randomUUID(),
        })).rejects.toThrow('forced post-audit failure');
        expect((await db.query('SELECT status FROM orders WHERE id = $1', [rollbackEnv.orderId])).rows[0].status).toBe('DISPUTED');
        expect((await db.query('SELECT status, resolution_note FROM disputes WHERE id = $1', [rollbackDispute.disputeId])).rows[0])
            .toMatchObject({ status: 'OPEN', resolution_note: null });
        expect((await db.query(
            `SELECT id FROM audit_trail WHERE order_id = $1 AND action = 'ORDER_DELIVERED_CORRECTION'`,
            [rollbackEnv.orderId]
        )).rowCount).toBe(0);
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
            adminRole: 'ADMIN',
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
            adminRole: 'ADMIN',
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
