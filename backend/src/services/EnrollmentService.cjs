'use strict';

const crypto = require('crypto');
const { CANONICAL_MODULES, CANONICAL_POLICY } = require('../../middleware/adminPolicy.cjs');

// ── Constants ─────────────────────────────────────────────────────────────────
const ENROLLMENT_TTL_HOURS = 72;              // Default credential TTL (3 days)
const CREDENTIAL_DIGITS    = 10;             // Plain-text credential length (D-8)
const VALID_TEAMS          = Object.keys(CANONICAL_MODULES);
const VALID_ROLES          = ['TEAM_MEMBER', 'TEAM_LEADER', 'PLATFORM_ADMINISTRATOR'];
const VALID_EMPLOYEE_ID    = /^[0-9]{6}$/;

class EnrollmentServiceError extends Error {
    constructor(message, status = 500, code = 'ENROLLMENT_ERROR', details = null) {
        super(message);
        this.status  = status;
        this.code    = code;
        this.details = details;
    }
}

/**
 * EnrollmentService — business logic for admin enrollment provisioning,
 * listing, and revocation.
 *
 * Invariants enforced at this layer (beyond DB constraints):
 *   C-03 — Default-reject: unknown employee_id → PROVISIONING_CONFLICT check
 *           before any write.
 *   D-10 — Authority matrix: only TEAM_LEADER (own team) or
 *           PLATFORM_ADMINISTRATOR may provision enrollments.
 *   D-15 — In-transaction classification: status derived from live row state,
 *           never from a stored enum.
 *   D-16 — Revocation authority: TL may revoke only their own team's
 *           enrollments; PA may revoke any.
 *   D-8  — Credential: crypto.randomInt only (no Math.random).
 *   C-17 — employee_id stays TEXT; format validated at service layer only.
 *   C-18 — PROVISIONING_CONFLICT: non-null, non-consumed, non-revoked row
 *           for the same employee_id. Caller must supersede explicitly.
 *
 * Job 2.6.2 Gate 2 — §F.3 step 3, Corrected(5).
 */
class EnrollmentService {
    constructor({ enrollmentRepository, db, uuid }) {
        this.repo = enrollmentRepository;
        this.db   = db;
        this.uuid = uuid;
    }

    // ── Internal helpers ──────────────────────────────────────────────────────

    /** Generate a cryptographically random 10-digit decimal string (D-8). */
    _generateCredential() {
        // crypto.randomInt(0, 10^10) gives [0, 10000000000) → zero-pad to 10 digits
        const n = crypto.randomInt(0, 10_000_000_000);
        return String(n).padStart(CREDENTIAL_DIGITS, '0');
    }

    /** SHA-256 hex of the plain-text credential. */
    _hashCredential(plain) {
        return crypto.createHash('sha256').update(plain).digest('hex');
    }

    /** Validate canonical team + role combination. */
    _validateTargetAssignment(team, role) {
        if (!VALID_TEAMS.includes(team)) {
            throw new EnrollmentServiceError(
                `Invalid targetTeam "${team}"`,
                400, 'INVALID_TEAM'
            );
        }
        if (!VALID_ROLES.includes(role)) {
            throw new EnrollmentServiceError(
                `Invalid targetFunctionalRole "${role}"`,
                400, 'INVALID_ROLE'
            );
        }
        if (role === 'PLATFORM_ADMINISTRATOR' && team !== 'PLATFORM_GOVERNANCE') {
            throw new EnrollmentServiceError(
                'PLATFORM_ADMINISTRATOR role requires PLATFORM_GOVERNANCE team',
                400, 'INVALID_PA_TEAM'
            );
        }
    }

