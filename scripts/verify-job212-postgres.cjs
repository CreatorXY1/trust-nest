'use strict';

const { randomUUID } = require('node:crypto');
const { Pool } = require('pg');
const { applyDeliveryFoundationMigration, MIGRATION_VERSION } = require('../backend/src/database/applyDeliveryFoundationMigration.cjs');

const testUrl = String(process.env.TEST_DATABASE_URL ?? '').trim();
if (!testUrl) throw new Error('TEST_DATABASE_URL is required; refusing to use DATABASE_URL.');
const parsed = new URL(testUrl);
const databaseName = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
if (!['postgres:', 'postgresql:'].includes(parsed.protocol)
    || !new Set(['localhost', '127.0.0.1', '::1', 'postgres']).has(parsed.hostname)
    || !/trustnest[_-]test$/i.test(databaseName)) {
    throw new Error('Job 2.12 verification requires a local/disposable trustnest_test database.');
}
if (testUrl === String(process.env.DATABASE_URL ?? '').trim()) {
    throw new Error('Job 2.12 verification refuses to use DATABASE_URL as TEST_DATABASE_URL.');
}

const pool = new Pool({ connectionString: testUrl, max: 2 });

async function expectSqlState(client, work, expectedCode, label) {
    try {
        await client.query('SAVEPOINT job212_expected_failure');
        await work();
    } catch (error) {
        await client.query('ROLLBACK TO SAVEPOINT job212_expected_failure');
        await client.query('RELEASE SAVEPOINT job212_expected_failure');
        if (error.code === expectedCode) return;
        throw new Error(`${label}: expected SQLSTATE ${expectedCode}, received ${error.code ?? error.message}`);
    }
    await client.query('RELEASE SAVEPOINT job212_expected_failure');
    throw new Error(`${label}: expected SQLSTATE ${expectedCode}, but the invalid operation succeeded.`);
}

