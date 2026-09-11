'use strict';

const { spawn } = require('node:child_process');
const path = require('node:path');
require('dotenv').config();
const { Pool } = require('pg');
const { signToken, revokeToken, isTokenRevoked, configureTokenRevocation } = require('../backend/middleware/auth.cjs');

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
    console.error('ERROR: DATABASE_URL not set');
    process.exit(1);
}

const pool = new Pool({
    connectionString: databaseUrl,
    ssl: { rejectUnauthorized: false },
    max: 2,
    connectionTimeoutMillis: 15000,
});

const PORT = 4015;
const baseUrl = `http://127.0.0.1:${PORT}`;
let serverChild = null;

async function request(pathname, options = {}) {
    const response = await fetch(`${baseUrl}${pathname}`, {
        ...options,
        signal: AbortSignal.timeout(10000),
    });
    const text = await response.text();
    let body;
    try { body = JSON.parse(text); } catch { body = text; }
    return { status: response.status, body };
}

async function waitForHealth() {
    for (let i = 0; i < 40; i++) {
        try {
            const res = await request('/api/health');
            if (res.status === 200 && res.body?.db === true) return;
        } catch { /* wait */ }
        await new Promise(r => setTimeout(r, 500));
    }
    throw new Error('Live test server failed to start or become healthy.');
}

