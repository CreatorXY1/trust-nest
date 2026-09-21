'use strict';

const crypto = require('crypto');
const { db } = require('../../db.cjs');
const {
    auth,
    requireAdmin,
    requireModuleAccess,
    requirePermissionCheck,
    getActiveAdminAssignment,
    CANONICAL_MODULES,
    CANONICAL_POLICY,
    computeEffectivePermissions,
    computeEffectiveModules,
} = require('../../middleware/auth.cjs');

function hashAccessCode(code = '') {
    return crypto.createHash('sha256').update(String(code).trim()).digest('hex');
}

function registerAdminAssignmentRoutes(app, deps = {}) {
    // ── 1. GET /api/admin/assignment/me ─────────────────────────────────────────
    app.get('/api/admin/assignment/me', auth, requireAdmin, async (req, res) => {
        try {
            const assignment = await getActiveAdminAssignment(req.user.id);
            return res.json({
                assignment: assignment || null,
                assignmentStatus: assignment?.status || 'UNASSIGNED',
            });
        } catch (err) {
            console.error('[adminAssignment.me]', err);
            return res.status(500).json({ message: 'Failed to retrieve assignment context' });
        }
    });

    // ── 2. POST /api/admin/assignment/accept ───────────────────────────────────
    app.post('/api/admin/assignment/accept', auth, requireAdmin, async (req, res) => {
        const { code } = req.body || {};
        if (!code || typeof code !== 'string' || !code.trim()) {
            return res.status(400).json({ error: 'Assignment code is required', code: 'INVALID_CODE' });
        }

        const codeHash = hashAccessCode(code);
        const userEmail = String(req.user.email || '').trim().toLowerCase();

        const client = await db.connect();
        try {
            await client.query('BEGIN');

            // Check admin_invites first
            let inviteRow = null;
            const inviteRes = await client.query(`
                SELECT *
                  FROM admin_invites
                 WHERE invite_code_hash = $1
                   AND used_at IS NULL
                   AND revoked_at IS NULL
                   AND expires_at > NOW()
                 FOR UPDATE
            `, [codeHash]);

            if (inviteRes.rows.length > 0) {
                inviteRow = inviteRes.rows[0];
            }

            // Check admin_codes if not in invites
            let codeRow = null;
            if (!inviteRow) {
                const codeRes = await client.query(`
                    SELECT *
                      FROM admin_codes
                     WHERE access_code_hash = $1
                       AND used_at IS NULL
                       AND revoked_at IS NULL
                       AND expires_at > NOW()
                     FOR UPDATE
                `, [codeHash]);

                if (codeRes.rows.length > 0) {
                    codeRow = codeRes.rows[0];
                }
            }

            const record = inviteRow || codeRow;
            if (!record) {
                await client.query('ROLLBACK');
                return res.status(404).json({ error: 'Invalid, expired, or revoked invitation code', code: 'CODE_NOT_FOUND' });
            }

            // Validate Email Binding (INV-P, INV-Q)
            const boundEmail = inviteRow ? inviteRow.email : codeRow.intended_email;
            if (boundEmail) {
                if (boundEmail.trim().toLowerCase() !== userEmail) {
                    await client.query('ROLLBACK');
                    return res.status(403).json({
                        error: 'This invitation code was issued to a different email address',
                        code: 'EMAIL_MISMATCH',
                    });
                }
            } else if (codeRow && !codeRow.intended_email) {
                // Legacy code without intended_email cannot create privileged assignments (INV-Q)
                if (codeRow.target_functional_role === 'TEAM_LEADER' || codeRow.target_functional_role === 'PLATFORM_ADMINISTRATOR') {
                    await client.query('ROLLBACK');
                    return res.status(403).json({
                        error: 'Legacy non-email-bound codes cannot create privileged assignments',
                        code: 'LEGACY_PRIVILEGE_DENIED',
                    });
                }
            }

            const targetTeam = record.target_team;
            const targetFunctionalRole = record.target_functional_role || 'TEAM_MEMBER';

            if (!targetTeam || !CANONICAL_MODULES[targetTeam]) {
                // Code lacks target assignment metadata -> marks code used but leaves user unassigned
                if (inviteRow) {
                    await client.query(`UPDATE admin_invites SET used_at = NOW(), used_by = $1 WHERE id = $2`, [req.user.id, inviteRow.id]);
                } else {
                    await client.query(`UPDATE admin_codes SET used_at = NOW(), used_by = $1 WHERE id = $2`, [req.user.id, codeRow.id]);
                }
                await client.query('COMMIT');
                return res.json({
                    success: true,
                    assignmentStatus: 'ASSIGNMENT_REQUIRED',
                    message: 'Code accepted, but carries no team assignment. Please contact a Platform Administrator.',
                });
            }

            // Check if user already has an ACTIVE assignment (INV-A)
            const existingRes = await client.query(`
                SELECT id, team, functional_role
                  FROM admin_assignments
                 WHERE user_id = $1
                   AND status = 'ACTIVE'
                 FOR UPDATE
            `, [req.user.id]);

            if (existingRes.rows.length > 0) {
                await client.query('ROLLBACK');
                return res.status(409).json({
                    error: 'You already have an active admin assignment. Existing assignment must be revoked before accepting a new one.',
                    code: 'ACTIVE_ASSIGNMENT_EXISTS',
                });
            }

            // Validate Team Leader Uniqueness (INV-M)
            if (targetFunctionalRole === 'TEAM_LEADER') {
                const tlRes = await client.query(`
                    SELECT id
                      FROM admin_assignments
                     WHERE team = $1
                       AND functional_role = 'TEAM_LEADER'
                       AND status = 'ACTIVE'
                     FOR UPDATE
                `, [targetTeam]);

                if (tlRes.rows.length > 0) {
                    await client.query('ROLLBACK');
                    return res.status(409).json({
                        error: `An active Team Leader already exists for team "${targetTeam}". Only one active Team Leader is permitted.`,
                        code: 'TEAM_LEADER_EXISTS',
                    });
                }
            }

            // Compute canonical bounded modules and permissions (INV-N, INV-W)
            const effectiveModules = computeEffectiveModules(record.target_modules, targetTeam, targetFunctionalRole);
            const effectivePermissions = computeEffectivePermissions(record.target_permissions, targetTeam, targetFunctionalRole);

            // Create assignment
            const assignmentRes = await client.query(`
                INSERT INTO admin_assignments (
                    user_id,
                    team,
                    functional_role,
                    modules,
                    permissions,
                    status,
                    assigned_by,
                    invite_id,
                    code_id,
                    assigned_at
                ) VALUES ($1, $2, $3, $4, $5, 'ACTIVE', $6, $7, $8, NOW())
                RETURNING id, team, functional_role, modules, permissions, status, assigned_at
            `, [
                req.user.id,
                targetTeam,
                targetFunctionalRole,
                effectiveModules,
                JSON.stringify(effectivePermissions),
                record.created_by || null,
                inviteRow ? inviteRow.id : null,
                codeRow ? codeRow.id : null,
            ]);

            // Mark code as used
            if (inviteRow) {
                await client.query(`UPDATE admin_invites SET used_at = NOW(), used_by = $1 WHERE id = $2`, [req.user.id, inviteRow.id]);
            } else {
                await client.query(`UPDATE admin_codes SET used_at = NOW(), used_by = $1 WHERE id = $2`, [req.user.id, codeRow.id]);
            }

            await client.query('COMMIT');

            const newAssignment = assignmentRes.rows[0];
            return res.json({
                success: true,
                assignmentStatus: 'ACTIVE',
                assignment: {
                    id: newAssignment.id,
                    team: newAssignment.team,
                    functionalRole: newAssignment.functional_role,
                    modules: effectiveModules,
                    effectivePermissions,
                    status: newAssignment.status,
                    assignedAt: newAssignment.assigned_at,
                },
            });
        } catch (err) {
            await client.query('ROLLBACK');
            if (err.code === '23505') {
                return res.status(409).json({
                    error: 'Assignment constraint violation: conflict with an existing active assignment or Team Leader.',
                    code: 'CONFLICTING_ASSIGNMENT',
                });
            }
            console.error('[adminAssignment.accept]', err);
            return res.status(500).json({ message: 'Failed to accept assignment code' });
        } finally {
            client.release();
        }
    });

    // ── 3. POST /api/admin/assignments ─────────────────────────────────────────
    // Privileged governance assignment endpoint (PLATFORM_ADMINISTRATOR only)
    app.post(
        '/api/admin/assignments',
        auth,
        requireModuleAccess('platform_governance'),
        requirePermissionCheck('admin.assignment.manage', 'PLATFORM_GOVERNANCE'),
        async (req, res) => {
            const {
                targetUserId,
                targetTeam,
                targetFunctionalRole,
                targetModules,
                targetPermissions,
            } = req.body || {};

            if (!targetUserId || !targetTeam || !targetFunctionalRole) {
                return res.status(400).json({
                    error: 'targetUserId, targetTeam, and targetFunctionalRole are required',
                    code: 'MISSING_FIELDS',
                });
            }

            if (!CANONICAL_MODULES[targetTeam]) {
                return res.status(400).json({
                    error: `Invalid targetTeam "${targetTeam}"`,
                    code: 'INVALID_TEAM',
                });
            }

            if (!['TEAM_MEMBER', 'TEAM_LEADER', 'PLATFORM_ADMINISTRATOR'].includes(targetFunctionalRole)) {
                return res.status(400).json({
                    error: `Invalid targetFunctionalRole "${targetFunctionalRole}"`,
                    code: 'INVALID_ROLE',
                });
            }

            // Platform Administrator Designation Contract:
            // Must be under PLATFORM_GOVERNANCE team
            if (targetFunctionalRole === 'PLATFORM_ADMINISTRATOR' && targetTeam !== 'PLATFORM_GOVERNANCE') {
                return res.status(400).json({
                    error: 'Platform Administrator functional role can only be assigned to PLATFORM_GOVERNANCE team',
                    code: 'INVALID_PA_TEAM',
                });
            }

            const client = await db.connect();
            try {
                await client.query('BEGIN');

                // Verify target user is an active admin
                const userRes = await client.query(`
                    SELECT id, email, role
                      FROM users
                     WHERE id = $1
                       AND deleted_at IS NULL
                     FOR UPDATE
                `, [targetUserId]);

                if (userRes.rows.length === 0) {
                    await client.query('ROLLBACK');
                    return res.status(404).json({ error: 'Target user not found', code: 'USER_NOT_FOUND' });
                }

                if (userRes.rows[0].role !== 'admin') {
                    await client.query('ROLLBACK');
                    return res.status(400).json({ error: 'Target user does not have admin role', code: 'NOT_AN_ADMIN' });
                }

                // If target user already has an active assignment, atomically revoke it
                await client.query(`
                    UPDATE admin_assignments
                       SET status = 'REVOKED',
                           revoked_at = NOW(),
                           revoked_by = $1
                     WHERE user_id = $2
                       AND status = 'ACTIVE'
                `, [req.user.id, targetUserId]);

                // Validate Team Leader uniqueness
                if (targetFunctionalRole === 'TEAM_LEADER') {
                    const tlRes = await client.query(`
                        SELECT id
                          FROM admin_assignments
                         WHERE team = $1
                           AND functional_role = 'TEAM_LEADER'
                           AND status = 'ACTIVE'
                         FOR UPDATE
                    `, [targetTeam]);

                    if (tlRes.rows.length > 0) {
                        await client.query('ROLLBACK');
                        return res.status(409).json({
                            error: `Team "${targetTeam}" already has an active Team Leader. Existing Team Leader must be reassigned or revoked first.`,
                            code: 'TEAM_LEADER_EXISTS',
                        });
                    }
                }

                // Compute canonical bounded modules & permissions
                const effectiveModules = computeEffectiveModules(targetModules, targetTeam, targetFunctionalRole);
                const effectivePermissions = computeEffectivePermissions(targetPermissions, targetTeam, targetFunctionalRole);

                const assignmentRes = await client.query(`
                    INSERT INTO admin_assignments (
                        user_id,
                        team,
                        functional_role,
                        modules,
                        permissions,
                        status,
                        assigned_by,
                        assigned_at
                    ) VALUES ($1, $2, $3, $4, $5, 'ACTIVE', $6, NOW())
                    RETURNING id, team, functional_role, modules, permissions, status, assigned_at
                `, [
                    targetUserId,
                    targetTeam,
                    targetFunctionalRole,
                    effectiveModules,
                    JSON.stringify(effectivePermissions),
                    req.user.id,
                ]);

                await client.query('COMMIT');

                return res.status(201).json({
                    success: true,
                    assignment: assignmentRes.rows[0],
                });
            } catch (err) {
                await client.query('ROLLBACK');
                if (err.code === '23505') {
                    return res.status(409).json({
                        error: 'Assignment constraint violation: conflict with an active assignment.',
                        code: 'CONFLICTING_ASSIGNMENT',
                    });
                }
                console.error('[adminAssignment.create]', err);
                return res.status(500).json({ message: 'Failed to create admin assignment' });
            } finally {
                client.release();
            }
        }
    );

    // ── 4. PATCH /api/admin/assignments/:id/status ───────────────────────────
    // Platform Governance lifecycle control. Revocation is terminal; a new
    // assignment must be created through the governed invitation/assignment
    // flow. Database constraints remain the final Team Leader race guard.
    app.patch(
        '/api/admin/assignments/:id/status',
        auth,
        requireModuleAccess('platform_governance'),
        requirePermissionCheck('admin.assignment.manage', 'PLATFORM_GOVERNANCE'),
        async (req, res) => {
            const assignmentId = String(req.params.id || '').trim();
            const status = String(req.body?.status || '').trim().toUpperCase();
            if (!assignmentId || !['ACTIVE', 'SUSPENDED', 'REVOKED'].includes(status)) {
                return res.status(400).json({
                    error: 'assignment id and status (ACTIVE, SUSPENDED, or REVOKED) are required',
                    code: 'INVALID_ASSIGNMENT_STATUS',
                });
            }

            const client = await db.connect();
            try {
                await client.query('BEGIN');
                const currentRes = await client.query(`
                    SELECT a.id, a.user_id, a.team, a.functional_role, a.modules,
                           a.permissions, a.status, a.assigned_at,
                           u.name AS user_name, u.email AS user_email
                      FROM admin_assignments a
                      JOIN users u ON u.id = a.user_id
                     WHERE a.id = $1
                     FOR UPDATE
                `, [assignmentId]);

                const current = currentRes.rows[0];
                if (!current) {
                    await client.query('ROLLBACK');
                    return res.status(404).json({ error: 'Admin assignment not found', code: 'ASSIGNMENT_NOT_FOUND' });
                }

                if (current.status === 'REVOKED' && status !== 'REVOKED') {
                    await client.query('ROLLBACK');
                    return res.status(409).json({
                        error: 'Revoked assignments are terminal and must be replaced through a new governed invitation',
                        code: 'REVOKED_ASSIGNMENT_TERMINAL',
                    });
                }

                if (status === 'ACTIVE' && current.functional_role === 'TEAM_LEADER') {
                    const leaderRes = await client.query(`
                        SELECT id
                          FROM admin_assignments
                         WHERE team = $1
                           AND functional_role = 'TEAM_LEADER'
                           AND status = 'ACTIVE'
                           AND id <> $2
                         FOR UPDATE
                    `, [current.team, assignmentId]);
                    if (leaderRes.rows.length > 0) {
                        await client.query('ROLLBACK');
                        return res.status(409).json({
                            error: `Team "${current.team}" already has an active Team Leader`,
                            code: 'TEAM_LEADER_EXISTS',
                        });
                    }
                }

                const updateRes = await client.query(`
                    UPDATE admin_assignments
                       SET status = $2,
                           suspended_at = CASE WHEN $2 = 'SUSPENDED' THEN NOW() WHEN $2 = 'ACTIVE' THEN NULL ELSE suspended_at END,
                           suspended_by = CASE WHEN $2 = 'SUSPENDED' THEN $3::uuid WHEN $2 = 'ACTIVE' THEN NULL ELSE suspended_by END,
                           revoked_at = CASE WHEN $2 = 'REVOKED' THEN NOW() ELSE revoked_at END,
                           revoked_by = CASE WHEN $2 = 'REVOKED' THEN $3::uuid ELSE revoked_by END
                     WHERE id = $1
                 RETURNING id, team, functional_role, modules, permissions, status, assigned_at
                `, [assignmentId, status, req.user.id]);

                await client.query('COMMIT');
                const updated = updateRes.rows[0];
                deps.securityLogger?.info('admin_assignment_status_changed', req, {
                    result: 'success',
                    actorId: req.user.id,
                    actorTeam: req.adminAssignment?.team,
                    actorFunctionalRole: req.adminAssignment?.functionalRole,
                    targetUserId: current.user_id,
                    targetEmail: current.user_email,
                    assignmentId,
                    team: current.team,
                    functionalRole: current.functional_role,
                    previousStatus: current.status,
                    status,
                });

                return res.json({
                    success: true,
                    assignment: {
                        id: updated.id,
                        team: updated.team,
                        functionalRole: updated.functional_role,
                        modules: computeEffectiveModules(updated.modules, updated.team, updated.functional_role),
                        effectivePermissions: computeEffectivePermissions(updated.permissions, updated.team, updated.functional_role),
                        status: updated.status,
                        assignedAt: updated.assigned_at,
                    },
                });
            } catch (err) {
                await client.query('ROLLBACK').catch(() => {});
                if (err.code === '23505') {
                    return res.status(409).json({
                        error: 'Assignment status change conflicts with an active assignment or Team Leader',
                        code: 'CONFLICTING_ASSIGNMENT',
                    });
                }
                console.error('[adminAssignment.status]', err);
                return res.status(500).json({ message: 'Failed to update admin assignment status' });
            } finally {
                client.release();
            }
        }
    );
}

module.exports = {
    registerAdminAssignmentRoutes,
    hashAccessCode,
};
