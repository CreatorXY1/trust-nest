'use strict';

const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const testDatabaseUrl = String(
    process.env.TEST_DATABASE_URL || 'postgresql://trustnest_test:trustnest_test@localhost:15432/trustnest_test'
).trim();
const testPort = Number(process.env.TEST_HTTP_PORT || 4015);
const baseUrl = `http://127.0.0.1:${testPort}`;
const jwtSecret = 'test-jwt-secret-for-backend-auth-verification-12345';
const prefix = `test-auth-${randomUUID().slice(0, 8)}`;

const pool = new Pool({ connectionString: testDatabaseUrl, max: 12 });
let childServer = null;
const createdUserIds = [];
const capturedAuditLogs = [];

function assertSafeDatabase() {
    if (!testDatabaseUrl) throw new Error('TEST_DATABASE_URL is required.');
    const parsed = new URL(testDatabaseUrl);
    const dbName = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
    if (!new Set(['localhost', '127.0.0.1', '::1', 'postgres']).has(parsed.hostname) || !/trustnest[_-]test$/i.test(dbName)) {
        throw new Error(`Database must be local test DB; got ${parsed.hostname}/${dbName}`);
    }
}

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
    return jwt.sign(
        { id: userId, email, role: 'admin' },
        jwtSecret,
        { expiresIn: '1h' }
    );
}

async function createAdminUser(nameSuffix, emailOverride = null) {
    const id = randomUUID();
    const email = emailOverride || `${prefix}-${nameSuffix}-${randomUUID().slice(0, 6)}@trustnest.com`;
    const passwordHash = await bcrypt.hash('AdminTest123!', 4);
    createdUserIds.push(id);
    await pool.query(
        `INSERT INTO users (id, name, email, password_hash, role, admin_role, admin_department)
         VALUES ($1, $2, $3, $4, 'admin', 'ADMIN', 'GOVERNANCE')`,
        [id, `Admin ${nameSuffix}`, email, passwordHash]
    );
    const token = generateAdminToken(id, email);
    return { id, email, token };
}

async function createAssignment({ userId, team, functionalRole, modules, permissions, status = 'ACTIVE' }) {
    const res = await pool.query(
        `INSERT INTO admin_assignments (
            user_id, team, functional_role, modules, permissions, status, assigned_at
         ) VALUES ($1, $2, $3, $4, $5, $6, NOW())
         RETURNING id, team, functional_role, modules, permissions, status`,
        [
            userId,
            team,
            functionalRole,
            modules,
            JSON.stringify(permissions),
            status,
        ]
    );
    return res.rows[0];
}

async function waitForServer() {
    for (let i = 0; i < 60; i++) {
        try {
            const res = await request('/api/health');
            if (res.status === 200) return;
        } catch { /* wait */ }
        await new Promise((r) => setTimeout(r, 500));
    }
    throw new Error(`Server failed to start on ${baseUrl}`);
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

    const onLog = (chunk) => {
        const str = chunk.toString();
        const lines = str.split('\n');
        for (const line of lines) {
            if (line.includes('[SecurityAudit]')) {
                try {
                    const jsonStr = line.slice(line.indexOf('[SecurityAudit]') + 15).trim();
                    capturedAuditLogs.push(JSON.parse(jsonStr));
                } catch { /* ignore parse error */ }
            }
        }
    };

    childServer.stdout.on('data', onLog);
    childServer.stderr.on('data', (d) => {
        onLog(d);
        const str = d.toString();
        if (!str.includes('DeprecationWarning') && !str.includes('NOTE: The AWS SDK')) {
            console.error('[Server Err]', str.trim());
        }
    });

    await waitForServer();
}

async function stopServer() {
    if (childServer) {
        childServer.kill('SIGTERM');
        await new Promise((r) => setTimeout(r, 1000));
    }
}

async function cleanup() {
    if (createdUserIds.length > 0) {
        await pool.query(
            `DELETE FROM admin_assignments WHERE user_id = ANY($1) OR assigned_by = ANY($1) OR suspended_by = ANY($1) OR revoked_by = ANY($1)`,
            [createdUserIds]
        ).catch(() => {});
        await pool.query(
            `DELETE FROM admin_invites WHERE created_by = ANY($1) OR used_by = ANY($1) OR revoked_by = ANY($1) OR email LIKE $2`,
            [createdUserIds, `${prefix}%`]
        ).catch(() => {});
        await pool.query(
            `DELETE FROM admin_codes WHERE created_by = ANY($1) OR used_by = ANY($1) OR intended_email LIKE $2`,
            [createdUserIds, `${prefix}%`]
        ).catch(() => {});
        await pool.query(
            `DELETE FROM users WHERE id = ANY($1)`,
            [createdUserIds]
        ).catch(() => {});
    }
    await pool.end();
}

let passed = 0;
let failed = 0;

function assert(condition, testName, detail = '') {
    if (condition) {
        console.log(`  ✓ PASS: ${testName}`);
        passed++;
    } else {
        console.error(`  ✗ FAIL: ${testName} — ${detail}`);
        failed++;
    }
}

