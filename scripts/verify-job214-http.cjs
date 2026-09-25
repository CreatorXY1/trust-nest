'use strict';

// Isolated Job 2.14 API + PostgreSQL verifier. Test fixtures are deliberately
// retained because delivery audit and attempt history are append-only.
const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { createServer } = require('node:net');
const { Pool } = require('pg');
const jwt = require('jsonwebtoken');
const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });

const testDatabaseUrl = String(process.env.TEST_DATABASE_URL ?? '').trim();
const testSecret = 'job214-http-verification-secret-0123456789abcdef';
const prefix = `job214-${randomUUID()}`;
const pool = new Pool({ connectionString: testDatabaseUrl, max: 8 });
let child;
let baseUrl;
const users = [];

function assert(condition, message) {
    if (!condition) throw new Error(message);
}

function assertSafeDatabase() {
    if (!testDatabaseUrl) throw new Error('TEST_DATABASE_URL is required; refusing to use DATABASE_URL.');
    const url = new URL(testDatabaseUrl);
    const database = decodeURIComponent(url.pathname.slice(1));
    if (!['postgres:', 'postgresql:'].includes(url.protocol)
        || !new Set(['localhost', '127.0.0.1', '::1']).has(url.hostname)
        || !/trustnest[_-]test$/i.test(database)
        || testDatabaseUrl === String(process.env.DATABASE_URL ?? '').trim()) {
        throw new Error('Job 2.14 verification requires a local disposable trustnest_test database distinct from DATABASE_URL.');
    }
}

async function freePort() {
    const server = createServer();
    await new Promise((resolve, reject) => server.listen(0, '127.0.0.1', resolve).once('error', reject));
    const { port } = server.address();
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    return port;
}

