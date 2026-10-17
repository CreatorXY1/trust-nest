'use strict';

const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const { EscrowRepository } = require('../backend/src/repositories/EscrowRepository.cjs');
const { EscrowService } = require('../backend/src/services/EscrowService.cjs');

const testDatabaseUrl = String(process.env.TEST_DATABASE_URL ?? '').trim();
const baseUrl = String(process.env.TEST_HTTP_BASE_URL ?? 'http://127.0.0.1:4010').replace(/\/$/, '');
const testSecret = 'phase0d-http-rbac-test-secret-01234567890123456789';
const prefix = `phase0d-http-${randomUUID()}`;
const pool = new Pool({ connectionString: testDatabaseUrl, max: 6 });
let child;
const users = [];

function assertSafeDatabase() {
    if (!testDatabaseUrl) throw new Error('TEST_DATABASE_URL is required; refusing to use a development or production database.');
    const parsed = new URL(testDatabaseUrl);
    const dbName = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
    if (!new Set(['localhost', '127.0.0.1', '::1', 'postgres']).has(parsed.hostname) || !/trustnest[_-]test$/i.test(dbName)) {
        throw new Error('HTTP/RBAC financial tests require an isolated local trustnest_test database.');
    }
    if (testDatabaseUrl === String(process.env.DATABASE_URL ?? '').trim()) throw new Error('TEST_DATABASE_URL must not equal DATABASE_URL.');
}

async function request(pathname, options = {}) {
    const response = await fetch(`${baseUrl}${pathname}`, { ...options, signal: AbortSignal.timeout(10000) });
    const text = await response.text();
    let body;
    try { body = JSON.parse(text); } catch { body = text; }
    return { status: response.status, body };
}

