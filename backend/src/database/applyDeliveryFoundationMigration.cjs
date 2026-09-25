'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const ADVISORY_LOCK_KEY = 21220260925;
const MIGRATION_VERSION = 2026092501;
const MIGRATION_PATH = path.resolve(__dirname, '../../../scripts/migrations/20260925_job212_delivery_foundation.sql');

async function applyDeliveryFoundationMigration(db, { logger = console } = {}) {
    const migrationSql = fs.readFileSync(MIGRATION_PATH, 'utf8');
    const migrationName = path.basename(MIGRATION_PATH);
    const checksum = crypto.createHash('sha256').update(migrationSql).digest('hex');
    const client = await db.connect();
    let applied = false;

    try {
        await client.query('SELECT pg_advisory_lock($1::bigint)', [ADVISORY_LOCK_KEY]);
        const version = await client.query('SHOW server_version_num');
        if (Number(version.rows[0]?.server_version_num) < 120000) {
            throw new Error('Delivery foundation requires PostgreSQL 12 or later.');
        }
        await client.query(`
            CREATE TABLE IF NOT EXISTS delivery_migration_history (
                version BIGINT PRIMARY KEY,
                migration_name TEXT NOT NULL UNIQUE,
                checksum_sha256 CHAR(64) NOT NULL CHECK (checksum_sha256 ~ '^[0-9a-f]{64}$'),
                applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            )
        `);

        const existing = await client.query(
            'SELECT migration_name, checksum_sha256 FROM delivery_migration_history WHERE version = $1',
            [MIGRATION_VERSION]
        );
        if (existing.rows[0]) {
            if (existing.rows[0].migration_name !== migrationName
                || existing.rows[0].checksum_sha256.trim() !== checksum) {
                throw new Error('Delivery foundation migration checksum/history mismatch.');
            }
            return { applied: false, version: MIGRATION_VERSION, checksum };
        }

        const latest = await client.query('SELECT MAX(version)::bigint AS version FROM delivery_migration_history');
        if (latest.rows[0]?.version && Number(latest.rows[0].version) >= MIGRATION_VERSION) {
            throw new Error('Delivery foundation migration version is not monotonic.');
        }

        await client.query(migrationSql);
        const gates = await client.query('SELECT gate_id, state FROM delivery_runtime_gates ORDER BY gate_id');
        const expected = [
            'CAPABILITY_MANAGEMENT', 'DELIVERY_COMPLETION', 'EVIDENCE_RETENTION',
            'EXTERNAL_PROVIDER_AUTHENTICATION', 'MULTI_SELLER_DELIVERY',
        ];
        if (gates.rows.length !== expected.length
            || gates.rows.some((row, index) => row.gate_id !== expected[index] || row.state !== 'CLOSED')) {
            throw new Error('Delivery runtime gate registry is incomplete or not fully CLOSED.');
        }
        const binding = await client.query(`
            SELECT EXISTS (
                SELECT 1 FROM information_schema.columns
                 WHERE table_schema = current_schema()
                   AND table_name = 'order_items' AND column_name = 'business_id'
            ) AS business_binding
        `);
        if (binding.rows[0]?.business_binding !== true) {
            throw new Error('Delivery foundation business identity column verification failed.');
        }

        await client.query('BEGIN');
        try {
            await client.query(
                'INSERT INTO delivery_migration_history (version, migration_name, checksum_sha256) VALUES ($1,$2,$3)',
                [MIGRATION_VERSION, migrationName, checksum]
            );
            await client.query('COMMIT');
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        }
        applied = true;
        return { applied, version: MIGRATION_VERSION, checksum };
    } catch (error) {
        logger.error('[DeliveryMigration] Job 2.12 foundation migration failed; delivery runtime gates must remain closed.', {
            version: MIGRATION_VERSION,
            checksum,
            phase: 'apply_or_verify',
            error: String(error?.message ?? 'unknown error').slice(0, 500),
            timestamp: new Date().toISOString(),
        });
        throw error;
    } finally {
        try { await client.query('SELECT pg_advisory_unlock($1::bigint)', [ADVISORY_LOCK_KEY]); } catch {}
        client.release();
    }
}

module.exports = { applyDeliveryFoundationMigration, MIGRATION_VERSION };
