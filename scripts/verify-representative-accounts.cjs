'use strict';

const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const testDatabaseUrl = String(
    process.env.TEST_DATABASE_URL || 'postgresql://trustnest_test:trustnest_test@localhost:15432/trustnest_test'
).trim();
const testPort = Number(process.env.TEST_HTTP_PORT || 4016);
const baseUrl = `http://127.0.0.1:${testPort}`;
const jwtSecret = 'test-jwt-secret-for-backend-auth-verification-12345';
const prefix = `rep-acc-${randomUUID().slice(0, 8)}`;

const pool = new Pool({ connectionString: testDatabaseUrl, max: 8 });
let childServer = null;
const createdUserIds = [];

async function request(pathname, options = {}) {
    const headers = {
        'content-type': 'application/json',
        ...(options.headers || {}),
    };
    const response = await fetch(`${baseUrl}${pathname}`, {
        ...options,
        headers,
        signal: AbortSignal.timeout(10000),
    });
    const text = await response.text();
    let body;
    try { body = JSON.parse(text); } catch { body = text; }
    return { status: response.status, body };
}

function generateAdminToken(userId, email) {
    return jwt.sign({ id: userId, email, role: 'admin' }, jwtSecret, { expiresIn: '1h' });
}

async function createAdminUser(name, email) {
    const id = randomUUID();
    const passwordHash = await bcrypt.hash('AdminTest123!', 4);
    createdUserIds.push(id);
    await pool.query(
        `INSERT INTO users (id, name, email, password_hash, role, admin_role, admin_department)
         VALUES ($1, $2, $3, $4, 'admin', 'ADMIN', 'GOVERNANCE')`,
        [id, name, email, passwordHash]
    );
    const token = generateAdminToken(id, email);
    return { id, name, email, token };
}

async function createAssignment({ userId, team, functionalRole, modules, permissions, status = 'ACTIVE' }) {
    const res = await pool.query(
        `INSERT INTO admin_assignments (
            user_id, team, functional_role, modules, permissions, status, assigned_at
         ) VALUES ($1, $2, $3, $4, $5, $6, NOW())
         RETURNING id, team, functional_role, modules, permissions, status`,
        [userId, team, functionalRole, modules, JSON.stringify(permissions), status]
    );
    return res.rows[0];
}