    /**
     * Normalize an active assignment into `{ role, team, userId }`.
     * `getActiveAdminAssignment()` returns camelCase keys (`functionalRole`,
     * `userId`); raw DB rows are snake_case. Both shapes are accepted — the
     * Gate 5 conformance fix for the runtime bug where the service read only
     * snake_case keys and therefore denied every actor with AUTHORITY_DENIED.
     *
     * @param {Object|null} assignment
     * @returns {{role: string|null, team: string|null, userId: string|null}|null}
     */
    _actorContext(assignment) {
        if (!assignment) return null;
        return {
            role:   assignment.functionalRole   ?? assignment.functional_role   ?? null,
            team:   assignment.team             ?? null,
            userId: assignment.userId           ?? assignment.user_id           ?? null,
        };
    }

    /** Validate actor authority to provision for the given team/role (D-10, §D.2). */
    _validateProvisionAuthority(assignment, targetTeam, targetFunctionalRole) {
        const actor = this._actorContext(assignment);
        if (!actor) {
            throw new EnrollmentServiceError('No active assignment', 403, 'NO_ACTIVE_ASSIGNMENT');
        }
        if (actor.role === 'PLATFORM_ADMINISTRATOR') return;
        if (actor.role !== 'TEAM_LEADER') {
            // Defense in depth — the route permission gate rejects TEAM_MEMBER first (T11).
            throw new EnrollmentServiceError(
                'Only Team Leaders and Platform Administrators may provision enrollments',
                403, 'PERMISSION_DENIED'
            );
        }
        if (actor.team !== targetTeam) {
            throw new EnrollmentServiceError(
                'Team Leader may only provision enrollments for their own team',
                403, 'FORBIDDEN_TEAM_BOUNDARY'
            );
        }
        // §D.2 delegation bound: a TEAM_LEADER (or PA) target requires a
        // Platform Administrator creator — T2: non-PA creator → FORBIDDEN_DELEGATION.
        if (targetFunctionalRole !== 'TEAM_MEMBER') {
            throw new EnrollmentServiceError(
                'Team Leaders may only provision TEAM_MEMBER enrollments; Team Leader and Platform Administrator targets require a Platform Administrator',
                403, 'FORBIDDEN_DELEGATION'
            );
        }
    }

    /**
     * Validate revocation/supersession authority (D-16 matrix):
     *   - the creator of the row may revoke/supersede it;
     *   - a PA may revoke/supersede TL/TM-created rows (never another PA's row —
     *     the matrix grants PA authority only over TL/TM rows → fail closed);
     *   - a Team Leader NEVER revokes/supersedes a PA-created row (delegation
     *     bound — authority is never laundered by an identical employeeId, T13);
     *   - operator-originated rows (`created_by IS NULL`) are CLI-only (T52d);
     *   - rows outside a TL's own team are a team-boundary violation (T13 case 2).
     */
    _validateRevokeAuthority(assignment, enrollment) {
        const actor = this._actorContext(assignment);
        if (!actor) {
            throw new EnrollmentServiceError('No active assignment', 403, 'NO_ACTIVE_ASSIGNMENT');
        }
        if (actor.role !== 'TEAM_LEADER' && actor.role !== 'PLATFORM_ADMINISTRATOR') {
            throw new EnrollmentServiceError(
                'Only Team Leaders and Platform Administrators may revoke enrollments',
                403, 'PERMISSION_DENIED'
            );
        }
        if (!enrollment.created_by) {
            throw new EnrollmentServiceError(
                'Operator-originated enrollments are CLI-only and cannot be modified over HTTP',
                403, 'AUTHORITY_DENIED'
            );
        }
        if (actor.userId && enrollment.created_by === actor.userId) return; // creator (D-16a)
        if (actor.role === 'PLATFORM_ADMINISTRATOR') {
            if (enrollment.created_by_role === 'PLATFORM_ADMINISTRATOR') {
                // D-16b grants PA authority only over TL/TM rows — default reject.
                throw new EnrollmentServiceError(
                    'Platform Administrators may not revoke another Platform Administrator\'s enrollment',
                    403, 'FORBIDDEN_DELEGATION'
                );
            }
            return;
        }
        // TEAM_LEADER, not the creator:
        if (enrollment.target_team !== actor.team) {
            throw new EnrollmentServiceError(
                'Team Leader may only revoke enrollments for their own team',
                403, 'FORBIDDEN_TEAM_BOUNDARY'
            );
        }
        // Same team but not created by this TL → a higher-authority (PA) row (D-16c, T13 case 3).
        throw new EnrollmentServiceError(
            'Team Leaders may only revoke enrollments they created',
            403, 'FORBIDDEN_DELEGATION'
        );
    }

