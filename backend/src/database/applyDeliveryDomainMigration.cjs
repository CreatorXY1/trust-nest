'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const ADVISORY_LOCK_KEY = 21220260925;
const MIGRATION_VERSION = 2026092502;
const MIGRATION_PATH = path.resolve(__dirname, '../../../scripts/migrations/20260925_job213_delivery_domain.sql');
const PREVIOUS_VERSION = 2026092501;
const PREVIOUS_MIGRATION_PATH = path.resolve(__dirname, '../../../scripts/migrations/20260925_job212_delivery_foundation.sql');
const EXPECTED_GATES = [
    'CAPABILITY_MANAGEMENT', 'DELIVERY_COMPLETION', 'EVIDENCE_RETENTION',
    'EXTERNAL_PROVIDER_AUTHENTICATION', 'MULTI_SELLER_DELIVERY',
];

async function verifyClosedGates(client) {
    const gates = await client.query('SELECT gate_id, state FROM delivery_runtime_gates ORDER BY gate_id');
    const actual = gates.rows.map((row) => row.gate_id).sort();
    if (gates.rows.length !== EXPECTED_GATES.length
        || actual.some((id, index) => id !== [...EXPECTED_GATES].sort()[index])
        || gates.rows.some((row) => row.state !== 'CLOSED')) {
        throw new Error('Job 2.13 requires exactly the five canonical runtime gates, all CLOSED.');
    }
}

async function verifyJob212ActorReference(client) {
    const result = await client.query(`
        SELECT EXISTS (
            SELECT 1 FROM pg_constraint
             WHERE conrelid = 'delivery_attempts'::regclass
               AND contype = 'f'
               AND pg_get_constraintdef(oid) LIKE
                 'FOREIGN KEY (assignment_id, task_id, business_id, actor_subject_type, actor_user_id) REFERENCES delivery_assignments%'
        ) AS present
    `);
    if (result.rows[0]?.present !== true) {
        throw new Error('Job 2.13 requires the Job 2.12 attempt-to-assignment actor composite foreign key.');
    }
}

async function applyDeliveryDomainMigration(db, { logger = console } = {}) {
    const sql = fs.readFileSync(MIGRATION_PATH, 'utf8');
    const name = path.basename(MIGRATION_PATH);
    const checksum = crypto.createHash('sha256').update(sql).digest('hex');
    const previousSql = fs.readFileSync(PREVIOUS_MIGRATION_PATH, 'utf8');
    const previousChecksum = crypto.createHash('sha256').update(previousSql).digest('hex');
    const previousName = path.basename(PREVIOUS_MIGRATION_PATH);
    const client = await db.connect();
    try {
        await client.query('SELECT pg_advisory_lock($1::bigint)', [ADVISORY_LOCK_KEY]);
        await client.query(`
            CREATE TABLE IF NOT EXISTS delivery_migration_history (
                version BIGINT PRIMARY KEY,
                migration_name TEXT NOT NULL UNIQUE,
                checksum_sha256 CHAR(64) NOT NULL CHECK (checksum_sha256 ~ '^[0-9a-f]{64}$'),
                applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            )
        `);
        const previous = await client.query(
            'SELECT migration_name, checksum_sha256 FROM delivery_migration_history WHERE version = $1',
            [PREVIOUS_VERSION]
        );
        if (!previous.rows[0]
            || previous.rows[0].migration_name !== previousName
            || previous.rows[0].checksum_sha256.trim() !== previousChecksum) {
            throw new Error('Job 2.13 requires the recorded Job 2.12 foundation migration first.');
        }
        await verifyClosedGates(client);
        await verifyJob212ActorReference(client);
        const existing = await client.query(
            'SELECT migration_name, checksum_sha256 FROM delivery_migration_history WHERE version = $1',
            [MIGRATION_VERSION]
        );
        if (existing.rows[0]) {
            if (existing.rows[0].migration_name !== name || existing.rows[0].checksum_sha256.trim() !== checksum) {
                throw new Error('Job 2.13 migration checksum/history mismatch.');
            }
            const column = await client.query(
                `SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema()
                 AND table_name = 'orders' AND column_name = 'version'`
            );
            if (!column.rows[0]) throw new Error('Job 2.13 order version migration verification failed.');
            await verifyJob212ActorReference(client);
            return { applied: false, version: MIGRATION_VERSION, checksum };
        }
        const latest = await client.query('SELECT MAX(version)::bigint AS version FROM delivery_migration_history');
        if (latest.rows[0]?.version && Number(latest.rows[0].version) >= MIGRATION_VERSION) {
            throw new Error('Job 2.13 migration version is not monotonic.');
        }
        await client.query('BEGIN');
        try {
            await client.query(sql);
            const column = await client.query(
                `SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema()
                 AND table_name = 'orders' AND column_name = 'version'`
            );
            if (!column.rows[0]) throw new Error('Job 2.13 order version migration verification failed.');
            await verifyClosedGates(client);
            await verifyJob212ActorReference(client);
            await client.query(
                'INSERT INTO delivery_migration_history (version, migration_name, checksum_sha256) VALUES ($1,$2,$3)',
                [MIGRATION_VERSION, name, checksum]
            );
            await client.query('COMMIT');
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        }
        return { applied: true, version: MIGRATION_VERSION, checksum };
    } catch (error) {
        logger.error('[DeliveryMigration] Job 2.13 migration failed; delivery runtime gates remain CLOSED.', {
            version: MIGRATION_VERSION,
            checksum,
            error: String(error?.message ?? 'unknown error').slice(0, 500),
        });
        throw error;
    } finally {
        try { await client.query('SELECT pg_advisory_unlock($1::bigint)', [ADVISORY_LOCK_KEY]); } catch {}
        client.release();
    }
}

module.exports = { applyDeliveryDomainMigration, MIGRATION_VERSION };
