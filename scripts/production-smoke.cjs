'use strict';

const baseUrl = String(process.env.SMOKE_BASE_URL ?? 'http://127.0.0.1:4000').replace(/\/$/, '');
const frontendUrl = String(process.env.SMOKE_FRONTEND_URL ?? baseUrl).replace(/\/$/, '');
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
    const health = await request('/api/health');
    expectStatus('health endpoint', health, [200]);
    if (health?.body?.status !== 'ok' || health?.body?.db !== true) failures.push('health endpoint: database is not reported healthy');

    const auth = await request('/api/auth/me');
    expectStatus('authentication endpoint', auth, [401]);

    const products = await request('/api/products');
    expectStatus('core products API', products, [200]);

    const escrow = await request('/api/admin/escrow');
    expectStatus('escrow authorization boundary', escrow, [401]);

    const webhook = await request('/api/webhooks/stripe', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    expectStatus('Stripe webhook endpoint', webhook, [200, 400]);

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
    console.log('Production smoke tests passed: health, auth boundary, core API, escrow boundary, webhook, Socket.IO, frontend.');
}

main().catch((error) => {
    console.error(`Production smoke tests failed: ${error.message}`);
    process.exitCode = 1;
});
