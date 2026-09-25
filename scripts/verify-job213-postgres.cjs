'use strict';

const crypto = require('node:crypto');
const { Pool } = require('pg');
const { applyDeliveryDomainMigration, MIGRATION_VERSION } = require('../backend/src/database/applyDeliveryDomainMigration.cjs');
const { applyDeliveryFoundationMigration } = require('../backend/src/database/applyDeliveryFoundationMigration.cjs');
const { ApplicationTransitionBoundary } = require('../backend/src/services/ApplicationTransitionBoundary.cjs');
const { OrderStateService } = require('../backend/src/services/OrderStateService.cjs');
const { OrderStateRepository } = require('../backend/src/repositories/OrderStateRepository.cjs');
const { DeliveryAuthorizationService } = require('../backend/src/services/DeliveryAuthorizationService.cjs');
const { DeliveryIdempotencyRepository } = require('../backend/src/repositories/DeliveryIdempotencyRepository.cjs');
const { DeliveryIdempotencyService } = require('../backend/src/services/DeliveryIdempotencyService.cjs');
const { DeliveryFoundationRepository } = require('../backend/src/repositories/DeliveryFoundationRepository.cjs');
const { DeliveryCapabilityRepository } = require('../backend/src/repositories/DeliveryCapabilityRepository.cjs');
const { DeliveryCapabilityService } = require('../backend/src/services/DeliveryCapabilityService.cjs');

const rawUrl = String(process.env.TEST_DATABASE_URL ?? '').trim();
if (!rawUrl) throw new Error('TEST_DATABASE_URL is required; refusing to use DATABASE_URL.');
const url = new URL(rawUrl);
if (!['postgres:', 'postgresql:'].includes(url.protocol)
    || !new Set(['localhost', '127.0.0.1', '::1']).has(url.hostname)
    || !/trustnest[_-]test$/i.test(decodeURIComponent(url.pathname.slice(1)))) {
    throw new Error('Job 2.13 verification requires a local disposable trustnest_test PostgreSQL database.');
}
if (rawUrl === String(process.env.DATABASE_URL ?? '').trim()) {
    throw new Error('TEST_DATABASE_URL must not equal DATABASE_URL.');
}

const pool = new Pool({ connectionString: rawUrl, max: 5 });
const boundary = new ApplicationTransitionBoundary({ db: pool });
const auditRepository = new DeliveryFoundationRepository();
const idempotencyRepository = new DeliveryIdempotencyRepository();
const idempotencyService = new DeliveryIdempotencyService({ boundary, repository: idempotencyRepository, auditRepository });
function assert(condition, message) {
    if (!condition) throw new Error(message);
}

function hash(value) { return crypto.createHash('sha256').update(value).digest('hex'); }

async function createUser({ role, name }) {
    const id = crypto.randomUUID();
    const email = `${id}@job213.test.invalid`;
    await pool.query(
        `INSERT INTO users (id, name, email, password_hash, role, seller_type)
         VALUES ($1,$2,$3,'job213-test-only',$4,CASE WHEN $4 = 'seller' THEN 'business' ELSE NULL END)`,
        [id, name, email, role]
    );
    return { id, email };
}

