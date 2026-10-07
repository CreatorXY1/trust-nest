'use strict';

/**
 * EnrollmentRepository — data access layer for admin_enrollments.
 *
 * All writes use parameterized queries.  Status classification (REDEEMABLE,
 * PROVISIONING_CONFLICT, EXPIRED, REVOKED, CONSUMED) is derived at query time;
 * it is never stored as an enum column (§F.1 status derivation contract).
 *
 * All mutating methods accept an optional `client` parameter so callers can
 * compose them inside an outer transaction (same pattern as UserRepository).
 *
 * Job 2.6.2 Gate 2 — §F.3 step 3, Corrected(5).
 */
class EnrollmentRepository {
    constructor({ db }) {
        this.db = db;
    }

    // ── Internal: derived status expression ──────────────────────────────────
    // Returns a SQL CASE expression that derives the enrollment status for a
    // row aliased as `e` (or any alias passed as `alias`).
    // Matches Job 2.6.1 §16.3 classification exactly.
    static statusExpression(alias = 'e') {
        return `
            CASE
                WHEN ${alias}.revoked_at  IS NOT NULL THEN 'REVOKED'
                WHEN ${alias}.consumed_at IS NOT NULL THEN 'CONSUMED'
                WHEN ${alias}.expires_at  > NOW()    THEN 'REDEEMABLE'
                ELSE 'EXPIRED'
            END
        `;
    }

    // ── Standard columns returned for a public enrollment row ─────────────────
    // credential_hash is never returned in any public method.
    static get PUBLIC_COLUMNS() {
        return `
            e.id,
            e.employee_id,
            e.target_team,
            e.target_functional_role,
            e.target_modules,
            e.target_permissions,
            e.created_by,
            e.created_by_team,
            e.created_by_role,
            e.created_at,
            e.expires_at,
            e.consumed_at,
            e.consumed_by,
            e.revoked_at,
            e.revoked_by,
            ${EnrollmentRepository.statusExpression('e')} AS status
        `;
    }

    // ── withTransaction helper (matches UserRepository pattern) ──────────────
    async withTransaction(work) {
        const client = await this.db.connect();
        try {
            await client.query('BEGIN');
            const result = await work(client);
            await client.query('COMMIT');
            return result;
        } catch (err) {
            await client.query('ROLLBACK');
            throw err;
        } finally {
            client.release();
        }
    }

    // ── provisionEnrollment ───────────────────────────────────────────────────
    /**
     * Insert a new enrollment record.
     * The PROVISIONING_CONFLICT partial unique index on (employee_id WHERE
     * consumed_at IS NULL AND revoked_at IS NULL) enforces at-most-one
     * unconsumed+unrevoked enrollment per employee_id at the DB level (C-03).
     *
     * @param {Object} data
     * @param {string} data.employeeId
     * @param {string} data.credentialHash   SHA-256 hex of the 10-digit credential
     * @param {string} data.targetTeam
     * @param {string} data.targetFunctionalRole
     * @param {string[]} data.targetModules
     * @param {Object[]} data.targetPermissions
     * @param {string|null} data.createdBy        UUID or null (bootstrap rows)
     * @param {string|null} data.createdByTeam
     * @param {string|null} data.createdByRole
     * @param {Date}   data.expiresAt
     * @param {Object} [client]
     * @returns {Object} Newly created enrollment row (public columns + status)
     */
    async provisionEnrollment(data, client) {
        const q = client || this.db;
        const result = await q.query(
            `INSERT INTO admin_enrollments (
                employee_id,
                credential_hash,
                target_team,
                target_functional_role,
                target_modules,
                target_permissions,
                created_by,
                created_by_team,
                created_by_role,
                expires_at
            ) VALUES ($1,$2,$3,$4,$5,$6::text[],$7::jsonb,$8,$9,$10)
            RETURNING
                id, employee_id, target_team, target_functional_role,
                target_modules, target_permissions,
                created_by, created_by_team, created_by_role,
                created_at, expires_at, consumed_at, consumed_by,
                revoked_at, revoked_by,
                ${EnrollmentRepository.statusExpression().replace(/\be\b/g, 'admin_enrollments')} AS status`,
            [
                data.employeeId,
                data.credentialHash,
                data.targetTeam,
                data.targetFunctionalRole,
                data.targetModules,
                JSON.stringify(data.targetPermissions),
                data.createdBy   ?? null,
                data.createdByTeam ?? null,
                data.createdByRole ?? null,
                data.expiresAt,
            ]
        );
        return result.rows[0] ?? null;
    }

