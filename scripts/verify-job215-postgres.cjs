'use strict';

// Creates and drops one uniquely named local PostgreSQL database. The API is
// started against that database; no hosted URL or shared test data is touched.
const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { createServer } = require('node:net');
const fs = require('node:fs');
const path = require('node:path');
const { Pool } = require('pg');
const jwt = require('jsonwebtoken');
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });

const root = path.resolve(__dirname, '..');
const baseTestUrl = String(process.env.TEST_DATABASE_URL ?? '').trim();
const hostedUrl = String(process.env.DATABASE_URL ?? '').trim();
const testSecret = 'job215-http-verification-secret-0123456789abcdef';
const prefix = `job215-${randomUUID()}`;
const databaseName = `job215_${randomUUID().replaceAll('-', '')}_trustnest_test`;
let testDatabaseUrl;
let adminPool;
let pool;
let child;
let baseUrl;
let temporaryDatabaseCreated = false;
const userIds = [];

function assert(condition, message) {
    if (!condition) throw new Error(message);
}

function cloneUrlForDatabase(raw, database) {
    const url = new URL(raw);
    url.pathname = `/${database}`;
    return url.toString();
}

function assertSafeBaseUrl() {
    if (!baseTestUrl) throw new Error('TEST_DATABASE_URL is required; refusing to use DATABASE_URL.');
    const url = new URL(baseTestUrl);
    const database = decodeURIComponent(url.pathname.slice(1));
    if (!['postgres:', 'postgresql:'].includes(url.protocol)
        || !new Set(['localhost', '127.0.0.1', '::1']).has(url.hostname)
        || !/trustnest[_-]test$/i.test(database)
        || baseTestUrl === hostedUrl) {
        throw new Error('Refusing verification: TEST_DATABASE_URL must be local, disposable, and distinct from DATABASE_URL.');
    }
}

async function createTemporaryDatabase() {
    assertSafeBaseUrl();
    adminPool = new Pool({ connectionString: baseTestUrl, max: 2, connectionTimeoutMillis: 3000 });
    const base = await adminPool.query('SELECT current_database() AS database, inet_server_addr()::text AS address');
    assert(base.rows[0]?.database === 'trustnest_test', 'Base local test connection did not resolve to trustnest_test.');
    testDatabaseUrl = cloneUrlForDatabase(baseTestUrl, databaseName);
    await adminPool.query(`CREATE DATABASE "${databaseName}"`);
    temporaryDatabaseCreated = true;
    pool = new Pool({ connectionString: testDatabaseUrl, max: 12, connectionTimeoutMillis: 3000 });
    await pool.query(fs.readFileSync(path.join(root, 'schema.sql'), 'utf8'));
    console.log(`Created isolated local PostgreSQL database ${databaseName} and initialized schema.sql.`);
}

async function freePort() {
    const server = createServer();
    await new Promise((resolve, reject) => server.listen(0, '127.0.0.1', resolve).once('error', reject));
    const { port } = server.address();
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    return port;
}

async function request(pathname, { token, method = 'GET', body, form } = {}) {
    const headers = { ...(token ? { authorization: `Bearer ${token}` } : {}) };
    if (body !== undefined) headers['content-type'] = 'application/json';
    const response = await fetch(`${baseUrl}${pathname}`, {
        method, headers,
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        ...(form ? { body: form } : {}),
        signal: AbortSignal.timeout(15000),
    });
    const text = await response.text();
    let parsed;
    try { parsed = JSON.parse(text); } catch { parsed = text; }
    return { status: response.status, body: parsed, headers: response.headers };
}

function idempotencyKey(label) { return `${label}-${randomUUID()}`; }

async function createUser(role, suffix) {
    const id = randomUUID();
    const email = `${prefix}-${suffix}-${id}@test.invalid`;
    await pool.query(
        `INSERT INTO users (id,name,email,password_hash,role,seller_type,seller_can_sell)
         VALUES ($1,$2,$3,'job215-test-only',$4,CASE WHEN $4='seller' THEN 'business' ELSE NULL END,$5)`,
        [id, `Job 2.15 ${suffix}`, email, role, role === 'seller']
    );
    userIds.push(id);
    return { id, email, token: jwt.sign({ id, email }, testSecret, { expiresIn: '30m' }) };
}