async function startServer() {
    childServer = spawn(process.execPath, ['server.cjs'], {
        cwd: process.cwd(),
        env: {
            ...process.env,
            PORT: String(testPort),
            DATABASE_URL: testDatabaseUrl,
            JWT_SECRET: jwtSecret,
            NODE_ENV: 'test',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
    });

    for (let i = 0; i < 60; i++) {
        try {
            const res = await request('/api/health');
            if (res.status === 200) return;
        } catch {}
        await new Promise((r) => setTimeout(r, 500));
    }
    throw new Error('Server failed to start');
}

async function stopServer() {
    if (childServer) {
        childServer.kill('SIGTERM');
        await new Promise((r) => setTimeout(r, 1000));
    }
}

async function cleanup() {
    if (createdUserIds.length > 0) {
        await pool.query(`DELETE FROM admin_assignments WHERE user_id = ANY($1)`, [createdUserIds]).catch(() => {});
        await pool.query(`DELETE FROM admin_invites WHERE created_by = ANY($1) OR email LIKE $2`, [createdUserIds, `${prefix}%`]).catch(() => {});
        await pool.query(`DELETE FROM admin_codes WHERE created_by = ANY($1) OR intended_email LIKE $2`, [createdUserIds, `${prefix}%`]).catch(() => {});
        await pool.query(`DELETE FROM admin_enrollments WHERE created_by = ANY($1)`, [createdUserIds]).catch(() => {});
        await pool.query(`DELETE FROM users WHERE id = ANY($1)`, [createdUserIds]).catch(() => {});
    }
    await pool.end();
}

let passed = 0;
let failed = 0;

function check(cond, name, detail = '') {
    if (cond) {
        console.log(`  ✓ PASS: ${name}`);
        passed++;
    } else {
        console.error(`  ✗ FAIL: ${name} — ${detail}`);
        failed++;
    }
}

async function main() {
    console.log('────────────────────────────────────────────────────────────────────────');
    console.log(' Job 2.7.1: Representative-Account Governance Verification');
    console.log('────────────────────────────────────────────────────────────────────────');

    await startServer();

    try {
        // ── 1. Unassigned Administrator ───────────────────────────────────────
        console.log('\n[Representative Account 1: Unassigned Administrator]');
        const unassigned = await createAdminUser('Unassigned Admin', `${prefix}-unassigned@trustnest.com`);

        // Authentication & Session restoration
        const rAuthMe = await request('/api/auth/me', { headers: { Authorization: `Bearer ${unassigned.token}` } });
        check(
            rAuthMe.status === 200 && rAuthMe.body?.adminContext?.assignmentStatus === 'UNASSIGNED',
            'Unassigned: /api/auth/me returns assignmentStatus UNASSIGNED',
            JSON.stringify(rAuthMe.body)
        );

        const rAssignMe = await request('/api/admin/assignment/me', { headers: { Authorization: `Bearer ${unassigned.token}` } });
        check(
            rAssignMe.status === 200 && rAssignMe.body?.assignmentStatus === 'UNASSIGNED' && rAssignMe.body?.assignment === null,
            'Unassigned: /api/admin/assignment/me returns null assignment and UNASSIGNED status',
            JSON.stringify(rAssignMe.body)
        );

        // Admin Team & Module visibility
        const rMembers = await request('/api/admin/team/members', { headers: { Authorization: `Bearer ${unassigned.token}` } });
        check(rMembers.status === 403 && rMembers.body?.code === 'ASSIGNMENT_REQUIRED', 'Unassigned: GET /api/admin/team/members denied 403 ASSIGNMENT_REQUIRED');

        const rInvites = await request('/api/admin/enrollments', { headers: { Authorization: `Bearer ${unassigned.token}` } });
        check(rInvites.status === 403 && rInvites.body?.code === 'ASSIGNMENT_REQUIRED', 'Unassigned: GET /api/admin/enrollments denied 403 ASSIGNMENT_REQUIRED');

        const rOverview = await request('/api/admin/overview', { headers: { Authorization: `Bearer ${unassigned.token}` } });
        check(rOverview.status === 403 && rOverview.body?.code === 'ASSIGNMENT_REQUIRED', 'Unassigned: GET /api/admin/overview denied 403 ASSIGNMENT_REQUIRED');

        // Invitation & Assignment capabilities
        const rCreateInvite = await request('/api/admin/enrollments', {
            method: 'POST',
            headers: { Authorization: `Bearer ${unassigned.token}` },
            body: JSON.stringify({ employeeId: '999901', targetTeam: 'TRUST_SAFETY_AND_RESOLUTION', targetFunctionalRole: 'TEAM_MEMBER' }),
        });
        check(rCreateInvite.status === 403 && rCreateInvite.body?.code === 'ASSIGNMENT_REQUIRED', 'Unassigned: POST /api/admin/enrollments denied 403 ASSIGNMENT_REQUIRED');

        const rStatusUpdate = await request('/api/admin/assignments/00000000-0000-0000-0000-000000000000/status', {
            method: 'PATCH',
            headers: { Authorization: `Bearer ${unassigned.token}` },
            body: JSON.stringify({ status: 'SUSPENDED' }),
        });
        check(rStatusUpdate.status === 403 && rStatusUpdate.body?.code === 'ASSIGNMENT_REQUIRED', 'Unassigned: PATCH /api/admin/assignments/:id/status denied 403 ASSIGNMENT_REQUIRED');


        // ── 2. Team Member (Merchant & Catalog) ──────────────────────────────
        console.log('\n[Representative Account 2: TEAM_MEMBER (MERCHANT_AND_CATALOG)]');
        const tmUser = await createAdminUser('Merchant TM', `${prefix}-tm@trustnest.com`);
        const tmAssignment = await createAssignment({
            userId: tmUser.id,
            team: 'MERCHANT_AND_CATALOG',
            functionalRole: 'TEAM_MEMBER',
            modules: ['products', 'sellers', 'dashboard'],
            permissions: ['products.view', 'sellers.view', 'dashboard.view'],
        });

        // Authentication & Session restoration
        const rTMAuthMe = await request('/api/auth/me', { headers: { Authorization: `Bearer ${tmUser.token}` } });
        check(
            rTMAuthMe.status === 200 &&
            rTMAuthMe.body?.adminContext?.assignmentStatus === 'ACTIVE' &&
            rTMAuthMe.body?.adminContext?.team === 'MERCHANT_AND_CATALOG' &&
            rTMAuthMe.body?.adminContext?.functionalRole === 'TEAM_MEMBER',
            'TM: /api/auth/me returns ACTIVE status, team, and functionalRole',
            JSON.stringify(rTMAuthMe.body)
        );

        // Module visibility: Permitted modules accessible, Admin Team not visible
        const rTMOverview = await request('/api/admin/overview', { headers: { Authorization: `Bearer ${tmUser.token}` } });
        check(rTMOverview.status === 200, 'TM: GET /api/admin/overview succeeds 200');

        const rTMProducts = await request('/api/admin/product-category/summary', { headers: { Authorization: `Bearer ${tmUser.token}` } });
        check(rTMProducts.status === 200, 'TM: GET /api/admin/product-category/summary succeeds 200');

        const rTMEscrow = await request('/api/admin/escrow', { headers: { Authorization: `Bearer ${tmUser.token}` } });
        check(rTMEscrow.status === 403 && rTMEscrow.body?.code === 'MODULE_ACCESS_DENIED', 'TM: GET /api/admin/escrow denied 403 MODULE_ACCESS_DENIED');

        // Admin Team Governance Hard Rejections
        const rTMMembers = await request('/api/admin/team/members', { headers: { Authorization: `Bearer ${tmUser.token}` } });
        check(rTMMembers.status === 403 && rTMMembers.body?.code === 'MODULE_ACCESS_DENIED', 'TM: GET /api/admin/team/members denied 403 MODULE_ACCESS_DENIED');

        const rTMInvites = await request('/api/admin/enrollments', { headers: { Authorization: `Bearer ${tmUser.token}` } });
        check(rTMInvites.status === 403 && rTMInvites.body?.code === 'MODULE_ACCESS_DENIED', 'TM: GET /api/admin/enrollments denied 403 MODULE_ACCESS_DENIED');

        const rTMInviteCreate = await request('/api/admin/enrollments', {
            method: 'POST',
            headers: { Authorization: `Bearer ${tmUser.token}` },
            body: JSON.stringify({ employeeId: '999902', targetTeam: 'MERCHANT_AND_CATALOG', targetFunctionalRole: 'TEAM_MEMBER' }),
        });
        check(rTMInviteCreate.status === 403 && ['MODULE_ACCESS_DENIED', 'PERMISSION_DENIED'].includes(rTMInviteCreate.body?.code), 'TM: POST /api/admin/enrollments denied 403');

        const rTMStatusUpdate = await request('/api/admin/assignments/00000000-0000-0000-0000-000000000000/status', {
            method: 'PATCH',
            headers: { Authorization: `Bearer ${tmUser.token}` },
            body: JSON.stringify({ status: 'SUSPENDED' }),
        });
        check(rTMStatusUpdate.status === 403 && ['MODULE_ACCESS_DENIED', 'PERMISSION_DENIED'].includes(rTMStatusUpdate.body?.code), 'TM: PATCH /api/admin/assignments/:id/status denied 403');


        // ── 3. Team Leader (Trust, Safety & Resolution) ──────────────────────
        console.log('\n[Representative Account 3: TEAM_LEADER (TRUST_SAFETY_AND_RESOLUTION)]');
        const tlUser = await createAdminUser('Trust & Safety TL', `${prefix}-tl@trustnest.com`);
        await createAssignment({
            userId: tlUser.id,
            team: 'TRUST_SAFETY_AND_RESOLUTION',
            functionalRole: 'TEAM_LEADER',
            modules: ['disputes', 'buyer_support', 'dashboard', 'admin_team'],
            permissions: [
                'disputes.view',
                'disputes.update_status',
                'disputes.resolve',
                'buyer_support.view',
                'dashboard.view',
                'admin_team.view',
                'admin.enrollment.provision',
                'admin.enrollment.revoke',
            ],
        });

        // Authentication & Session restoration
        const rTLAuthMe = await request('/api/auth/me', { headers: { Authorization: `Bearer ${tlUser.token}` } });
        check(
            rTLAuthMe.status === 200 &&
            rTLAuthMe.body?.adminContext?.functionalRole === 'TEAM_LEADER' &&
            rTLAuthMe.body?.adminContext?.modules?.includes('admin_team'),
            'TL: /api/auth/me exposes admin_team in effective modules',
            JSON.stringify(rTLAuthMe.body)
        );

        // Admin Team & Team visibility
        const rTLMembersOwn = await request('/api/admin/team/members?team=TRUST_SAFETY_AND_RESOLUTION', {
            headers: { Authorization: `Bearer ${tlUser.token}` },
        });
        check(rTLMembersOwn.status === 200 && Array.isArray(rTLMembersOwn.body?.members), 'TL: GET /api/admin/team/members for own team succeeds 200');

        const rTLMembersCross = await request('/api/admin/team/members?team=FINANCE_AND_ESCROW', {
            headers: { Authorization: `Bearer ${tlUser.token}` },
        });
        check(rTLMembersCross.status === 403 && rTLMembersCross.body?.code === 'FORBIDDEN_TEAM_BOUNDARY', 'TL: Querying cross-team members rejected 403 FORBIDDEN_TEAM_BOUNDARY');

        const rTLInvitesList = await request('/api/admin/enrollments', { headers: { Authorization: `Bearer ${tlUser.token}` } });
        check(rTLInvitesList.status === 200 && Array.isArray(rTLInvitesList.body?.enrollments), 'TL: GET /api/admin/enrollments succeeds 200', JSON.stringify(rTLInvitesList));

        // Enrollment provisioning capabilities
        const tlCandidateEid = String(Math.floor(100000 + Math.random() * 900000));
        const rTLCreateInvite = await request('/api/admin/enrollments', {
            method: 'POST',
            headers: { Authorization: `Bearer ${tlUser.token}` },
            body: JSON.stringify({
                employeeId: tlCandidateEid,
                targetTeam: 'TRUST_SAFETY_AND_RESOLUTION',
                targetFunctionalRole: 'TEAM_MEMBER',
            }),
        });
        check(rTLCreateInvite.status === 201 && (rTLCreateInvite.body?.enrollment?.employeeId === tlCandidateEid || rTLCreateInvite.body?.enrollment?.employee_id === tlCandidateEid), 'TL: Creates TM enrollment for own team (201)', JSON.stringify(rTLCreateInvite));
        const tlEnrollmentId = rTLCreateInvite.body?.enrollment?.id;

        const rTLRevokeInvite = await request(`/api/admin/enrollments/${tlEnrollmentId}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${tlUser.token}` },
        });
        check(rTLRevokeInvite.status === 200 && rTLRevokeInvite.body?.enrollment?.status === 'REVOKED', 'TL: Revokes own-team enrollment (200 with status REVOKED)', JSON.stringify(rTLRevokeInvite));

        // Unauthorized action rejection: TL cannot provision into another team or create privileged roles
        const rTLCrossInvite = await request('/api/admin/enrollments', {
            method: 'POST',
            headers: { Authorization: `Bearer ${tlUser.token}` },
            body: JSON.stringify({
                employeeId: String(Math.floor(100000 + Math.random() * 900000)),
                targetTeam: 'FINANCE_AND_ESCROW',
                targetFunctionalRole: 'TEAM_MEMBER',
            }),
        });
        check(rTLCrossInvite.status === 403 && rTLCrossInvite.body?.code === 'FORBIDDEN_TEAM_BOUNDARY', 'TL: Provisioning into another team rejected 403 FORBIDDEN_TEAM_BOUNDARY');

        const rTLEscalateTL = await request('/api/admin/enrollments', {
            method: 'POST',
            headers: { Authorization: `Bearer ${tlUser.token}` },
            body: JSON.stringify({
                employeeId: String(Math.floor(100000 + Math.random() * 900000)),
                targetTeam: 'TRUST_SAFETY_AND_RESOLUTION',
                targetFunctionalRole: 'TEAM_LEADER',
            }),
        });
        check(rTLEscalateTL.status === 403 && rTLEscalateTL.body?.code === 'FORBIDDEN_DELEGATION', 'TL: Creating another Team Leader rejected 403 FORBIDDEN_DELEGATION');

        const rTLEscalatePA = await request('/api/admin/enrollments', {
            method: 'POST',
            headers: { Authorization: `Bearer ${tlUser.token}` },
            body: JSON.stringify({
                employeeId: String(Math.floor(100000 + Math.random() * 900000)),
                targetTeam: 'TRUST_SAFETY_AND_RESOLUTION',
                targetFunctionalRole: 'PLATFORM_ADMINISTRATOR',
            }),
        });
        check(rTLEscalatePA.status === 403 && rTLEscalatePA.body?.code === 'FORBIDDEN_DELEGATION', 'TL: Creating Platform Administrator rejected 403 FORBIDDEN_DELEGATION');

        const rTLAssignmentStatus = await request('/api/admin/assignments/00000000-0000-0000-0000-000000000000/status', {
            method: 'PATCH',
            headers: { Authorization: `Bearer ${tlUser.token}` },
            body: JSON.stringify({ status: 'SUSPENDED' }),
        });
        check(rTLAssignmentStatus.status === 403 && rTLAssignmentStatus.body?.code === 'MODULE_ACCESS_DENIED', 'TL: Managing assignment lifecycle rejected 403 MODULE_ACCESS_DENIED');


        // ── 4. Platform Administrator (Platform Governance) ───────────────────
        console.log('\n[Representative Account 4: PLATFORM_ADMINISTRATOR (PLATFORM_GOVERNANCE)]');
        const paUser = await createAdminUser('Platform Admin', `${prefix}-pa@trustnest.com`);
        await createAssignment({
            userId: paUser.id,
            team: 'PLATFORM_GOVERNANCE',
            functionalRole: 'PLATFORM_ADMINISTRATOR',
            modules: ['users', 'dashboard', 'platform_governance', 'admin_team'],
            permissions: [
                'users.view',
                'users.verify',
                'dashboard.view',
                'admin.assignment.manage',
                'admin_team.view',
                'admin.enrollment.provision',
                'admin.enrollment.revoke',
            ],
        });

        // Authentication & Session restoration
        const rPAAuthMe = await request('/api/auth/me', { headers: { Authorization: `Bearer ${paUser.token}` } });
        check(
            rPAAuthMe.status === 200 &&
            rPAAuthMe.body?.adminContext?.functionalRole === 'PLATFORM_ADMINISTRATOR' &&
            rPAAuthMe.body?.adminContext?.modules?.includes('platform_governance') &&
            rPAAuthMe.body?.adminContext?.modules?.includes('admin_team'),
            'PA: /api/auth/me exposes platform_governance and admin_team',
            JSON.stringify(rPAAuthMe.body)
        );

        // Admin Team & Team visibility across all teams
        const rPAMembers = await request('/api/admin/team/members', { headers: { Authorization: `Bearer ${paUser.token}` } });
        check(rPAMembers.status === 200 && Array.isArray(rPAMembers.body?.members), 'PA: Full directory access across all teams');

        const rPAInvites = await request('/api/admin/enrollments', { headers: { Authorization: `Bearer ${paUser.token}` } });
        check(rPAInvites.status === 200 && Array.isArray(rPAInvites.body?.enrollments), 'PA: View enrollments across all teams', JSON.stringify(rPAInvites));

        // Provisioning capabilities across teams
        const paCandidateEid = String(Math.floor(100000 + Math.random() * 900000));
        const rPACreateInvite = await request('/api/admin/enrollments', {
            method: 'POST',
            headers: { Authorization: `Bearer ${paUser.token}` },
            body: JSON.stringify({
                employeeId: paCandidateEid,
                targetTeam: 'FINANCE_AND_ESCROW',
                targetFunctionalRole: 'TEAM_MEMBER',
            }),
        });
        check(rPACreateInvite.status === 201 && (rPACreateInvite.body?.enrollment?.employeeId === paCandidateEid || rPACreateInvite.body?.enrollment?.employee_id === paCandidateEid), 'PA: Creates enrollment for another team (201)', JSON.stringify(rPACreateInvite));

        // Assignment-management capabilities & Complete lifecycle transitions
        // 1. Suspend TM
        const rSuspendTM = await request(`/api/admin/assignments/${tmAssignment.id}/status`, {
            method: 'PATCH',
            headers: { Authorization: `Bearer ${paUser.token}` },
            body: JSON.stringify({ status: 'SUSPENDED' }),
        });
        check(rSuspendTM.status === 200 && rSuspendTM.body?.assignment?.status === 'SUSPENDED', 'PA: Suspends assignment (200 SUSPENDED)');

        // TM immediately denied access
        const rTMSuspendedAccess = await request('/api/admin/overview', { headers: { Authorization: `Bearer ${tmUser.token}` } });
        check(rTMSuspendedAccess.status === 403 && rTMSuspendedAccess.body?.code === 'ASSIGNMENT_SUSPENDED', 'Suspended TM denied access (403 ASSIGNMENT_SUSPENDED)');

        // 2. Reinstate TM
        const rReinstateTM = await request(`/api/admin/assignments/${tmAssignment.id}/status`, {
            method: 'PATCH',
            headers: { Authorization: `Bearer ${paUser.token}` },
            body: JSON.stringify({ status: 'ACTIVE' }),
        });
        check(rReinstateTM.status === 200 && rReinstateTM.body?.assignment?.status === 'ACTIVE', 'PA: Reinstates assignment (200 ACTIVE)');

        const rTMReinstatedAccess = await request('/api/admin/overview', { headers: { Authorization: `Bearer ${tmUser.token}` } });
        check(rTMReinstatedAccess.status === 200, 'Reinstated TM operational access restored (200)');

        // 3. Revoke TM
        const rRevokeTM = await request(`/api/admin/assignments/${tmAssignment.id}/status`, {
            method: 'PATCH',
            headers: { Authorization: `Bearer ${paUser.token}` },
            body: JSON.stringify({ status: 'REVOKED' }),
        });
        check(rRevokeTM.status === 200 && rRevokeTM.body?.assignment?.status === 'REVOKED', 'PA: Revokes assignment (200 REVOKED)');

        const rTMRevokedAccess = await request('/api/admin/overview', { headers: { Authorization: `Bearer ${tmUser.token}` } });
        check(rTMRevokedAccess.status === 403 && rTMRevokedAccess.body?.code === 'ASSIGNMENT_REVOKED', 'Revoked TM denied access (403 ASSIGNMENT_REVOKED)');

        // 4. Terminal REVOKED enforcement
        const rReactivateTerminal = await request(`/api/admin/assignments/${tmAssignment.id}/status`, {
            method: 'PATCH',
            headers: { Authorization: `Bearer ${paUser.token}` },
            body: JSON.stringify({ status: 'ACTIVE' }),
        });
        check(rReactivateTerminal.status === 409 && rReactivateTerminal.body?.code === 'REVOKED_ASSIGNMENT_TERMINAL', 'PA: Terminal REVOKED cannot be reactivated (409 REVOKED_ASSIGNMENT_TERMINAL)');

        // Unauthorized action rejection: Commercial operation restriction
        const rPACommercialEscrow = await request('/api/admin/escrow/release', {
            method: 'POST',
            headers: { Authorization: `Bearer ${paUser.token}` },
            body: JSON.stringify({ orderId: 'any-order' }),
        });
        check(
            rPACommercialEscrow.status === 403 && ['MODULE_ACCESS_DENIED', 'PERMISSION_DENIED'].includes(rPACommercialEscrow.body?.code),
            'PA: Restricted from commercial escrow operations outside Platform Governance (403)'
        );

        const rPACommercialDispute = await request('/api/admin/disputes/00000000-0000-0000-0000-000000000000/resolve', {
            method: 'POST',
            headers: { Authorization: `Bearer ${paUser.token}` },
            body: JSON.stringify({ decision: 'BUYER_WIN' }),
        });
        check(
            rPACommercialDispute.status === 403 && ['MODULE_ACCESS_DENIED', 'PERMISSION_DENIED'].includes(rPACommercialDispute.body?.code),
            'PA: Restricted from commercial dispute operations outside Platform Governance (403)'
        );

    } finally {
        await stopServer();
        await cleanup();
    }

    console.log('\n────────────────────────────────────────────────────────────────────────');
    console.log(` Representative Account Verification Results: ${passed} PASSED, ${failed} FAILED`);
    console.log('────────────────────────────────────────────────────────────────────────');
    if (failed > 0) process.exit(1);
}

main().catch((err) => {
    console.error('[Fatal Error]', err);
    stopServer().then(cleanup).finally(() => process.exit(1));
});
