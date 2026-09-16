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

const pool = new Pool({ connectionString: testDatabaseUrl, max: 8 });
let childServer = null;
const createdUserIds = [];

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
    const email = emailOverride || `${prefix}-${nameSuffix}-${randomUUID().slice(0, 6)}@company.test`;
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

    childServer.stdout.on('data', (d) => {
        // debug logging if needed
    });
    childServer.stderr.on('data', (d) => {
        const str = d.toString();
        if (!str.includes('DeprecationWarning')) {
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
            `DELETE FROM admin_assignments WHERE user_id = ANY($1)`,
            [createdUserIds]
        );
        await pool.query(
            `DELETE FROM users WHERE id = ANY($1)`,
            [createdUserIds]
        );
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
    console.log(' Job 2.6: Backend Admin Assignment & Authorization Adversarial Suite');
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
            modules: ['payments', 'dashboard'],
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
            modules: ['disputes', 'dashboard'],
            permissions: [
                'disputes.view',
                'disputes.update_status',
                'disputes.resolve',
                'disputes.resolve_appeal',
                'admin_team.view',
                'admin.invite.generate',
            ],
        });

        const rTMResolve = await request('/api/admin/disputes/fake-id/resolve', {
            method: 'POST',
            headers: { Authorization: `Bearer ${tsTM.token}` },
            body: JSON.stringify({ decision: 'BUYER_WIN' }),
        });
        assert(
            rTMResolve.status === 403 && rTMResolve.body?.code === 'PERMISSION_DENIED',
            'Trust & Safety TM calling dispute resolve denied 403 PERMISSION_DENIED',
            JSON.stringify(rTMResolve.body)
        );

        const rTLResolve = await request('/api/admin/disputes/fake-id/resolve', {
            method: 'POST',
            headers: { Authorization: `Bearer ${tsTL.token}` },
            body: JSON.stringify({ decision: 'BUYER_WIN' }),
        });
        assert(
            rTLResolve.status !== 403,
            'Trust & Safety TL passes authorization guard on dispute resolve (got non-403 domain response)',
            `Status: ${rTLResolve.status}, body: ${JSON.stringify(rTLResolve.body)}`
        );

        // ── 5. Delegation and Invitation Invariants (INV-O, INV-V, INV-P) ──────
        console.log('\n[5. Delegation and Invitation Invariants (INV-O, INV-V, INV-P)]');

        // TM cannot generate invite
        const rTMInvite = await request('/api/admin/team/generate-code', {
            method: 'POST',
            headers: { Authorization: `Bearer ${tsTM.token}` },
            body: JSON.stringify({ email: 'new@company.test' }),
        });
        assert(
            rTMInvite.status === 403 && rTMInvite.body?.code === 'PERMISSION_DENIED',
            'TM cannot generate invite code (403 PERMISSION_DENIED)',
            JSON.stringify(rTMInvite.body)
        );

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

        // TL cross-team invite denial (INV-O)
        const rTLCrossTeam = await request('/api/admin/team/generate-code', {
            method: 'POST',
            headers: { Authorization: `Bearer ${tsTL.token}` },
            body: JSON.stringify({
                email: 'cross@company.test',
                targetTeam: 'FINANCE_AND_ESCROW',
            }),
        });
        assert(
            rTLCrossTeam.status === 403 && rTLCrossTeam.body?.code === 'FORBIDDEN_TEAM_BOUNDARY',
            'TL inviting into another team rejected 403 FORBIDDEN_TEAM_BOUNDARY',
            JSON.stringify(rTLCrossTeam.body)
        );

        // TL to TL invite denial (Direct User Correction Test!)
        const rTLToTL = await request('/api/admin/team/generate-code', {
            method: 'POST',
            headers: { Authorization: `Bearer ${tsTL.token}` },
            body: JSON.stringify({
                email: 'tl-candidate@company.test',
                targetTeam: 'TRUST_SAFETY_AND_RESOLUTION',
                targetFunctionalRole: 'TEAM_LEADER',
            }),
        });
        assert(
            rTLToTL.status === 403 && rTLToTL.body?.code === 'FORBIDDEN_DELEGATION',
            'TL generating TL invite rejected 403 FORBIDDEN_DELEGATION',
            JSON.stringify(rTLToTL.body)
        );

        // TL to PA invite denial (INV-O)
        const rTLToPA = await request('/api/admin/team/generate-code', {
            method: 'POST',
            headers: { Authorization: `Bearer ${tsTL.token}` },
            body: JSON.stringify({
                email: 'pa-candidate@company.test',
                targetTeam: 'TRUST_SAFETY_AND_RESOLUTION',
                targetFunctionalRole: 'PLATFORM_ADMINISTRATOR',
            }),
        });
        assert(
            rTLToPA.status === 403 && rTLToPA.body?.code === 'FORBIDDEN_DELEGATION',
            'TL generating PA invite rejected 403 FORBIDDEN_DELEGATION',
            JSON.stringify(rTLToPA.body)
        );

        // Valid TL generating TM invite for own team
        const rTLValidInvite = await request('/api/admin/team/generate-code', {
            method: 'POST',
            headers: { Authorization: `Bearer ${tsTL.token}` },
            body: JSON.stringify({
                email: 'valid-tm@company.test',
            }),
        });
        assert(
            rTLValidInvite.status === 201 && rTLValidInvite.body?.accessCode,
            'TL successfully generates TM code for own team',
            JSON.stringify(rTLValidInvite.body)
        );
        const generatedCode = rTLValidInvite.body?.accessCode;

        // ── 6. Email-Binding Enforcement on Redemption (INV-P) ────────────────
        console.log('\n[6. Email-Binding Redemption Enforcement (INV-P)]');
        const wrongUser = await createAdminUser('wrong-user', 'imposter@company.test');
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

        const correctUser = await createAdminUser('correct-user', 'valid-tm@company.test');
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

        // ── 7. Canonical Intersection Tamper Resistance (INV-N, INV-W) ────────
        console.log('\n[7. Canonical Intersection Tampering Resistance (INV-N, INV-W)]');
        const tamperedUser = await createAdminUser('tampered');
        // Manually inject escalated modules and permissions directly in DB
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

        // ── 8. Platform Administrator Designation Contract (INV-T) ────────────
        console.log('\n[8. Platform Administrator Designation Contract (INV-T)]');
        const paUser = await createAdminUser('pa-user');
        await createAssignment({
            userId: paUser.id,
            team: 'PLATFORM_GOVERNANCE',
            functionalRole: 'PLATFORM_ADMINISTRATOR',
            modules: ['users', 'dashboard', 'platform_governance'],
            permissions: ['users.view', 'users.verify', 'dashboard.view', 'admin.assignment.manage'],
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

        // ── 9. Deprecated IT Endpoint Test ────────────────────────────────────
        console.log('\n[9. Deprecated IT Access Code Generator]');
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