async function createBusiness(owner, workers, label) {
    const businessId = randomUUID();
    await pool.query(
        `INSERT INTO businesses (id,seller_account_id,display_name,verification_status,status)
         VALUES ($1,$2,$3,'VERIFIED','ACTIVE')`,
        [businessId, owner.id, `Job 2.15 ${label}`]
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
             VALUES ($1,$2,'ACTIVE',$3,'Job 2.15 isolated verifier fixture')`,
            [businessId, worker.id, owner.id]
        );
    }
    return businessId;
}

async function createOrder({ buyer, seller, businessId, label }) {
    const orderId = `${prefix}-${label}`;
    const productId = randomUUID();
    await pool.query(
        `INSERT INTO products (id,seller_id,name,price,stock,category,condition)
         VALUES ($1,$2,$3,100,10,'Test','NEW')`,
        [productId, seller.id, `Job 2.15 ${label}`]
    );
    await pool.query(
        `INSERT INTO orders (id,buyer_id,status,subtotal,total,shipping_address)
         VALUES ($1,$2,'PENDING',100,100,'{}'::jsonb)`, [orderId, buyer.id]
    );
    await pool.query(
        `INSERT INTO order_items (order_id,product_id,seller_id,quantity,price,business_id)
         VALUES ($1,$2,$3,1,100,$4)`, [orderId, productId, seller.id, businessId]
    );
    return orderId;
}

async function pickupTask(orderId, admin) {
    const response = await request(`/api/admin/orders/${encodeURIComponent(orderId)}/logistics`, {
        token: admin.token, method: 'POST', body: { action: 'pickup_request' },
    });
    assert(response.status === 200 && response.body.deliveryTask?.taskId,
        `Could not create task: HTTP ${response.status} ${JSON.stringify(response.body)}`);
    return response.body.deliveryTask;
}

async function assignAndStart({ orderId, owner, actor, admin, label }) {
    const task = await pickupTask(orderId, admin);
    const proposal = await request(`/api/seller/delivery/tasks/${task.taskId}/assignments`, {
        token: owner.token, method: 'POST', body: {
            targetUserId: actor.id, expectedTaskVersion: task.taskVersion,
            idempotencyKey: idempotencyKey(`${label}-proposal`),
        },
    });
    assert(proposal.status === 201, `Assignment proposal failed: ${JSON.stringify(proposal.body)}`);
    const activation = await request(`/api/seller/delivery/assignments/${proposal.body.assignmentId}/activate`, {
        token: owner.token, method: 'POST', body: {
            expectedTaskVersion: proposal.body.taskVersion,
            expectedAssignmentVersion: proposal.body.assignmentVersion,
            idempotencyKey: idempotencyKey(`${label}-activate`),
        },
    });
    assert(activation.status === 200, `Assignment activation failed: ${JSON.stringify(activation.body)}`);
    const accepted = await request(`/api/delivery/tasks/${task.taskId}/accept`, {
        token: actor.token, method: 'POST', body: {
            expectedTaskVersion: activation.body.taskVersion,
            expectedAssignmentVersion: activation.body.assignmentVersion,
            idempotencyKey: idempotencyKey(`${label}-accept`),
        },
    });
    assert(accepted.status === 200, `Assignment accept failed: ${JSON.stringify(accepted.body)}`);
    const started = await request(`/api/delivery/tasks/${task.taskId}/start`, {
        token: actor.token, method: 'POST', body: {
            expectedTaskVersion: accepted.body.taskVersion,
            expectedAssignmentVersion: accepted.body.assignmentVersion,
            idempotencyKey: idempotencyKey(`${label}-start`),
        },
    });
    assert(started.status === 200, `StartDeliveryTask failed: ${JSON.stringify(started.body)}`);
    return { taskId: task.taskId, assignmentId: proposal.body.assignmentId,
        taskVersion: started.body.taskVersion, assignmentVersion: started.body.assignmentVersion };
}

function startServer(port) {
    child = spawn(process.execPath, ['server.cjs'], {
        cwd: root,
        env: {
            ...process.env, DATABASE_URL: testDatabaseUrl, TEST_DATABASE_URL: testDatabaseUrl,
            NODE_ENV: 'test', PORT: String(port), JWT_SECRET: testSecret,
            CLIENT_ORIGIN: 'http://127.0.0.1:5173', SERVE_STATIC_BUILD: 'false',
            STRIPE_SECRET_KEY: '', STRIPE_WEBHOOK_SECRET: '', REDIS_URL: '',
            SENSITIVE_EVIDENCE_STORAGE_MODE: 'disabled', SENSITIVE_EVIDENCE_S3_BUCKET: '',
        },
        stdio: 'ignore',
    });
    baseUrl = `http://127.0.0.1:${port}`;
    return (async () => {
        for (let i = 0; i < 60; i += 1) {
            try {
                const health = await request('/api/health');
                if (health.status === 200 && health.body?.db === true) {
                    const migrations = await pool.query(
                        `SELECT COUNT(*)::int AS count FROM delivery_migration_history
                          WHERE version IN (2026092501, 2026092502)`
                    );
                    if (migrations.rows[0]?.count === 2) return;
                }
            } catch { /* API startup in progress */ }
            if (child.exitCode !== null) throw new Error(`Test API server exited early (${child.exitCode}).`);
            await new Promise((resolve) => setTimeout(resolve, 500));
        }
        throw new Error('Test API server did not become healthy.');
    })();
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

async function verifyStorageAdapterDouble() {
    const { createPrivateEvidenceStorage } = require('../backend/src/storage/privateEvidenceStorage.cjs');
    const objects = new Map();
    const calls = [];
    const sdk = (fn) => ({ promise: fn });
    const fakeS3 = {
        upload: (params) => sdk(async () => {
            calls.push(['upload', params.ACL, params.ServerSideEncryption]);
            objects.set(params.Key, { Body: params.Body, ContentLength: params.Body.length,
                Metadata: params.Metadata, ContentType: params.ContentType, Tags: params.Tagging });
        }),
        headObject: (params) => sdk(async () => {
            const object = objects.get(params.Key);
            if (!object) throw new Error('missing object');
            return { ContentLength: object.ContentLength, Metadata: object.Metadata };
        }),
        copyObject: (params) => sdk(async () => {
            const sourceKey = params.CopySource.split('/').slice(1).map(decodeURIComponent).join('/');
            const source = objects.get(sourceKey);
            if (!source) throw new Error('missing source object');
            calls.push(['copy', params.ACL, params.ServerSideEncryption]);
            objects.set(params.Key, { ...source, ContentType: params.ContentType, Tags: params.Tagging });
        }),
        deleteObject: (params) => sdk(async () => { objects.delete(params.Key); }),
        getObject: (params) => sdk(async () => ({ Body: objects.get(params.Key)?.Body })),
        putObjectTagging: (params) => sdk(async () => {
            objects.get(params.Key).Tags = params.Tagging.TagSet;
        }),
    };
    const storage = createPrivateEvidenceStorage({ mode: 's3-private', bucket: 'job215-private-test', createClient: () => fakeS3 });
    const bytes = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
    const sha256 = require('node:crypto').createHash('sha256').update(bytes).digest('hex');
    const reservationId = randomUUID();
    const stagingKey = `delivery-evidence/staging/${reservationId}/item`;
    const objectKey = `delivery-evidence/objects/${randomUUID()}`;
    await storage.stage({ stagingKey, buffer: bytes, contentType: 'image/jpeg', sha256, reservationId });
    await storage.finalize({ stagingKey, objectKey, sizeBytes: bytes.length,
        contentType: 'image/jpeg', sha256, reservationId });
    await storage.markReferenced({ objectKey, reservationId });
    const downloaded = await storage.download(objectKey);
    assert(downloaded.Body.equals(bytes), 'Private storage double returned different media bytes.');
    assert(!objects.has(stagingKey) && objects.get(objectKey).Tags[0].Value === 'REFERENCED',
        'Private storage finalization or referenced tagging did not complete.');
    assert(calls.every((call) => call[1] === 'private' && call[2] === 'AES256'),
        'Private storage omitted private ACL or server-side encryption.');
    let corruptSizeRejected = false;
    try { await storage.finalize({ stagingKey: `missing/${randomUUID()}`, objectKey: `x/${randomUUID()}`,
        sizeBytes: 999, contentType: 'image/jpeg', sha256, reservationId }); }
    catch { corruptSizeRejected = true; }
    assert(corruptSizeRejected, 'Private storage accepted a missing/corrupt staged object.');
}

async function verifyManifestBounds() {
    const { DeliveryEvidenceService } = require('../backend/src/services/DeliveryEvidenceService.cjs');
    const evidence = new DeliveryEvidenceService({ boundary: {}, repository: {}, authorizationService: {},
        storage: null, redis: null });
    const note = (noteText) => ({ kind: 'NOTE', note: noteText });
    assert(evidence.normalizeManifest([note('x'.repeat(1024))]).items.length === 1,
        'The 1,024-character NOTE boundary was rejected.');
    for (const value of [Array(11).fill(note('x')), [note('x'.repeat(1025))]]) {
        let rejected = false;
        try { evidence.normalizeManifest(value); } catch { rejected = true; }
        assert(rejected, 'An over-limit evidence manifest was accepted.');
    }
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0x01]);
    assert(evidence.normalizeManifest([{ kind: 'PHOTO', fileIndex: 0 }],
        [{ buffer: jpeg, mimetype: 'image/jpeg' }]).totalBytes === jpeg.length,
    'A valid JPEG signature was rejected.');
    for (const file of [
        { buffer: Buffer.from('not jpeg'), mimetype: 'image/jpeg' },
        { buffer: Buffer.from('not pdf'), mimetype: 'application/pdf' },
    ]) {
        let rejected = false;
        try { evidence.normalizeManifest([{ kind: 'PHOTO', fileIndex: 0 }], [file]); } catch { rejected = true; }
        assert(rejected, 'Evidence MIME/signature mismatch was accepted.');
    }
    const oversized = Buffer.alloc(10 * 1024 * 1024 + 1, 1);
    let objectLimitRejected = false;
    try { evidence.normalizeManifest([{ kind: 'PHOTO', fileIndex: 0 }],
        [{ buffer: oversized, mimetype: 'image/jpeg' }]); } catch { objectLimitRejected = true; }
    assert(objectLimitRejected, 'A media object larger than 10 MiB was accepted.');
    const images = [10, 10, 5].map((mb) => {
        const buffer = Buffer.alloc(mb * 1024 * 1024);
        buffer.set([0xff, 0xd8, 0xff]);
        return { buffer, mimetype: 'image/jpeg' };
    });
    const exactAggregate = evidence.normalizeManifest(images.map((_, fileIndex) => ({ kind: 'PHOTO', fileIndex })), images);
    assert(exactAggregate.totalBytes === 25 * 1024 * 1024, 'The exact 25 MiB aggregate boundary was rejected.');
    const tooLarge = [...images.slice(0, 2), { buffer: Buffer.alloc(5 * 1024 * 1024 + 1), mimetype: 'image/jpeg' }];
    tooLarge[2].buffer.set([0xff, 0xd8, 0xff]);
    let aggregateRejected = false;
    try { evidence.normalizeManifest(tooLarge.map((_, fileIndex) => ({ kind: 'PHOTO', fileIndex })), tooLarge); }
    catch { aggregateRejected = true; }
    assert(aggregateRejected, 'An aggregate evidence payload larger than 25 MiB was accepted.');
}