async function main() {
    await applyDeliveryFoundationMigration(pool);
    const first = await applyDeliveryDomainMigration(pool);
    const second = await applyDeliveryDomainMigration(pool);
    assert(first.version === MIGRATION_VERSION, 'Job 2.13 migration version mismatch.');
    assert(second.applied === false, 'Job 2.13 migration was not idempotent.');
    const gates = await pool.query('SELECT gate_id, state FROM delivery_runtime_gates ORDER BY gate_id');
    const expectedGates = [
        'CAPABILITY_MANAGEMENT', 'DELIVERY_COMPLETION', 'EVIDENCE_RETENTION',
        'EXTERNAL_PROVIDER_AUTHENTICATION', 'MULTI_SELLER_DELIVERY',
    ];
    assert(gates.rowCount === expectedGates.length
        && gates.rows.every((row, index) => row.gate_id === expectedGates[index] && row.state === 'CLOSED'),
    'Canonical runtime gates changed or are not all CLOSED.');

    const owner = await createUser({ role: 'seller', name: 'Job 2.13 owner' });
    const worker = await createUser({ role: 'seller', name: 'Job 2.13 worker' });
    const manager = await createUser({ role: 'seller', name: 'Job 2.13 manager' });
    const buyer = await createUser({ role: 'buyer', name: 'Job 2.13 buyer' });
    const businessId = crypto.randomUUID();
    await pool.query(
        `INSERT INTO businesses (id, seller_account_id, display_name, verification_status, status)
         VALUES ($1,$2,'Job 2.13 verification business','VERIFIED','ACTIVE')`,
        [businessId, owner.id]
    );
    for (const [user, role] of [[owner, 'OWNER'], [worker, 'STAFF'], [manager, 'MANAGER']]) {
        await pool.query(
            `INSERT INTO business_memberships (business_id,user_id,company_email,business_role,status)
             VALUES ($1,$2,$3,$4,'ACTIVE')`,
            [businessId, user.id, user.email, role]
        );
    }
    await pool.query(
        `INSERT INTO delivery_capabilities (business_id,user_id,status,created_by,status_reason)
         VALUES ($1,$2,'ACTIVE',$3,'Job 2.13 authorization test')`,
        [businessId, worker.id, owner.id]
    );

    const authorizationOrderId = `job213-auth-${crypto.randomUUID()}`;
    await pool.query(
        `INSERT INTO orders (id,buyer_id,subtotal,total,shipping_address)
         VALUES ($1,$2,100,100,'{}'::jsonb)`,
        [authorizationOrderId, buyer.id]
    );
    const internalTaskId = crypto.randomUUID();
    const internalAssignmentId = crypto.randomUUID();
    await pool.query(
        `INSERT INTO delivery_tasks (id,business_id,order_id,obligation_key,status,created_by)
         VALUES ($1,$2,$3,'standard_delivery','IN_PROGRESS',$4)`,
        [internalTaskId, businessId, authorizationOrderId, owner.id]
    );
    await pool.query(
        `INSERT INTO delivery_assignments (
            id,task_id,business_id,actor_subject_type,actor_user_id,status,created_by,assigned_at,accepted_at
         ) VALUES ($1,$2,$3,'INTERNAL_USER',$4,'ACCEPTED',$5,NOW(),NOW())`,
        [internalAssignmentId, internalTaskId, businessId, worker.id, owner.id]
    );

    const authorization = new DeliveryAuthorizationService();
    const authClient = await pool.connect();
    try {
        const task = { id: internalTaskId, business_id: businessId, status: 'IN_PROGRESS' };
        const assignment = {
            id: internalAssignmentId, task_id: task.id, business_id: businessId, status: 'ACCEPTED',
            actor_subject_type: 'INTERNAL_USER', actor_user_id: worker.id, provider_subject_id: null,
        };
        const execution = await authorization.assignedActorTaskExecution(authClient, {
            task, assignment, actor: { type: 'INTERNAL_USER', userId: worker.id },
        });
        assert(execution.predicate === 'ASSIGNED_ACTOR_TASK_EXECUTION', 'Assigned actor predicate failed for active capability.');
        await authorization.sellerManagementIntervention(authClient, { businessId, userId: manager.id, task });
        let managerExecutionDenied = false;
        try {
            await authorization.assignedActorTaskExecution(authClient, {
                task, assignment: { ...assignment, actor_user_id: manager.id },
                actor: { type: 'INTERNAL_USER', userId: manager.id },
            });
        } catch (error) { managerExecutionDenied = error.code === 'DELIVERY_AUTHORIZATION_DENIED'; }
        assert(managerExecutionDenied, 'Management membership incorrectly conferred execution authority.');

        const providerOrderId = `job213-provider-${crypto.randomUUID()}`;
        await pool.query(
            `INSERT INTO orders (id,buyer_id,subtotal,total,shipping_address)
             VALUES ($1,$2,100,100,'{}'::jsonb)`,
            [providerOrderId, buyer.id]
        );
        const provider = await pool.query(
            `INSERT INTO delivery_providers (display_name,status,created_by)
             VALUES ('Job 2.13 provider','ACTIVE',$1) RETURNING id`, [owner.id]
        );
        const providerId = provider.rows[0].id;
        const relationship = await pool.query(
            `INSERT INTO delivery_provider_relationships (business_id,provider_id,status,created_by,changed_by,reason)
             VALUES ($1,$2,'ACTIVE',$3,$3,'Job 2.13 provider authorization test') RETURNING id`,
            [businessId, providerId, owner.id]
        );
        const relationshipId = relationship.rows[0].id;
        const providerSubject = await pool.query(
            `INSERT INTO delivery_provider_subjects (provider_id,provider_subject_key,display_name,status)
             VALUES ($1,$2,'Job 2.13 external subject','ACTIVE') RETURNING id`,
            [providerId, `subject-${crypto.randomUUID()}`]
        );
        const providerSubjectId = providerSubject.rows[0].id;
        const providerAuthorization = await pool.query(
            `INSERT INTO delivery_provider_authorizations (
                relationship_id,provider_id,provider_subject_id,status,valid_from,created_by,changed_by,reason
             ) VALUES ($1,$2,$3,'ACTIVE',NOW()-INTERVAL '1 minute',$4,$4,'Job 2.13 active provider authorization') RETURNING id`,
            [relationshipId, providerId, providerSubjectId, owner.id]
        );
        const providerAuthorizationId = providerAuthorization.rows[0].id;
        const providerTokenHash = hash(`provider-session-${crypto.randomUUID()}`);
        await pool.query(
            `INSERT INTO delivery_provider_sessions (
                authorization_id,relationship_id,provider_subject_id,provider_id,session_token_hash,expires_at
             ) VALUES ($1,$2,$3,$4,$5,NOW()+INTERVAL '1 day')`,
            [providerAuthorizationId, relationshipId, providerSubjectId, providerId, providerTokenHash]
        );
        const providerTaskId = crypto.randomUUID();
        const providerAssignmentId = crypto.randomUUID();
        await pool.query(
            `INSERT INTO delivery_tasks (id,business_id,order_id,obligation_key,status,created_by)
             VALUES ($1,$2,$3,'standard_delivery','IN_PROGRESS',$4)`,
            [providerTaskId, businessId, providerOrderId, owner.id]
        );
        await pool.query(
            `INSERT INTO delivery_assignments (
                id,task_id,business_id,actor_subject_type,provider_id,provider_subject_id,
                provider_relationship_id,provider_authorization_id,status,created_by,assigned_at,accepted_at
             ) VALUES ($1,$2,$3,'EXTERNAL_PROVIDER',$4,$5,$6,$7,'ACCEPTED',$8,NOW(),NOW())`,
            [providerAssignmentId, providerTaskId, businessId, providerId, providerSubjectId,
                relationshipId, providerAuthorizationId, owner.id]
        );
        let providerGateDenied = false;
        try {
            await authorization.assignedActorTaskExecution(authClient, {
                task: { id: providerTaskId, business_id: businessId, status: 'IN_PROGRESS' },
                assignment: {
                    id: providerAssignmentId, task_id: providerTaskId, business_id: businessId,
                    status: 'ACCEPTED', actor_subject_type: 'EXTERNAL_PROVIDER',
                    actor_user_id: null, provider_subject_id: providerSubjectId,
                },
                actor: { type: 'EXTERNAL_PROVIDER_SUBJECT', providerSubjectId, sessionTokenHash: providerTokenHash },
            });
        } catch (error) {
            providerGateDenied = error.code === 'EXTERNAL_PROVIDER_AUTHENTICATION_GATE_CLOSED';
            if (!providerGateDenied) console.error('Provider authorization predicate failed before gate check:', error.message);
        }
        assert(providerGateDenied, 'Valid provider authorization bypassed the CLOSED authentication gate.');
    } finally { authClient.release(); }

    const orderId = `job213-${crypto.randomUUID()}`;
    await pool.query(
        `INSERT INTO orders (id,buyer_id,subtotal,total,shipping_address)
         VALUES ($1,$2,100,100,'{}'::jsonb)`,
        [orderId, buyer.id]
    );
    const orderState = new OrderStateService({ repository: new OrderStateRepository() });
    const pickup = await boundary.execute((tx) => orderState.applyPickupRequest(orderId, {}, 1, tx));
    assert(pickup?.status === 'SHIPPED' && pickup.version === 2
        && pickup.obligationKey === 'standard_delivery' && pickup.sourceStatus === 'PENDING',
    'Order State Service did not return a versioned approved obligation for the pickup transition.');
    const tracking = await pool.query('SELECT status FROM order_tracking WHERE order_id = $1', [orderId]);
    assert(tracking.rowCount === 1 && tracking.rows[0].status === 'SHIPPED', 'Order State Service did not write its tracking event.');
    let completionClosed = false;
    await boundary.execute(async (tx) => {
        const result = await orderState.validateDeliveryCompletion(orderId, 2, tx);
        completionClosed = result.error === 'DELIVERY_COMPLETION_GATE_CLOSED';
    });
    assert(completionClosed, 'Delivery completion did not remain fail-closed.');
    const afterCompletionCheck = await pool.query('SELECT status,version FROM orders WHERE id=$1', [orderId]);
    assert(afterCompletionCheck.rows[0].status === 'SHIPPED' && Number(afterCompletionCheck.rows[0].version) === 2,
        'Closed completion gate mutated the order.');
    // Exercise the completion mutation against PostgreSQL through a test-only
    // gate-policy adapter; the persistent delivery gate remains CLOSED.
    const testCompletionRepository = Object.create(new OrderStateRepository());
    testCompletionRepository.isRuntimeGateOpen = async () => true;
    const testCompletionService = new OrderStateService({ repository: testCompletionRepository });
    const completed = await boundary.execute((tx) => testCompletionService.transitionToDelivered(orderId, 2, tx));
    assert(completed.status === 'DELIVERED' && completed.version === 3,
        'Version-fenced completion transition did not update the test order.');
    const completionTracking = await pool.query(
        `SELECT COUNT(*)::int AS total,
                COUNT(*) FILTER (WHERE status='DELIVERED')::int AS delivered
           FROM order_tracking WHERE order_id=$1`,
        [orderId]
    );
    assert(completionTracking.rows[0].total === 2 && completionTracking.rows[0].delivered === 1,
        'Order State Service did not persist completion tracking.');
    const completionGateAfterTest = await pool.query(
        "SELECT state FROM delivery_runtime_gates WHERE gate_id='DELIVERY_COMPLETION'"
    );
    assert(completionGateAfterTest.rows[0]?.state === 'CLOSED', 'Completion domain test changed the persistent runtime gate.');

    const capabilityService = new DeliveryCapabilityService({
        db: pool, boundary, repository: new DeliveryCapabilityRepository(), idempotencyService, auditRepository,
    });
    let capabilityGateClosed = false;
    try {
        await capabilityService.grant({
            businessId, actorUserId: owner.id, targetUserId: manager.id, expectedCapabilityVersion: 0,
            reason: 'Gate-closed verification', idempotencyKey: 'job213-capability-gate-0001',
        });
    } catch (error) { capabilityGateClosed = error.code === 'CAPABILITY_MANAGEMENT_GATE_CLOSED'; }
    assert(capabilityGateClosed, 'Capability mutation did not remain behind its CLOSED runtime gate.');
    const gateCapabilityCount = await pool.query('SELECT COUNT(*)::int AS count FROM delivery_capabilities WHERE business_id=$1 AND user_id=$2', [businessId, manager.id]);
    assert(gateCapabilityCount.rows[0].count === 0, 'Closed capability gate allowed a mutation.');

    // Exercise the capability command domain with a test-only gate-policy
    // adapter. The persistent runtime-gate row remains CLOSED throughout.
    const capabilityTarget = await createUser({ role: 'seller', name: 'Job 2.13 capability target' });
    await pool.query(
        `INSERT INTO business_memberships (business_id,user_id,company_email,business_role,status)
         VALUES ($1,$2,$3,'STAFF','ACTIVE')`,
        [businessId, capabilityTarget.id, capabilityTarget.email]
    );
    const realCapabilityRepository = new DeliveryCapabilityRepository();
    const testGateRepository = Object.create(realCapabilityRepository);
    testGateRepository.gateState = async (_queryable, gateId) => gateId === 'CAPABILITY_MANAGEMENT'
        ? 'OPEN'
        : realCapabilityRepository.gateState(_queryable, gateId);
    const capabilityDomainTestService = new DeliveryCapabilityService({
        db: pool, boundary, repository: testGateRepository, idempotencyService, auditRepository,
    });
    const capabilityKey = (suffix) => `job213-capability-${suffix}-${crypto.randomUUID()}`;
    const grantResult = await capabilityDomainTestService.grant({
        businessId, actorUserId: owner.id, targetUserId: capabilityTarget.id,
        expectedCapabilityVersion: 0, reason: 'Job 2.13 owner grant verification',
        idempotencyKey: capabilityKey('grant'), correlationId: 'job213-capability-check',
    });
    const suspended = await capabilityDomainTestService.suspend({
        businessId, actorUserId: owner.id, capabilityId: grantResult.capabilityId,
        expectedCapabilityVersion: 1, reason: 'Job 2.13 suspend verification',
        idempotencyKey: capabilityKey('suspend'),
    });
    const restored = await capabilityDomainTestService.restore({
        businessId, actorUserId: owner.id, capabilityId: grantResult.capabilityId,
        expectedCapabilityVersion: 2, reason: 'Job 2.13 restore verification',
        idempotencyKey: capabilityKey('restore'),
    });
    const revoked = await capabilityDomainTestService.revoke({
        businessId, actorUserId: owner.id, capabilityId: grantResult.capabilityId,
        expectedCapabilityVersion: 3, reason: 'Job 2.13 revoke verification',
        idempotencyKey: capabilityKey('revoke'),
    });
    const regranted = await capabilityDomainTestService.grant({
        businessId, actorUserId: owner.id, targetUserId: capabilityTarget.id,
        expectedCapabilityVersion: 0, reason: 'Job 2.13 new capability after terminal revoke',
        idempotencyKey: capabilityKey('regrant'),
    });
    assert(grantResult.status === 'ACTIVE' && suspended.status === 'SUSPENDED'
        && restored.status === 'ACTIVE' && revoked.status === 'REVOKED'
        && regranted.status === 'ACTIVE' && regranted.capabilityId !== grantResult.capabilityId,
    'Capability grant/suspend/restore/revoke/regrant lifecycle contract failed.');
    const capabilityHistory = await pool.query(
        `SELECT status,version FROM delivery_capabilities WHERE id = $1`, [grantResult.capabilityId]
    );
    assert(capabilityHistory.rows[0]?.status === 'REVOKED' && Number(capabilityHistory.rows[0]?.version) === 4,
        'Revoked capability history was not retained as terminal.');
    const capabilityAudit = await pool.query(
        `SELECT COUNT(*)::int AS count FROM delivery_operational_audit
          WHERE business_id=$1 AND governance_context->>'targetUserId'=$2
            AND event_type IN ('CAPABILITY_GRANTED','CAPABILITY_SUSPENDED','CAPABILITY_RESTORED','CAPABILITY_REVOKED')`,
        [businessId, capabilityTarget.id]
    );
    assert(capabilityAudit.rows[0].count === 5, 'Capability lifecycle changes did not each write operational audit.');
    const capabilityGateAfterDomainTest = await pool.query(
        "SELECT state FROM delivery_runtime_gates WHERE gate_id='CAPABILITY_MANAGEMENT'"
    );
    assert(capabilityGateAfterDomainTest.rows[0]?.state === 'CLOSED', 'Capability domain test changed the persistent runtime gate.');

    let handlerCount = 0;
    const key = `job213-idempotency-${crypto.randomUUID()}`;
    const command = {
        subject: { type: 'INTERNAL_USER', userId: owner.id }, commandType: 'FOUNDATION_TEST_COMMAND',
        idempotencyKey: key, request: { target: 'audit-only' }, audit: { businessId, correlationId: 'job213-verifier' },
        handler: async () => { handlerCount += 1; return { outcome: 'saved' }; },
    };
    const firstResult = await idempotencyService.execute(command);
    const replayResult = await idempotencyService.execute(command);
    assert(firstResult.outcome === 'saved' && firstResult.replayed === false, 'Idempotency command did not finalize successfully.');
    assert(replayResult.outcome === 'saved' && replayResult.replayed === true && handlerCount === 1,
        'Finalized idempotency replay re-executed the mutation.');
    let keyReuseDenied = false;
    try {
        await idempotencyService.execute({ ...command, request: { target: 'different' } });
    } catch (error) { keyReuseDenied = error.code === 'IDEMPOTENCY_KEY_REUSED'; }
    assert(keyReuseDenied, 'Idempotency key reuse with a changed fingerprint was accepted.');

    let deniedHandlerCount = 0;
    const deniedKey = `job213-denied-${crypto.randomUUID()}`;
    const deniedCommand = {
        ...command, commandType: 'DENIED_COMMAND_TEST', idempotencyKey: deniedKey,
        request: { target: 'denied' },
        handler: async () => {
            deniedHandlerCount += 1;
            const error = new Error('TEST_DENIED');
            error.code = 'TEST_DENIED';
            error.status = 403;
            throw error;
        },
    };
    let firstDenial = false;
    try { await idempotencyService.execute(deniedCommand); }
    catch (error) { firstDenial = error.code === 'TEST_DENIED'; }
    let replayedDenial = false;
    try { await idempotencyService.execute(deniedCommand); }
    catch (error) { replayedDenial = error.code === 'TEST_DENIED'; }
    assert(firstDenial && replayedDenial && deniedHandlerCount === 1,
        'A finalized denial did not persist/replay safely.');
    const denialAudit = await pool.query(
        `SELECT COUNT(*)::int AS count FROM delivery_operational_audit
          WHERE command_type='DENIED_COMMAND_TEST' AND event_type='COMMAND_DENIED' AND idempotency_key_hash=$1`,
        [hash(deniedKey)]
    );
    assert(denialAudit.rows[0].count === 1, 'Finalized denial did not write an operational audit record.');

    const activeKey = `job213-active-${crypto.randomUUID()}`;
    let releaseHandler;
    let signalHandler;
    const entered = new Promise((resolve) => { signalHandler = resolve; });
    const release = new Promise((resolve) => { releaseHandler = resolve; });
    const activeCommand = {
        ...command, commandType: 'ACTIVE_RESERVATION_TEST', idempotencyKey: activeKey,
        request: { target: 'active' }, handler: async () => { signalHandler(); await release; return { outcome: 'active' }; },
    };
    const activeRun = idempotencyService.execute(activeCommand);
    await entered;
    let inProgressDenied = false;
    try { await idempotencyService.execute(activeCommand); }
    catch (error) { inProgressDenied = error.code === 'IDEMPOTENCY_REQUEST_IN_PROGRESS'; }
    releaseHandler();
    await activeRun;
    assert(inProgressDenied, 'An active command did not return IDEMPOTENCY_REQUEST_IN_PROGRESS.');

    const staleKey = `job213-recovery-${crypto.randomUUID()}`;
    const staleRequest = { recovery: true };
    const staleFingerprint = hash(JSON.stringify(staleRequest));
    const staleKeyHash = hash(staleKey);
    const staleOwnerTokenHash = hash(crypto.randomBytes(32).toString('hex'));
    const oldReservation = await boundary.execute((tx) => idempotencyRepository.insertReservation(tx, {
        subject: { type: 'INTERNAL_USER', userId: owner.id }, commandType: 'STALE_RECOVERY_TEST',
        keyHash: staleKeyHash, fingerprint: staleFingerprint, replayData: staleRequest,
        ownerTokenHash: staleOwnerTokenHash, leaseSeconds: 1, expirySeconds: 604800,
    }));
    await pool.query(
        `UPDATE delivery_command_idempotency SET lease_expires_at=NOW()-INTERVAL '5 minutes',
         updated_at=NOW()-INTERVAL '5 minutes' WHERE id=$1`,
        [oldReservation.id]
    );
    const recovery = await idempotencyService.execute({
        subject: { type: 'INTERNAL_USER', userId: owner.id }, commandType: 'STALE_RECOVERY_TEST',
        idempotencyKey: staleKey, request: staleRequest, handler: async () => ({ recovered: true }),
    });
    assert(recovery.recovered === true, 'Expired stale reservation was not safely recovered.');
    const oldOwnerStillValid = await boundary.execute((tx) => idempotencyRepository.assertOwner(tx, {
        id: oldReservation.id, version: Number(oldReservation.reservation_version), ownerTokenHash: staleOwnerTokenHash,
    }));
    assert(oldOwnerStillValid === false, 'Stale reservation owner was not fenced after transfer.');

}

main()
    .then(() => {
        console.log('PASS: Job 2.13 migrations, CLOSED gates, Order State transitions, separate authorization predicates, capability lifecycle/audit with test-only gate policy, idempotency replay/denial/recovery/fencing, and transaction ownership verified. Use a disposable test database because append-only audit fixtures are retained.');
    })
    .catch((error) => {
        console.error(`FAIL: ${error.message}`);
        process.exitCode = 1;
    })
    .finally(async () => pool.end());