async function startServer() {
    console.log(`Starting live API test server on port ${PORT} connected to Neon...`);
    serverChild = spawn(process.execPath, ['server.cjs'], {
        cwd: process.cwd(),
        env: {
            ...process.env,
            PORT: String(PORT),
            NODE_ENV: 'production',
            SERVE_STATIC_BUILD: 'false',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
    });

    serverChild.stdout.on('data', chunk => {
        if (process.env.DEBUG_LIVE_TEST) process.stdout.write(chunk);
    });
    serverChild.stderr.on('data', chunk => {
        if (process.env.DEBUG_LIVE_TEST) process.stderr.write(chunk);
    });

    await waitForHealth();
    console.log('Live API test server is online and connected to Neon.');
}

async function stopServer() {
    if (!serverChild) return;
    const exit = new Promise(resolve => serverChild.once('exit', resolve));
    serverChild.kill('SIGTERM');
    await Promise.race([exit, new Promise(r => setTimeout(r, 6000))]);
    console.log('Live API test server stopped.');
}

async function runLiveApiVerification() {
    const client = await pool.connect();
    try {
        await startServer();

        // 1. Fetch live user identities from Neon
        const adminUser = (await client.query("SELECT id, email, role, admin_role, admin_department FROM users WHERE role = 'admin' LIMIT 1")).rows[0];
        const buyerUser = (await client.query("SELECT id, email, role FROM users WHERE role = 'buyer' LIMIT 1")).rows[0];
        const sellerUser = (await client.query("SELECT id, email, role FROM users WHERE role = 'seller' LIMIT 1")).rows[0];

        console.log('\n--- Section 11: Live Application Authorization Verification ---');
        console.log('Testing with real Neon identities:');
        console.log(` - Admin: id=${adminUser.id}, role=${adminUser.role}, admin_role=${adminUser.admin_role}`);
        console.log(` - Buyer: id=${buyerUser.id}, role=${buyerUser.role}`);
        console.log(` - Seller: id=${sellerUser.id}, role=${sellerUser.role}`);

        const adminToken = signToken({ id: adminUser.id, email: adminUser.email, role: 'admin', adminRole: 'ADMIN' });
        // Admin token without adminRole to verify sole authority of role = 'admin'
        const adminSoleToken = signToken({ id: adminUser.id, email: adminUser.email, role: 'admin' });
        const buyerToken = signToken({ id: buyerUser.id, email: buyerUser.email, role: 'buyer' });
        const sellerToken = signToken({ id: sellerUser.id, email: sellerUser.email, role: 'seller' });

        // Unauthenticated request
        const unauthRes = await request('/api/admin/overview');
        if (unauthRes.status !== 401) throw new Error(`Expected 401 for unauthenticated request, got ${unauthRes.status}`);
        console.log('PASS: Unauthenticated access rejected with HTTP 401.');

        // Buyer attempt
        const buyerRes = await request('/api/admin/overview', { headers: { authorization: `Bearer ${buyerToken}` } });
        if (buyerRes.status !== 403) throw new Error(`Expected 403 for buyer request, got ${buyerRes.status}`);
        console.log('PASS: Buyer access rejected with HTTP 403.');

        // Seller attempt
        const sellerRes = await request('/api/admin/overview', { headers: { authorization: `Bearer ${sellerToken}` } });
        if (sellerRes.status !== 403) throw new Error(`Expected 403 for seller request, got ${sellerRes.status}`);
        console.log('PASS: Seller access rejected with HTTP 403.');

        // Admin attempt (standard Model A token)
        const adminRes = await request('/api/admin/overview', { headers: { authorization: `Bearer ${adminToken}` } });
        if (adminRes.status !== 200) throw new Error(`Expected 200 for admin request, got ${adminRes.status}: ${JSON.stringify(adminRes.body)}`);
        console.log('PASS: Admin access authorized with HTTP 200.');

        // Admin attempt with token containing NO adminRole (sole authority check)
        const adminSoleRes = await request('/api/admin/overview', { headers: { authorization: `Bearer ${adminSoleToken}` } });
        if (adminSoleRes.status !== 200) throw new Error(`Expected 200 for admin token without adminRole, got ${adminSoleRes.status}`);
        console.log('PASS: Admin authorized solely via users.role=\'admin\' (no specialized adminRole required).');

        console.log('\n--- Section 12: Live Admin Functional Verification ---');
        const endpoints = [
            { path: '/api/admin/overview', desc: 'Platform Overview' },
            { path: '/api/admin/orders', desc: 'Orders Monitoring' },
            { path: '/api/admin/logistics/summary', desc: 'Logistics Summary' },
            { path: '/api/admin/disputes', desc: 'Disputes List' },
            { path: '/api/admin/disputes/analytics', desc: 'Dispute Analytics' },
            { path: '/api/admin/users', desc: 'User Management' },
            { path: '/api/admin/verifications', desc: 'Seller Verifications' },
            { path: '/api/admin/team/members', desc: 'Admin Team Members' },
            { path: '/api/admin/team/invites', desc: 'Admin Team Invites' },
            { path: '/api/admin/payments-finance/summary', desc: 'Finance Summary' },
            { path: '/api/admin/escrow', desc: 'Escrow Overview' },
            { path: '/api/admin/escrow/ledger', desc: 'Escrow Ledger' },
            { path: '/api/admin/escrow/settlements', desc: 'Escrow Settlements' },
            { path: '/api/admin/escrow/monitoring', desc: 'Escrow Monitoring' },
            { path: '/api/admin/escrow/audit', desc: 'Escrow Audit Trail' },
            { path: '/api/admin/risk/dashboard', desc: 'Risk Dashboard' },
            { path: '/api/admin/risk/flags', desc: 'Risk Flags' },
            { path: '/api/admin/trust/analytics', desc: 'Trust Analytics' },
            { path: '/api/admin/buyer-support/summary', desc: 'Buyer Support Summary' },
            { path: '/api/admin/product-category/summary', desc: 'Product Category Summary' },
            { path: '/api/admin/product-category/products', desc: 'Product Category Products' },
        ];

        for (const ep of endpoints) {
            const res = await request(ep.path, { headers: { authorization: `Bearer ${adminToken}` } });
            if (res.status !== 200) {
                throw new Error(`Endpoint ${ep.path} (${ep.desc}) failed with HTTP ${res.status}: ${JSON.stringify(res.body)}`);
            }
            console.log(`PASS [HTTP 200]: ${ep.desc} (${ep.path})`);
        }

        console.log('\n--- Section 13: Financial Safety Verification ---');
        // Test non-admin rejection on financial mutations
        const buyerFinRes = await request('/api/admin/escrow/release', {
            method: 'POST',
            headers: { authorization: `Bearer ${buyerToken}`, 'content-type': 'application/json' },
            body: JSON.stringify({ orderId: '00000000-0000-0000-0000-000000000000', sellerId: sellerUser.id }),
        });
        if (buyerFinRes.status !== 403) throw new Error(`Buyer financial mutation did not return 403: ${buyerFinRes.status}`);
        console.log('PASS: Buyer financial mutation attempt blocked with HTTP 403.');

        const sellerFinRes = await request('/api/admin/escrow/release', {
            method: 'POST',
            headers: { authorization: `Bearer ${sellerToken}`, 'content-type': 'application/json' },
            body: JSON.stringify({ orderId: '00000000-0000-0000-0000-000000000000', sellerId: sellerUser.id }),
        });
        if (sellerFinRes.status !== 403) throw new Error(`Seller financial mutation did not return 403: ${sellerFinRes.status}`);
        console.log('PASS: Seller financial mutation attempt blocked with HTTP 403.');

        // Test admin route gate on financial mutation (safe non-existent ID -> passes RBAC, rejected by business logic with 400/404, NOT 403)
        const adminFinRes = await request('/api/admin/escrow/release', {
            method: 'POST',
            headers: { authorization: `Bearer ${adminToken}`, 'content-type': 'application/json' },
            body: JSON.stringify({ orderId: '00000000-0000-0000-0000-000000000000', sellerId: sellerUser.id }),
        });
        if (adminFinRes.status === 403) throw new Error(`Admin unexpectedly denied at financial route gate with HTTP 403`);
        console.log(`PASS: Admin passed financial route authorization gate (HTTP ${adminFinRes.status} received: business rule validation without mutation).`);

        console.log('\n--- Section 14: Admin Session & JWT Revocation Verification ---');
        // Test token revocation behavior
        const revoked = await isTokenRevoked(adminToken);
        if (revoked) throw new Error('Unrevoked token was flagged as revoked!');
        await revokeToken(adminToken, Math.floor(Date.now() / 1000) + 60);
        const nowRevoked = await isTokenRevoked(adminToken);
        if (!nowRevoked) throw new Error('Revoked token was not recognized as revoked!');
        console.log('PASS: Token revocation and session revocation behavior verified intact.');

        console.log('\n--- Section 16: Live Database Final Integrity Verification ---');
        const finalCounts = await client.query(`
            SELECT role, COUNT(*)::int as count 
            FROM users 
            GROUP BY role 
            ORDER BY role;
        `);
        console.log('Final Live Neon User Counts:', finalCounts.rows);
        const adminFinal = finalCounts.rows.find(r => r.role === 'admin')?.count;
        const buyerFinal = finalCounts.rows.find(r => r.role === 'buyer')?.count;
        const sellerFinal = finalCounts.rows.find(r => r.role === 'seller')?.count;
        if (adminFinal !== 8 || buyerFinal !== 5 || sellerFinal !== 6) {
            throw new Error(`Integrity violation: counts altered! admin=${adminFinal}, buyer=${buyerFinal}, seller=${sellerFinal}`);
        }
        console.log('PASS: Exact count invariance confirmed: 8 admins, 5 buyers, 6 sellers.');

        const finalAdminRoles = await client.query("SELECT admin_role, admin_department, count(*)::int FROM users WHERE role = 'admin' GROUP BY admin_role, admin_department");
        console.log('Final Live Admin Roles/Departments:', finalAdminRoles.rows);
        if (finalAdminRoles.rows.length !== 1 || finalAdminRoles.rows[0].admin_role !== 'ADMIN' || finalAdminRoles.rows[0].admin_department !== null) {
            throw new Error('Admin role/department invariance violated!');
        }
        console.log('PASS: All live administrators strictly conform to Model A (admin_role=\'ADMIN\', admin_department=NULL).');

        console.log('\nALL LIVE NEON MODEL A VERIFICATION CHECKS PASSED SUCCESSFULLY!');

    } finally {
        await stopServer();
        client.release();
        await pool.end();
    }
}

runLiveApiVerification().catch(err => {
    console.error('CRITICAL: Live API verification failed:', err);
    process.exit(1);
});