    // ── provisionEnrollment ───────────────────────────────────────────────────
    /**
     * Provision a new admin enrollment credential.
     *
     * Behaviour (D-10, C-03, C-18):
     *   1. Validate actor authority (TL own-team or PA).
     *   2. Validate target team/role/employee_id format.
     *   3. Compute canonical bounded modules + permissions.
     *   4. Check for PROVISIONING_CONFLICT (existing unconsumed+unrevoked
     *      enrollment for the same employee_id) — caller must explicitly
     *      supersede; we never auto-revoke.
     *   5. Generate credential, hash it, insert row.
     *   6. Return {enrollment, plainCredential} — plainCredential is
     *      delivered to the caller ONCE and never stored again.
     *
     * @param {Object} actorAssignment  Active assignment of the requesting admin
     * @param {string} actorId          UUID of the requesting admin
     * @param {Object} params
     * @param {string} params.employeeId
     * @param {string} params.targetTeam
     * @param {string} params.targetFunctionalRole
     * @param {string[]} [params.targetModules]
     * @param {any[]}    [params.targetPermissions]
     * @param {number}   [params.ttlHours]
     * @returns {{ enrollment: Object, plainCredential: string }}
     */
    async provisionEnrollment(actorAssignment, actorId, params) {
        const {
            employeeId,
            targetTeam,
            targetFunctionalRole,
            targetModules,
            targetPermissions,
            ttlHours           = ENROLLMENT_TTL_HOURS,
            supersedeEnrollmentId = null,
        } = params;

        const actor = this._actorContext(actorAssignment);

        // ── Authority check (D-10 + §D.2 delegation bound) ────────────────────
        this._validateProvisionAuthority(actorAssignment, targetTeam, targetFunctionalRole);

        // ── Input validation ──────────────────────────────────────────────────
        if (!employeeId || typeof employeeId !== 'string' || !VALID_EMPLOYEE_ID.test(employeeId.trim())) {
            throw new EnrollmentServiceError(
                'employeeId must be exactly 6 ASCII digits',
                400, 'INVALID_EMPLOYEE_ID'
            );
        }
        const eid = employeeId.trim();
        this._validateTargetAssignment(targetTeam, targetFunctionalRole);

        // Bound modules and permissions to canonical policy (INV-W intersection)
        const canonicalPolicy  = CANONICAL_POLICY[targetTeam]?.[targetFunctionalRole] ?? [];
        const canonicalModules = CANONICAL_MODULES[targetTeam] ?? [];
        const requestedPermissions = targetPermissions ?? canonicalPolicy;
        const requestedModules = targetModules ?? canonicalModules;
        const boundPermissions = requestedPermissions.filter(p => canonicalPolicy.includes(p));
        const boundModules     = requestedModules.filter(m =>
            canonicalModules.includes(m) &&
            (m !== 'admin_team' || canonicalPolicy.includes('admin_team.view'))
        );

        // ── Credential material (generated once; discarded on rollback) ───────
        const plain          = this._generateCredential();
        const credentialHash = this._hashCredential(plain);
        const expiresAt      = new Date(Date.now() + ttlHours * 60 * 60 * 1000);

        // ── Single transaction (Phase 2 Tx): C-03 default-reject + optional
        //    authorized supersession (D-16, conflicting row locked FOR UPDATE)
        //    → INSERT.  The partial unique index remains the final race guard.
        try {
            const enrollment = await this.repo.withTransaction(async (client) => {
                const conflict = await client.query(
                    `SELECT id, employee_id, expires_at, consumed_at, revoked_at,
                            created_by, created_by_role, target_team,
                            ${EnrollmentRepository_statusExpr} AS status
                       FROM admin_enrollments
                      WHERE employee_id  = $1
                        AND consumed_at IS NULL
                        AND revoked_at  IS NULL
                      FOR UPDATE`,
                    [eid]
                );

                if (conflict.rows.length > 0) {
                    const existing = conflict.rows[0];

                    if (!supersedeEnrollmentId) {
                        // C-03 default rule: an identical Employee ID never
                        // implicitly revokes an existing enrollment (T5/T60a).
                        throw new EnrollmentServiceError(
                            `An enrollment already exists for employee ${eid} (status: ${existing.status}). ` +
                            'Pass supersedeEnrollmentId to replace it explicitly (D-16 authority required).',
                            409, 'ENROLLMENT_ALREADY_EXISTS',
                            { existingEnrollmentId: existing.id, status: existing.status }
                        );
                    }
                    if (String(supersedeEnrollmentId) !== String(existing.id)) {
                        // Supersession must target the conflicting row itself.
                        throw new EnrollmentServiceError(
                            'supersedeEnrollmentId does not match the conflicting enrollment for this Employee ID',
                            409, 'ENROLLMENT_ALREADY_EXISTS',
                            { existingEnrollmentId: existing.id, status: existing.status }
                        );
                    }

                    // D-16 authority matrix re-verified against the LOCKED row —
                    // supersession never launders authority (T52/T60b).
                    this._validateRevokeAuthority(actorAssignment, existing);

                    await client.query(
                        `UPDATE admin_enrollments
                            SET revoked_at = NOW(), revoked_by = $2
                          WHERE id = $1
                            AND consumed_at IS NULL
                            AND revoked_at  IS NULL`,
                        [existing.id, actorId]
                    );
                }

                return this.repo.provisionEnrollment({
                    employeeId:            eid,
                    credentialHash,
                    targetTeam,
                    targetFunctionalRole,
                    targetModules:         boundModules,
                    targetPermissions:     boundPermissions,
                    createdBy:             actorId,
                    createdByTeam:         actor?.team ?? null,
                    createdByRole:         actor?.role ?? null,
                    expiresAt,
                }, client);
            });

            return { enrollment, plainCredential: plain };
        } catch (err) {
            if (err instanceof EnrollmentServiceError) throw err;
            if (err?.code === '23505') {
                if (err.constraint === 'admin_enrollments_credential_hash_key') {
                    throw err; // route maps to CREDENTIAL_COLLISION (500)
                }
                // Partial unique index race backstop (C-03): the row that won
                // the INSERT owns the conflict — deterministic 409 (T15).
                throw new EnrollmentServiceError(
                    `An enrollment already exists for employee ${eid} (PROVISIONING_CONFLICT race).`,
                    409, 'ENROLLMENT_ALREADY_EXISTS',
                    { existingEnrollmentId: null, status: 'PROVISIONING_CONFLICT' }
                );
            }
            throw err;
        }
    }

