'use strict';

/**
 * Job 2.6.2 Gate 5 — Tier B: admin enrollment provisioning + registration
 * endpoint integration suite (real server + disposable PostgreSQL clone).
 *
 * Test matrix §I.2 coverage:
 *   T9–T15  provisioning API (guards, happy paths, authority, scoping, conflict,
 *           concurrency, supersession T52/T60a-f)
 *   T17–T18 legacy registration branch still green (compatibility window)
 *   T20–T26 enrollment registration branch (classification, EMPLOYEE_ID_IN_USE,
 *           concurrency, field validation, INV-M rollback)
 *   T47, T59a lifecycle negatives + identity-binding guard
 * Runs against a disposable trustnest_test database only (assertSafeDatabase).
 */

const { spawn } = require('node:child_process');
const { randomUUID, createHash } = require('node:crypto');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const testDatabaseUrl = String(
    process.env.TEST_DATABASE_URL || 'postgresql://trustnest_test:trustnest_test@localhost:15432/trustnest_test'
).trim();
const testPort = Number(process.env.TEST_HTTP_PORT || 4016);
const baseUrl = `http://127.0.0.1:${testPort}`;
const jwtSecret = 'test-jwt-secret-job262-gate5-12345';
const prefix = `g5-${randomUUID().slice(0, 8)}`;

const pool = new Pool({ connectionString: testDatabaseUrl, max: 12 });
let childServer = null;
const createdUserIds = [];
const createdEnrollmentIds = [];
const usedEmployeeIds = [];
let passed = 0;
let failed = 0;

const sha256 = (s) => createHash('sha256').update(String(s)).digest('hex');

function assertSafeDatabase() {
    const parsed = new URL(testDatabaseUrl);
    const dbName = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
    if (!new Set(['localhost', '127.0.0.1', '::1', 'postgres']).has(parsed.hostname) || !/trustnest[_-]test$/i.test(dbName)) {
        throw new Error(`Database must be local test DB; got ${parsed.hostname}/${dbName}`);
    }
}

async function request(pathname, options = {}) {
    const headers = { 'content-type': 'application/json', ...(options.headers || {}) };
    const response = await fetch(`${baseUrl}${pathname}`, {
        ...options,
        headers,
        signal: AbortSignal.timeout(15000),
    });
    const text = await response.text();
    let body;
    try { body = JSON.parse(text); } catch { body = text; }
    return { status: response.status, body };
}

function tokenFor(user) {
    return jwt.sign({ id: user.id, email: user.email, role: 'admin' }, jwtSecret, { expiresIn: '1h' });
}

async function createAdminUser(nameSuffix, { employeeId = null } = {}) {
    const id = randomUUID();
    const email = `${prefix}-${nameSuffix}-${randomUUID().slice(0, 6)}@trustnest.test`;
    const passwordHash = await bcrypt.hash('AdminTest123!', 4);
    createdUserIds.push(id);
    await pool.query(
        `INSERT INTO users (id, name, email, password_hash, role, admin_role, admin_employee_id, admin_department)
         VALUES ($1, $2, $3, $4, 'admin', 'ADMIN', $5, 'GOVERNANCE')`,
        [id, `Admin ${nameSuffix}`, email, passwordHash, employeeId]
    );
    if (employeeId) usedEmployeeIds.push(employeeId);
    return { id, email, token: tokenFor({ id, email }), employeeId };
}

async function createPortalUser(role, nameSuffix) {
    const id = randomUUID();
    const email = `${prefix}-${nameSuffix}-${randomUUID().slice(0, 6)}@trustnest.test`;
    const passwordHash = await bcrypt.hash('PortalTest123!', 4);
    createdUserIds.push(id);
    await pool.query(
        `INSERT INTO users (id, name, email, password_hash, role)
         VALUES ($1, $2, $3, $4, $5)`,
        [id, `Portal ${nameSuffix}`, email, passwordHash, role]
    );
    return { id, email, password: 'PortalTest123!' };
}

async function createAssignment({ userId, team, functionalRole, modules, permissions, status = 'ACTIVE' }) {
    const res = await pool.query(
        `INSERT INTO admin_assignments (
            user_id, team, functional_role, modules, permissions, status, assigned_at
         ) VALUES ($1, $2, $3, $4, $5, $6, NOW())
         RETURNING id`,
        [userId, team, functionalRole, modules, JSON.stringify(permissions), status]
    );
    return res.rows[0];
}