async function request(pathname, { token, method = 'GET', body } = {}) {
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

async function createUser(role, suffix) {
    const id = randomUUID();
    const email = `${prefix}-${suffix}-${id}@test.invalid`;
    await pool.query(
        `INSERT INTO users (id,name,email,password_hash,role,seller_type,seller_can_sell)
         VALUES ($1,$2,$3,'job214-test-only',$4,CASE WHEN $4='seller' THEN 'business' ELSE NULL END,$5)`,
        [id, `Job 2.14 ${suffix}`, email, role, role === 'seller']
    );
    users.push(id);
    return { id, email, token: jwt.sign({ id, email }, testSecret, { expiresIn: '30m' }) };
}

async function createBusiness(owner, workers, suffix) {
    const businessId = randomUUID();
    await pool.query(
        `INSERT INTO businesses (id,seller_account_id,display_name,verification_status,status)
         VALUES ($1,$2,$3,'VERIFIED','ACTIVE')`,
        [businessId, owner.id, `Job 2.14 ${suffix}`]
    );
    for (const [user, role] of [[owner, 'OWNER'], ...workers.map((worker) => [worker, 'STAFF'])]) {
        await pool.query(
            `INSERT INTO business_memberships (business_id,user_id,company_email,business_role,status,joined_at)
             VALUES ($1,$2,$3,$4,'ACTIVE',NOW())`,
            [businessId, user.id, user.email, role]
        );
    }
    for (const worker of workers) {
        await pool.query(
            `INSERT INTO delivery_capabilities (business_id,user_id,status,created_by,status_reason)
             VALUES ($1,$2,'ACTIVE',$3,'Job 2.14 isolated verifier fixture')`,
            [businessId, worker.id, owner.id]
        );
    }
    return businessId;
}

async function createOrder({ buyer, seller, businessId = null, status = 'PENDING', secondSeller = null,
    secondBusinessId = null, suffix }) {
    const orderId = `${prefix}-${suffix}`;
    const productId = randomUUID();
    await pool.query(
        `INSERT INTO products (id,seller_id,name,price,stock,category,condition)
         VALUES ($1,$2,$3,100,10,'Test','NEW')`,
        [productId, seller.id, `Job 2.14 ${suffix}`]
    );
    await pool.query(
        `INSERT INTO orders (id,buyer_id,status,subtotal,total,shipping_address)
         VALUES ($1,$2,$3,100,100,'{}'::jsonb)`,
        [orderId, buyer.id, status]
    );
    await pool.query(
        `INSERT INTO order_items (order_id,product_id,seller_id,quantity,price,business_id)
         VALUES ($1,$2,$3,1,100,$4)`,
        [orderId, productId, seller.id, businessId]
    );
    if (secondSeller) {
        const secondProductId = randomUUID();
        await pool.query(
            `INSERT INTO products (id,seller_id,name,price,stock,category,condition)
             VALUES ($1,$2,$3,100,10,'Test','NEW')`,
            [secondProductId, secondSeller.id, `Job 2.14 ${suffix} second seller`]
        );
        await pool.query(
            `INSERT INTO order_items (order_id,product_id,seller_id,quantity,price,business_id)
             VALUES ($1,$2,$3,1,100,$4)`,
            [orderId, secondProductId, secondSeller.id, secondBusinessId]
        );
    }
    return orderId;
}

async function pickupTask(orderId, admin) {
    const response = await request(`/api/admin/orders/${encodeURIComponent(orderId)}/logistics`, {
        token: admin.token, method: 'POST', body: { action: 'pickup_request' },
    });
    assert(response.status === 200 && response.body.deliveryTask?.taskId,
        `Could not create delivery task for ${orderId}: HTTP ${response.status} ${JSON.stringify(response.body)}`);
    return response.body.deliveryTask;
}

async function proposeAndActivate({ taskId, owner, target, label }) {
    const proposal = await request(`/api/seller/delivery/tasks/${taskId}/assignments`, {
        token: owner.token, method: 'POST', body: {
            targetUserId: target.id, expectedTaskVersion: 1, idempotencyKey: key(`${label}-propose`),
        },
    });
    assert(proposal.status === 201 && proposal.body.assignmentState === 'PROPOSED',
        `${label} assignment proposal failed: HTTP ${proposal.status} ${JSON.stringify(proposal.body)}`);
    const activation = await request(`/api/seller/delivery/assignments/${proposal.body.assignmentId}/activate`, {
        token: owner.token, method: 'POST', body: {
            expectedTaskVersion: proposal.body.taskVersion,
            expectedAssignmentVersion: proposal.body.assignmentVersion,
            idempotencyKey: key(`${label}-activate`),
        },
    });
    assert(activation.status === 200 && activation.body.assignmentState === 'ASSIGNED',
        `${label} activation failed: HTTP ${activation.status} ${JSON.stringify(activation.body)}`);
    return { proposal: proposal.body, activation: activation.body };
}

function key(label) { return `${label}-${randomUUID()}`; }

async function startServer(port) {
    child = spawn(process.execPath, ['server.cjs'], {
        cwd: path.resolve(__dirname, '..'),
        env: {
            ...process.env,
            DATABASE_URL: testDatabaseUrl,
            NODE_ENV: 'test',
            PORT: String(port),
            JWT_SECRET: testSecret,
            CLIENT_ORIGIN: 'http://127.0.0.1:5173',
            SERVE_STATIC_BUILD: 'false',
            STRIPE_SECRET_KEY: '',
            STRIPE_WEBHOOK_SECRET: '',
        },
        stdio: 'ignore',
    });
    baseUrl = `http://127.0.0.1:${port}`;
    for (let i = 0; i < 60; i += 1) {
        try {
            const health = await request('/api/health');
            if (health.status === 200 && health.body?.db === true) return;
        } catch { /* server startup in progress */ }
        if (child.exitCode !== null) throw new Error(`Test API server exited early (${child.exitCode}).`);
        await new Promise((resolve) => setTimeout(resolve, 500));
    }
    throw new Error('Test API server did not become healthy.');
}

async function stopServer() {
    if (!child || child.exitCode !== null) return;
    child.kill('SIGTERM');
    let timeout;
    const stopped = await Promise.race([
        new Promise((resolve) => child.once('exit', () => resolve(true))),
        new Promise((resolve) => { timeout = setTimeout(() => resolve(false), 10000); }),
    ]);
    clearTimeout(timeout);
    if (!stopped && child.exitCode === null) child.kill('SIGKILL');
}

async function main() {
    assertSafeDatabase();
    await pool.query('SELECT 1');
    const port = await freePort();
    await startServer(port);

    const buyer = await createUser('buyer', 'buyer');
    const owner = await createUser('seller', 'owner');
    const worker = await createUser('seller', 'worker');
    const manager = await createUser('seller', 'manager');
    const otherOwner = await createUser('seller', 'other-owner');
    const otherWorker = await createUser('seller', 'other-worker');
    const admin = await createUser('admin', 'admin');
    const businessId = await createBusiness(owner, [worker, manager], 'primary business');
    const otherBusinessId = await createBusiness(otherOwner, [otherWorker], 'other business');
    // The seller middleware requires explicit context when a user has more
    // than one active business membership. Select the test target so the
    // following STAFF authorization assertion reaches the service predicate.
    manager.token = jwt.sign({ id: manager.id, email: manager.email, businessId }, testSecret, { expiresIn: '30m' });

    await pool.query(
        `INSERT INTO admin_assignments (user_id,team,functional_role,modules,permissions,status,assigned_at)
         VALUES ($1,'FULFILLMENT_AND_LOGISTICS','TEAM_MEMBER',ARRAY['logistics'],
                 '["logistics.update"]'::jsonb,'ACTIVE',NOW())`,
        [admin.id]
    );

    const orderId = await createOrder({ buyer, seller: owner, businessId, suffix: 'lifecycle' });
    const pickup = await request(`/api/admin/orders/${encodeURIComponent(orderId)}/logistics`, {
        token: admin.token, method: 'POST', body: { action: 'pickup_request', courierPartner: 'Verifier Courier' },
    });
    assert(pickup.status === 200 && pickup.body?.deliveryTask?.taskState === 'NOT_STARTED',
        `pickup_request failed: HTTP ${pickup.status} ${JSON.stringify(pickup.body)}`);
    const taskId = pickup.body.deliveryTask.taskId;
    for (const [index, status] of ['PAYMENT_HELD', 'CONFIRMED', 'PROCESSING'].entries()) {
        const eligibleOrderId = await createOrder({ buyer, seller: owner, businessId, status, suffix: `eligible-${index}` });
        const eligibleTask = await pickupTask(eligibleOrderId, admin);
        assert(eligibleTask.taskState === 'NOT_STARTED', `Eligible ${status} order did not create a task.`);
    }
    const repeatedPickup = await request(`/api/admin/orders/${encodeURIComponent(orderId)}/logistics`, {
        token: admin.token, method: 'POST', body: { action: 'pickup_request' },
    });
    assert(repeatedPickup.status === 200 && repeatedPickup.body?.deliveryTask?.taskId === taskId
        && repeatedPickup.body?.replayed === true, 'Duplicate pickup did not return the same task as a replay.');
    const taskCount = await pool.query('SELECT COUNT(*)::int AS count FROM delivery_tasks WHERE order_id=$1', [orderId]);
    assert(taskCount.rows[0].count === 1, 'Duplicate pickup created more than one task.');

    const concurrentOrderId = await createOrder({ buyer, seller: owner, businessId, suffix: 'concurrent-pickup' });
    const concurrentPickups = await Promise.all([1, 2].map(() => request(
        `/api/admin/orders/${encodeURIComponent(concurrentOrderId)}/logistics`,
        { token: admin.token, method: 'POST', body: { action: 'pickup_request' } }
    )));
    assert(concurrentPickups.every((result) => result.status === 200)
        && concurrentPickups[0].body.deliveryTask.taskId === concurrentPickups[1].body.deliveryTask.taskId,
    'Concurrent pickup requests did not converge on the same task.');
    const concurrentTaskCount = await pool.query(
        'SELECT COUNT(*)::int AS count FROM delivery_tasks WHERE order_id=$1', [concurrentOrderId]
    );
    assert(concurrentTaskCount.rows[0].count === 1, 'Concurrent pickup created duplicate tasks.');

    const sellerTaskList = await request('/api/seller/delivery/tasks', { token: owner.token });
    assert(sellerTaskList.status === 200 && sellerTaskList.body.tasks.some((row) => row.taskId === taskId),
        'Business owner could not discover the task.');
    const crossBusinessRead = await request(`/api/seller/delivery/tasks/${taskId}`, { token: otherOwner.token });
    assert(crossBusinessRead.status === 404, 'Cross-business task read was not denied.');
    const crossBusinessMutation = await request(`/api/seller/delivery/tasks/${taskId}/assignments`, {
        token: otherOwner.token, method: 'POST', body: {
            targetUserId: otherWorker.id, expectedTaskVersion: 1, idempotencyKey: key('cross-business'),
        },
    });
    assert(crossBusinessMutation.status === 404, 'Cross-business assignment mutation was not denied.');
    const publicCreation = await request('/api/delivery/tasks', {
        token: worker.token, method: 'POST', body: { orderId, obligationKey: 'standard_delivery' },
    });
    assert(publicCreation.status === 404, 'An unauthorized public task-creation route is exposed.');
    const managerProposal = await request(`/api/seller/delivery/tasks/${taskId}/assignments`, {
        token: manager.token, method: 'POST', body: {
            targetUserId: worker.id, expectedTaskVersion: 1, idempotencyKey: key('manager-denied'),
        },
    });
    assert(managerProposal.status === 403, 'Manager gained owner-only assignment-management authority.');

    const proposal = await request(`/api/seller/delivery/tasks/${taskId}/assignments`, {
        token: owner.token, method: 'POST', body: {
            targetUserId: worker.id, expectedTaskVersion: 1, idempotencyKey: key('propose'),
        },
    });
    assert(proposal.status === 201 && proposal.body.assignmentState === 'PROPOSED',
        `Assignment proposal failed: HTTP ${proposal.status} ${JSON.stringify(proposal.body)}`);
    const assignmentId = proposal.body.assignmentId;
    const activation = await request(`/api/seller/delivery/assignments/${assignmentId}/activate`, {
        token: owner.token, method: 'POST', body: {
            expectedTaskVersion: proposal.body.taskVersion,
            expectedAssignmentVersion: proposal.body.assignmentVersion,
            idempotencyKey: key('activate'),
        },
    });
    assert(activation.status === 200 && activation.body.assignmentState === 'ASSIGNED',
        `Assignment activation failed: HTTP ${activation.status} ${JSON.stringify(activation.body)}`);

    const offer = await request(`/api/delivery/assignments/${assignmentId}`, { token: worker.token });
    assert(offer.status === 200 && offer.body.assignment.assignmentState === 'ASSIGNED',
        'Assigned actor could not read their offer.');
    const strangerRead = await request(`/api/delivery/assignments/${assignmentId}`, { token: otherWorker.token });
    assert(strangerRead.status === 404, 'Another actor could read the assignment offer.');
    await pool.query(
        `UPDATE delivery_capabilities SET status='REVOKED', revoked_at=NOW(), version=version+1
          WHERE business_id=$1 AND user_id=$2 AND status='ACTIVE'`,
        [businessId, worker.id]
    );
    const revokedAcceptance = await request(`/api/delivery/tasks/${taskId}/accept`, {
        token: worker.token, method: 'POST', body: {
            expectedTaskVersion: activation.body.taskVersion,
            expectedAssignmentVersion: activation.body.assignmentVersion,
            idempotencyKey: key('revoked-capability'),
        },
    });
    assert(revokedAcceptance.status === 403 && revokedAcceptance.body.code === 'AUTHORIZATION_REVOKED',
        'A revoked delivery capability did not block assignment acceptance.');
    await pool.query(
        `INSERT INTO delivery_capabilities (business_id,user_id,status,created_by,status_reason)
         VALUES ($1,$2,'ACTIVE',$3,'Job 2.14 verifier restored fixture capability')`,
        [businessId, worker.id, owner.id]
    );
    const acceptance = await request(`/api/delivery/tasks/${taskId}/accept`, {
        token: worker.token, method: 'POST', body: {
            expectedTaskVersion: activation.body.taskVersion,
            expectedAssignmentVersion: activation.body.assignmentVersion,
            idempotencyKey: key('accept'),
        },
    });
    assert(acceptance.status === 200 && acceptance.body.assignmentState === 'ACCEPTED',
        `Assignment acceptance failed: HTTP ${acceptance.status} ${JSON.stringify(acceptance.body)}`);

    const startRequest = {
        expectedTaskVersion: acceptance.body.taskVersion,
        expectedAssignmentVersion: acceptance.body.assignmentVersion,
        idempotencyKey: key('start'),
    };
    const competingStartRequest = { ...startRequest, idempotencyKey: key('competing-start') };
    const competingStarts = await Promise.all([startRequest, competingStartRequest].map((body) => request(
        `/api/delivery/tasks/${taskId}/start`, { token: worker.token, method: 'POST', body }
    )));
    const startedIndex = competingStarts.findIndex((result) => result.status === 200);
    const deniedStart = competingStarts.find((result) => result.status === 409);
    assert(startedIndex >= 0 && deniedStart && competingStarts[startedIndex].body.taskState === 'IN_PROGRESS',
        `Concurrent StartDeliveryTask calls were not serialized: ${JSON.stringify(competingStarts)}`);
    const started = competingStarts[startedIndex];
    const successfulStartRequest = [startRequest, competingStartRequest][startedIndex];
    const startReplay = await request(`/api/delivery/tasks/${taskId}/start`, {
        token: worker.token, method: 'POST', body: successfulStartRequest,
    });
    assert(startReplay.status === 200 && startReplay.body.replayed === true,
        'StartDeliveryTask idempotent replay did not return the finalized result.');
    const staleOutcome = await request(`/api/delivery/tasks/${taskId}/outcome`, {
        token: worker.token, method: 'POST', body: {
            expectedTaskVersion: 1, expectedAssignmentVersion: started.body.assignmentVersion,
            outcome: 'FAILED', reason: 'stale version check', idempotencyKey: key('stale-outcome'),
        },
    });
    assert(staleOutcome.status === 409 && staleOutcome.body.code === 'VERSION_CONFLICT',
        'Stale task version was not rejected.');
    const failed = await request(`/api/delivery/tasks/${taskId}/outcome`, {
        token: worker.token, method: 'POST', body: {
            expectedTaskVersion: started.body.taskVersion,
            expectedAssignmentVersion: started.body.assignmentVersion,
            outcome: 'FAILED', reason: 'isolated verification failure', idempotencyKey: key('failed-outcome'),
        },
    });
    assert(failed.status === 200 && failed.body.taskState === 'FAILED' && failed.body.attemptNumber === 1,
        `Failed outcome was not persisted: HTTP ${failed.status} ${JSON.stringify(failed.body)}`);

    const reassignmentOrderId = await createOrder({ buyer, seller: owner, businessId, suffix: 'reassignment' });
    const reassignmentPickup = await request(`/api/admin/orders/${encodeURIComponent(reassignmentOrderId)}/logistics`, {
        token: admin.token, method: 'POST', body: { action: 'pickup_request' },
    });
    assert(reassignmentPickup.status === 200, 'Could not create reassignment fixture task.');
    const reassignmentTaskId = reassignmentPickup.body.deliveryTask.taskId;
    const reassignmentProposal = await request(`/api/seller/delivery/tasks/${reassignmentTaskId}/assignments`, {
        token: owner.token, method: 'POST', body: {
            targetUserId: worker.id, expectedTaskVersion: 1, idempotencyKey: key('reassign-propose'),
        },
    });
    const reassignmentActivation = await request(
        `/api/seller/delivery/assignments/${reassignmentProposal.body.assignmentId}/activate`,
        { token: owner.token, method: 'POST', body: {
            expectedTaskVersion: reassignmentProposal.body.taskVersion,
            expectedAssignmentVersion: reassignmentProposal.body.assignmentVersion,
            idempotencyKey: key('reassign-activate'),
        } }
    );
    const reassignmentAcceptance = await request(`/api/delivery/tasks/${reassignmentTaskId}/accept`, {
        token: worker.token, method: 'POST', body: {
            expectedTaskVersion: reassignmentActivation.body.taskVersion,
            expectedAssignmentVersion: reassignmentActivation.body.assignmentVersion,
            idempotencyKey: key('reassign-accept'),
        },
    });
    const reassignmentRequest = {
        assignmentId: reassignmentProposal.body.assignmentId,
        targetUserId: manager.id,
        expectedTaskVersion: reassignmentAcceptance.body.taskVersion,
        expectedAssignmentVersion: reassignmentAcceptance.body.assignmentVersion,
        reason: 'isolated reassignment verification',
        idempotencyKey: key('reassign'),
    };
    const reassigned = await request(`/api/seller/delivery/tasks/${reassignmentTaskId}/reassign`, {
        token: owner.token, method: 'POST', body: reassignmentRequest,
    });
    assert(reassigned.status === 200 && reassigned.body.predecessorAssignmentId === reassignmentProposal.body.assignmentId
        && reassigned.body.taskId === reassignmentTaskId,
        `Reassignment failed: HTTP ${reassigned.status} ${JSON.stringify(reassigned.body)}`);
    const reassignmentReplay = await request(`/api/seller/delivery/tasks/${reassignmentTaskId}/reassign`, {
        token: owner.token, method: 'POST', body: reassignmentRequest,
    });
    assert(reassignmentReplay.status === 200 && reassignmentReplay.body.replayed === true
        && reassignmentReplay.body.assignmentId === reassigned.body.assignmentId,
    'Reassignment replay created a different successor.');
    const successorCount = await pool.query(
        `SELECT COUNT(*)::int AS count FROM delivery_assignments WHERE predecessor_assignment_id=$1`,
        [reassignmentProposal.body.assignmentId]
    );
    const reassignmentTaskCount = await pool.query(
        'SELECT COUNT(*)::int AS count FROM delivery_tasks WHERE order_id=$1', [reassignmentOrderId]
    );
    assert(successorCount.rows[0].count === 1 && reassignmentTaskCount.rows[0].count === 1,
        'Reassignment created a duplicate successor or changed task identity.');

    const declinedOrderId = await createOrder({ buyer, seller: owner, businessId, suffix: 'decline' });
    const declinedTask = await pickupTask(declinedOrderId, admin);
    const declineAssignment = await proposeAndActivate({ taskId: declinedTask.taskId, owner, target: worker, label: 'decline' });
    const decline = await request(`/api/delivery/tasks/${declinedTask.taskId}/decline`, {
        token: worker.token, method: 'POST', body: {
            expectedTaskVersion: declineAssignment.activation.taskVersion,
            expectedAssignmentVersion: declineAssignment.activation.assignmentVersion,
            reason: 'declined in isolated verifier', idempotencyKey: key('decline'),
        },
    });
    assert(decline.status === 200 && decline.body.assignmentState === 'DECLINED',
        `Assignment decline failed: HTTP ${decline.status} ${JSON.stringify(decline.body)}`);
    const successorAfterDecline = await request(`/api/seller/delivery/tasks/${declinedTask.taskId}/assignments`, {
        token: owner.token, method: 'POST', body: {
            targetUserId: manager.id, predecessorAssignmentId: declineAssignment.proposal.assignmentId,
            expectedTaskVersion: decline.body.taskVersion, idempotencyKey: key('decline-successor'),
        },
    });
    assert(successorAfterDecline.status === 201 && successorAfterDecline.body.assignmentState === 'PROPOSED',
        `A declined assignment could not produce its governed successor: HTTP ${successorAfterDecline.status} ${JSON.stringify(successorAfterDecline.body)}`);
    const declinedSuccessor = await pool.query(
        'SELECT predecessor_assignment_id FROM delivery_assignments WHERE id=$1',
        [successorAfterDecline.body.assignmentId]
    );
    assert(declinedSuccessor.rows[0]?.predecessor_assignment_id === declineAssignment.proposal.assignmentId,
        'Declined assignment successor link was not persisted.');

    const cancelledOrderId = await createOrder({ buyer, seller: owner, businessId, suffix: 'cancel' });
    const cancelledTask = await pickupTask(cancelledOrderId, admin);
    const cancelAssignment = await proposeAndActivate({ taskId: cancelledTask.taskId, owner, target: worker, label: 'cancel' });
    const cancelled = await request(`/api/seller/delivery/assignments/${cancelAssignment.proposal.assignmentId}/cancel`, {
        token: owner.token, method: 'POST', body: {
            expectedTaskVersion: cancelAssignment.activation.taskVersion,
            expectedAssignmentVersion: cancelAssignment.activation.assignmentVersion,
            reason: 'cancelled in isolated verifier', idempotencyKey: key('cancel'),
        },
    });
    assert(cancelled.status === 200 && cancelled.body.assignmentState === 'CANCELLED',
        `Assignment cancellation failed: HTTP ${cancelled.status} ${JSON.stringify(cancelled.body)}`);

    const revokedOrderId = await createOrder({ buyer, seller: owner, businessId, suffix: 'assignment-revoke' });
    const revokedTask = await pickupTask(revokedOrderId, admin);
    const revokeAssignment = await proposeAndActivate({ taskId: revokedTask.taskId, owner, target: worker, label: 'revoke' });
    const revokedAssignment = await request(`/api/seller/delivery/assignments/${revokeAssignment.proposal.assignmentId}/revoke`, {
        token: owner.token, method: 'POST', body: {
            expectedTaskVersion: revokeAssignment.activation.taskVersion,
            expectedAssignmentVersion: revokeAssignment.activation.assignmentVersion,
            reason: 'revoked in isolated verifier', idempotencyKey: key('assignment-revoke'),
        },
    });
    assert(revokedAssignment.status === 200 && revokedAssignment.body.assignmentState === 'REVOKED',
        `Assignment revocation failed: HTTP ${revokedAssignment.status} ${JSON.stringify(revokedAssignment.body)}`);
    const revokedOfferAcceptance = await request(`/api/delivery/tasks/${revokedTask.taskId}/accept`, {
        token: worker.token, method: 'POST', body: {
            expectedTaskVersion: revokedAssignment.body.taskVersion,
            expectedAssignmentVersion: revokedAssignment.body.assignmentVersion,
            idempotencyKey: key('revoked-offer'),
        },
    });
    assert(revokedOfferAcceptance.status === 409 && revokedOfferAcceptance.body.code === 'INVALID_ASSIGNMENT_STATE',
        'A revoked assignment remained acceptable.');

    const shippingOrderId = await createOrder({ buyer, seller: owner, businessId, suffix: 'label-only' });
    const label = await request(`/api/admin/orders/${encodeURIComponent(shippingOrderId)}/logistics`, {
        token: admin.token, method: 'POST', body: { action: 'shipping_label', trackingId: 'JOB214-LABEL' },
    });
    const labelTaskCount = await pool.query('SELECT COUNT(*)::int AS count FROM delivery_tasks WHERE order_id=$1', [shippingOrderId]);
    assert(label.status === 200 && labelTaskCount.rows[0].count === 0,
        'shipping_label created a delivery task.');

    const unresolvedOrderId = await createOrder({ buyer, seller: owner, suffix: 'unresolved' });
    const unresolvedPickup = await request(`/api/admin/orders/${encodeURIComponent(unresolvedOrderId)}/logistics`, {
        token: admin.token, method: 'POST', body: { action: 'pickup_request' },
    });
    const unresolvedState = await pool.query('SELECT status FROM orders WHERE id=$1', [unresolvedOrderId]);
    const unresolvedTasks = await pool.query('SELECT COUNT(*)::int AS count FROM delivery_tasks WHERE order_id=$1', [unresolvedOrderId]);
    assert(unresolvedPickup.status === 409 && unresolvedPickup.body.code === 'DELIVERY_BUSINESS_IDENTITY_UNRESOLVED'
        && unresolvedState.rows[0].status === 'PENDING' && unresolvedTasks.rows[0].count === 0,
    'Unresolved business identity did not fail closed atomically.');

    const multiSellerOrderId = await createOrder({ buyer, seller: owner, businessId, secondSeller: otherOwner,
        secondBusinessId: otherBusinessId, suffix: 'multi-seller' });
    const multiSellerPickup = await request(`/api/admin/orders/${encodeURIComponent(multiSellerOrderId)}/logistics`, {
        token: admin.token, method: 'POST', body: { action: 'pickup_request' },
    });
    assert(multiSellerPickup.status === 409
        && multiSellerPickup.body.code === 'DELIVERY_TASK_NOT_SUPPORTED_FOR_MULTI_SELLER_ORDER',
    'Multi-seller order was not delivery-blocked.');

    const gates = await pool.query('SELECT gate_id,state FROM delivery_runtime_gates ORDER BY gate_id');
    assert(gates.rowCount === 5 && gates.rows.every((gate) => gate.state === 'CLOSED'),
        'A runtime gate was opened or canonical gate count changed.');
    const stored = await pool.query(
        `SELECT t.status, COUNT(DISTINCT a.id)::int AS assignments,
                COUNT(DISTINCT da.id)::int AS attempts,
                COUNT(DISTINCT au.id)::int AS start_audits,
                COUNT(DISTINCT CASE WHEN audit.event_type='TASK_CREATED' THEN audit.id END)::int AS creation_audits,
                COUNT(DISTINCT CASE WHEN audit.event_type='ASSIGNMENT_CREATED' THEN audit.id END)::int AS assignment_audits,
                COUNT(DISTINCT CASE WHEN audit.event_type='ASSIGNMENT_ACTIVATED' THEN audit.id END)::int AS activation_audits,
                COUNT(DISTINCT CASE WHEN audit.event_type='ASSIGNMENT_ACCEPTED' THEN audit.id END)::int AS acceptance_audits,
                COUNT(DISTINCT CASE WHEN audit.event_type='TASK_FAILED' THEN audit.id END)::int AS failure_audits
           FROM delivery_tasks t
           LEFT JOIN delivery_assignments a ON a.task_id=t.id
           LEFT JOIN delivery_attempts da ON da.task_id=t.id
           LEFT JOIN delivery_operational_audit au ON au.task_id=t.id AND au.event_type='TASK_STARTED'
           LEFT JOIN delivery_operational_audit audit ON audit.task_id=t.id
          WHERE t.id=$1 GROUP BY t.id`,
        [taskId]
    );
    assert(stored.rows[0]?.status === 'FAILED' && stored.rows[0]?.assignments === 1
        && stored.rows[0]?.attempts === 1 && stored.rows[0]?.start_audits === 1
        && stored.rows[0]?.creation_audits === 1 && stored.rows[0]?.assignment_audits === 1
        && stored.rows[0]?.activation_audits === 1 && stored.rows[0]?.acceptance_audits === 1
        && stored.rows[0]?.failure_audits === 1,
    'Persisted task, assignment, attempt, or audit counts do not match the verified flow.');
    console.log('PASS: Job 2.14 PostgreSQL/HTTP lifecycle, all eligible pickup states, sequential/concurrent pickup uniqueness, identity fail-closed, seller isolation, owner-only management, no public task creation, actor offers and capability revocation, assignment accept/decline/revoke/cancel, successor linkage and reassignment identity/idempotency, concurrent StartDeliveryTask serialization/replay, stale-version rejection, failed attempt/audit, shipping_label separation, and all-CLOSED runtime gates verified. Test fixtures remain in disposable trustnest_test because audit/attempt records are append-only.');
}

main()
    .catch((error) => {
        console.error(`FAIL: Job 2.14 verification: ${error.message}`);
        process.exitCode = 1;
    })
    .finally(async () => {
        await stopServer();
        await pool.end();
    });
