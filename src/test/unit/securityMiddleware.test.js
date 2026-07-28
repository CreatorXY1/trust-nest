import { createRequire } from 'module';
import { describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const {
    createRateLimiter,
    createSecurityLogger,
    sanitizeMetadata,
} = require('../../../backend/src/middleware/security.cjs');

function createMockRedis() {
    const store = new Map();
    return {
        async get(key) {
            return store.get(key) ?? null;
        },
        async setex(key, _ttl, value) {
            store.set(key, value);
            return 'OK';
        },
    };
}

function createReq() {
    return {
        id: 'req-test-123',
        method: 'POST',
        originalUrl: '/api/auth/login',
        ip: '203.0.113.10',
        headers: {},
        body: { email: 'user@example.test' },
    };
}

function createRes() {
    return {
        headers: {},
        statusCode: 200,
        body: null,
        setHeader(key, value) {
            this.headers[key] = value;
        },
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(payload) {
            this.body = payload;
            return this;
        },
    };
}

describe('security middleware', () => {
    it('redacts sensitive metadata before logging', () => {
        const sanitized = sanitizeMetadata({
            email: 'user@example.test',
            password: 'secret-password',
            nested: { token: 'jwt-token' },
        });

        expect(sanitized.email).toBe('user@example.test');
        expect(sanitized.password).toBe('[REDACTED]');
        expect(sanitized.nested.token).toBe('[REDACTED]');
    });

    it('throttles requests after the configured limit and logs the event', async () => {
        const logger = createSecurityLogger({ logger: { log: vi.fn(), warn: vi.fn(), error: vi.fn() } });
        const limiter = createRateLimiter({
            redis: createMockRedis(),
            logger,
            namespace: 'test_login',
            windowMs: 60_000,
            max: 2,
        });

        const firstReq = createReq();
        const firstRes = createRes();
        const firstNext = vi.fn();
        await limiter(firstReq, firstRes, firstNext);
        expect(firstNext).toHaveBeenCalledOnce();

        const secondReq = createReq();
        const secondRes = createRes();
        const secondNext = vi.fn();
        await limiter(secondReq, secondRes, secondNext);
        expect(secondNext).toHaveBeenCalledOnce();

        const thirdReq = createReq();
        const thirdRes = createRes();
        const thirdNext = vi.fn();
        await limiter(thirdReq, thirdRes, thirdNext);

        expect(thirdNext).not.toHaveBeenCalled();
        expect(thirdRes.statusCode).toBe(429);
        expect(thirdRes.headers['RateLimit-Limit']).toBe('2');
        expect(thirdRes.body.message).toContain('Too many requests');
    });
});