    // ── listEnrollments ───────────────────────────────────────────────────────
    /**
     * List enrollments according to actor authority (D-10):
     *   - TEAM_LEADER   → enrollments they created (own-team provenance)
     *   - PLATFORM_ADMINISTRATOR → all enrollments (optionally filtered by team)
     *
     * @param {Object} actorAssignment
     * @param {string} [filterTeam]  Optional team filter (PA only)
     */
    async listEnrollments(actorAssignment, filterTeam) {
        if (!actorAssignment) {
            throw new EnrollmentServiceError('No active assignment', 403, 'NO_ACTIVE_ASSIGNMENT');
        }
        const actor = this._actorContext(actorAssignment);

        if (actor.role === 'PLATFORM_ADMINISTRATOR') {
            if (filterTeam) {
                if (!VALID_TEAMS.includes(filterTeam)) {
                    throw new EnrollmentServiceError(`Invalid team filter "${filterTeam}"`, 400, 'INVALID_TEAM');
                }
                return this.repo.listByTeam(filterTeam);
            }
            return this.repo.listAll();
        }

        if (actor.role === 'TEAM_LEADER') {
            // TL sees only enrollments they created — not all team enrollments.
            // (Full team view is a Gate 6 analytics feature.)
            return this.repo.listByCreator(actor.userId);
        }

        throw new EnrollmentServiceError(
            'Only Team Leaders and Platform Administrators may list enrollments',
            403, 'PERMISSION_DENIED'
        );
    }