async function createUser({ role, adminRole = null }) {
    const id = randomUUID();
    const email = `${prefix}-${id}@test.invalid`;
    const password = 'Phase0D-test-password-123!';
    users.push(email);
    await pool.query(
        `INSERT INTO users (id, name, email, password_hash, role, admin_role, admin_department, seller_type, seller_can_sell)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [id, `Phase 0D ${role}`, email, await bcrypt.hash(password, 4), role, adminRole, null, role === 'seller' ? 'business' : null, role === 'seller']
    );
    return { id, email, password, role };
}

async function createHeldEscrow(sellerId, buyerId, amount) {
    const orderId = `${prefix}-${randomUUID()}`;
    const productId = randomUUID();
    await pool.query(`INSERT INTO products (id, seller_id, name, price, stock, category, condition) VALUES ($1,$2,'HTTP test product',$3,10,'Test','NEW')`, [productId, sellerId, amount]);
    await pool.query(`INSERT INTO orders (id,buyer_id,status,subtotal,total,shipping_address,payment_method) VALUES ($1,$2,'PENDING',$3,$3,$4::jsonb,'CARD')`, [orderId, buyerId, amount, JSON.stringify({ city: 'Test City' })]);
    await pool.query(`INSERT INTO order_items (id,order_id,product_id,seller_id,quantity,price) VALUES ($1,$2,$3,$4,1,$5)`, [randomUUID(), orderId, productId, sellerId, amount]);
    const repository = new EscrowRepository({ db: pool });
    const service = new EscrowService({ escrowRepository: repository, uuid: randomUUID });
    const order = (await pool.query('SELECT * FROM orders WHERE id=$1', [orderId])).rows[0];
    await repository.withTransaction((client) => service.recordPaymentHeld(client, order, { performedBy: buyerId, ip: '127.0.0.1', userAgent: 'phase0d-http' }));
    return { orderId };
}

async function login(user) {
    const portal = user.role === 'seller' ? 'seller' : 'buyer';
    const result = await request('/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: user.email, password: user.password, portal }),
    });
    if (result.status !== 200) throw new Error(`Login failed with HTTP ${result.status}: ${JSON.stringify(result.body)}`);
    if (result.body?.token) return result.body.token;

    if (result.body?.otpRequired && result.body?.otpSessionId && result.body?.devOtp) {
        const verify = await request('/api/auth/verify-otp', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ otpSessionId: result.body.otpSessionId, code: result.body.devOtp }),
        });
        if (verify.status !== 200 || !verify.body?.token) {
            throw new Error(`OTP verify failed with HTTP ${verify.status}: ${JSON.stringify(verify.body)}`);
        }
        return verify.body.token;
    }

    throw new Error(`Login response missing token: ${JSON.stringify(result.body)}`);
}

async function waitForHealth() {
    for (let attempt = 0; attempt < 60; attempt += 1) {
        try {
            const result = await request('/api/health');
            if (result.status === 200 && result.body?.db === true) return;
        } catch { /* retry while the child process starts */ }
        await new Promise((resolve) => setTimeout(resolve, 500));
    }
    throw new Error('Test HTTP server did not become healthy.');
}

async function startServerIfRequested() {
    if (String(process.env.TEST_HTTP_START_SERVER ?? '').toLowerCase() !== 'true') return;
    child = spawn(process.execPath, ['server.cjs'], {
        cwd: process.cwd(),
        env: {
            ...process.env,
            DATABASE_URL: testDatabaseUrl,
            NODE_ENV: 'test',
            PORT: new URL(baseUrl).port || '4010',
            JWT_SECRET: testSecret,
            CLIENT_ORIGIN: 'http://127.0.0.1:5173',
            SERVER_URL: baseUrl,
            SERVE_STATIC_BUILD: 'false',
            PASSWORD_RESET_EMAIL_PROVIDER: 'console',
            STRIPE_SECRET_KEY: '',
            STRIPE_WEBHOOK_SECRET: '',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
    });
    const serverLogs = [];
    child.stdout.on('data', (chunk) => {
        serverLogs.push(chunk.toString());
        if (process.env.DEBUG_PHASE0D_HTTP === 'true') process.stderr.write(chunk);
    });
    child.stderr.on('data', (chunk) => {
        serverLogs.push(chunk.toString());
        if (process.env.DEBUG_PHASE0D_HTTP === 'true') process.stderr.write(chunk);
    });
    global.__serverLogs = serverLogs;
    await waitForHealth();
}

async function stopServer() {
    if (!child) return;
    const exit = new Promise((resolve) => child.once('exit', (code, signal) => resolve({ code, signal })));
    child.kill('SIGTERM');
    const result = await Promise.race([
        exit,
        new Promise((resolve) => setTimeout(() => resolve({ code: null, signal: 'timeout' }), 12000)),
    ]);
    if (result.code !== 0 && result.code !== null && result.signal !== 'SIGTERM') {
        throw new Error(`Test server did not shut down cleanly (${result.signal ?? result.code}).`);
    }
}

async function cleanupTestData() {
    const emails = users.splice(0);
    if (!emails.length) return;

    await pool.query('BEGIN');
    try {
        const userRows = await pool.query('SELECT id FROM users WHERE email = ANY($1::text[])', [emails]);
        const userIds = userRows.rows.map(({ id }) => id);
        if (userIds.length) {
            const orderRows = await pool.query('SELECT id FROM orders WHERE buyer_id = ANY($1::uuid[])', [userIds]);
            const orderIds = orderRows.rows.map(({ id }) => id);
            if (orderIds.length) {
                await pool.query('DELETE FROM order_items WHERE order_id = ANY($1::text[])', [orderIds]);
                await pool.query('DELETE FROM orders WHERE id = ANY($1::text[])', [orderIds]);
            }
            await pool.query('DELETE FROM products WHERE seller_id = ANY($1::uuid[])', [userIds]);
            await pool.query('DELETE FROM admin_assignments WHERE user_id = ANY($1::uuid[])', [userIds]);
            await pool.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [userIds]);
        }
        await pool.query('COMMIT');
    } catch (error) {
        await pool.query('ROLLBACK');
        throw error;
    }
}

async function main() {
    assertSafeDatabase();
    await pool.query('SELECT 1');
    await startServerIfRequested();

    const buyer = await createUser({ role: 'buyer' });
    const seller = await createUser({ role: 'seller' });
    const admin = await createUser({ role: 'admin', adminRole: 'ADMIN' });
    await pool.query(
        `INSERT INTO admin_assignments (user_id, team, functional_role, modules, permissions, status, assigned_at)
         VALUES ($1, 'FINANCE_AND_ESCROW', 'TEAM_LEADER', ARRAY['payments', 'dashboard'], '["payments.view", "escrow.release", "escrow.freeze"]'::jsonb, 'ACTIVE', NOW())`,
        [admin.id]
    );
    const { orderId } = await createHeldEscrow(seller.id, buyer.id, 640);
    await pool.query("UPDATE orders SET status='HANDOVER_VERIFIED' WHERE id=$1", [orderId]);
    const [buyerToken, sellerToken, adminToken] = await Promise.all([login(buyer), login(seller), login(admin)]);

    const buyerAttempt = await request('/api/admin/escrow/release', { method: 'POST', headers: { authorization: `Bearer ${buyerToken}`, 'content-type': 'application/json' }, body: JSON.stringify({ orderId, sellerId: seller.id }) });
    if (buyerAttempt.status !== 403) throw new Error(`Buyer RBAC restriction failed: HTTP ${buyerAttempt.status}`);

    const sellerAttempt = await request('/api/admin/escrow/release', { method: 'POST', headers: { authorization: `Bearer ${sellerToken}`, 'content-type': 'application/json' }, body: JSON.stringify({ orderId, sellerId: seller.id }) });
    if (sellerAttempt.status !== 403) throw new Error(`Seller RBAC restriction failed: HTTP ${sellerAttempt.status}`);

    const adminRelease = await request('/api/admin/escrow/release', { method: 'POST', headers: { authorization: `Bearer ${adminToken}`, 'content-type': 'application/json' }, body: JSON.stringify({ orderId, sellerId: seller.id, reason: 'Verified order release after Finance review' }) });
    if (adminRelease.status !== 200 || adminRelease.body?.success !== true) throw new Error(`Admin release failed: HTTP ${adminRelease.status} - ${JSON.stringify(adminRelease.body)}`);

    const releaseCount = await pool.query('SELECT COUNT(*)::int AS count FROM settlement_releases WHERE order_id=$1 AND status=\'COMPLETED\'', [orderId]);
    if (releaseCount.rows[0].count !== 1) throw new Error('HTTP force-release did not create exactly one settlement.');
    console.log('HTTP financial integration and RBAC smoke tests passed.');
}

main().catch((error) => {
    console.error(`HTTP financial integration failed: ${error.message}`);
    if (global.__serverLogs?.length) {
        console.error('--- Server Logs ---');
        console.error(global.__serverLogs.join(''));
        console.error('--- End Server Logs ---');
    }
    process.exitCode = 1;
}).finally(async () => {
    try {
        await cleanupTestData();
    } catch (error) {
        console.error(`HTTP financial cleanup failed: ${error.message}`);
        process.exitCode = 1;
    }
    await pool.end();
    try {
        await stopServer();
    } catch (error) {
        console.error(`Graceful shutdown validation failed: ${error.message}`);
        process.exitCode = 1;
    }
});