async function runTests() {
    console.log('────────────────────────────────────────────────────────────────────────');
    console.log(' Job 2.7.1: Backend Admin Assignment & Authorization Adversarial Suite');
    console.log('────────────────────────────────────────────────────────────────────────');

    assertSafeDatabase();
    await startServer();

    try {
        // ── 1. Unassigned Admin Hard Denial Tests (INV-Y) ──────────────────────
        console.log('\n[1. Unassigned Admin Access Denial (INV-Y)]');
        const unassigned = await createAdminUser('unassigned');

        const rEscrow = await request('/api/admin/escrow', {
            headers: { Authorization: `Bearer ${unassigned.token}` },
        });
        assert(
            rEscrow.status === 403 && rEscrow.body?.code === 'ASSIGNMENT_REQUIRED',
            'Unassigned admin GET /api/admin/escrow returns 403 ASSIGNMENT_REQUIRED',
            JSON.stringify(rEscrow.body)
        );

        const rOrders = await request('/api/admin/orders', {
            headers: { Authorization: `Bearer ${unassigned.token}` },
        });
        assert(
            rOrders.status === 403 && rOrders.body?.code === 'ASSIGNMENT_REQUIRED',
            'Unassigned admin GET /api/admin/orders returns 403 ASSIGNMENT_REQUIRED',
            JSON.stringify(rOrders.body)
        );

        const rVerif = await request('/api/admin/verifications', {
            headers: { Authorization: `Bearer ${unassigned.token}` },
        });
        assert(
            rVerif.status === 403 && rVerif.body?.code === 'ASSIGNMENT_REQUIRED',
            'Unassigned admin GET /api/admin/verifications returns 403 ASSIGNMENT_REQUIRED',
            JSON.stringify(rVerif.body)
        );

        const rOverview = await request('/api/admin/overview', {
            headers: { Authorization: `Bearer ${unassigned.token}` },
        });
        assert(
            rOverview.status === 403 && rOverview.body?.code === 'ASSIGNMENT_REQUIRED',
            'Unassigned admin GET /api/admin/overview returns 403 ASSIGNMENT_REQUIRED',
            JSON.stringify(rOverview.body)
        );

        const rInvites = await request('/api/admin/team/invites', {
            headers: { Authorization: `Bearer ${unassigned.token}` },
        });
        assert(
            rInvites.status === 403 && rInvites.body?.code === 'ASSIGNMENT_REQUIRED',
            'Unassigned admin GET /api/admin/team/invites returns 403 ASSIGNMENT_REQUIRED',
            JSON.stringify(rInvites.body)
        );

        const rMembers = await request('/api/admin/team/members', {
            headers: { Authorization: `Bearer ${unassigned.token}` },
        });
        assert(
            rMembers.status === 403 && rMembers.body?.code === 'ASSIGNMENT_REQUIRED',
            'Unassigned admin GET /api/admin/team/members returns 403 ASSIGNMENT_REQUIRED',
            JSON.stringify(rMembers.body)
        );

        const rCreateInvite = await request('/api/admin/team/invites', {
            method: 'POST',
            headers: { Authorization: `Bearer ${unassigned.token}` },
            body: JSON.stringify({ email: 'target@trustnest.com' }),
        });
        assert(
            rCreateInvite.status === 403 && rCreateInvite.body?.code === 'ASSIGNMENT_REQUIRED',
            'Unassigned admin POST /api/admin/team/invites returns 403 ASSIGNMENT_REQUIRED',
            JSON.stringify(rCreateInvite.body)
        );

        const rRevokeInvite = await request('/api/admin/team/invites/00000000-0000-0000-0000-000000000000/revoke', {
            method: 'PATCH',
            headers: { Authorization: `Bearer ${unassigned.token}` },
        });
        assert(
            rRevokeInvite.status === 403 && rRevokeInvite.body?.code === 'ASSIGNMENT_REQUIRED',
            'Unassigned admin PATCH /api/admin/team/invites/:id/revoke returns 403 ASSIGNMENT_REQUIRED',
            JSON.stringify(rRevokeInvite.body)
        );

        const rPatchStatus = await request('/api/admin/assignments/00000000-0000-0000-0000-000000000000/status', {
            method: 'PATCH',
            headers: { Authorization: `Bearer ${unassigned.token}` },
            body: JSON.stringify({ status: 'SUSPENDED' }),
        });
        assert(
            rPatchStatus.status === 403 && rPatchStatus.body?.code === 'ASSIGNMENT_REQUIRED',
            'Unassigned admin PATCH /api/admin/assignments/:id/status returns 403 ASSIGNMENT_REQUIRED',
            JSON.stringify(rPatchStatus.body)
        );

        const rAssignmentMe = await request('/api/admin/assignment/me', {
            headers: { Authorization: `Bearer ${unassigned.token}` },
        });
        assert(
            rAssignmentMe.status === 200 && rAssignmentMe.body?.assignmentStatus === 'UNASSIGNED',
            'Unassigned admin GET /api/admin/assignment/me returns 200 with UNASSIGNED status',
            JSON.stringify(rAssignmentMe.body)
        );

        const rAuthMe = await request('/api/auth/me', {
            headers: { Authorization: `Bearer ${unassigned.token}` },
        });
        assert(
            rAuthMe.status === 200 && rAuthMe.body?.adminContext?.assignmentStatus === 'UNASSIGNED',
            'Unassigned admin GET /api/auth/me enriches adminContext with UNASSIGNED',
            JSON.stringify(rAuthMe.body)
        );

        // ── 2. Suspended and Revoked Admin Status Tests ────────────────────────
        console.log('\n[2. Suspended and Revoked Admin Access Denial]');
        const suspendedUser = await createAdminUser('suspended');
        await createAssignment({
            userId: suspendedUser.id,
            team: 'FINANCE_AND_ESCROW',
            functionalRole: 'TEAM_MEMBER',
            modules: ['payments'],
            permissions: ['payments.view'],
            status: 'SUSPENDED',
        });

        const rSusp = await request('/api/admin/overview', {
            headers: { Authorization: `Bearer ${suspendedUser.token}` },
        });
        assert(
            rSusp.status === 403 && rSusp.body?.code === 'ASSIGNMENT_SUSPENDED',
            'Suspended admin returns 403 ASSIGNMENT_SUSPENDED',
            JSON.stringify(rSusp.body)
        );

        const rSuspAuthMe = await request('/api/auth/me', {
            headers: { Authorization: `Bearer ${suspendedUser.token}` },
        });
        assert(
            rSuspAuthMe.status === 200 && rSuspAuthMe.body?.adminContext?.assignmentStatus === 'SUSPENDED',
            'Suspended admin GET /api/auth/me returns 200 with assignmentStatus SUSPENDED',
            JSON.stringify(rSuspAuthMe.body)
        );

        const rSuspAssignMe = await request('/api/admin/assignment/me', {
            headers: { Authorization: `Bearer ${suspendedUser.token}` },
        });
        assert(
            rSuspAssignMe.status === 200 && rSuspAssignMe.body?.assignmentStatus === 'SUSPENDED',
            'Suspended admin GET /api/admin/assignment/me returns 200 with assignmentStatus SUSPENDED',
            JSON.stringify(rSuspAssignMe.body)
        );

        const revokedUser = await createAdminUser('revoked');
        await createAssignment({
            userId: revokedUser.id,
            team: 'FINANCE_AND_ESCROW',
            functionalRole: 'TEAM_MEMBER',
            modules: ['payments'],
            permissions: ['payments.view'],
            status: 'REVOKED',
        });

        const rRev = await request('/api/admin/overview', {
            headers: { Authorization: `Bearer ${revokedUser.token}` },
        });
        assert(
            rRev.status === 403 && rRev.body?.code === 'ASSIGNMENT_REVOKED',
            'Revoked admin returns 403 ASSIGNMENT_REVOKED',
            JSON.stringify(rRev.body)
        );

        const rRevAuthMe = await request('/api/auth/me', {
            headers: { Authorization: `Bearer ${revokedUser.token}` },
        });
        assert(
            rRevAuthMe.status === 200 && rRevAuthMe.body?.adminContext?.assignmentStatus === 'REVOKED',
            'Revoked admin GET /api/auth/me returns 200 with assignmentStatus REVOKED',
            JSON.stringify(rRevAuthMe.body)
        );

        const rRevAssignMe = await request('/api/admin/assignment/me', {
            headers: { Authorization: `Bearer ${revokedUser.token}` },
        });
        assert(
            rRevAssignMe.status === 200 && rRevAssignMe.body?.assignmentStatus === 'REVOKED',
            'Revoked admin GET /api/admin/assignment/me returns 200 with assignmentStatus REVOKED',
            JSON.stringify(rRevAssignMe.body)
        );

        // ── 3. Cross-Team Boundary Hard Denial ────────────────────────────────
        console.log('\n[3. Cross-Team Boundary Enforcement]');
        const tsAdmin = await createAdminUser('ts-admin');
        await createAssignment({
            userId: tsAdmin.id,
            team: 'TRUST_SAFETY_AND_RESOLUTION',
            functionalRole: 'TEAM_MEMBER',
            modules: ['disputes', 'dashboard', 'buyer_support'],
            permissions: ['disputes.view', 'dashboard.view'],
        });

        const rCrossEscrow = await request('/api/admin/escrow', {
            headers: { Authorization: `Bearer ${tsAdmin.token}` },
        });
        assert(
            rCrossEscrow.status === 403 && rCrossEscrow.body?.code === 'MODULE_ACCESS_DENIED',
            'Trust & Safety admin calling /api/admin/escrow denied MODULE_ACCESS_DENIED',
            JSON.stringify(rCrossEscrow.body)
        );

        const finAdmin = await createAdminUser('fin-admin');
        await createAssignment({
            userId: finAdmin.id,
            team: 'FINANCE_AND_ESCROW',
            functionalRole: 'TEAM_MEMBER',
            modules: ['payments', 'dashboard'],
            permissions: ['payments.view', 'dashboard.view'],
        });

        const rCrossDisputes = await request('/api/admin/disputes', {
            headers: { Authorization: `Bearer ${finAdmin.token}` },
        });
        assert(
            rCrossDisputes.status === 403 && rCrossDisputes.body?.code === 'MODULE_ACCESS_DENIED',
            'Finance admin calling /api/admin/disputes denied MODULE_ACCESS_DENIED',
            JSON.stringify(rCrossDisputes.body)
        );

        // ── 4. Financial & Dispute Role Permissions (TM vs TL) ────────────────
        console.log('\n[4. Financial & Dispute Role Permissions (TM vs TL)]');
        const finTM = await createAdminUser('fin-tm');
        await createAssignment({
            userId: finTM.id,
            team: 'FINANCE_AND_ESCROW',
            functionalRole: 'TEAM_MEMBER',
            modules: ['payments', 'dashboard'],
            permissions: ['payments.view', 'dashboard.view', 'escrow.freeze'],
        });

        const finTL = await createAdminUser('fin-tl');
        await createAssignment({
            userId: finTL.id,
            team: 'FINANCE_AND_ESCROW',
            functionalRole: 'TEAM_LEADER',
            modules: ['payments', 'dashboard', 'admin_team'],
            permissions: [
                'payments.view',
                'dashboard.view',
                'escrow.freeze',
                'escrow.release',
                'escrow.refund',
                'escrow.partial_refund',
                'escrow.adjustment',
                'admin_team.view',
                'admin.invite.generate',
                'admin.invite.revoke',
            ],
        });

        const rTMRelease = await request('/api/admin/escrow/release', {
            method: 'POST',
            headers: { Authorization: `Bearer ${finTM.token}` },
            body: JSON.stringify({ orderId: 'any-order' }),
        });
        assert(
            rTMRelease.status === 403 && rTMRelease.body?.code === 'PERMISSION_DENIED',
            'Finance TM calling escrow release denied 403 PERMISSION_DENIED',
            JSON.stringify(rTMRelease.body)
        );

        const rTMRefund = await request('/api/admin/escrow/refund', {
            method: 'POST',
            headers: { Authorization: `Bearer ${finTM.token}` },
            body: JSON.stringify({ orderId: 'any-order' }),
        });
        assert(
            rTMRefund.status === 403 && rTMRefund.body?.code === 'PERMISSION_DENIED',
            'Finance TM calling escrow refund denied 403 PERMISSION_DENIED',
            JSON.stringify(rTMRefund.body)
        );

        const rTLRelease = await request('/api/admin/escrow/release', {
            method: 'POST',
            headers: { Authorization: `Bearer ${finTL.token}` },
            body: JSON.stringify({ orderId: 'non-existent-order' }),
        });
        assert(
            rTLRelease.status !== 403,
            'Finance TL passes authorization guard on escrow release (got non-403 domain status)',
            `Status: ${rTLRelease.status}, body: ${JSON.stringify(rTLRelease.body)}`
        );

        const tsTM = await createAdminUser('ts-tm');
        await createAssignment({
            userId: tsTM.id,
            team: 'TRUST_SAFETY_AND_RESOLUTION',
            functionalRole: 'TEAM_MEMBER',
            modules: ['disputes', 'dashboard'],
            permissions: ['disputes.view', 'disputes.update_status', 'dashboard.view'],
        });

        const tsTL = await createAdminUser('ts-tl');
        await createAssignment({
            userId: tsTL.id,
            team: 'TRUST_SAFETY_AND_RESOLUTION',
            functionalRole: 'TEAM_LEADER',
            modules: ['disputes', 'dashboard', 'admin_team'],
            permissions: [
                'disputes.view',
                'disputes.update_status',
                'disputes.resolve',
                'disputes.resolve_appeal',
                'admin_team.view',
                'admin.invite.generate',
                'admin.invite.revoke',
            ],
        });

        const rTMResolve = await request('/api/admin/disputes/00000000-0000-0000-0000-000000000000/resolve', {
            method: 'POST',
            headers: { Authorization: `Bearer ${tsTM.token}` },
            body: JSON.stringify({ decision: 'BUYER_WIN' }),
        });
        assert(
            rTMResolve.status === 403 && rTMResolve.body?.code === 'PERMISSION_DENIED',
            'Trust & Safety TM calling dispute resolve denied 403 PERMISSION_DENIED',
            JSON.stringify(rTMResolve.body)
        );

        const rTLResolve = await request('/api/admin/disputes/00000000-0000-0000-0000-000000000000/resolve', {
            method: 'POST',
            headers: { Authorization: `Bearer ${tsTL.token}` },
            body: JSON.stringify({ decision: 'BUYER_WIN' }),
        });
        assert(
            rTLResolve.status !== 403,
            'Trust & Safety TL passes authorization guard on dispute resolve (got non-403 domain response)',
            `Status: ${rTLResolve.status}, body: ${JSON.stringify(rTLResolve.body)}`
        );

        // ── 5. Team Member Hard Rejection from Admin Team Governance ──────────
        console.log('\n[5. Team Member Hard Rejection from Admin Team Governance]');

        const rTMMembers = await request('/api/admin/team/members', {
            headers: { Authorization: `Bearer ${tsTM.token}` },
        });
        assert(
            rTMMembers.status === 403 && rTMMembers.body?.code === 'MODULE_ACCESS_DENIED',
            'TM cannot access GET /api/admin/team/members (403 MODULE_ACCESS_DENIED)',
            JSON.stringify(rTMMembers.body)
        );

        const rTMInvitesList = await request('/api/admin/team/invites', {
            headers: { Authorization: `Bearer ${tsTM.token}` },
        });
        assert(
            rTMInvitesList.status === 403 && rTMInvitesList.body?.code === 'MODULE_ACCESS_DENIED',
            'TM cannot access GET /api/admin/team/invites (403 MODULE_ACCESS_DENIED)',
            JSON.stringify(rTMInvitesList.body)
        );

        const rTMGenerateCode = await request('/api/admin/team/generate-code', {
            method: 'POST',
            headers: { Authorization: `Bearer ${tsTM.token}` },
            body: JSON.stringify({ email: 'new@trustnest.com' }),
        });
        assert(
            rTMGenerateCode.status === 403 && ['MODULE_ACCESS_DENIED', 'PERMISSION_DENIED'].includes(rTMGenerateCode.body?.code),
            'TM cannot generate invite code (403 MODULE_ACCESS_DENIED or PERMISSION_DENIED)',
            JSON.stringify(rTMGenerateCode.body)
        );

        const rTMCreateInvite = await request('/api/admin/team/invites', {
            method: 'POST',
            headers: { Authorization: `Bearer ${tsTM.token}` },
            body: JSON.stringify({ email: 'new-invite@trustnest.com' }),
        });
        assert(
            rTMCreateInvite.status === 403 && ['MODULE_ACCESS_DENIED', 'PERMISSION_DENIED'].includes(rTMCreateInvite.body?.code),
            'TM cannot create invite (403 MODULE_ACCESS_DENIED or PERMISSION_DENIED)',
            JSON.stringify(rTMCreateInvite.body)
        );

        const rTMRevokeInvite = await request('/api/admin/team/invites/00000000-0000-0000-0000-000000000000/revoke', {
            method: 'PATCH',
            headers: { Authorization: `Bearer ${tsTM.token}` },
        });
        assert(
            rTMRevokeInvite.status === 403 && ['MODULE_ACCESS_DENIED', 'PERMISSION_DENIED'].includes(rTMRevokeInvite.body?.code),
            'TM cannot revoke invite (403 MODULE_ACCESS_DENIED or PERMISSION_DENIED)',
            JSON.stringify(rTMRevokeInvite.body)
        );

        const rTMUpdateStatus = await request('/api/admin/assignments/00000000-0000-0000-0000-000000000000/status', {
            method: 'PATCH',
            headers: { Authorization: `Bearer ${tsTM.token}` },
            body: JSON.stringify({ status: 'SUSPENDED' }),
        });
        assert(
            rTMUpdateStatus.status === 403 && ['MODULE_ACCESS_DENIED', 'PERMISSION_DENIED'].includes(rTMUpdateStatus.body?.code),
            'TM cannot update assignment status (403 MODULE_ACCESS_DENIED or PERMISSION_DENIED)',
            JSON.stringify(rTMUpdateStatus.body)
        );

        // ── 6. Team Leader Boundaries and Operations ──────────────────────────
        console.log('\n[6. Team Leader Boundaries and Operations (INV-O, INV-V, INV-P)]');

        // Missing email is rejected (INV-P)
        const rTLMissingEmail = await request('/api/admin/team/generate-code', {
            method: 'POST',
            headers: { Authorization: `Bearer ${tsTL.token}` },
            body: JSON.stringify({}),
        });
        assert(
            rTLMissingEmail.status === 400 && rTLMissingEmail.body?.code === 'MISSING_INTENDED_EMAIL',
            'Generating code without email rejected 400 MISSING_INTENDED_EMAIL',
            JSON.stringify(rTLMissingEmail.body)
        );

        // TL cross-team invite denial (INV-O) via generate-code
        const rTLCrossTeamCode = await request('/api/admin/team/generate-code', {
            method: 'POST',
            headers: { Authorization: `Bearer ${tsTL.token}` },
            body: JSON.stringify({
                email: 'cross@trustnest.com',
                targetTeam: 'FINANCE_AND_ESCROW',
            }),
        });
        assert(
            rTLCrossTeamCode.status === 403 && rTLCrossTeamCode.body?.code === 'FORBIDDEN_TEAM_BOUNDARY',
            'TL inviting into another team via generate-code rejected 403 FORBIDDEN_TEAM_BOUNDARY',
            JSON.stringify(rTLCrossTeamCode.body)
        );

        // TL cross-team invite denial via POST /api/admin/team/invites
        const rTLCrossTeamInvite = await request('/api/admin/team/invites', {
            method: 'POST',
            headers: { Authorization: `Bearer ${tsTL.token}` },
            body: JSON.stringify({
                email: 'cross-invite@trustnest.com',
                targetTeam: 'FINANCE_AND_ESCROW',
            }),
        });
        assert(
            rTLCrossTeamInvite.status === 403 && rTLCrossTeamInvite.body?.code === 'FORBIDDEN_TEAM_BOUNDARY',
            'TL inviting into another team via POST /api/admin/team/invites rejected 403 FORBIDDEN_TEAM_BOUNDARY',
            JSON.stringify(rTLCrossTeamInvite.body)
        );

        // TL to TL invite denial
        const rTLToTL = await request('/api/admin/team/generate-code', {
            method: 'POST',
            headers: { Authorization: `Bearer ${tsTL.token}` },
            body: JSON.stringify({
                email: 'tl-candidate@trustnest.com',
                targetTeam: 'TRUST_SAFETY_AND_RESOLUTION',
                targetFunctionalRole: 'TEAM_LEADER',
            }),
        });
        assert(
            rTLToTL.status === 403 && rTLToTL.body?.code === 'FORBIDDEN_DELEGATION',
            'TL generating TL invite rejected 403 FORBIDDEN_DELEGATION',
            JSON.stringify(rTLToTL.body)
        );

        // TL to PA invite denial
        const rTLToPA = await request('/api/admin/team/generate-code', {
            method: 'POST',
            headers: { Authorization: `Bearer ${tsTL.token}` },
            body: JSON.stringify({
                email: 'pa-candidate@trustnest.com',
                targetTeam: 'TRUST_SAFETY_AND_RESOLUTION',
                targetFunctionalRole: 'PLATFORM_ADMINISTRATOR',
            }),
        });
        assert(
            rTLToPA.status === 403 && rTLToPA.body?.code === 'FORBIDDEN_DELEGATION',
            'TL generating PA invite rejected 403 FORBIDDEN_DELEGATION',
            JSON.stringify(rTLToPA.body)
        );

        // Valid TL generating TM invite for own team via generate-code
        const rTLValidCode = await request('/api/admin/team/generate-code', {
            method: 'POST',
            headers: { Authorization: `Bearer ${tsTL.token}` },
            body: JSON.stringify({
                email: 'valid-tm@trustnest.com',
            }),
        });
        assert(
            rTLValidCode.status === 201 && rTLValidCode.body?.accessCode,
            'TL successfully generates TM code for own team',
            JSON.stringify(rTLValidCode.body)
        );
        const generatedCode = rTLValidCode.body?.accessCode;

        // Valid TL generating TM invite for own team via POST /api/admin/team/invites
        const validTMEmail = `${prefix}-ts-invite-member@trustnest.com`;
        const rTLValidInvite = await request('/api/admin/team/invites', {
            method: 'POST',
            headers: { Authorization: `Bearer ${tsTL.token}` },
            body: JSON.stringify({
                email: validTMEmail,
                targetTeam: 'TRUST_SAFETY_AND_RESOLUTION',
                targetFunctionalRole: 'TEAM_MEMBER',
            }),
        });
        assert(
            rTLValidInvite.status === 201 && rTLValidInvite.body?.invite?.email === validTMEmail,
            'TL successfully creates own-team invite via POST /api/admin/team/invites',
            JSON.stringify(rTLValidInvite.body)
        );
        const tlCreatedInviteId = rTLValidInvite.body?.invite?.id;
        const tlCreatedInviteCode = rTLValidInvite.body?.inviteCode || rTLValidInvite.body?.accessCode;

        // TL viewing own team members
        const rTLMembersOwn = await request('/api/admin/team/members?team=TRUST_SAFETY_AND_RESOLUTION', {
            headers: { Authorization: `Bearer ${tsTL.token}` },
        });
        assert(
            rTLMembersOwn.status === 200 && Array.isArray(rTLMembersOwn.body?.members),
            'TL successfully views own-team members via GET /api/admin/team/members',
            JSON.stringify(rTLMembersOwn.body)
        );

        // TL querying other team members rejected
        const rTLMembersOther = await request('/api/admin/team/members?team=FINANCE_AND_ESCROW', {
            headers: { Authorization: `Bearer ${tsTL.token}` },
        });
        assert(
            rTLMembersOther.status === 403 && rTLMembersOther.body?.code === 'FORBIDDEN_TEAM_BOUNDARY',
            'TL querying other team members rejected 403 FORBIDDEN_TEAM_BOUNDARY',
            JSON.stringify(rTLMembersOther.body)
        );

        // TL viewing own team invites
        const rTLInvites = await request('/api/admin/team/invites', {
            headers: { Authorization: `Bearer ${tsTL.token}` },
        });
        assert(
            rTLInvites.status === 200 && Array.isArray(rTLInvites.body?.invites),
            'TL successfully views own-team invites via GET /api/admin/team/invites',
            JSON.stringify(rTLInvites.body)
        );

        // TL cannot manage assignment status
        const rTLAssignmentStatus = await request('/api/admin/assignments/00000000-0000-0000-0000-000000000000/status', {
            method: 'PATCH',
            headers: { Authorization: `Bearer ${tsTL.token}` },
            body: JSON.stringify({ status: 'SUSPENDED' }),
        });
        assert(
            rTLAssignmentStatus.status === 403 && rTLAssignmentStatus.body?.code === 'MODULE_ACCESS_DENIED',
            'TL calling PATCH /api/admin/assignments/:id/status rejected 403 MODULE_ACCESS_DENIED',
            JSON.stringify(rTLAssignmentStatus.body)
        );

        // TL cannot bypass module boundaries through direct API calls (TS TL calling /api/admin/escrow)
        const rTLDirectEscrow = await request('/api/admin/escrow', {
            headers: { Authorization: `Bearer ${tsTL.token}` },
        });
        assert(
            rTLDirectEscrow.status === 403 && rTLDirectEscrow.body?.code === 'MODULE_ACCESS_DENIED',
            'TL cannot bypass module boundaries through direct API calls (403 MODULE_ACCESS_DENIED)',
            JSON.stringify(rTLDirectEscrow.body)
        );

        // ── 7. Email-Binding and Invitation Security (INV-P, INV-Q) ───────────
        console.log('\n[7. Email-Binding and Invitation Security (INV-P, INV-Q)]');

        const wrongUser = await createAdminUser('wrong-user', `${prefix}-imposter@trustnest.com`);
        const rRedeemMismatch = await request('/api/admin/assignment/accept', {
            method: 'POST',
            headers: { Authorization: `Bearer ${wrongUser.token}` },
            body: JSON.stringify({ code: generatedCode }),
        });
        assert(
            rRedeemMismatch.status === 403 && rRedeemMismatch.body?.code === 'EMAIL_MISMATCH',
            'Redeeming code with different email rejected 403 EMAIL_MISMATCH',
            JSON.stringify(rRedeemMismatch.body)
        );

        const correctUser = await createAdminUser('correct-user', 'valid-tm@trustnest.com');
        const rRedeemSuccess = await request('/api/admin/assignment/accept', {
            method: 'POST',
            headers: { Authorization: `Bearer ${correctUser.token}` },
            body: JSON.stringify({ code: generatedCode }),
        });
        assert(
            rRedeemSuccess.status === 200 && rRedeemSuccess.body?.assignmentStatus === 'ACTIVE',
            'Redeeming code with matching email succeeds 200 ACTIVE',
            JSON.stringify(rRedeemSuccess.body)
        );

        // Listing endpoints MUST NEVER expose invitation secret codes
        const rListInvitesAudit = await request('/api/admin/team/invites', {
            headers: { Authorization: `Bearer ${tsTL.token}` },
        });
        let codesLeaked = false;
        for (const inv of (rListInvitesAudit.body?.invites || [])) {
            if (inv.accessCode || inv.inviteCode || inv.code || inv.accessCodeHash || inv.inviteCodeHash) {
                codesLeaked = true;
                break;
            }
        }
        assert(
            rListInvitesAudit.status === 200 && !codesLeaked,
            'GET /api/admin/team/invites strictly hides secret invite codes and hashes',
            `Leaked: ${codesLeaked}`
        );

        // TL revoking own team's invite
        const rTLRevokeOwn = await request(`/api/admin/team/invites/${tlCreatedInviteId}/revoke`, {
            method: 'PATCH',
            headers: { Authorization: `Bearer ${tsTL.token}` },
        });
        assert(
            rTLRevokeOwn.status === 200 && rTLRevokeOwn.body?.invite?.revokedAt,
            'TL successfully revokes own team invite (200 with revokedAt)',
            JSON.stringify(rTLRevokeOwn.body)
        );

        // Redeeming a revoked invite is rejected
        const inviteTargetUser = await createAdminUser('invite-target', validTMEmail);
        const rRedeemRevoked = await request('/api/admin/assignment/accept', {
            method: 'POST',
            headers: { Authorization: `Bearer ${inviteTargetUser.token}` },
            body: JSON.stringify({ code: tlCreatedInviteCode }),
        });
        assert(
            (rRedeemRevoked.status === 404 || rRedeemRevoked.status === 403) &&
            (rRedeemRevoked.body?.code === 'CODE_NOT_FOUND' || rRedeemRevoked.body?.code === 'INVALID_CODE'),
            'Server-side revocation enforced: redeeming revoked invite rejected',
            JSON.stringify(rRedeemRevoked.body)
        );

        // TL attempting to revoke an invite belonging to another team
        const finInviteEmail = `${prefix}-fin-invite@trustnest.com`;
        const rFinInviteCreate = await request('/api/admin/team/invites', {
            method: 'POST',
            headers: { Authorization: `Bearer ${finTL.token}` },
            body: JSON.stringify({
                email: finInviteEmail,
                targetTeam: 'FINANCE_AND_ESCROW',
                targetFunctionalRole: 'TEAM_MEMBER',
            }),
        });
        const finInviteId = rFinInviteCreate.body?.invite?.id;

        const rTLCrossRevoke = await request(`/api/admin/team/invites/${finInviteId}/revoke`, {
            method: 'PATCH',
            headers: { Authorization: `Bearer ${tsTL.token}` },
        });
        assert(
            rTLCrossRevoke.status === 403 && rTLCrossRevoke.body?.code === 'FORBIDDEN_TEAM_BOUNDARY',
            'TL revoking another team invite rejected 403 FORBIDDEN_TEAM_BOUNDARY',
            JSON.stringify(rTLCrossRevoke.body)
        );

        // ── 8. Canonical Intersection Tamper Resistance (INV-N, INV-W) ────────
        console.log('\n[8. Canonical Intersection Tampering Resistance (INV-N, INV-W)]');
        const tamperedUser = await createAdminUser('tampered');
        await createAssignment({
            userId: tamperedUser.id,
            team: 'FINANCE_AND_ESCROW',
            functionalRole: 'TEAM_MEMBER',
            modules: ['payments', 'disputes', 'users', 'sellers'],
            permissions: ['payments.view', 'disputes.resolve', 'users.verify', 'sellers.update_approval'],
        });

        const rTamperedDispute = await request('/api/admin/disputes', {
            headers: { Authorization: `Bearer ${tamperedUser.token}` },
        });
        assert(
            rTamperedDispute.status === 403 && rTamperedDispute.body?.code === 'MODULE_ACCESS_DENIED',
            'Tampered DB row: disputes module stripped by canonical intersection (403 MODULE_ACCESS_DENIED)',
            JSON.stringify(rTamperedDispute.body)
        );

        const rTamperedUsers = await request('/api/admin/users', {
            headers: { Authorization: `Bearer ${tamperedUser.token}` },
        });
        assert(
            rTamperedUsers.status === 403 && rTamperedUsers.body?.code === 'MODULE_ACCESS_DENIED',
            'Tampered DB row: users module stripped by canonical intersection (403 MODULE_ACCESS_DENIED)',
            JSON.stringify(rTamperedUsers.body)
        );

        // ── 9. Platform Administrator Boundaries & Workforce Governance (INV-T)
        console.log('\n[9. Platform Administrator Boundaries & Workforce Governance (INV-T)]');
        const paUser = await createAdminUser('pa-user');
        await createAssignment({
            userId: paUser.id,
            team: 'PLATFORM_GOVERNANCE',
            functionalRole: 'PLATFORM_ADMINISTRATOR',
            modules: ['users', 'dashboard', 'platform_governance', 'admin_team'],
            permissions: ['users.view', 'users.verify', 'dashboard.view', 'admin.assignment.manage', 'admin_team.view', 'admin.invite.generate', 'admin.invite.revoke'],
        });

        // TL attempting to call POST /api/admin/assignments
        const rTLDesignate = await request('/api/admin/assignments', {
            method: 'POST',
            headers: { Authorization: `Bearer ${finTL.token}` },
            body: JSON.stringify({
                targetUserId: wrongUser.id,
                targetTeam: 'FINANCE_AND_ESCROW',
                targetFunctionalRole: 'TEAM_MEMBER',
            }),
        });
        assert(
            rTLDesignate.status === 403,
            'TL calling POST /api/admin/assignments rejected 403',
            `Status: ${rTLDesignate.status}`
        );

        // PA calling with invalid team for PA role
        const rPAInvalidTeam = await request('/api/admin/assignments', {
            method: 'POST',
            headers: { Authorization: `Bearer ${paUser.token}` },
            body: JSON.stringify({
                targetUserId: wrongUser.id,
                targetTeam: 'FINANCE_AND_ESCROW',
                targetFunctionalRole: 'PLATFORM_ADMINISTRATOR',
            }),
        });
        assert(
            rPAInvalidTeam.status === 400 && rPAInvalidTeam.body?.code === 'INVALID_PA_TEAM',
            'PA designation under non-governance team rejected 400 INVALID_PA_TEAM',
            JSON.stringify(rPAInvalidTeam.body)
        );

        // PA valid designation
        const rPAValid = await request('/api/admin/assignments', {
            method: 'POST',
            headers: { Authorization: `Bearer ${paUser.token}` },
            body: JSON.stringify({
                targetUserId: wrongUser.id,
                targetTeam: 'PLATFORM_GOVERNANCE',
                targetFunctionalRole: 'PLATFORM_ADMINISTRATOR',
            }),
        });
        assert(
            rPAValid.status === 201 && rPAValid.body?.assignment?.functional_role === 'PLATFORM_ADMINISTRATOR',
            'PA successfully designates another PA under PLATFORM_GOVERNANCE',
            JSON.stringify(rPAValid.body)
        );

        // PA workforce governance operations
        const rPAMembersAll = await request('/api/admin/team/members', {
            headers: { Authorization: `Bearer ${paUser.token}` },
        });
        assert(
            rPAMembersAll.status === 200 && Array.isArray(rPAMembersAll.body?.members),
            'PA views full workforce directory across teams',
            `Count: ${rPAMembersAll.body?.members?.length}`
        );

        // Verify that tampered user in directory has canonically recomputed modules
        const tamperedMemberInDir = (rPAMembersAll.body?.members || []).find((m) => m.id === tamperedUser.id);
        const tamperedHasDisputes = tamperedMemberInDir?.modules?.includes('disputes') || false;
        assert(
            tamperedMemberInDir && !tamperedHasDisputes,
            'Directory query recomputes canonical effective authority; forged modules excluded',
            JSON.stringify(tamperedMemberInDir?.modules)
        );

        const rPAInvitesAll = await request('/api/admin/team/invites', {
            headers: { Authorization: `Bearer ${paUser.token}` },
        });
        assert(
            rPAInvitesAll.status === 200 && Array.isArray(rPAInvitesAll.body?.invites),
            'PA views invites across all teams',
            `Count: ${rPAInvitesAll.body?.invites?.length}`
        );

        // PA restricted from commercial operational capabilities
        const rPACommercialEscrow = await request('/api/admin/escrow/release', {
            method: 'POST',
            headers: { Authorization: `Bearer ${paUser.token}` },
            body: JSON.stringify({ orderId: 'any-order' }),
        });
        assert(
            rPACommercialEscrow.status === 403 && ['MODULE_ACCESS_DENIED', 'PERMISSION_DENIED'].includes(rPACommercialEscrow.body?.code),
            'PA restricted from escrow operations outside Platform Governance (403)',
            JSON.stringify(rPACommercialEscrow.body)
        );

        const rPACommercialDispute = await request('/api/admin/disputes/00000000-0000-0000-0000-000000000000/resolve', {
            method: 'POST',
            headers: { Authorization: `Bearer ${paUser.token}` },
            body: JSON.stringify({ decision: 'BUYER_WIN' }),
        });
        assert(
            rPACommercialDispute.status === 403 && ['MODULE_ACCESS_DENIED', 'PERMISSION_DENIED'].includes(rPACommercialDispute.body?.code),
            'PA restricted from dispute operations outside Platform Governance (403)',
            JSON.stringify(rPACommercialDispute.body)
        );

        const rPACommercialProduct = await request('/api/admin/product-category/products/00000000-0000-0000-0000-000000000000/review', {
            method: 'PATCH',
            headers: { Authorization: `Bearer ${paUser.token}` },
            body: JSON.stringify({ status: 'APPROVED' }),
        });
        assert(
            rPACommercialProduct.status === 403 && ['MODULE_ACCESS_DENIED', 'PERMISSION_DENIED'].includes(rPACommercialProduct.body?.code),
            'PA restricted from product moderation outside Platform Governance (403)',
            JSON.stringify(rPACommercialProduct.body)
        );

        // ── 10. Assignment Lifecycle State Transitions ────────────────────────
        console.log('\n[10. Assignment Lifecycle State Transitions (ACTIVE -> SUSPENDED -> ACTIVE, ACTIVE -> REVOKED)]');
        const lifecycleUser = await createAdminUser('lifecycle', `${prefix}-lifecycle@trustnest.com`);
        const initialAssignment = await createAssignment({
            userId: lifecycleUser.id,
            team: 'FULFILLMENT_AND_LOGISTICS',
            functionalRole: 'TEAM_MEMBER',
            modules: ['orders', 'dashboard'],
            permissions: ['orders.view', 'dashboard.view'],
            status: 'ACTIVE',
        });

        // 1. Initial ACTIVE state works
        const rLifecycleInitial = await request('/api/admin/orders', {
            headers: { Authorization: `Bearer ${lifecycleUser.token}` },
        });
        assert(
            rLifecycleInitial.status === 200,
            'Initial ACTIVE assignment allows permitted operational access (/api/admin/orders)',
            `Status: ${rLifecycleInitial.status}`
        );

        // 2. PA suspends assignment
        const rSuspendAction = await request(`/api/admin/assignments/${initialAssignment.id}/status`, {
            method: 'PATCH',
            headers: { Authorization: `Bearer ${paUser.token}` },
            body: JSON.stringify({ status: 'SUSPENDED' }),
        });
        assert(
            rSuspendAction.status === 200 && rSuspendAction.body?.assignment?.status === 'SUSPENDED',
            'PA suspends assignment via PATCH /api/admin/assignments/:id/status (200 SUSPENDED)',
            JSON.stringify(rSuspendAction.body)
        );

        // Operational access denied immediately
        const rLifecycleSuspended = await request('/api/admin/orders', {
            headers: { Authorization: `Bearer ${lifecycleUser.token}` },
        });
        assert(
            rLifecycleSuspended.status === 403 && rLifecycleSuspended.body?.code === 'ASSIGNMENT_SUSPENDED',
            'Suspended user operational access immediately denied 403 ASSIGNMENT_SUSPENDED',
            JSON.stringify(rLifecycleSuspended.body)
        );

        // 3. PA reinstates assignment to ACTIVE
        const rReinstateAction = await request(`/api/admin/assignments/${initialAssignment.id}/status`, {
            method: 'PATCH',
            headers: { Authorization: `Bearer ${paUser.token}` },
            body: JSON.stringify({ status: 'ACTIVE' }),
        });
        assert(
            rReinstateAction.status === 200 && rReinstateAction.body?.assignment?.status === 'ACTIVE',
            'PA reinstates assignment via PATCH /api/admin/assignments/:id/status (200 ACTIVE)',
            JSON.stringify(rReinstateAction.body)
        );

        // Operational access restored
        const rLifecycleReinstated = await request('/api/admin/orders', {
            headers: { Authorization: `Bearer ${lifecycleUser.token}` },
        });
        assert(
            rLifecycleReinstated.status === 200,
            'Reinstated assignment immediately restores permitted operational access',
            `Status: ${rLifecycleReinstated.status}`
        );

        // 4. PA revokes assignment
        const rRevokeAction = await request(`/api/admin/assignments/${initialAssignment.id}/status`, {
            method: 'PATCH',
            headers: { Authorization: `Bearer ${paUser.token}` },
            body: JSON.stringify({ status: 'REVOKED' }),
        });
        assert(
            rRevokeAction.status === 200 && rRevokeAction.body?.assignment?.status === 'REVOKED',
            'PA revokes assignment via PATCH /api/admin/assignments/:id/status (200 REVOKED)',
            JSON.stringify(rRevokeAction.body)
        );

        // Operational access denied
        const rLifecycleRevoked = await request('/api/admin/orders', {
            headers: { Authorization: `Bearer ${lifecycleUser.token}` },
        });
        assert(
            rLifecycleRevoked.status === 403 && rLifecycleRevoked.body?.code === 'ASSIGNMENT_REVOKED',
            'Revoked user operational access immediately denied 403 ASSIGNMENT_REVOKED',
            JSON.stringify(rLifecycleRevoked.body)
        );

        // 5. Terminal check: attempting to reactivate a REVOKED assignment is rejected
        const rReactivateRevoked = await request(`/api/admin/assignments/${initialAssignment.id}/status`, {
            method: 'PATCH',
            headers: { Authorization: `Bearer ${paUser.token}` },
            body: JSON.stringify({ status: 'ACTIVE' }),
        });
        assert(
            rReactivateRevoked.status === 409 && rReactivateRevoked.body?.code === 'REVOKED_ASSIGNMENT_TERMINAL',
            'REVOKED is terminal: reactivating revoked assignment rejected 409 REVOKED_ASSIGNMENT_TERMINAL',
            JSON.stringify(rReactivateRevoked.body)
        );

        // 6. Replacement flow: governed new invitation/assignment for replacement
        const replacementInvite = await request('/api/admin/team/generate-code', {
            method: 'POST',
            headers: { Authorization: `Bearer ${paUser.token}` },
            body: JSON.stringify({
                email: lifecycleUser.email,
                targetTeam: 'FULFILLMENT_AND_LOGISTICS',
                targetFunctionalRole: 'TEAM_MEMBER',
            }),
        });
        assert(
            replacementInvite.status === 201 && replacementInvite.body?.accessCode,
            'Governed replacement flow: PA issues new invite for user with revoked assignment',
            JSON.stringify(replacementInvite.body)
        );
        const replacementCode = replacementInvite.body?.accessCode;

        const rRedeemReplacement = await request('/api/admin/assignment/accept', {
            method: 'POST',
            headers: { Authorization: `Bearer ${lifecycleUser.token}` },
            body: JSON.stringify({ code: replacementCode }),
        });
        assert(
            rRedeemReplacement.status === 200 && rRedeemReplacement.body?.assignmentStatus === 'ACTIVE',
            'User with revoked assignment successfully redeems replacement invite (200 ACTIVE)',
            JSON.stringify(rRedeemReplacement.body)
        );

        // ── 11. Concurrency and Conflict Protection ───────────────────────────
        console.log('\n[11. Concurrency & Team Leader Conflict Handling]');
        // 5 concurrent requests attempting to designate a Team Leader for MERCHANT_AND_CATALOG
        const candidateUsers = await Promise.all([
            createAdminUser('tl-cand-1'),
            createAdminUser('tl-cand-2'),
            createAdminUser('tl-cand-3'),
            createAdminUser('tl-cand-4'),
            createAdminUser('tl-cand-5'),
        ]);

        const designationResults = await Promise.all(
            candidateUsers.map((candidate) =>
                request('/api/admin/assignments', {
                    method: 'POST',
                    headers: { Authorization: `Bearer ${paUser.token}` },
                    body: JSON.stringify({
                        targetUserId: candidate.id,
                        targetTeam: 'MERCHANT_AND_CATALOG',
                        targetFunctionalRole: 'TEAM_LEADER',
                    }),
                })
            )
        );

        const successes = designationResults.filter((r) => r.status === 201);
        const conflicts = designationResults.filter((r) => r.status === 409);
        assert(
            successes.length === 1 && conflicts.length === 4,
            'Concurrent Team Leader creation: exactly 1 succeeds (201), remaining 4 conflict (409)',
            `Successes: ${successes.length}, Conflicts: ${conflicts.length}`
        );

        // Confirm database state has strictly 1 active Team Leader
        const dbTLCount = await pool.query(
            `SELECT COUNT(*)::int AS count
               FROM admin_assignments
              WHERE team = 'MERCHANT_AND_CATALOG'
                AND functional_role = 'TEAM_LEADER'
                AND status = 'ACTIVE'`
        );
        assert(
            dbTLCount.rows[0].count === 1,
            'PostgreSQL unique constraint verified: exactly 1 active Team Leader exists in DB',
            `DB Count: ${dbTLCount.rows[0].count}`
        );

        // ── 12. Live PostgreSQL Audit Persistence ─────────────────────────────
        console.log('\n[12. Live PostgreSQL Audit Persistence]');

        // Verify invite audit attribution in PostgreSQL
        const dbInvite = await pool.query(
            `SELECT id, email, created_by, created_at, revoked_by, revoked_at
               FROM admin_invites
              WHERE id = $1`,
            [tlCreatedInviteId]
        );
        const inviteRow = dbInvite.rows[0];
        assert(
            inviteRow && inviteRow.created_by === tsTL.id && inviteRow.created_at && inviteRow.revoked_by === tsTL.id && inviteRow.revoked_at,
            'PostgreSQL audit persistence: admin_invites records actor attribution for create and revoke',
            JSON.stringify(inviteRow)
        );

        // Verify assignment status update audit attribution in PostgreSQL
        const dbAssignment = await pool.query(
            `SELECT id, user_id, status, assigned_at, suspended_by, suspended_at, revoked_by, revoked_at
               FROM admin_assignments
              WHERE id = $1`,
            [initialAssignment.id]
        );
        const assignRow = dbAssignment.rows[0];
        assert(
            assignRow && assignRow.revoked_by === paUser.id && assignRow.revoked_at,
            'PostgreSQL audit persistence: admin_assignments records actor attribution for lifecycle updates',
            JSON.stringify(assignRow)
        );

        // Verify structured SecurityAudit events
        const hasInviteCreateLog = capturedAuditLogs.some((l) => l.event === 'admin_team_invite_created' && l.metadata?.targetTeam === 'TRUST_SAFETY_AND_RESOLUTION');
        const hasInviteRevokeLog = capturedAuditLogs.some((l) => l.event === 'admin_team_invite_revoked' && l.metadata?.inviteId === tlCreatedInviteId);
        const hasAssignmentChangeLog = capturedAuditLogs.some((l) => l.event === 'admin_assignment_status_changed' && l.metadata?.assignmentId === initialAssignment.id);

        assert(
            hasInviteCreateLog && hasInviteRevokeLog && hasAssignmentChangeLog,
            'Structured [SecurityAudit] logs emitted for invite create, invite revoke, and assignment status change',
            `Create: ${hasInviteCreateLog}, Revoke: ${hasInviteRevokeLog}, Change: ${hasAssignmentChangeLog}`
        );

        // ── 13. Deprecated IT Endpoint Test ───────────────────────────────────
        console.log('\n[13. Deprecated IT Access Code Generator]');
        const rDeprecated = await request('/api/admin/team/generate-code-it', {
            method: 'POST',
            body: JSON.stringify({ itPassword: 'any' }),
        });
        assert(
            rDeprecated.status === 410 && rDeprecated.body?.code === 'DEPRECATED_ENDPOINT',
            'POST /api/admin/team/generate-code-it returns 410 DEPRECATED_ENDPOINT',
            JSON.stringify(rDeprecated.body)
        );

    } finally {
        await stopServer();
        await cleanup();
    }

    console.log('\n────────────────────────────────────────────────────────────────────────');
    console.log(` Results: ${passed} PASSED, ${failed} FAILED`);
    console.log('────────────────────────────────────────────────────────────────────────');
    if (failed > 0) {
        process.exit(1);
    }
}

runTests().catch((err) => {
    console.error('[Fatal Test Failure]', err);
    stopServer().then(cleanup).finally(() => process.exit(1));
});