async function main() {
    const first = await applyDeliveryFoundationMigration(pool);
    const second = await applyDeliveryFoundationMigration(pool);
    if (second.applied !== false || first.version !== MIGRATION_VERSION) {
        throw new Error('Migration first-apply/idempotent-reapply contract failed.');
    }

    const gateRows = await pool.query('SELECT gate_id, state FROM delivery_runtime_gates ORDER BY gate_id');
    const expectedGates = [
        'CAPABILITY_MANAGEMENT', 'DELIVERY_COMPLETION', 'EVIDENCE_RETENTION',
        'EXTERNAL_PROVIDER_AUTHENTICATION', 'MULTI_SELLER_DELIVERY',
    ];
    if (gateRows.rows.length !== expectedGates.length
        || gateRows.rows.some((row, index) => row.gate_id !== expectedGates[index] || row.state !== 'CLOSED')) {
        throw new Error('Canonical runtime gates are not exactly present and CLOSED.');
    }

    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const sellerId = randomUUID();
        const buyerId = randomUUID();
        const businessId = randomUUID();
        const productId = randomUUID();
        const orderId = `job212-${randomUUID()}`;
        await client.query(
            `INSERT INTO users (id, name, email, password_hash, role, seller_can_sell, verification_status)
             VALUES ($1,'Job 2.12 seller',$2,'test-only','seller',TRUE,'VERIFIED'),
                    ($3,'Job 2.12 buyer',$4,'test-only','buyer',FALSE,'UNVERIFIED')`,
            [sellerId, `${sellerId}@test.invalid`, buyerId, `${buyerId}@test.invalid`]
        );
        await client.query(
            `INSERT INTO businesses (id, seller_account_id, display_name, verification_status, status)
             VALUES ($1,$2,'Job 2.12 test business','VERIFIED','ACTIVE')`,
            [businessId, sellerId]
        );
        await client.query(
            `INSERT INTO products (id, seller_id, name, price, stock)
             VALUES ($1,$2,'Job 2.12 test product',10,1)`,
            [productId, sellerId]
        );
        await client.query(
            `INSERT INTO orders (id, buyer_id, subtotal, total, shipping_address)
             VALUES ($1,$2,10,10,'{}'::jsonb)`,
            [orderId, buyerId]
        );
        await client.query(
            `INSERT INTO order_items (order_id, product_id, seller_id, business_id, quantity, price)
             VALUES ($1,$2,$3,$4,1,10)`,
            [orderId, productId, sellerId, businessId]
        );
        await expectSqlState(
            client,
            () => client.query('UPDATE order_items SET business_id = $1 WHERE order_id = $2', [randomUUID(), orderId]),
            '23514',
            'order_items.business_id immutability'
        );

        await client.query(
            `INSERT INTO delivery_tasks (business_id, order_id, obligation_key)
             VALUES ($1,$2,'standard_delivery')`,
            [businessId, orderId]
        );
        await expectSqlState(
            client,
            () => client.query(
                `INSERT INTO delivery_tasks (business_id, order_id, obligation_key)
                 VALUES ($1,$2,'standard_delivery')`,
                [businessId, orderId]
            ),
            '23505',
            'one task per order obligation'
        );

        const task = (await client.query('SELECT id FROM delivery_tasks WHERE order_id = $1', [orderId])).rows[0];
        const assignmentId = randomUUID();
        await client.query(
            `INSERT INTO delivery_assignments (
                id, task_id, business_id, actor_subject_type, actor_user_id, status,
                is_primary, created_by, assigned_at, accepted_at
             ) VALUES ($1,$2,$3,'INTERNAL_USER',$4,'ACCEPTED',TRUE,$4,NOW(),NOW())`,
            [assignmentId, task.id, businessId, sellerId]
        );
        await expectSqlState(
            client,
            () => client.query(
                `INSERT INTO delivery_assignments (
                    task_id, business_id, actor_subject_type, actor_user_id, status,
                    is_primary, created_by, assigned_at, accepted_at
                 ) VALUES ($1,$2,'INTERNAL_USER',$3,'ACCEPTED',TRUE,$3,NOW(),NOW())`,
                [task.id, businessId, buyerId]
            ),
            '23505',
            'one active primary assignment per task'
        );
        await expectSqlState(
            client,
            () => client.query(
                `INSERT INTO delivery_assignments (task_id,business_id,actor_subject_type,status)
                 VALUES ($1,$2,'INTERNAL_USER','ASSIGNED')`,
                [task.id, businessId]
            ),
            '23514',
            'assignment subject XOR'
        );
        await expectSqlState(
            client,
            () => client.query(
                `INSERT INTO delivery_assignments (
                    task_id,business_id,actor_subject_type,actor_user_id,status,is_primary,accepted_at
                 ) VALUES ($1,$2,'INTERNAL_USER',$3,'ACCEPTED',FALSE,NOW())`,
                [task.id, businessId, buyerId]
            ),
            '23505',
            'one accepted execution assignment per task'
        );
        await expectSqlState(
            client,
            () => client.query(
                `INSERT INTO delivery_profiles (business_id,subject_type,display_name)
                 VALUES ($1,'INTERNAL_USER','Missing actor')`,
                [businessId]
            ),
            '23514',
            'delivery profile subject XOR'
        );

        const attemptId = randomUUID();
        const attemptTwoId = randomUUID();
        const attemptData = (id, number) => client.query(
            `INSERT INTO delivery_attempts (
                id, task_id, assignment_id, business_id, attempt_number,
                actor_subject_type, actor_user_id, outcome, started_at
             ) VALUES ($1,$2,$3,$4,$5,'INTERNAL_USER',$6,'FAILED',NOW())`,
            [id, task.id, assignmentId, businessId, number, sellerId]
        );
        await attemptData(attemptId, 1);
        await expectSqlState(
            client,
            () => client.query(
                `INSERT INTO delivery_attempts (
                    task_id,assignment_id,business_id,attempt_number,
                    actor_subject_type,actor_user_id,outcome,started_at
                 ) VALUES ($1,$2,$3,0,'INTERNAL_USER',$4,'FAILED',NOW())`,
                [task.id, assignmentId, businessId, sellerId]
            ),
            '23514',
            'attempt numbers must be positive'
        );
        await expectSqlState(
            client,
            () => client.query(
                `INSERT INTO delivery_attempts (
                    task_id, assignment_id, business_id, attempt_number,
                    actor_subject_type, actor_user_id, outcome, started_at
                 ) VALUES ($1,$2,$3,2,'INTERNAL_USER',$4,'FAILED',NOW())`,
                [task.id, assignmentId, businessId, buyerId]
            ),
            '23503',
            'attempt assignment/actor composite reference'
        );
        await expectSqlState(
            client,
            () => client.query('UPDATE delivery_attempts SET failure_reason = $1 WHERE id = $2', ['changed', attemptId]),
            '23514',
            'finalized attempt immutability'
        );
        await attemptData(attemptTwoId, 2);

        const idempotencyKeyHash = 'a'.repeat(64);
        const fingerprint = 'b'.repeat(64);
        const ownerTokenHash = 'c'.repeat(64);
        const insertIdempotency = (keyHash) => client.query(
            `INSERT INTO delivery_command_idempotency (
                actor_subject_type, actor_user_id, command_type, idempotency_key_hash,
                task_id, assignment_id, business_id, request_fingerprint, replay_command_data,
                reservation_owner_token_hash, lease_expires_at, status, expires_at
             ) VALUES ('INTERNAL_USER',$1,'START_DELIVERY_TASK',$2,$3,$4,$5,$6,'{}'::jsonb,$7,NOW()+INTERVAL '1 minute','PROCESSING',NOW()+INTERVAL '1 day')`,
            [sellerId, keyHash, task.id, assignmentId, businessId, fingerprint, ownerTokenHash]
        );
        await insertIdempotency(idempotencyKeyHash);
        await expectSqlState(
            client,
            () => client.query(
                `INSERT INTO delivery_command_idempotency (
                    actor_subject_type,actor_user_id,command_type,idempotency_key_hash,
                    request_fingerprint,replay_command_data,reservation_owner_token_hash,
                    lease_expires_at,status,expires_at
                 ) VALUES ('EXTERNAL_PROVIDER_SUBJECT',$1,'START_DELIVERY_TASK',$2,$3,'{}'::jsonb,$4,NOW()+INTERVAL '1 minute','PROCESSING',NOW()+INTERVAL '1 day')`,
                [sellerId, 'f'.repeat(64), fingerprint, ownerTokenHash]
            ),
            '23514',
            'idempotency subject XOR'
        );
        await expectSqlState(
            client,
            () => insertIdempotency(idempotencyKeyHash),
            '23505',
            'subject-scoped idempotency uniqueness'
        );

        const noteEvidenceIds = [];
        for (let index = 0; index < 10; index += 1) {
            const id = randomUUID();
            noteEvidenceIds.push(id);
            await client.query(
                `INSERT INTO delivery_evidence (id,attempt_id,task_id,business_id,kind,note,captured_at)
                 VALUES ($1,$2,$3,$4,'NOTE',$5,NOW())`,
                [id, attemptId, task.id, businessId, `note-${index}`]
            );
        }
        await expectSqlState(
            client,
            () => client.query(
                `INSERT INTO delivery_evidence (attempt_id,task_id,business_id,kind,note,captured_at)
                 VALUES ($1,$2,$3,'NOTE','eleventh',NOW())`,
                [attemptId, task.id, businessId]
            ),
            '23514',
            'maximum evidence items per attempt'
        );
        await expectSqlState(
            client,
            () => client.query(
                `INSERT INTO delivery_evidence (attempt_id,task_id,business_id,kind,content_type,size_bytes,sha256,object_key,captured_at)
                 VALUES ($1,$2,$3,'PHOTO','image/gif',100,$4,'invalid/type',NOW())`,
                [attemptTwoId, task.id, businessId, 'd'.repeat(64)]
            ),
            '23514',
            'evidence MIME and object constraints'
        );
        await expectSqlState(
            client,
            () => client.query(
                `INSERT INTO delivery_evidence (attempt_id,task_id,business_id,kind,content_type,size_bytes,sha256,object_key,captured_at)
                 VALUES ($1,$2,$3,'PHOTO','image/png',10485761,$4,'too-large/object',NOW())`,
                [attemptTwoId, task.id, businessId, 'd'.repeat(64)]
            ),
            '23514',
            'maximum evidence object size'
        );
        const sha256 = 'e'.repeat(64);
        for (const size of [10485760, 10485760, 5242880]) {
            await client.query(
                `INSERT INTO delivery_evidence (attempt_id,task_id,business_id,kind,content_type,size_bytes,sha256,object_key,captured_at)
                 VALUES ($1,$2,$3,'PHOTO','image/jpeg',$4,$5,$6,NOW())`,
                [attemptTwoId, task.id, businessId, size, sha256, `evidence/${randomUUID()}`]
            );
        }
        await expectSqlState(
            client,
            () => client.query(
                `INSERT INTO delivery_evidence (attempt_id,task_id,business_id,kind,content_type,size_bytes,sha256,object_key,captured_at)
                 VALUES ($1,$2,$3,'PHOTO','application/pdf',1,$4,$5,NOW())`,
                [attemptTwoId, task.id, businessId, sha256, `evidence/${randomUUID()}`]
            ),
            '23514',
            'aggregate evidence payload bound'
        );

        await client.query(
            `INSERT INTO delivery_evidence_retention (evidence_id,retain_until)
             VALUES ($1,NOW()+INTERVAL '1 year')`,
            [noteEvidenceIds[0]]
        );
        await expectSqlState(
            client,
            () => client.query(
                `INSERT INTO delivery_evidence_retention (evidence_id,state,retain_until)
                 VALUES ($1,'DISPOSED',NOW())`,
                [noteEvidenceIds[1]]
            ),
            '23514',
            'retention disposal timestamp constraint'
        );
        const legalHoldId = randomUUID();
        await client.query(
            `INSERT INTO delivery_evidence_legal_holds (id,evidence_id,reason,created_by)
             VALUES ($1,$2,'Legal review',$3)`,
            [legalHoldId, noteEvidenceIds[0], sellerId]
        );
        await expectSqlState(
            client,
            () => client.query(
                `INSERT INTO delivery_evidence_legal_holds (evidence_id,reason,created_by)
                 VALUES ($1,'Duplicate hold',$2)`,
                [noteEvidenceIds[0], sellerId]
            ),
            '23505',
            'one active legal hold per evidence object'
        );
        await expectSqlState(
            client,
            () => client.query(
                `INSERT INTO delivery_evidence_legal_holds (evidence_id,status,reason,created_by)
                 VALUES ($1,'RELEASED','Missing release attribution',$2)`,
                [noteEvidenceIds[1], sellerId]
            ),
            '23514',
            'legal hold release attribution and timestamp'
        );

        const providerOne = randomUUID();
        const providerTwo = randomUUID();
        const subjectOne = randomUUID();
        const subjectTwo = randomUUID();
        const relationshipOne = randomUUID();
        await client.query(
            `INSERT INTO delivery_providers (id,display_name) VALUES ($1,'Provider one'),($2,'Provider two')`,
            [providerOne, providerTwo]
        );
        await client.query(
            `INSERT INTO delivery_provider_relationships (id,business_id,provider_id) VALUES ($1,$2,$3)`,
            [relationshipOne, businessId, providerOne]
        );
        await client.query(
            `INSERT INTO delivery_provider_subjects (id,provider_id,provider_subject_key) VALUES ($1,$2,'subject-one'),($3,$4,'subject-two')`,
            [subjectOne, providerOne, subjectTwo, providerTwo]
        );
        await expectSqlState(
            client,
            () => client.query(
                `INSERT INTO delivery_provider_authorizations (relationship_id,provider_id,provider_subject_id)
                 VALUES ($1,$2,$3)`,
                [relationshipOne, providerTwo, subjectTwo]
            ),
            '23503',
            'provider authorization relationship/subject composite references'
        );
        await client.query('ROLLBACK');
    } catch (error) {
        try { await client.query('ROLLBACK'); } catch {}
        throw error;
    } finally {
        client.release();
    }

    const recorded = await pool.query(
        'SELECT checksum_sha256 FROM delivery_migration_history WHERE version = $1',
        [MIGRATION_VERSION]
    );
    if (recorded.rowCount !== 1 || recorded.rows[0].checksum_sha256.trim() !== first.checksum) {
        throw new Error('Migration version/checksum history verification failed.');
    }
    console.log('PASS: Job 2.12 migration checksum/reapply, closed runtime gates, business immutability, task/assignment/attempt constraints, idempotency uniqueness, provider composite references, evidence bounds, retention, and legal holds verified on local PostgreSQL.');
}

main()
    .catch((error) => {
        console.error(`FAIL: ${error.message}`);
        process.exitCode = 1;
    })
    .finally(async () => pool.end());
