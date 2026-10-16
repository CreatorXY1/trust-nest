'use strict';

// Rehearses the seller-owned order handoff and Store Hub worker path against
// a uniquely named local PostgreSQL database, then drops that database.
const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { createServer } = require('node:net');
const fs = require('node:fs');
const path = require('node:path');
const { Pool } = require('pg');
const jwt = require('jsonwebtoken');
const { StoreHubReadiness } = require('../backend/src/database/storeHubReadiness.cjs');
const { createStoreHubReadinessContracts } = require('../backend/src/database/storeHubReadinessContracts.cjs');
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });

const root = path.resolve(__dirname, '..');
const baseTestUrl = String(process.env.TEST_DATABASE_URL ?? '').trim();
const hostedUrl = String(process.env.DATABASE_URL ?? '').trim();
const databaseName = `sellerflow_${randomUUID().replaceAll('-', '')}_trustnest_test`;
const jwtSecret = 'seller-delivery-handoff-local-rehearsal-secret';
let isolatedUrl;
let adminPool;
let pool;
let server;
let baseUrl;
let databaseCreated = false;

function assert(condition, message) {
    if (!condition) throw new Error(message);
}

function assertSafeBaseUrl() {
    if (!baseTestUrl) throw new Error('TEST_DATABASE_URL is required; refusing to use DATABASE_URL.');
    const url = new URL(baseTestUrl);
    const database = decodeURIComponent(url.pathname.slice(1));
    if (!['postgres:', 'postgresql:'].includes(url.protocol)
        || !new Set(['localhost', '127.0.0.1', '::1']).has(url.hostname)
        || database !== 'trustnest_test'
        || baseTestUrl === hostedUrl) {
        throw new Error('Refusing rehearsal: TEST_DATABASE_URL must be local trustnest_test and distinct from DATABASE_URL.');
    }
}

async function freePort() {
    const listener = createServer();
    await new Promise((resolve, reject) => listener.listen(0, '127.0.0.1', resolve).once('error', reject));
    const port = listener.address().port;
    await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
    return port;
}

