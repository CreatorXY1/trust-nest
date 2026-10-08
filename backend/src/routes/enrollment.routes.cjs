'use strict';

const { EnrollmentRepository } = require('../repositories/EnrollmentRepository.cjs');
const { EnrollmentService, EnrollmentServiceError } = require('../services/EnrollmentService.cjs');
const {
    auth,
    requireActiveAssignment,
    requireModuleAccess,
    requirePermissionCheck,
    getActiveAdminAssignment,
} = require('../../middleware/auth.cjs');

/**
 * Enrollment HTTP route adapter.
 *
 * All routes require:
 *   - Valid JWT (auth)
 *   - Active admin assignment with admin_team module access
 *   - Per-action canonical permission from CANONICAL_POLICY
 *
 * Route map:
 *   POST   /api/admin/enrollments           — provision (TL own-team / PA)
 *   GET    /api/admin/enrollments           — list (TL: own, PA: all/by-team)
 *   GET    /api/admin/enrollments/:id       — get single (TL: own, PA: any)
 *   DELETE /api/admin/enrollments/:id       — revoke (TL own-team / PA)
 *
 * Job 2.6.2 Gate 2 — §F.3 step 3, §G Phase 2.
 */
function registerEnrollmentRoutes(app, deps = {}) {
    const enrollmentRepository = new EnrollmentRepository({ db: deps.db });
    const enrollmentService    = new EnrollmentService({
        enrollmentRepository,
        db:   deps.db,
        uuid: deps.uuid,
    });

    // ── Helper: normalize EnrollmentServiceError → HTTP response ──────────────
    function handleError(res, err, context) {
        if (err instanceof EnrollmentServiceError) {
            return res.status(err.status).json({
                error:   err.message,
                code:    err.code,
                details: err.details ?? undefined,
            });
        }
        // DB unique-violation: credential_hash collision (astronomically unlikely)
        if (err.code === '23505' && err.constraint === 'admin_enrollments_credential_hash_key') {
            return res.status(500).json({
                error: 'Credential collision — please retry',
                code:  'CREDENTIAL_COLLISION',
            });
        }
        // DB unique-violation: PROVISIONING_CONFLICT (partial unique idx race) —
        // §G.x error code is ENROLLMENT_ALREADY_EXISTS (Gate 5 conformance fix).
        if (err.code === '23505') {
            return res.status(409).json({
                error: 'An enrollment already exists for this employee (PROVISIONING_CONFLICT).',
                code:  'ENROLLMENT_ALREADY_EXISTS',
            });
        }
        console.error(`[enrollment.${context}]`, err);
        return res.status(500).json({ error: 'Internal server error', code: 'INTERNAL_ERROR' });
    }

    // ── POST /api/admin/enrollments — Provision ───────────────────────────────
    app.post(
        '/api/admin/enrollments',
        auth,
        requireModuleAccess('admin_team'),
        requirePermissionCheck('admin.enrollment.provision'),
        async (req, res) => {
            try {
                const assignment = await getActiveAdminAssignment(req.user.id);
                const {
                    employeeId,
                    targetTeam,
                    targetFunctionalRole,
                    targetModules     = [],
                    targetPermissions = [],
                    ttlHours,
                    supersedeEnrollmentId,
                } = req.body ?? {};

                if (!employeeId || !targetTeam || !targetFunctionalRole) {
                    return res.status(400).json({
                        error: 'employeeId, targetTeam, and targetFunctionalRole are required',
                        code:  'MISSING_FIELDS',
                    });
                }

                const { enrollment, plainCredential } = await enrollmentService.provisionEnrollment(
                    assignment,
                    req.user.id,
                    { employeeId, targetTeam, targetFunctionalRole, targetModules, targetPermissions, ttlHours, supersedeEnrollmentId }
                );

                return res.status(201).json({
                    success:    true,
                    enrollment: {
                        id:                   enrollment.id,
                        employeeId:           enrollment.employee_id,
                        targetTeam:           enrollment.target_team,
                        targetFunctionalRole: enrollment.target_functional_role,
                        targetModules:        enrollment.target_modules,
                        targetPermissions:    enrollment.target_permissions,
                        status:               enrollment.status,
                        createdAt:            enrollment.created_at,
                        expiresAt:            enrollment.expires_at,
                    },
                    // Delivered ONCE — never retrievable again
                    credential: plainCredential,
                });
            } catch (err) {
                return handleError(res, err, 'provision');
            }
        }
    );

    // ── GET /api/admin/enrollments — List ─────────────────────────────────────
    app.get(
        '/api/admin/enrollments',
        auth,
        requireModuleAccess('admin_team'),
        requirePermissionCheck('admin.enrollment.provision'),
        async (req, res) => {
            try {
                const assignment = await getActiveAdminAssignment(req.user.id);
                const filterTeam = req.query.team ? String(req.query.team).trim() : undefined;

                const enrollments = await enrollmentService.listEnrollments(assignment, filterTeam);
                return res.json({ enrollments: enrollments.map(normalizeEnrollment) });
            } catch (err) {
                return handleError(res, err, 'list');
            }
        }
    );

    // ── GET /api/admin/enrollments/:id — Get single ───────────────────────────
    app.get(
        '/api/admin/enrollments/:id',
        auth,
        requireModuleAccess('admin_team'),
        requirePermissionCheck('admin.enrollment.provision'),
        async (req, res) => {
            try {
                const assignment = await getActiveAdminAssignment(req.user.id);
                const enrollment = await enrollmentService.getEnrollment(assignment, req.params.id);
                return res.json({ enrollment: normalizeEnrollment(enrollment) });
            } catch (err) {
                return handleError(res, err, 'get');
            }
        }
    );

    // ── DELETE /api/admin/enrollments/:id — Revoke ────────────────────────────
    app.delete(
        '/api/admin/enrollments/:id',
        auth,
        requireModuleAccess('admin_team'),
        requirePermissionCheck('admin.enrollment.revoke'),
        async (req, res) => {
            try {
                const assignment = await getActiveAdminAssignment(req.user.id);
                const revoked = await enrollmentService.revokeEnrollment(
                    assignment,
                    req.user.id,
                    req.params.id
                );
                return res.json({ success: true, enrollment: normalizeEnrollment(revoked) });
            } catch (err) {
                return handleError(res, err, 'revoke');
            }
        }
    );
}

/** Normalize a DB enrollment row for the API response (no credential_hash). */
function normalizeEnrollment(e) {
    return {
        id:                   e.id,
        employeeId:           e.employee_id,
        targetTeam:           e.target_team,
        targetFunctionalRole: e.target_functional_role,
        targetModules:        e.target_modules,
        targetPermissions:    e.target_permissions,
        createdBy:            e.created_by      ?? null,
        createdByTeam:        e.created_by_team ?? null,
        createdByRole:        e.created_by_role ?? null,
        status:               e.status,
        createdAt:            e.created_at,
        expiresAt:            e.expires_at,
        consumedAt:           e.consumed_at ?? null,
        consumedBy:           e.consumed_by ?? null,
        revokedAt:            e.revoked_at  ?? null,
        revokedBy:            e.revoked_by  ?? null,
    };
}

module.exports = { registerEnrollmentRoutes };
