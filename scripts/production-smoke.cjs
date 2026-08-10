'use strict';

const baseUrl = String(process.env.SMOKE_BASE_URL ?? 'http://127.0.0.1:4000').replace(/\/$/, '');
const frontendUrl = String(process.env.SMOKE_FRONTEND_URL ?? baseUrl).replace(/\/$/, '');
const targetEnvironment = String(process.env.SMOKE_TARGET_ENV ?? '').trim().toLowerCase();
const configuredMode = String(process.env.SMOKE_MODE ?? '').trim().toLowerCase();
const productionHost = (() => {
    try {
        return /(^|\.)onrender\.com$/i.test(new URL(baseUrl).hostname)
            || /(^|\.)render\.com$/i.test(new URL(baseUrl).hostname);
    } catch {
        return false;
    }
})();
const isProductionTarget = targetEnvironment === 'production' || productionHost;
const smokeMode = configuredMode || (isProductionTarget ? 'production-safe' : 'full');
const failures = [];

async function request(pathname, options = {}) {
    try {
        const response = await fetch(`${baseUrl}${pathname}`, { ...options, signal: AbortSignal.timeout(10000) });
        const text = await response.text();
        let body = null;
        try { body = JSON.parse(text); } catch { body = text; }
        return { response, body };
    } catch (error) {
        failures.push(`${pathname}: ${error.message}`);
        return null;
    }
}

function expectStatus(label, result, statuses) {
    if (!result || !statuses.includes(result.response.status)) {
        failures.push(`${label}: expected ${statuses.join('/')} but received ${result?.response.status ?? 'no response'}`);
    }
}

async function main() {
    if (!['full', 'production-safe'].includes(smokeMode)) {
        failures.push(`Smoke mode must be full or production-safe; received ${smokeMode || 'empty'}`);
    }
    if (smokeMode === 'full' && isProductionTarget) {
        failures.push('Refusing mutating Stripe webhook probe against a recognized production target; use SMOKE_MODE=production-safe.');
    }
    console.log(`Smoke target: ${baseUrl} (environment=${targetEnvironment || 'unspecified'}, mode=${smokeMode})`);

    if (failures.length) {
        console.error('Production smoke tests failed:');
        failures.forEach((failure) => console.error(`- ${failure}`));
        process.exitCode = 1;
        return;
    }

    const health = await request('/api/health');
    expectStatus('health endpoint', health, [200]);
    if (health?.body?.status !== 'ok' || health?.body?.db !== true) failures.push('health endpoint: database is not reported healthy');

    const auth = await request('/api/auth/me');
    expectStatus('authentication endpoint', auth, [401]);

    const products = await request('/api/products');
    expectStatus('core products API', products, [200]);

    const escrow = await request('/api/admin/escrow');
    expectStatus('escrow authorization boundary', escrow, [401]);

    if (smokeMode === 'full') {
        const webhook = await request('/api/webhooks/stripe', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: '{}',
        });
        expectStatus('Stripe webhook endpoint', webhook, [200, 400]);
    } else {
        console.log('Stripe webhook: NOT RUN — MUTATING PRODUCTION OPERATION');
    }

    const socket = await request('/socket.io/?EIO=4&transport=polling');
    expectStatus('Socket.IO handshake', socket, [200]);

    if (process.env.REDIS_URL) {
        try {
            const Redis = require('ioredis');
            const redis = new Redis(process.env.REDIS_URL, { lazyConnect: true, connectTimeout: 5000, maxRetriesPerRequest: 1, retryStrategy: () => null });
            await redis.connect();
            if ((await redis.ping()) !== 'PONG') failures.push('Redis connectivity: unexpected PING response');
            await redis.quit();
        } catch (error) {
            failures.push(`Redis connectivity: ${error.message}`);
        }
    }

    try {
        const frontendResponse = await fetch(`${frontendUrl}/`, { signal: AbortSignal.timeout(10000) });
        if (!frontendResponse.ok) failures.push(`frontend availability: HTTP ${frontendResponse.status}`);
    } catch (error) {
        failures.push(`frontend availability: ${error.message}`);
    }

    if (failures.length) {
        console.error('Production smoke tests failed:');
        failures.forEach((failure) => console.error(`- ${failure}`));
        process.exitCode = 1;
        return;
    }
    const checks = ['health', 'auth boundary', 'core API', 'escrow boundary', 'Socket.IO', 'frontend'];
    if (smokeMode === 'full') checks.splice(4, 0, 'webhook');
    console.log(`Production smoke tests passed: ${checks.join(', ')}${smokeMode === 'production-safe' ? '; Stripe webhook NOT RUN — MUTATING PRODUCTION OPERATION' : ''}.`);
}

main().catch((error) => {
    console.error(`Production smoke tests failed: ${error.message}`);
    process.exitCode = 1;
});