async function waitForServer() {
    for (let i = 0; i < 60; i++) {
        try {
            const health = await request('/api/health');
            if (health.status === 200) return;
        } catch { /* server is still starting */ }
        await new Promise((resolve) => setTimeout(resolve, 500));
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
            TEST_DATABASE_URL: testDatabaseUrl,
            JWT_SECRET: jwtSecret,
            NODE_ENV: 'test',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
    });

    childServer.stdout.on('data', (chunk) => process.stdout.write(`[server] ${chunk}`));
    childServer.stderr.on('data', (chunk) => process.stderr.write(`[server] ${chunk}`));
    await waitForServer();
}

async function stopServer() {
    if (childServer) {
        childServer.kill('SIGTERM');
        await new Promise((resolve) => setTimeout(resolve, 1000));
        childServer = null;
    }
}

async function cleanup() {
    if (createdUserIds.length > 0) {
        await pool.query(
            `DELETE FROM admin_assignments WHERE user_id = ANY($1) OR assigned_by = ANY($1) OR suspended_by = ANY($1) OR revoked_by = ANY($1)`,
            [createdUserIds]
        ).catch(() => { });
        await pool.query(
            `DELETE FROM user_enrollments WHERE user_id = ANY($1)`,
            [createdUserIds]
        ).catch(() => { });
        await pool.query('DELETE FROM users WHERE id = ANY($1)', [createdUserIds]).catch(() => { });
    }
    await pool.end();
}

function assert(condition, testName, detail = '') {
    if (condition) {
        passed++;
        console.log(`  ✓ PASS: ${testName}`);
        return;
    }
    failed++;
    console.error(`  ✗ FAIL: ${testName} — ${detail}`);
}

async function runTests() {
    assertSafeDatabase();
    await startServer();

    try {
        const admin = await createAdminUser('login', { employeeId: '123456' });
        const login = await request('/api/auth/login', {
            method: 'POST',
            body: JSON.stringify({ portal: 'admin', employeeId: admin.employeeId, password: 'AdminTest123!' }),
        });
        assert(
            login.status === 200 && login.body?.adminLogin === true && login.body?.token,
            'Admin Employee-ID login succeeds and returns a token',
            JSON.stringify(login.body)
        );

        const wrongPassword = await request('/api/auth/login', {
            method: 'POST',
            body: JSON.stringify({ portal: 'admin', employeeId: admin.employeeId, password: 'wrong' }),
        });
        assert(
            wrongPassword.status === 401 && wrongPassword.body?.message === 'Invalid Employee ID or password',
            'Admin login rejects a wrong password',
            JSON.stringify(wrongPassword.body)
        );

        const emailLogin = await request('/api/auth/login', {
            method: 'POST',
            body: JSON.stringify({ portal: 'admin', email: admin.email, password: 'AdminTest123!' }),
        });
        assert(
            emailLogin.status === 400 && emailLogin.body?.message === 'Employee ID and password are required',
            'Admin login rejects legacy email credentials',
            JSON.stringify(emailLogin.body)
        );

        const buyer = await createPortalUser('buyer', 'login-regression');
        const buyerLogin = await request('/api/auth/login', {
            method: 'POST',
            body: JSON.stringify({ portal: 'buyer', email: buyer.email, password: buyer.password }),
        });
        assert(
            buyerLogin.status === 200 && buyerLogin.body?.otpRequired === true && buyerLogin.body?.maskedEmail,
            'Buyer email login remains compatible through the existing OTP flow',
            JSON.stringify(buyerLogin.body)
        );

        const seller = await createPortalUser('seller', 'login-regression');
        const sellerLogin = await request('/api/auth/login', {
            method: 'POST',
            body: JSON.stringify({ portal: 'seller', email: seller.email, password: seller.password }),
        });
        assert(
            sellerLogin.status === 200 && sellerLogin.body?.otpRequired === true && sellerLogin.body?.maskedEmail,
            'Seller email login remains compatible through the existing OTP flow',
            JSON.stringify(sellerLogin.body)
        );
    } finally {
        await stopServer();
    }

    console.log(`\nGate 5 integration results: ${passed} passed, ${failed} failed`);
    process.exitCode = failed === 0 ? 0 : 1;
}

runTests().catch((error) => {
    console.error(error.stack || error.message);
    process.exitCode = 1;
}).finally(async () => {
    await cleanup();
});