    // ── findByEmployeeId (active only — for redemption hot path) ─────────────
    /**
     * Find the single unconsumed + unrevoked enrollment for an employee_id,
     * used by the redemption flow (registration page credential validation).
     * Returns null if none exists (PROVISIONING_CONFLICT is not a special case
     * here — the partial unique index guarantees at most one row matches).
     *
     * Locks the row FOR UPDATE so the caller can mark consumed atomically.
     *
     * @param {string} employeeId
     * @param {Object} client  Required — caller must hold a transaction
     * @returns {Object|null}
     */
    async findActiveByEmployeeId(employeeId, client) {
        const result = await client.query(
            `SELECT e.id, e.employee_id, e.credential_hash,
                    e.target_team, e.target_functional_role,
                    e.target_modules, e.target_permissions,
                    e.created_by, e.created_by_team, e.created_by_role,
                    e.created_at, e.expires_at, e.consumed_at, e.consumed_by,
                    e.revoked_at, e.revoked_by,
                    ${EnrollmentRepository.statusExpression('e')} AS status
               FROM admin_enrollments e
              WHERE e.employee_id    = $1
                AND e.consumed_at   IS NULL
                AND e.revoked_at    IS NULL
                FOR UPDATE`,
            [employeeId]
        );
        return result.rows[0] ?? null;
    }

    // ── markConsumed ─────────────────────────────────────────────────────────
    /**
     * Mark an enrollment as consumed.  Must run inside a transaction.
     * @param {string} enrollmentId
     * @param {string} consumedBy  UUID of the newly created user
     * @param {Object} client
     */
    async markConsumed(enrollmentId, consumedBy, client) {
        await client.query(
            `UPDATE admin_enrollments
                SET consumed_at = NOW(),
                    consumed_by = $2
              WHERE id = $1
                AND consumed_at IS NULL
                AND revoked_at  IS NULL`,
            [enrollmentId, consumedBy]
        );
    }

    // ── findById ─────────────────────────────────────────────────────────────
    /**
     * Find a single enrollment by ID (public columns — credential_hash excluded).
     * @param {string} enrollmentId
     * @param {Object} [client]
     * @returns {Object|null}
     */
    async findById(enrollmentId, client) {
        const q = client || this.db;
        const result = await q.query(
            `SELECT ${EnrollmentRepository.PUBLIC_COLUMNS}
               FROM admin_enrollments e
              WHERE e.id = $1`,
            [enrollmentId]
        );
        return result.rows[0] ?? null;
    }

    // ── listByCreator ─────────────────────────────────────────────────────────
    /**
     * List enrollments created by a given admin (TL-scoped view).
     * Ordered by created_at DESC.  No pagination at this gate (Gate 6 adds it).
     * @param {string} createdBy  UUID
     * @param {Object} [client]
     */
    async listByCreator(createdBy, client) {
        const q = client || this.db;
        const result = await q.query(
            `SELECT ${EnrollmentRepository.PUBLIC_COLUMNS}
               FROM admin_enrollments e
              WHERE e.created_by = $1
              ORDER BY e.created_at DESC`,
            [createdBy]
        );
        return result.rows;
    }

    // ── listByTeam ────────────────────────────────────────────────────────────
    /**
     * List enrollments for a given team (PA-scoped view — all teams).
     * @param {string} team
     * @param {Object} [client]
     */
    async listByTeam(team, client) {
        const q = client || this.db;
        const result = await q.query(
            `SELECT ${EnrollmentRepository.PUBLIC_COLUMNS}
               FROM admin_enrollments e
              WHERE e.target_team = $1
              ORDER BY e.created_at DESC`,
            [team]
        );
        return result.rows;
    }

    // ── listAll ───────────────────────────────────────────────────────────────
    /**
     * List all enrollments (PA-scoped global view).
     * @param {Object} [client]
     */
    async listAll(client) {
        const q = client || this.db;
        const result = await q.query(
            `SELECT ${EnrollmentRepository.PUBLIC_COLUMNS}
               FROM admin_enrollments e
              ORDER BY e.created_at DESC`
        );
        return result.rows;
    }

    // ── revokeEnrollment ─────────────────────────────────────────────────────
    /**
     * Revoke an enrollment by ID.  Idempotent if already revoked.
     * Returns the updated row, or null if not found.
     * @param {string} enrollmentId
     * @param {string} revokedBy  UUID of the revoking admin
     * @param {Object} [client]
     */
    async revokeEnrollment(enrollmentId, revokedBy, client) {
        const q = client || this.db;
        const result = await q.query(
            `UPDATE admin_enrollments
                SET revoked_at = COALESCE(revoked_at, NOW()),
                    revoked_by = COALESCE(revoked_by, $2)
              WHERE id = $1
                AND consumed_at IS NULL
            RETURNING id, employee_id, target_team, target_functional_role,
                      revoked_at, revoked_by,
                      ${EnrollmentRepository.statusExpression().replace(/\be\b/g, 'admin_enrollments')} AS status`,
            [enrollmentId, revokedBy]
        );
        return result.rows[0] ?? null;
    }
}

module.exports = { EnrollmentRepository };