async function main() {
    await createTemporaryDatabase();
    const port = await freePort();
    await startServer(port);

    const buyer = await createUser('buyer', 'buyer');
    const otherBuyer = await createUser('buyer', 'other-buyer');
    const owner = await createUser('seller', 'owner');
    const actor = await createUser('seller', 'actor');
    const secondActor = await createUser('seller', 'second-actor');
    const otherActor = await createUser('seller', 'other-actor');
    const admin = await createUser('admin', 'admin');
    const businessId = await createBusiness(owner, [actor, secondActor, otherActor], 'delivery business');
    await pool.query(
        `INSERT INTO admin_assignments (user_id,team,functional_role,modules,permissions,status,assigned_at)
         VALUES ($1,'FULFILLMENT_AND_LOGISTICS','TEAM_MEMBER',ARRAY['logistics'],
                 '["logistics.update","logistics.view"]'::jsonb,'ACTIVE',NOW())`, [admin.id]
    );

    const { ApplicationTransitionBoundary } = require('../backend/src/services/ApplicationTransitionBoundary.cjs');
    const { DeliveryAuthorizationService } = require('../backend/src/services/DeliveryAuthorizationService.cjs');
    const { DeliveryIdempotencyService } = require('../backend/src/services/DeliveryIdempotencyService.cjs');
    const { DeliveryIdempotencyRepository } = require('../backend/src/repositories/DeliveryIdempotencyRepository.cjs');
    const { DeliveryFoundationRepository } = require('../backend/src/repositories/DeliveryFoundationRepository.cjs');
    const { DeliveryTaskRepository } = require('../backend/src/repositories/DeliveryTaskRepository.cjs');
    const { DeliveryTaskService } = require('../backend/src/services/DeliveryTaskService.cjs');
    const { DeliveryEvidenceService } = require('../backend/src/services/DeliveryEvidenceService.cjs');
    const { OrderStateService } = require('../backend/src/services/OrderStateService.cjs');
    const { OrderStateRepository } = require('../backend/src/repositories/OrderStateRepository.cjs');
    const boundary = new ApplicationTransitionBoundary({ db: pool });
    const auditRepository = new DeliveryFoundationRepository();
    const authorizationService = new DeliveryAuthorizationService();
    const idempotencyService = new DeliveryIdempotencyService({ boundary,
        repository: new DeliveryIdempotencyRepository(), auditRepository });
    const orderStateRepository = new OrderStateRepository();
    const unresolvedIdentityOrder = await createOrder({ buyer, seller: owner, businessId: null,
        label: 'job216-unresolved-business-identity' });
    assert(!(await orderStateRepository.hasSingleDeliveryBusiness(pool, unresolvedIdentityOrder, businessId)),
        'Order State accepted an order item without authoritative business identity.');
    const mediaObjects = new Map();
    const storage = {
        async stage({ stagingKey, buffer, contentType, sha256 }) {
            mediaObjects.set(stagingKey, { buffer: Buffer.from(buffer), contentType, sha256, referenced: false });
        },
        async finalize({ stagingKey, objectKey }) {
            mediaObjects.set(objectKey, mediaObjects.get(stagingKey));
            mediaObjects.delete(stagingKey);
        },
        async markReferenced({ objectKey }) { mediaObjects.get(objectKey).referenced = true; },
        async download(objectKey) { return { Body: mediaObjects.get(objectKey)?.buffer }; },
    };
    const redisStore = new Map();
    const redis = {
        async setex(key, _seconds, value) { redisStore.set(key, value); return 'OK'; },
        async getdel(key) { const value = redisStore.get(key) ?? null; redisStore.delete(key); return value; },
    };
    const evidenceService = new DeliveryEvidenceService({ boundary, repository: auditRepository,
        authorizationService, storage, redis });
    const orderStateService = new OrderStateService({ repository: orderStateRepository });
    const taskService = new DeliveryTaskService({ db: pool, boundary, repository: new DeliveryTaskRepository(),
        authorizationService, idempotencyService, auditRepository, evidenceService, orderStateService });

    const mainOrder = await createOrder({ buyer, seller: owner, businessId, label: 'execution-retry' });
    const mainTask = await assignAndStart({ orderId: mainOrder, owner, actor, admin, label: 'failed-with-note' });
    const noteOutcomeBody = {
        expectedTaskVersion: mainTask.taskVersion,
        expectedAssignmentVersion: mainTask.assignmentVersion,
        outcome: 'FAILED', reason: 'attempt failed in isolated verification',
        evidence: [{ kind: 'NOTE', note: 'Package left at approved pickup counter.' }],
        idempotencyKey: idempotencyKey('failed-note'),
    };
    const failed = await request(`/api/delivery/tasks/${mainTask.taskId}/outcome`, {
        token: actor.token, method: 'POST', body: noteOutcomeBody,
    });
    assert(failed.status === 200 && failed.body.attemptNumber === 1 && failed.body.outcome === 'FAILED',
        `FAILED outcome with NOTE failed: HTTP ${failed.status} ${JSON.stringify(failed.body)}`);
    const failedReplay = await request(`/api/delivery/tasks/${mainTask.taskId}/outcome`, {
        token: actor.token, method: 'POST', body: noteOutcomeBody,
    });
    assert(failedReplay.status === 200 && failedReplay.body.replayed === true
        && failedReplay.body.attemptId === failed.body.attemptId,
    'Outcome idempotency replay did not return the immutable original attempt.');

    const evidenceRows = await pool.query(
        `SELECT e.id, e.kind, e.note, e.object_key, e.size_bytes, e.content_type,
                a.id AS attempt_id, a.bounded_evidence_reference
           FROM delivery_evidence e JOIN delivery_attempts a ON a.id=e.attempt_id
          WHERE a.id=$1 ORDER BY e.id`, [failed.body.attemptId]
    );
    assert(evidenceRows.rowCount === 1 && evidenceRows.rows[0].kind === 'NOTE'
        && evidenceRows.rows[0].note === 'Package left at approved pickup counter.'
        && evidenceRows.rows[0].object_key === null
        && evidenceRows.rows[0].bounded_evidence_reference?.startsWith('manifest-sha256:'),
    'NOTE evidence or bounded manifest reference was not atomically persisted with the attempt.');
    let attemptMutationRejected = false;
    try { await pool.query("UPDATE delivery_attempts SET failure_reason='tampered' WHERE id=$1", [failed.body.attemptId]); }
    catch { attemptMutationRejected = true; }
    assert(attemptMutationRejected, 'The database allowed mutation of a finalized delivery attempt.');
    const evidenceId = evidenceRows.rows[0].id;
    const actorRead = await request(`/api/delivery/evidence/${evidenceId}`, { token: actor.token });
    const ownerRead = await request(`/api/seller/delivery/evidence/${evidenceId}`, { token: owner.token });
    const strangerRead = await request(`/api/delivery/evidence/${evidenceId}`, { token: otherActor.token });
    assert(actorRead.status === 200 && actorRead.body.evidence.note === 'Package left at approved pickup counter.',
        `Assigned actor evidence read was HTTP ${actorRead.status} ${JSON.stringify(actorRead.body)}.`);
    assert(ownerRead.status === 200 && ownerRead.body.evidence.note === actorRead.body.evidence.note,
        'Business owner could not read evidence in its business scope.');
    assert(strangerRead.status === 404,
        `Unrelated actor evidence read was HTTP ${strangerRead.status} ${JSON.stringify(strangerRead.body)}.`);
    const adminEvidence = await request(`/api/admin/delivery/evidence/${evidenceId}`, { token: admin.token });
    const deniedAdminEvidence = await request(`/api/admin/delivery/evidence/${evidenceId}`, { token: actor.token });
    const buyerSummary = await request(`/api/orders/${encodeURIComponent(mainOrder)}/delivery/evidence-summary`, { token: buyer.token });
    assert(adminEvidence.status === 200 && adminEvidence.body.evidence.note === actorRead.body.evidence.note,
        'Governed Logistics admin could not read scoped evidence.');
    assert(deniedAdminEvidence.status === 403, 'A non-admin was allowed into the governed admin evidence surface.');
    assert(buyerSummary.status === 200 && buyerSummary.body.evidence.length === 1
        && buyerSummary.body.evidence[0].kind === 'NOTE'
        && !Object.hasOwn(buyerSummary.body.evidence[0], 'note')
        && !Object.hasOwn(buyerSummary.body.evidence[0], 'objectKey'),
    'Buyer projection was not minimal or exposed evidence content/locator.');
    const otherBuyerSummary = await request(`/api/orders/${encodeURIComponent(mainOrder)}/delivery/evidence-summary`, { token: otherBuyer.token });
    assert(otherBuyerSummary.status === 200 && otherBuyerSummary.body.evidence.length === 0,
        'A buyer received evidence metadata for another buyer order.');

    let publicRetryStatus = (await request(`/api/delivery/tasks/${mainTask.taskId}/retry`, {
        token: actor.token, method: 'POST', body: { idempotencyKey: idempotencyKey('public-retry') },
    })).status;
    assert(publicRetryStatus === 404, 'A public retry route is exposed.');
    let unauthorizedRetryDenied = false;
    try {
        await taskService.retryFailedDeliveryTask({ taskId: mainTask.taskId,
            assignmentId: mainTask.assignmentId, actorUserId: owner.id, authorityContext: 'EXECUTION',
            expectedTaskVersion: failed.body.taskVersion, expectedAssignmentVersion: failed.body.assignmentVersion,
            idempotencyKey: idempotencyKey('wrong-execution-actor') });
    } catch (error) { unauthorizedRetryDenied = error.status === 403 || error.status === 404; }
    assert(unauthorizedRetryDenied, 'An unassigned user gained execution retry authority.');
    const retryInput = {
        taskId: mainTask.taskId, assignmentId: mainTask.assignmentId, actorUserId: actor.id,
        authorityContext: 'EXECUTION', expectedTaskVersion: failed.body.taskVersion,
        expectedAssignmentVersion: failed.body.assignmentVersion, idempotencyKey: idempotencyKey('execution-retry'),
    };
    const executionRetry = await taskService.retryFailedDeliveryTask(retryInput);
    const executionRetryReplay = await taskService.retryFailedDeliveryTask(retryInput);
    const afterRetry = await pool.query(
        `SELECT t.status, t.version, a.id AS assignment_id, a.status AS assignment_status,
                (SELECT COUNT(*)::int FROM delivery_attempts da WHERE da.task_id=t.id) AS attempts,
                (SELECT COUNT(*)::int FROM delivery_tasks td WHERE td.order_id=t.order_id) AS tasks,
                (SELECT COUNT(*)::int FROM delivery_operational_audit au
                  WHERE au.task_id=t.id AND au.event_type='TASK_RETRIED') AS retry_audits
           FROM delivery_tasks t JOIN delivery_assignments a ON a.task_id=t.id AND a.id=$2
          WHERE t.id=$1`, [mainTask.taskId, mainTask.assignmentId]
    );
    assert(executionRetry.taskState === 'IN_PROGRESS' && executionRetryReplay.replayed === true
        && afterRetry.rows[0]?.status === 'IN_PROGRESS'
        && afterRetry.rows[0]?.assignment_id === mainTask.assignmentId
        && afterRetry.rows[0]?.assignment_status === 'ACCEPTED'
        && afterRetry.rows[0]?.attempts === 1 && afterRetry.rows[0]?.tasks === 1
        && afterRetry.rows[0]?.retry_audits === 1,
    'Execution retry changed task/assignment identity, created an attempt, or failed to audit/replay.');
    const secondAttempt = await request(`/api/delivery/tasks/${mainTask.taskId}/outcome`, {
        token: actor.token, method: 'POST', body: {
            expectedTaskVersion: executionRetry.taskVersion,
            expectedAssignmentVersion: executionRetry.assignmentVersion,
            outcome: 'FAILED', reason: 'second execution failed', idempotencyKey: idempotencyKey('second-failure'),
        },
    });
    assert(secondAttempt.status === 200 && secondAttempt.body.attemptNumber === 2,
        'Attempt numbering did not advance on execution following retry.');

    const concurrentOrder = await createOrder({ buyer, seller: owner, businessId, label: 'concurrent-outcomes' });
    const concurrentTask = await assignAndStart({ orderId: concurrentOrder, owner, actor, admin, label: 'concurrent-outcome' });
    const competingOutcomeRequests = await Promise.all([1, 2].map((index) => request(
        `/api/delivery/tasks/${concurrentTask.taskId}/outcome`, { token: actor.token, method: 'POST', body: {
            expectedTaskVersion: concurrentTask.taskVersion,
            expectedAssignmentVersion: concurrentTask.assignmentVersion,
            outcome: 'FAILED', reason: `concurrent outcome ${index}`,
            idempotencyKey: idempotencyKey(`concurrent-outcome-${index}`),
        } }
    )));
    const concurrentAttempts = await pool.query(
        'SELECT COUNT(*)::int AS count FROM delivery_attempts WHERE task_id=$1', [concurrentTask.taskId]
    );
    assert(competingOutcomeRequests.filter((result) => result.status === 200).length === 1
        && competingOutcomeRequests.filter((result) => result.status === 409).length === 1
        && concurrentAttempts.rows[0]?.count === 1,
    'Concurrent outcomes did not serialize to one immutable attempt and one stale-state rejection.');
    const concurrentRetryInput = {
        taskId: concurrentTask.taskId, assignmentId: concurrentTask.assignmentId, actorUserId: actor.id,
        authorityContext: 'EXECUTION',
        expectedTaskVersion: competingOutcomeRequests.find((result) => result.status === 200).body.taskVersion,
        expectedAssignmentVersion: concurrentTask.assignmentVersion,
        idempotencyKey: idempotencyKey('concurrent-retry'),
    };
    const parallelRetries = await Promise.allSettled([
        taskService.retryFailedDeliveryTask(concurrentRetryInput),
        taskService.retryFailedDeliveryTask(concurrentRetryInput),
    ]);
    const retryCountAfterRace = await pool.query(
        `SELECT t.status,
                (SELECT COUNT(*)::int FROM delivery_attempts a WHERE a.task_id=t.id) AS attempts,
                (SELECT COUNT(*)::int FROM delivery_operational_audit x
                  WHERE x.task_id=t.id AND x.event_type='TASK_RETRIED') AS retries
           FROM delivery_tasks t WHERE t.id=$1`, [concurrentTask.taskId]
    );
    assert(parallelRetries.some((result) => result.status === 'fulfilled')
        && retryCountAfterRace.rows[0]?.status === 'IN_PROGRESS'
        && retryCountAfterRace.rows[0]?.attempts === 1 && retryCountAfterRace.rows[0]?.retries === 1,
    'Concurrent retry requests produced multiple retries, attempts, or audits.');

    const managementOrder = await createOrder({ buyer, seller: owner, businessId, label: 'management-retry' });
    const managementTask = await assignAndStart({ orderId: managementOrder, owner, actor: secondActor, admin, label: 'management-fail' });
    const managementFailed = await request(`/api/delivery/tasks/${managementTask.taskId}/outcome`, {
        token: secondActor.token, method: 'POST', body: {
            expectedTaskVersion: managementTask.taskVersion,
            expectedAssignmentVersion: managementTask.assignmentVersion,
            outcome: 'FAILED', reason: 'failed before seller retry', idempotencyKey: idempotencyKey('management-failure'),
        },
    });
    assert(managementFailed.status === 200, 'Management retry setup attempt failed.');
    let staffManagementDenied = false;
    try {
        await taskService.retryFailedDeliveryTask({ taskId: managementTask.taskId,
            assignmentId: managementTask.assignmentId, actorUserId: otherActor.id,
            authorityContext: 'MANAGEMENT', expectedTaskVersion: managementFailed.body.taskVersion,
            expectedAssignmentVersion: managementFailed.body.assignmentVersion, reason: 'not authorized',
            idempotencyKey: idempotencyKey('staff-management-retry') });
    } catch (error) { staffManagementDenied = error.status === 403 || error.status === 404; }
    assert(staffManagementDenied, 'Non-owner seller membership gained management retry authority.');
    const managementRetry = await taskService.retryFailedDeliveryTask({
        taskId: managementTask.taskId, assignmentId: managementTask.assignmentId,
        actorUserId: owner.id, authorityContext: 'MANAGEMENT',
        expectedTaskVersion: managementFailed.body.taskVersion,
        expectedAssignmentVersion: managementFailed.body.assignmentVersion,
        reason: 'Owner approved retry after reviewing failure.',
        idempotencyKey: idempotencyKey('owner-management-retry'),
    });
    assert(managementRetry.taskState === 'IN_PROGRESS'
        && managementRetry.assignmentId === managementTask.assignmentId,
    'Owner management retry did not reuse the same accepted assignment.');

    const mediaOrder = await createOrder({ buyer, seller: owner, businessId, label: 'media-evidence' });
    const mediaTask = await assignAndStart({ orderId: mediaOrder, owner, actor, admin, label: 'media-attempt' });
    const photo = Buffer.from([0xff, 0xd8, 0xff, 0x01, 0x02, 0xff, 0xd9]);
    const mediaOutcome = await taskService.recordDeliveryOutcome({
        taskId: mediaTask.taskId, actorUserId: actor.id,
        expectedTaskVersion: mediaTask.taskVersion, expectedAssignmentVersion: mediaTask.assignmentVersion,
        outcome: 'FAILED', reason: 'private media evidence integration check',
        evidence: [{ kind: 'PHOTO', fileIndex: 0 }], files: [{ buffer: photo, mimetype: 'image/jpeg' }],
        idempotencyKey: idempotencyKey('private-media-evidence'),
    });
    const mediaRow = await pool.query(
        `SELECT id, object_key, content_type, size_bytes, sha256 FROM delivery_evidence WHERE attempt_id=$1`,
        [mediaOutcome.attemptId]
    );
    assert(mediaOutcome.outcome === 'FAILED' && mediaRow.rowCount === 1
        && mediaRow.rows[0].object_key?.startsWith('delivery-evidence/objects/')
        && mediaRow.rows[0].content_type === 'image/jpeg' && Number(mediaRow.rows[0].size_bytes) === photo.length,
    'Private media evidence did not persist with the finalized attempt.');
    const mediaMetadata = await evidenceService.getActorEvidence({ evidenceId: mediaRow.rows[0].id, actorUserId: actor.id });
    assert(mediaMetadata.retrievalToken && !Object.hasOwn(mediaMetadata, 'objectKey'),
        'Media metadata did not issue a token or exposed its object key.');
    const mediaDownload = await evidenceService.redeemReadToken({
        token: mediaMetadata.retrievalToken, principal: { type: 'ACTOR', actorUserId: actor.id },
    });
    assert(mediaDownload.buffer.equals(photo), 'One-time retrieval returned different media bytes.');
    let tokenReplayDenied = false;
    try { await evidenceService.redeemReadToken({ token: mediaMetadata.retrievalToken,
        principal: { type: 'ACTOR', actorUserId: actor.id } }); }
    catch (error) { tokenReplayDenied = error.status === 404; }
    assert(tokenReplayDenied, 'A redeemed media token was accepted a second time.');
    const adminMediaMetadata = await evidenceService.getGovernedAdminEvidence({
        evidenceId: mediaRow.rows[0].id, adminUserId: admin.id,
        team: 'FULFILLMENT_AND_LOGISTICS', module: 'logistics', permission: 'logistics.view',
    });
    const adminMediaDownload = await evidenceService.redeemReadToken({
        token: adminMediaMetadata.retrievalToken,
        principal: { type: 'ADMIN', actorUserId: admin.id, team: 'FULFILLMENT_AND_LOGISTICS',
            module: 'logistics', permission: 'logistics.view' },
    });
    assert(adminMediaDownload.buffer.equals(photo),
        'Governed admin media retrieval did not reauthorize and stream private media.');
    let tokenClock = Date.now();
    const expiryEvidenceService = new DeliveryEvidenceService({ boundary, repository: auditRepository,
        authorizationService, storage, redis, clock: () => new Date(tokenClock) });
    const expiringMetadata = await expiryEvidenceService.getActorEvidence({
        evidenceId: mediaRow.rows[0].id, actorUserId: actor.id,
    });
    tokenClock += 60_001;
    let expiredTokenDenied = false;
    try {
        await expiryEvidenceService.redeemReadToken({ token: expiringMetadata.retrievalToken,
            principal: { type: 'ACTOR', actorUserId: actor.id } });
    } catch (error) { expiredTokenDenied = error.status === 404; }
    assert(expiredTokenDenied, 'A retrieval token remained usable beyond its 60-second expiry.');

    const rollbackOrder = await createOrder({ buyer, seller: owner, businessId, label: 'evidence-db-rollback' });
    const rollbackTask = await assignAndStart({ orderId: rollbackOrder, owner, actor, admin, label: 'evidence-db-rollback' });
    const rollbackRepository = Object.create(auditRepository);
    rollbackRepository.insertEvidence = async () => { throw new Error('simulated evidence row insert failure'); };
    const rollbackEvidenceService = new DeliveryEvidenceService({ boundary, repository: rollbackRepository,
        authorizationService, storage, redis });
    const rollbackTaskService = new DeliveryTaskService({ db: pool, boundary, repository: new DeliveryTaskRepository(),
        authorizationService, idempotencyService, auditRepository, evidenceService: rollbackEvidenceService });
    let evidenceDbFailureObserved = false;
    try {
        await rollbackTaskService.recordDeliveryOutcome({
            taskId: rollbackTask.taskId, actorUserId: actor.id,
            expectedTaskVersion: rollbackTask.taskVersion,
            expectedAssignmentVersion: rollbackTask.assignmentVersion,
            outcome: 'FAILED', reason: 'simulated persistence rollback',
            evidence: [{ kind: 'PHOTO', fileIndex: 0 }], files: [{ buffer: photo, mimetype: 'image/jpeg' }],
            idempotencyKey: idempotencyKey('evidence-db-rollback'),
        });
    } catch { evidenceDbFailureObserved = true; }
    const rollbackState = await pool.query(
        `SELECT t.status,
                (SELECT COUNT(*)::int FROM delivery_attempts a WHERE a.task_id=t.id) AS attempts
           FROM delivery_tasks t WHERE t.id=$1`, [rollbackTask.taskId]
    );
    assert(evidenceDbFailureObserved && rollbackState.rows[0]?.status === 'IN_PROGRESS'
        && rollbackState.rows[0]?.attempts === 0
        && [...mediaObjects.entries()].some(([key, object]) => key.startsWith('delivery-evidence/objects/')
            && object.referenced === false),
    'Evidence persistence failure did not roll back task/attempt state or retain a private orphan for reconciliation.');
    const noStorageOrder = await createOrder({ buyer, seller: owner, businessId, label: 'storage-disabled' });
    const noStorageTask = await assignAndStart({ orderId: noStorageOrder, owner, actor, admin, label: 'storage-disabled' });
    const jpegForm = new FormData();
    jpegForm.set('expectedTaskVersion', String(noStorageTask.taskVersion));
    jpegForm.set('expectedAssignmentVersion', String(noStorageTask.assignmentVersion));
    jpegForm.set('outcome', 'FAILED'); jpegForm.set('reason', 'storage fail-closed check');
    jpegForm.set('idempotencyKey', idempotencyKey('disabled-storage-upload'));
    jpegForm.set('evidence', JSON.stringify([{ kind: 'PHOTO', fileIndex: 0 }]));
    jpegForm.append('files', new Blob([photo], { type: 'image/jpeg' }), 'evidence.jpg');
    const disabledStorageResult = await request(`/api/delivery/tasks/${noStorageTask.taskId}/outcome`, {
        token: actor.token, method: 'POST', form: jpegForm,
    });
    const disabledState = await pool.query(
        `SELECT status,(SELECT COUNT(*)::int FROM delivery_attempts WHERE task_id=t.id) AS attempts
           FROM delivery_tasks t WHERE id=$1`, [noStorageTask.taskId]
    );
    assert(disabledStorageResult.status === 503
        && disabledStorageResult.body.code === 'EVIDENCE_STORAGE_UNAVAILABLE'
        && disabledState.rows[0]?.status === 'IN_PROGRESS' && disabledState.rows[0]?.attempts === 0,
    `Disabled private storage result was HTTP ${disabledStorageResult.status} ${JSON.stringify(disabledStorageResult.body)}; task=${JSON.stringify(disabledState.rows[0])}.`);

    const completionAttempt = await request(`/api/delivery/tasks/${noStorageTask.taskId}/outcome`, {
        token: actor.token, method: 'POST', body: {
            expectedTaskVersion: noStorageTask.taskVersion,
            expectedAssignmentVersion: noStorageTask.assignmentVersion,
            outcome: 'SUCCEEDED', reason: 'success remains reserved to Job 2.16',
            idempotencyKey: idempotencyKey('success-outcome-rejected'),
        },
    });
    assert(completionAttempt.status === 422 && completionAttempt.body.code === 'DELIVERY_OUTCOME_NOT_SUPPORTED',
        'Job 2.15 accepted successful completion before Job 2.16.');

    for (const terminalOutcome of ['RETURNED', 'CANCELLED']) {
        const orderId = await createOrder({ buyer, seller: owner, businessId, label: terminalOutcome.toLowerCase() });
        const task = await assignAndStart({ orderId, owner, actor, admin, label: terminalOutcome.toLowerCase() });
        const result = await request(`/api/delivery/tasks/${task.taskId}/outcome`, {
            token: actor.token, method: 'POST', body: {
                expectedTaskVersion: task.taskVersion, expectedAssignmentVersion: task.assignmentVersion,
                outcome: terminalOutcome, reason: `${terminalOutcome.toLowerCase()} in verification`,
                evidence: [{ kind: 'NOTE', note: 'Terminal outcome evidence.' }],
                idempotencyKey: idempotencyKey(terminalOutcome.toLowerCase()),
            },
        });
        const retention = await pool.query(
            `SELECT r.retain_until,t.terminal_at,a.status AS assignment_status
               FROM delivery_evidence e JOIN delivery_evidence_retention r ON r.evidence_id=e.id
               JOIN delivery_tasks t ON t.id=e.task_id JOIN delivery_attempts da ON da.id=e.attempt_id
               JOIN delivery_assignments a ON a.id=da.assignment_id WHERE da.id=$1`, [result.body?.attemptId]
        );
        assert(result.status === 200 && result.body.outcome === terminalOutcome
            && retention.rowCount === 1 && retention.rows[0].assignment_status === 'CLOSED'
            && Math.abs(new Date(retention.rows[0].retain_until).getTime()
                - new Date(retention.rows[0].terminal_at).getTime() - 180 * 86400000) < 5000,
        `${terminalOutcome} outcome, closed assignment, or 180-day retention metadata failed.`);
    }

    const tenItemsOrder = await createOrder({ buyer, seller: owner, businessId, label: 'ten-evidence-items' });
    const tenItemsTask = await assignAndStart({ orderId: tenItemsOrder, owner, actor, admin, label: 'ten-evidence-items' });
    const tenItemsResult = await request(`/api/delivery/tasks/${tenItemsTask.taskId}/outcome`, {
        token: actor.token, method: 'POST', body: {
            expectedTaskVersion: tenItemsTask.taskVersion, expectedAssignmentVersion: tenItemsTask.assignmentVersion,
            outcome: 'FAILED', reason: 'database item bound check',
            evidence: Array.from({ length: 10 }, (_, index) => ({ kind: 'NOTE', note: `evidence ${index + 1}` })),
            idempotencyKey: idempotencyKey('ten-evidence-items'),
        },
    });
    const tenItemCount = await pool.query('SELECT COUNT(*)::int AS count FROM delivery_evidence WHERE attempt_id=$1',
        [tenItemsResult.body?.attemptId]);
    assert(tenItemsResult.status === 200 && tenItemCount.rows[0]?.count === 10,
        'Exactly 10 evidence items were not persisted.');
    const tenthRow = await pool.query(
        `SELECT attempt_id,task_id,business_id FROM delivery_evidence WHERE attempt_id=$1 LIMIT 1`,
        [tenItemsResult.body.attemptId]
    );
    let eleventhRejected = false;
    try {
        await pool.query(
            `INSERT INTO delivery_evidence (attempt_id,task_id,business_id,kind,note,captured_at)
             VALUES ($1,$2,$3,'NOTE','eleventh item',NOW())`,
            [tenthRow.rows[0].attempt_id, tenthRow.rows[0].task_id, tenthRow.rows[0].business_id]
        );
    } catch { eleventhRejected = true; }
    assert(eleventhRejected, 'The database evidence bound accepted an eleventh item.');

    const aggregateOrder = await createOrder({ buyer, seller: owner, businessId, label: 'aggregate-evidence-limit' });
    const aggregateTask = await assignAndStart({ orderId: aggregateOrder, owner, actor, admin, label: 'aggregate-evidence-limit' });
    const aggregateResult = await request(`/api/delivery/tasks/${aggregateTask.taskId}/outcome`, {
        token: actor.token, method: 'POST', body: {
            expectedTaskVersion: aggregateTask.taskVersion, expectedAssignmentVersion: aggregateTask.assignmentVersion,
            outcome: 'FAILED', reason: 'database aggregate bound setup', idempotencyKey: idempotencyKey('aggregate-setup'),
        },
    });
    const aggregateParent = await pool.query(
        `SELECT task_id,business_id FROM delivery_attempts WHERE id=$1`, [aggregateResult.body?.attemptId]
    );
    const fakeObjectRows = [10, 10, 5].map((mb) => ({
        size: mb * 1024 * 1024, key: `delivery-evidence/objects/test-${randomUUID()}`,
    }));
    for (const row of fakeObjectRows) {
        await pool.query(
            `INSERT INTO delivery_evidence (attempt_id,task_id,business_id,kind,content_type,size_bytes,sha256,object_key,captured_at)
             VALUES ($1,$2,$3,'PHOTO','image/jpeg',$4,$5,$6,NOW())`,
            [aggregateResult.body.attemptId, aggregateParent.rows[0].task_id, aggregateParent.rows[0].business_id,
                row.size, 'a'.repeat(64), row.key]
        );
    }
    let aggregateDatabaseRejected = false;
    try {
        await pool.query(
            `INSERT INTO delivery_evidence (attempt_id,task_id,business_id,kind,content_type,size_bytes,sha256,object_key,captured_at)
             VALUES ($1,$2,$3,'PHOTO','image/jpeg',1,$4,$5,NOW())`,
            [aggregateResult.body.attemptId, aggregateParent.rows[0].task_id, aggregateParent.rows[0].business_id,
                'b'.repeat(64), `delivery-evidence/objects/test-${randomUUID()}`]
        );
    } catch { aggregateDatabaseRejected = true; }
    assert(aggregateDatabaseRejected, 'The database evidence bound accepted a payload larger than 25 MiB.');

    await verifyManifestBounds();
    await verifyStorageAdapterDouble();
    let providerGateDenied = false;
    const providerTaskId = randomUUID();
    const providerAssignmentId = randomUUID();
    const providerSubjectId = randomUUID();
    try {
        await authorizationService.assignedActorTaskExecution({ query: async (sql) => {
            if (sql.includes('SELECT state FROM delivery_runtime_gates')) return { rows: [{ state: 'CLOSED' }] };
            return { rows: [{ authorized: true }] };
        } }, {
            task: { id: providerTaskId, business_id: businessId, status: 'IN_PROGRESS' },
            assignment: { id: providerAssignmentId, task_id: providerTaskId, business_id: businessId,
                status: 'ACCEPTED', actor_subject_type: 'EXTERNAL_PROVIDER',
                provider_subject_id: providerSubjectId, actor_user_id: null },
            actor: { type: 'EXTERNAL_PROVIDER_SUBJECT', providerSubjectId,
                sessionTokenHash: 'a'.repeat(64) },
        });
    } catch (error) { providerGateDenied = error.status === 503; }
    assert(providerGateDenied, 'External-provider execution proceeded while its canonical gate was closed.');

    const completionOrder = await createOrder({ buyer, seller: owner, businessId, label: 'job216-completion' });
    const completionTask = await assignAndStart({ orderId: completionOrder, owner, actor, admin, label: 'job216-completion' });
    const completionOrderBefore = await pool.query('SELECT version,status FROM orders WHERE id=$1', [completionOrder]);
    const completionInput = {
        expectedTaskVersion: completionTask.taskVersion,
        expectedAssignmentVersion: completionTask.assignmentVersion,
        expectedOrderVersion: Number(completionOrderBefore.rows[0].version),
        evidence: [{ kind: 'NOTE', note: 'Handover confirmed at the delivery address.' }],
        idempotencyKey: idempotencyKey('job216-completion'),
    };
    const missingCompletionEvidence = await request(`/api/delivery/tasks/${completionTask.taskId}/complete`, {
        token: actor.token, method: 'POST', body: { ...completionInput, evidence: [],
            idempotencyKey: idempotencyKey('job216-missing-evidence') },
    });
    assert(missingCompletionEvidence.status === 422
        && missingCompletionEvidence.body.code === 'EVIDENCE_INVALID',
    'Successful completion accepted an empty evidence manifest.');
    const closedGateCompletion = await request(`/api/delivery/tasks/${completionTask.taskId}/complete`, {
        token: actor.token, method: 'POST', body: completionInput,
    });
    const closedGateState = await pool.query(
        `SELECT t.status, o.status AS order_status,
                (SELECT COUNT(*)::int FROM delivery_attempts a WHERE a.task_id=t.id) AS attempts,
                (SELECT COUNT(*)::int FROM delivery_command_idempotency i
                  WHERE i.command_type='COMPLETE_DELIVERY_TASK' AND i.actor_user_id=$2) AS completion_reservations
           FROM delivery_tasks t JOIN orders o ON o.id=t.order_id WHERE t.id=$1`,
        [completionTask.taskId, actor.id]
    );
    assert(closedGateCompletion.status === 409
        && closedGateCompletion.body.code === 'DELIVERY_COMPLETION_NOT_ENABLED'
        && closedGateState.rows[0]?.status === 'IN_PROGRESS'
        && closedGateState.rows[0]?.order_status === 'SHIPPED'
        && closedGateState.rows[0]?.attempts === 0
        && closedGateState.rows[0]?.completion_reservations === 0,
    'A closed completion gate mutated delivery/order state or reserved an idempotency row.');

    // Open only the throwaway verifier database to exercise the authorized success path.
    await pool.query(
        `UPDATE delivery_runtime_gates
            SET state='OPEN', version=version+1, owner_subject_type='INTERNAL_USER', owner_subject_id=$1,
                change_reason='Disposable Job 2.16 completion-path verification',
                evidence_reference='local-test-only:job216-completion-verifier', changed_by=$1,
                changed_at=NOW()
          WHERE gate_id='DELIVERY_COMPLETION'`, [admin.id]
    );

    // Job 2.19 final demonstration: recover the same task after two failed
    // attempts, then complete it through the sole success route. The gate is
    // open only in this generated disposable database and is closed in cleanup.
    const finalRetry = await taskService.retryFailedDeliveryTask({
        taskId: mainTask.taskId,
        assignmentId: mainTask.assignmentId,
        actorUserId: actor.id,
        authorityContext: 'EXECUTION',
        expectedTaskVersion: secondAttempt.body.taskVersion,
        expectedAssignmentVersion: secondAttempt.body.assignmentVersion,
        idempotencyKey: idempotencyKey('job219-final-retry'),
    });
    assert(finalRetry.taskState === 'IN_PROGRESS'
        && finalRetry.assignmentId === mainTask.assignmentId
        && finalRetry.assignmentState === 'ACCEPTED',
    'Job 2.19 retry did not preserve the existing task and accepted assignment.');
    const finalOrder = await pool.query('SELECT version,status FROM orders WHERE id=$1', [mainOrder]);
    assert(finalOrder.rows[0]?.status === 'SHIPPED', 'Job 2.19 recovery order left the eligible source state.');
    const finalCompletionInput = {
        expectedTaskVersion: finalRetry.taskVersion,
        expectedAssignmentVersion: finalRetry.assignmentVersion,
        expectedOrderVersion: Number(finalOrder.rows[0].version),
        evidence: [{ kind: 'NOTE', note: 'Delivery completed after retry in final verification.' }],
        idempotencyKey: idempotencyKey('job219-final-completion'),
    };
    const finalCompletion = await request(`/api/delivery/tasks/${mainTask.taskId}/complete`, {
        token: actor.token, method: 'POST', body: finalCompletionInput,
    });
    assert(finalCompletion.status === 200 && finalCompletion.body.taskState === 'COMPLETED'
        && finalCompletion.body.orderState === 'DELIVERED' && finalCompletion.body.attemptNumber === 3,
    `Job 2.19 recovered completion failed: HTTP ${finalCompletion.status} ${JSON.stringify(finalCompletion.body)}`);
    const finalCompletionReplay = await request(`/api/delivery/tasks/${mainTask.taskId}/complete`, {
        token: actor.token, method: 'POST', body: finalCompletionInput,
    });
    const finalFlowRows = await pool.query(
        `SELECT t.status AS task_status, t.business_id AS task_business_id,
                a.status AS assignment_status, o.status AS order_status,
                (SELECT COUNT(*)::int FROM order_items oi
                  WHERE oi.order_id=t.order_id AND oi.business_id IS DISTINCT FROM t.business_id) AS identity_mismatches,
                (SELECT COUNT(*)::int FROM delivery_tasks td WHERE td.order_id=t.order_id) AS task_count,
                (SELECT COUNT(*)::int FROM delivery_attempts da WHERE da.task_id=t.id) AS attempt_count,
                (SELECT COUNT(*)::int FROM delivery_attempts da
                  WHERE da.task_id=t.id AND da.outcome='FAILED') AS failed_attempts,
                (SELECT MAX(da.attempt_number) FROM delivery_attempts da
                  WHERE da.task_id=t.id AND da.outcome='SUCCEEDED') AS success_attempt_number,
                (SELECT COUNT(*)::int FROM delivery_operational_audit au
                  WHERE au.task_id=t.id AND au.event_type='TASK_RETRIED') AS retry_audits,
                (SELECT COUNT(*)::int FROM delivery_operational_audit au
                  WHERE au.task_id=t.id AND au.event_type='TASK_COMPLETED') AS completion_audits,
                (SELECT COUNT(*)::int FROM order_tracking ot
                  WHERE ot.order_id=o.id AND ot.status='DELIVERED') AS delivered_tracking_events,
                (SELECT COUNT(*)::int FROM delivery_evidence e JOIN delivery_attempts da ON da.id=e.attempt_id
                  WHERE da.task_id=t.id AND da.outcome='SUCCEEDED' AND e.kind='NOTE'
                    AND e.note='Delivery completed after retry in final verification.') AS success_evidence
           FROM delivery_tasks t
           JOIN delivery_assignments a ON a.task_id=t.id AND a.id=$2
           JOIN orders o ON o.id=t.order_id
          WHERE t.id=$1`, [mainTask.taskId, mainTask.assignmentId]
    );
    const finalFlow = finalFlowRows.rows[0];
    assert(finalCompletionReplay.status === 200 && finalCompletionReplay.body.replayed === true
        && finalCompletionReplay.body.attemptId === finalCompletion.body.attemptId
        && finalFlowRows.rowCount === 1 && finalFlow.task_status === 'COMPLETED'
        && finalFlow.task_business_id === businessId && finalFlow.identity_mismatches === 0
        && finalFlow.assignment_status === 'CLOSED' && finalFlow.order_status === 'DELIVERED'
        && finalFlow.task_count === 1 && finalFlow.attempt_count === 3
        && finalFlow.failed_attempts === 2 && finalFlow.success_attempt_number === 3
        && finalFlow.retry_audits === 2 && finalFlow.completion_audits === 1
        && finalFlow.delivered_tracking_events === 1 && finalFlow.success_evidence === 1,
    'Job 2.19 final flow did not preserve task/assignment identity and atomically record two failures, retries, evidence, success, audit, replay, and Order State transition.');

    const staleOrderCompletion = await request(`/api/delivery/tasks/${completionTask.taskId}/complete`, {
        token: actor.token, method: 'POST', body: { ...completionInput,
            expectedOrderVersion: completionInput.expectedOrderVersion + 1,
            idempotencyKey: idempotencyKey('job216-stale-order-version') },
    });
    assert(staleOrderCompletion.status === 409 && staleOrderCompletion.body.code === 'ORDER_VERSION_CONFLICT',
        'Completion accepted a stale Order State version.');
    const managerCompletionDenied = await request(`/api/delivery/tasks/${completionTask.taskId}/complete`, {
        token: owner.token, method: 'POST', body: { ...completionInput,
            idempotencyKey: idempotencyKey('job216-manager-cannot-complete') },
    });
    assert(managerCompletionDenied.status === 404 || managerCompletionDenied.status === 403,
        'Seller management authority was accepted as execution completion authority.');
    const completed = await request(`/api/delivery/tasks/${completionTask.taskId}/complete`, {
        token: actor.token, method: 'POST', body: completionInput,
    });
    assert(completed.status === 200 && completed.body.taskState === 'COMPLETED'
        && completed.body.orderState === 'DELIVERED' && completed.body.attemptNumber === 1,
        `Authorized delivery completion failed: HTTP ${completed.status} ${JSON.stringify(completed.body)}`);
    const completedReplay = await request(`/api/delivery/tasks/${completionTask.taskId}/complete`, {
        token: actor.token, method: 'POST', body: completionInput,
    });
    const completionRows = await pool.query(
        `SELECT t.status,t.completed_at,t.terminal_at,a.status AS assignment_status,
                o.status AS order_status,o.version AS order_version,
                da.outcome,da.attempt_number,e.kind,e.note,r.retain_until,
                (SELECT COUNT(*)::int FROM order_tracking ot
                  WHERE ot.order_id=o.id AND ot.status='DELIVERED') AS tracking_events,
                (SELECT COUNT(*)::int FROM delivery_operational_audit au
                  WHERE au.task_id=t.id AND au.event_type='TASK_COMPLETED') AS completion_audits
           FROM delivery_tasks t JOIN orders o ON o.id=t.order_id
           JOIN delivery_assignments a ON a.id=$2
           JOIN delivery_attempts da ON da.task_id=t.id
           JOIN delivery_evidence e ON e.attempt_id=da.id
           JOIN delivery_evidence_retention r ON r.evidence_id=e.id
          WHERE t.id=$1`, [completionTask.taskId, completionTask.assignmentId]
    );
    assert(completedReplay.status === 200 && completedReplay.body.replayed === true
        && completedReplay.body.attemptId === completed.body.attemptId
        && completionRows.rowCount === 1
        && completionRows.rows[0].status === 'COMPLETED'
        && completionRows.rows[0].assignment_status === 'CLOSED'
        && completionRows.rows[0].order_status === 'DELIVERED'
        && completionRows.rows[0].outcome === 'SUCCEEDED'
        && completionRows.rows[0].attempt_number === 1
        && completionRows.rows[0].kind === 'NOTE'
        && completionRows.rows[0].note === 'Handover confirmed at the delivery address.'
        && completionRows.rows[0].tracking_events === 1
        && completionRows.rows[0].completion_audits === 1
        && Math.abs(new Date(completionRows.rows[0].retain_until).getTime()
            - new Date(completionRows.rows[0].terminal_at).getTime() - 180 * 86400000) < 5000,
    'Completion did not atomically persist a single success attempt, evidence, audit, retention, assignment close, order transition, tracking event, and replay result.');

    const rollbackCompletionOrder = await createOrder({ buyer, seller: owner, businessId, label: 'job216-evidence-rollback' });
    const rollbackCompletionTask = await assignAndStart({ orderId: rollbackCompletionOrder,
        owner, actor, admin, label: 'job216-evidence-rollback' });
    const failingEvidenceRepository = Object.create(auditRepository);
    failingEvidenceRepository.insertEvidence = async () => {
        throw new Error('simulated completion evidence persistence failure');
    };
    const failingEvidenceService = new DeliveryEvidenceService({ boundary, repository: failingEvidenceRepository,
        authorizationService, storage, redis });
    const failingCompletionService = new DeliveryTaskService({ db: pool, boundary,
        repository: new DeliveryTaskRepository(), authorizationService, idempotencyService,
        auditRepository, evidenceService: failingEvidenceService, orderStateService });
    let completionEvidenceFailureObserved = false;
    try {
        const rollbackOrderVersion = await pool.query('SELECT version FROM orders WHERE id=$1', [rollbackCompletionOrder]);
        await failingCompletionService.completeDeliveryTask({
            taskId: rollbackCompletionTask.taskId, actorUserId: actor.id,
            expectedTaskVersion: rollbackCompletionTask.taskVersion,
            expectedAssignmentVersion: rollbackCompletionTask.assignmentVersion,
            expectedOrderVersion: Number(rollbackOrderVersion.rows[0].version),
            evidence: [{ kind: 'NOTE', note: 'Must roll back with failed evidence persistence.' }],
            idempotencyKey: idempotencyKey('job216-completion-evidence-failure'),
        });
    } catch { completionEvidenceFailureObserved = true; }
    const completionRollbackState = await pool.query(
        `SELECT t.status,o.status AS order_status,a.status AS assignment_status,
                (SELECT COUNT(*)::int FROM delivery_attempts da WHERE da.task_id=t.id) AS attempts,
                (SELECT COUNT(*)::int FROM order_tracking ot
                  WHERE ot.order_id=o.id AND ot.status='DELIVERED') AS delivered_tracking
           FROM delivery_tasks t JOIN orders o ON o.id=t.order_id
           JOIN delivery_assignments a ON a.task_id=t.id AND a.id=$2 WHERE t.id=$1`,
        [rollbackCompletionTask.taskId, rollbackCompletionTask.assignmentId]
    );
    assert(completionEvidenceFailureObserved && completionRollbackState.rows[0]?.status === 'IN_PROGRESS'
        && completionRollbackState.rows[0]?.order_status === 'SHIPPED'
        && completionRollbackState.rows[0]?.assignment_status === 'ACCEPTED'
        && completionRollbackState.rows[0]?.attempts === 0
        && completionRollbackState.rows[0]?.delivered_tracking === 0,
    'Completion evidence persistence failure did not roll back task, assignment, attempt, order, and tracking together.');

    const adminDispositionOrder = await createOrder({ buyer, seller: owner, businessId, label: 'job216-admin-disposition' });
    const adminDispositionTask = await assignAndStart({ orderId: adminDispositionOrder, owner, actor, admin, label: 'job216-admin-disposition' });
    const adminDispositionFailure = await request(`/api/delivery/tasks/${adminDispositionTask.taskId}/outcome`, {
        token: actor.token, method: 'POST', body: {
            expectedTaskVersion: adminDispositionTask.taskVersion,
            expectedAssignmentVersion: adminDispositionTask.assignmentVersion,
            outcome: 'FAILED', reason: 'Failed before governed disposition.',
            evidence: [{ kind: 'NOTE', note: 'Failure record retained for review.' }],
            idempotencyKey: idempotencyKey('job216-admin-disposition-failure'),
        },
    });
    assert(adminDispositionFailure.status === 200, 'Governed disposition setup failed.');
    const adminDisposition = await request(`/api/admin/delivery/tasks/${adminDispositionTask.taskId}/disposition`, {
        token: admin.token, method: 'POST', body: {
            expectedTaskVersion: adminDispositionFailure.body.taskVersion,
            disposition: 'RETURNED', reason: 'Admin reviewed the failed attempt and authorized return.',
            idempotencyKey: idempotencyKey('job216-admin-return'),
        },
    });
    const adminDispositionState = await pool.query(
        `SELECT t.status,a.status AS assignment_status,evidence_retained.retain_until,
                (SELECT COUNT(*)::int FROM delivery_operational_audit x
                  WHERE x.task_id=t.id AND x.event_type='ADMIN_INTERVENTION') AS intervention_audits
           FROM delivery_tasks t JOIN delivery_assignments a ON a.id=$2
           LEFT JOIN LATERAL (SELECT r.retain_until FROM delivery_evidence e
                JOIN delivery_evidence_retention r ON r.evidence_id=e.id
                WHERE e.task_id=t.id LIMIT 1) evidence_retained ON TRUE
          WHERE t.id=$1`, [adminDispositionTask.taskId, adminDispositionTask.assignmentId]
    );
    assert(adminDisposition.status === 200 && adminDisposition.body.taskState === 'RETURNED'
        && adminDispositionState.rows[0]?.status === 'RETURNED'
        && adminDispositionState.rows[0]?.assignment_status === 'CLOSED'
        && adminDispositionState.rows[0]?.retain_until
        && adminDispositionState.rows[0]?.intervention_audits === 1,
    `Governed Model A disposition failed: HTTP ${adminDisposition.status} ${JSON.stringify(adminDisposition.body)}`);

    const sellerDispositionOrder = await createOrder({ buyer, seller: owner, businessId, label: 'job216-owner-disposition' });
    const sellerDispositionTask = await assignAndStart({ orderId: sellerDispositionOrder,
        owner, actor: secondActor, admin, label: 'job216-owner-disposition' });
    const sellerDispositionFailure = await request(`/api/delivery/tasks/${sellerDispositionTask.taskId}/outcome`, {
        token: secondActor.token, method: 'POST', body: {
            expectedTaskVersion: sellerDispositionTask.taskVersion,
            expectedAssignmentVersion: sellerDispositionTask.assignmentVersion,
            outcome: 'FAILED', reason: 'Failed before seller disposition.',
            idempotencyKey: idempotencyKey('job216-owner-disposition-failure'),
        },
    });
    assert(sellerDispositionFailure.status === 200, 'Seller disposition setup failed.');
    const staffDisposition = await request(`/api/seller/delivery/tasks/${sellerDispositionTask.taskId}/disposition`, {
        token: otherActor.token, method: 'POST', body: {
            expectedTaskVersion: sellerDispositionFailure.body.taskVersion,
            disposition: 'CANCELLED', reason: 'Staff must not have owner disposition authority.',
            idempotencyKey: idempotencyKey('job216-staff-disposition'),
        },
    });
    assert(staffDisposition.status === 403 || staffDisposition.status === 404,
        'Non-owner seller membership gained governed task disposition authority.');
    const ownerDisposition = await request(`/api/seller/delivery/tasks/${sellerDispositionTask.taskId}/disposition`, {
        token: owner.token, method: 'POST', body: {
            expectedTaskVersion: sellerDispositionFailure.body.taskVersion,
            disposition: 'RETURNED', reason: 'Owner reviewed the failed task and authorized return.',
            idempotencyKey: idempotencyKey('job216-owner-return'),
        },
    });
    assert(ownerDisposition.status === 200 && ownerDisposition.body.taskState === 'RETURNED',
        `Owner governed disposition failed: HTTP ${ownerDisposition.status} ${JSON.stringify(ownerDisposition.body)}`);
    const sellerCancellationOrder = await createOrder({ buyer, seller: owner, businessId, label: 'job216-owner-cancellation' });
    const sellerCancellationTask = await assignAndStart({ orderId: sellerCancellationOrder,
        owner, actor, admin, label: 'job216-owner-cancellation' });
    const sellerCancellation = await request(`/api/seller/delivery/tasks/${sellerCancellationTask.taskId}/disposition`, {
        token: owner.token, method: 'POST', body: {
            expectedTaskVersion: sellerCancellationTask.taskVersion,
            disposition: 'CANCELLED', reason: 'Owner cancelled the delivery obligation after review.',
            idempotencyKey: idempotencyKey('job216-owner-cancellation'),
        },
    });
    const sellerCancellationState = await pool.query(
        `SELECT t.status,o.status AS order_status,a.status AS assignment_status,
                (SELECT COUNT(*)::int FROM delivery_attempts da WHERE da.task_id=t.id) AS attempts
           FROM delivery_tasks t JOIN orders o ON o.id=t.order_id
           JOIN delivery_assignments a ON a.task_id=t.id AND a.id=$2 WHERE t.id=$1`,
        [sellerCancellationTask.taskId, sellerCancellationTask.assignmentId]
    );
    assert(sellerCancellation.status === 200 && sellerCancellation.body.taskState === 'CANCELLED'
        && sellerCancellationState.rows[0]?.status === 'CANCELLED'
        && sellerCancellationState.rows[0]?.order_status === 'SHIPPED'
        && sellerCancellationState.rows[0]?.assignment_status === 'CLOSED'
        && sellerCancellationState.rows[0]?.attempts === 0,
    'Owner cancellation did not close only the Delivery task/assignment without creating an attempt or redefining global Order state.');
    await pool.query(
        `UPDATE delivery_runtime_gates
            SET state='CLOSED', version=version+1, owner_subject_type=NULL, owner_subject_id=NULL,
                change_reason=NULL, evidence_reference=NULL, changed_by=NULL, changed_at=NOW()
          WHERE gate_id='DELIVERY_COMPLETION'`
    );
    const gates = await pool.query('SELECT gate_id,state FROM delivery_runtime_gates ORDER BY gate_id');
    assert(gates.rowCount === 5 && gates.rows.every((gate) => gate.state === 'CLOSED'),
        'A canonical runtime gate was opened or the gate registry changed.');
    const audit = await pool.query(
        `SELECT COUNT(*) FILTER (WHERE action='SUBMIT' AND outcome='ALLOWED')::int AS submissions,
                COUNT(*) FILTER (WHERE action='READ' AND outcome='ALLOWED')::int AS allowed_reads,
                COUNT(*) FILTER (WHERE action='READ' AND outcome='DENIED')::int AS denied_reads,
                COUNT(*) FILTER (WHERE actor_subject_type='GOVERNED_ADMIN' AND action='READ'
                                  AND outcome='ALLOWED')::int AS governed_admin_reads
           FROM delivery_evidence_access_audit`
    );
    assert(audit.rows[0].submissions >= 14 && audit.rows[0].allowed_reads >= 5
        && audit.rows[0].denied_reads >= 1 && audit.rows[0].governed_admin_reads >= 1,
        'Evidence submission/read/denial audit coverage was incomplete.');
    console.log('PASS: Jobs 2.15/2.16 regressions and the Job 2.19 final recovered-delivery flow passed on local PostgreSQL/HTTP. Verified outcomes, retry and evidence controls; same-task retry through successful completion and Order State/tracking; idempotency, authorization, rollback, retention; governed disposition; and all five runtime gates CLOSED. The completion gate was opened only in this disposable database for success-path checks, then closed before verification ended.');
}

async function cleanup() {
    await stopServer();
    if (pool) await pool.end().catch(() => {});
    if (adminPool) {
        if (temporaryDatabaseCreated) {
            try {
                await adminPool.query(
                    'SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname=$1 AND pid <> pg_backend_pid()',
                    [databaseName]
                );
                await adminPool.query(`DROP DATABASE IF EXISTS "${databaseName}"`);
                console.log(`Dropped isolated local PostgreSQL database ${databaseName}.`);
            } catch (error) {
                console.error(`Cleanup note: isolated database ${databaseName} could not be dropped: ${error.message}`);
                process.exitCode = 1;
            }
        }
        await adminPool.end().catch(() => {});
    }
}

main()
    .catch((error) => {
        console.error(`FAIL: Job 2.15 verification: ${error.message}`);
        process.exitCode = 1;
    })
    .finally(cleanup);