async function request(pathname, token, method = 'GET', body) {
    const response = await fetch(`${baseUrl}${pathname}`, {
        method,
        headers: {
            ...(token ? { authorization: `Bearer ${token}` } : {}),
            ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(10000),
    });
    const text = await response.text();
    let parsed;
    try { parsed = JSON.parse(text); } catch { parsed = text; }
    return { status: response.status, body: parsed };
}

function storeHubToken({ userId, email, relationshipId, businessId, relationshipType }) {
    return jwt.sign({
        id: userId,
        email,
        storeHub: true,
        storeHubRelationshipId: relationshipId,
        storeHubBusinessId: businessId,
        storeHubRelationshipType: relationshipType,
    }, jwtSecret, { expiresIn: '20m' });
}

async function createIsolatedDatabase() {
    assertSafeBaseUrl();
    adminPool = new Pool({ connectionString: baseTestUrl, max: 2, connectionTimeoutMillis: 3000 });
    const base = await adminPool.query('SELECT current_database() AS database');
    assert(base.rows[0]?.database === 'trustnest_test', 'Base local test connection did not resolve to trustnest_test.');
    const url = new URL(baseTestUrl);
    url.pathname = `/${databaseName}`;
    isolatedUrl = url.toString();
    await adminPool.query(`CREATE DATABASE "${databaseName}"`);
    databaseCreated = true;
    pool = new Pool({ connectionString: isolatedUrl, max: 10, connectionTimeoutMillis: 3000 });
    await pool.query(fs.readFileSync(path.join(root, 'schema.sql'), 'utf8'));

    const readiness = new StoreHubReadiness({
        db: pool,
        groups: createStoreHubReadinessContracts(),
        cacheMs: 30000,
    });
    const result = await readiness.refresh();
    for (const [group, expectedCount] of [
        ['DELIVERY_MANAGEMENT', 189],
        ['DELIVERY_EXECUTION', 189],
        ['DELIVERY_EVIDENCE', 253],
    ]) {
        assert(result[group]?.status === 'PASS' && result[group].checks.length === expectedCount,
            `Fresh schema readiness failed for ${group}: ${result[group]?.status ?? 'missing'}.`);
    }
}

async function startApi() {
    const port = await freePort();
    server = spawn(process.execPath, ['server.cjs'], {
        cwd: root,
        env: {
            ...process.env,
            DATABASE_URL: isolatedUrl,
            TEST_DATABASE_URL: isolatedUrl,
            NODE_ENV: 'test',
            PORT: String(port),
            JWT_SECRET: jwtSecret,
            CLIENT_ORIGIN: 'http://127.0.0.1:5173',
            SERVE_STATIC_BUILD: 'false',
            STRIPE_SECRET_KEY: '',
            STRIPE_WEBHOOK_SECRET: '',
        },
        stdio: 'ignore',
    });
    baseUrl = `http://127.0.0.1:${port}`;
    for (let attempt = 0; attempt < 80; attempt += 1) {
        try {
            const health = await request('/api/health');
            if (health.status === 200 && health.body?.db === true) return;
        } catch { /* Server startup is still in progress. */ }
        if (server.exitCode !== null) throw new Error(`Isolated API server exited early (${server.exitCode}).`);
        await new Promise((resolve) => setTimeout(resolve, 250));
    }
    throw new Error('Isolated API server did not become healthy.');
}

async function createUser({ id, email, name, role = 'buyer' }) {
    await pool.query(
        `INSERT INTO users (id,name,email,password_hash,role)
         VALUES ($1,$2,$3,'local-test-only',$4)`, [id, name, email, role]
    );
}

async function runSellerWorkerFlow() {
    const ownerId = randomUUID();
    const workerId = randomUUID();
    const buyerId = randomUUID();
    const businessId = randomUUID();
    const sellerRelationshipId = randomUUID();
    const workerRelationshipId = randomUUID();
    const orderId = randomUUID();
    const productId = randomUUID();
    const ownerEmail = `owner-${ownerId}@sellerflow.test.invalid`;
    const workerEmail = `worker-${workerId}@sellerflow.test.invalid`;
    const buyerEmail = `buyer-${buyerId}@sellerflow.test.invalid`;

    await Promise.all([
        createUser({ id: ownerId, email: ownerEmail, name: 'Rehearsal Seller' }),
        createUser({ id: workerId, email: workerEmail, name: 'Rehearsal Worker', role: 'store_hub' }),
        createUser({ id: buyerId, email: buyerEmail, name: 'Rehearsal Buyer' }),
    ]);
    await pool.query(
        `INSERT INTO businesses (id,seller_account_id,display_name,verification_status,status)
         VALUES ($1,$2,'Local seller flow rehearsal','VERIFIED','ACTIVE')`, [businessId, ownerId]
    );
    await pool.query(
        `INSERT INTO business_memberships
            (id,business_id,user_id,company_email,authority_model,business_role,status,joined_at)
         VALUES ($1,$2,$3,$4,'STORE_HUB','SELLER','ACTIVE',NOW())`,
        [sellerRelationshipId, businessId, ownerId, ownerEmail]
    );
    await pool.query(
        `INSERT INTO delivery_worker_memberships
            (id,business_id,user_id,email,contact_phone,status,created_by,activated_at)
         VALUES ($1,$2,$3,$4,'+639171234567','ACTIVE',$5,NOW())`,
        [workerRelationshipId, businessId, workerId, workerEmail, ownerId]
    );
    await pool.query(
        `INSERT INTO delivery_capabilities (business_id,user_id,status,created_by,status_reason)
         VALUES ($1,$2,'ACTIVE',$3,'isolated seller-flow rehearsal')`, [businessId, workerId, ownerId]
    );
    await pool.query(
        `INSERT INTO products (id,seller_id,name,price,stock,category,condition,product_origin)
         VALUES ($1,$2,'Rehearsal item',100,5,'Test','NEW','LEGACY_SELLER')`, [productId, ownerId]
    );
    await pool.query(
        `INSERT INTO orders (id,buyer_id,status,subtotal,total,shipping_address)
         VALUES ($1,$2,'PENDING',100,100,'{}'::jsonb)`, [orderId, buyerId]
    );
    await pool.query(
        `INSERT INTO order_items (order_id,product_id,seller_id,quantity,price,business_id)
         VALUES ($1,$2,$3,1,100,$4)`, [orderId, productId, ownerId, businessId]
    );

    const sellerToken = storeHubToken({
        userId: ownerId, email: ownerEmail, relationshipId: sellerRelationshipId,
        businessId, relationshipType: 'SELLER',
    });
    const workerToken = storeHubToken({
        userId: workerId, email: workerEmail, relationshipId: workerRelationshipId,
        businessId, relationshipType: 'DELIVERY_WORKER',
    });

    let result = await request(`/api/seller/orders/${orderId}/status`, sellerToken, 'PATCH', { status: 'CONFIRMED' });
    assert(result.status === 200 && result.body.status === 'CONFIRMED',
        `Seller order confirmation failed: HTTP ${result.status} ${JSON.stringify(result.body)}`);

    result = await request(`/api/seller/orders/${orderId}/delivery`, sellerToken, 'POST', {});
    assert(result.status === 200 && result.body.status === 'SHIPPED' && result.body.deliveryTask?.taskId,
        `Seller delivery handoff failed: HTTP ${result.status} ${JSON.stringify(result.body)}`);
    const task = result.body.deliveryTask;

    result = await request(`/api/seller/orders/${orderId}/delivery`, sellerToken, 'POST', {});
    assert(result.status === 200 && result.body.replayed === true
        && result.body.deliveryTask?.taskId === task.taskId,
    'Repeated seller handoff did not return the existing delivery task.');

    result = await request(`/api/seller/delivery/tasks/${task.taskId}/assignments`, sellerToken, 'POST', {
        targetUserId: workerId,
        expectedTaskVersion: task.taskVersion,
        idempotencyKey: `sellerflow-propose-${randomUUID()}`,
    });
    assert(result.status === 201 && result.body.assignmentState === 'PROPOSED',
        `Seller assignment proposal failed: HTTP ${result.status} ${JSON.stringify(result.body)}`);
    const proposal = result.body;

    result = await request(`/api/seller/delivery/assignments/${proposal.assignmentId}/activate`, sellerToken, 'POST', {
        expectedTaskVersion: proposal.taskVersion,
        expectedAssignmentVersion: proposal.assignmentVersion,
        idempotencyKey: `sellerflow-activate-${randomUUID()}`,
    });
    assert(result.status === 200 && result.body.assignmentState === 'ASSIGNED',
        `Seller assignment activation failed: HTTP ${result.status} ${JSON.stringify(result.body)}`);

    result = await request(`/api/delivery/tasks/${task.taskId}/accept`, workerToken, 'POST', {
        expectedTaskVersion: result.body.taskVersion,
        expectedAssignmentVersion: result.body.assignmentVersion,
        idempotencyKey: `sellerflow-accept-${randomUUID()}`,
    });
    assert(result.status === 200 && result.body.assignmentState === 'ACCEPTED',
        `Worker assignment acceptance failed: HTTP ${result.status} ${JSON.stringify(result.body)}`);

    result = await request(`/api/delivery/tasks/${task.taskId}/start`, workerToken, 'POST', {
        expectedTaskVersion: result.body.taskVersion,
        expectedAssignmentVersion: result.body.assignmentVersion,
        idempotencyKey: `sellerflow-start-${randomUUID()}`,
    });
    assert(result.status === 200 && result.body.taskState === 'IN_PROGRESS',
        `Worker task start failed: HTTP ${result.status} ${JSON.stringify(result.body)}`);

    const persisted = await pool.query(
        `SELECT o.status AS order_status,t.status AS task_status,a.status AS assignment_status
           FROM orders o JOIN delivery_tasks t ON t.order_id=o.id
           JOIN delivery_assignments a ON a.task_id=t.id WHERE o.id=$1`, [orderId]
    );
    assert(persisted.rows.length === 1
        && persisted.rows[0].order_status === 'OUT_FOR_DELIVERY'
        && persisted.rows[0].task_status === 'IN_PROGRESS'
        && persisted.rows[0].assignment_status === 'ACCEPTED',
    'Persisted seller/worker workflow states did not match the API sequence.');

    const gates = await pool.query('SELECT gate_id,state FROM delivery_runtime_gates ORDER BY gate_id');
    assert(gates.rowCount === 5 && gates.rows.every((gate) => gate.state === 'CLOSED'),
        'A Delivery runtime gate changed during the rehearsal.');
    console.log('PASS: fresh-schema readiness and seller-to-worker API flow; seller confirmed and handed off the order, assigned the worker, and the worker accepted and started. Five gates remain CLOSED; completion was not attempted.');
}

async function stopApi() {
    if (!server || server.exitCode !== null) return;
    server.kill('SIGTERM');
    await new Promise((resolve) => {
        const timeout = setTimeout(() => {
            if (server.exitCode === null) server.kill('SIGKILL');
            resolve();
        }, 5000);
        server.once('exit', () => { clearTimeout(timeout); resolve(); });
    });
}

async function cleanup() {
    await stopApi();
    if (pool) await pool.end().catch(() => {});
    if (adminPool && databaseCreated) {
        await adminPool.query(`DROP DATABASE IF EXISTS "${databaseName}" WITH (FORCE)`)
            .catch((error) => console.error(`Failed to drop isolated database ${databaseName}: ${error.message}`));
    }
    if (adminPool) await adminPool.end().catch(() => {});
}

async function main() {
    await createIsolatedDatabase();
    await startApi();
    await runSellerWorkerFlow();
}

main()
    .catch((error) => {
        console.error(`FAIL: seller delivery handoff rehearsal: ${error.message}`);
        process.exitCode = 1;
    })
    .finally(cleanup);
