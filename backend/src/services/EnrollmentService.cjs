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

    /** Validate actor authority to provision for the given team (D-10). */
    _validateProvisionAuthority(assignment, targetTeam) {
        if (!assignment) {
            throw new EnrollmentServiceError('No active assignment', 403, 'NO_ACTIVE_ASSIGNMENT');
        }
        const { functional_role: role, team } = assignment;
        // PA may provision for any team
        if (role === 'PLATFORM_ADMINISTRATOR') return;
        // TL may provision only for their own team
        if (role === 'TEAM_LEADER' && team === targetTeam) return;
        throw new EnrollmentServiceError(
            'Insufficient authority: only a Team Leader (own team) or Platform Administrator may provision enrollments',
            403, 'AUTHORITY_DENIED'
        );
    }

    /** Validate actor authority to revoke an enrollment (D-16). */
    _validateRevokeAuthority(assignment, enrollment) {
        if (!assignment) {
            throw new EnrollmentServiceError('No active assignment', 403, 'NO_ACTIVE_ASSIGNMENT');
        }
        const { functional_role: role, team } = assignment;
        if (role === 'PLATFORM_ADMINISTRATOR') return;
        if (role === 'TEAM_LEADER' && team === enrollment.target_team) return;
        throw new EnrollmentServiceError(
            'Insufficient authority: only the Team Leader of the enrollment\'s team or a Platform Administrator may revoke',
            403, 'AUTHORITY_DENIED'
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
            targetModules      = [],
            targetPermissions  = [],
            ttlHours           = ENROLLMENT_TTL_HOURS,
        } = params;

        // ── Authority check (D-10) ────────────────────────────────────────────
        this._validateProvisionAuthority(actorAssignment, targetTeam);

        // ── Input validation ──────────────────────────────────────────────────
        if (!employeeId || typeof employeeId !== 'string' || !VALID_EMPLOYEE_ID.test(employeeId.trim())) {
            throw new EnrollmentServiceError(
                'employeeId must be exactly 6 ASCII digits',
                400, 'INVALID_EMPLOYEE_ID'
            );
        }
        const eid = employeeId.trim();
        this._validateTargetAssignment(targetTeam, targetFunctionalRole);

        // Bound modules and permissions to canonical policy
        const canonicalPolicy  = CANONICAL_POLICY[targetTeam]?.[targetFunctionalRole] ?? [];
        const canonicalModules = CANONICAL_MODULES[targetTeam] ?? [];
        const boundPermissions = targetPermissions.filter(p => canonicalPolicy.includes(p));
        const boundModules     = targetModules.filter(m => canonicalModules.includes(m));

        // ── PROVISIONING_CONFLICT check (C-03, C-18) ─────────────────────────
        // The partial unique index prevents a concurrent duplicate, but we
        // surface a meaningful error before the INSERT race.
        const conflict = await this.db.query(
            `SELECT id, expires_at,
                    ${EnrollmentRepository_statusExpr} AS status
               FROM admin_enrollments
              WHERE employee_id  = $1
                AND consumed_at IS NULL
                AND revoked_at  IS NULL`,
            [eid]
        );
        if (conflict.rows.length > 0) {
            const existing = conflict.rows[0];
            throw new EnrollmentServiceError(
                `A PROVISIONING_CONFLICT exists: an unconsumed enrollment already exists for employee ${eid} (id: ${existing.id}, status: ${existing.status}). Revoke it first or use the supersede flow.`,
                409, 'PROVISIONING_CONFLICT', { existingEnrollmentId: existing.id, status: existing.status }
            );
        }

        // ── Generate credential + insert ──────────────────────────────────────
        const plain          = this._generateCredential();
        const credentialHash = this._hashCredential(plain);
        const expiresAt      = new Date(Date.now() + ttlHours * 60 * 60 * 1000);

        const enrollment = await this.repo.provisionEnrollment({
            employeeId:            eid,
            credentialHash,
            targetTeam,
            targetFunctionalRole,
            targetModules:         boundModules,
            targetPermissions:     boundPermissions,
            createdBy:             actorId,
            createdByTeam:         actorAssignment?.team         ?? null,
            createdByRole:         actorAssignment?.functional_role ?? null,
            expiresAt,
        });

        return { enrollment, plainCredential: plain };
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
        const { functional_role: role, team } = actorAssignment;

        if (role === 'PLATFORM_ADMINISTRATOR') {
            if (filterTeam) {
                if (!VALID_TEAMS.includes(filterTeam)) {
                    throw new EnrollmentServiceError(`Invalid team filter "${filterTeam}"`, 400, 'INVALID_TEAM');
                }
                return this.repo.listByTeam(filterTeam);
            }
            return this.repo.listAll();
        }

        if (role === 'TEAM_LEADER') {
            // TL sees only enrollments they created — not all team enrollments.
            // (Full team view is a Gate 6 analytics feature.)
            return this.repo.listByCreator(actorAssignment.id
                ? actorAssignment.user_id ?? actorAssignment.userId
                : null
            );
        }

        throw new EnrollmentServiceError(
            'Insufficient authority: only Team Leaders and Platform Administrators may list enrollments',
            403, 'AUTHORITY_DENIED'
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

        const { functional_role: role } = actorAssignment;
        if (role === 'PLATFORM_ADMINISTRATOR') return enrollment;

        if (role === 'TEAM_LEADER') {
            const creatorId = actorAssignment.user_id ?? actorAssignment.userId;
            if (enrollment.created_by !== creatorId) {
                throw new EnrollmentServiceError('Enrollment not found', 404, 'ENROLLMENT_NOT_FOUND');
            }
            return enrollment;
        }

        throw new EnrollmentServiceError(
            'Insufficient authority: only Team Leaders and Platform Administrators may view enrollments',
            403, 'AUTHORITY_DENIED'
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

        if (enrollment.status === 'CONSUMED') {
            throw new EnrollmentServiceError(
                'Consumed enrollments are terminal and cannot be revoked',
                409, 'ENROLLMENT_CONSUMED'
            );
        }
        if (enrollment.status === 'REVOKED') {
            // Idempotent — already revoked
            return enrollment;
        }

        this._validateRevokeAuthority(actorAssignment, enrollment);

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