    // ── getEnrollment ─────────────────────────────────────────────────────────
    /**
     * Get a single enrollment by ID with authority check.
     * TL may only view enrollments they created.
     * PA may view any.
     *
     * @param {Object} actorAssignment
     * @param {string} enrollmentId
     */
    async getEnrollment(actorAssignment, enrollmentId) {
        if (!actorAssignment) {
            throw new EnrollmentServiceError('No active assignment', 403, 'NO_ACTIVE_ASSIGNMENT');
        }
        const enrollment = await this.repo.findById(enrollmentId);
        if (!enrollment) {
            throw new EnrollmentServiceError('Enrollment not found', 404, 'ENROLLMENT_NOT_FOUND');
        }

        const actor = this._actorContext(actorAssignment);
        if (actor.role === 'PLATFORM_ADMINISTRATOR') return enrollment;

        if (actor.role === 'TEAM_LEADER') {
            if (enrollment.created_by !== actor.userId) {
                throw new EnrollmentServiceError('Enrollment not found', 404, 'ENROLLMENT_NOT_FOUND');
            }
            return enrollment;
        }

        throw new EnrollmentServiceError(
            'Only Team Leaders and Platform Administrators may view enrollments',
            403, 'PERMISSION_DENIED'
        );
    }

    // ── revokeEnrollment ──────────────────────────────────────────────────────
    /**
     * Revoke an enrollment by ID.  Authority: TL (own team) or PA.
     * Consumed enrollments cannot be revoked (terminal state).
     *
     * @param {Object} actorAssignment
     * @param {string} actorId
     * @param {string} enrollmentId
     */
    async revokeEnrollment(actorAssignment, actorId, enrollmentId) {
        const enrollment = await this.repo.findById(enrollmentId);
        if (!enrollment) {
            throw new EnrollmentServiceError('Enrollment not found', 404, 'ENROLLMENT_NOT_FOUND');
        }

        // D-16 authority matrix is verified BEFORE any lifecycle response so
        // unauthorized actors can never learn a row's state (T13, T52d).
        this._validateRevokeAuthority(actorAssignment, enrollment);

        if (enrollment.status === 'REVOKED') {
            // Idempotent — already revoked
            return enrollment;
        }
        if (enrollment.status === 'CONSUMED') {
            throw new EnrollmentServiceError(
                'Consumed enrollments are terminal and cannot be revoked',
                409, 'ENROLLMENT_CONSUMED'
            );
        }

        const revoked = await this.repo.revokeEnrollment(enrollmentId, actorId);
        if (!revoked) {
            // Race: was consumed between findById and revokeEnrollment
            throw new EnrollmentServiceError(
                'Enrollment could not be revoked — it may have been consumed concurrently',
                409, 'REVOKE_RACE'
            );
        }
        return revoked;
    }
}

// Internal SQL expression used directly in the service conflict check.
// Kept as a string constant to match the repository pattern.
const EnrollmentRepository_statusExpr = `
    CASE
        WHEN revoked_at  IS NOT NULL THEN 'REVOKED'
        WHEN consumed_at IS NOT NULL THEN 'CONSUMED'
        WHEN expires_at  > NOW()    THEN 'REDEEMABLE'
        ELSE 'EXPIRED'
    END
`.trim();

module.exports = { EnrollmentService, EnrollmentServiceError, ENROLLMENT_TTL_HOURS };
