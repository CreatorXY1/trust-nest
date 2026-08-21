import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const {
    auth,
    configureTokenRevocation,
    isTokenRevoked,
    revokeToken,
    requireRoles,
    requireAdminRoles,
    signToken,
} = require('../../../backend/middleware/auth.cjs');
const { db } = require('../../../backend/db.cjs');
const { AuthController } = require('../../../backend/src/controllers/AuthController.cjs');
const {
    registerAdminDisputeRoutes,
} = require('../../../backend/src/routes/dispute.routes.cjs');
const { createQrToken, verifyQrToken } = require('../../../backend/src/utils/qrToken.cjs');

function responseDouble() {
    const res = {
        statusCode: 200,
        body: null,
        status(code) {
            res.statusCode = code;
            return res;
        },
        json(payload) {
            res.body = payload;
            return res;
        },
    };
    return res;
}

describe('P1.5 security authorization regressions', () => {
    it('revokes the exact bearer credential until its JWT expiry without storing the token value', async () => {
        const entries = new Map();
        const redis = {
            get: vi.fn(async (key) => entries.get(key) ?? null),
            setex: vi.fn(async (key, _ttl, value) => {
                entries.set(key, value);
            }),
        };
        const token = 'header.payload.signature';

        configureTokenRevocation({ redis });
        await expect(isTokenRevoked(token)).resolves.toBe(false);
        await revokeToken(token, Math.floor(Date.now() / 1000) + 60);

        await expect(isTokenRevoked(token)).resolves.toBe(true);
        await expect(isTokenRevoked(`${token}.different`)).resolves.toBe(false);
        expect(redis.setex).toHaveBeenCalledWith(expect.stringMatching(/^auth:revoked:[a-f0-9]{64}$/), expect.any(Number), '1');
        expect([...entries.keys()].some((key) => key.includes(token))).toBe(false);
    });

    it('makes the logout controller fail closed when revocation is unavailable', async () => {
        const controller = new AuthController({
            authService: {},
            formatError: (error) => error.message,
            mapDbError: () => ({ status: 500, message: 'mapped' }),
            profileAvatarUpload: {},
            PROFILE_AVATAR_MAX_FILE_SIZE_BYTES: 1,
            securityLogger: { info: vi.fn(), error: vi.fn() },
            revokeToken: vi.fn().mockRejectedValue(new Error('redis unavailable')),
        });
        const req = { user: { id: 'buyer-1' }, authToken: 'token', authTokenPayload: { exp: 123 } };
        const res = responseDouble();

        await controller.logout(req, res);

        expect(res.statusCode).toBe(503);
        expect(res.body).toEqual({ message: 'Logout could not be completed safely' });
    });

    it('rejects the old bearer credential at the active auth middleware after logout revocation', async () => {
        const entries = new Map();
        configureTokenRevocation({
            redis: {
                get: async (key) => entries.get(key) ?? null,
                setex: async (key, _ttl, value) => { entries.set(key, value); },
            },
        });
        const token = signToken({ id: 'buyer-1', email: 'buyer@example.test', role: 'buyer' });
        const dbQuery = vi.spyOn(db, 'query').mockResolvedValue({
            rows: [{
                id: 'buyer-1',
                name: 'Buyer',
                email: 'buyer@example.test',
                role: 'buyer',
                admin_role: null,
                admin_employee_id: null,
                admin_department: null,
                seller_type: null,
                seller_can_sell: false,
                deletion_scheduled_for: null,
                deleted_at: null,
            }],
        });

        try {
            const firstRes = responseDouble();
            const firstNext = vi.fn();
            await auth({
                headers: { authorization: `Bearer ${token}` },
                method: 'GET',
                originalUrl: '/api/auth/me',
            }, firstRes, firstNext);
            expect(firstNext).toHaveBeenCalledOnce();

            await revokeToken(token, Math.floor(Date.now() / 1000) + 60);
            const revokedRes = responseDouble();
            const revokedNext = vi.fn();
            await auth({
                headers: { authorization: `Bearer ${token}` },
                method: 'GET',
                originalUrl: '/api/auth/me',
            }, revokedRes, revokedNext);

            expect(revokedRes.statusCode).toBe(401);
            expect(revokedNext).not.toHaveBeenCalled();
        } finally {
            dbQuery.mockRestore();
            configureTokenRevocation({ redis: null });
        }
    });

    it('rejects AUDIT_VIEWER at the active dispute-resolution route before the controller', () => {
        const routes = [];
        const app = {
            get: (path, ...handlers) => routes.push({ method: 'GET', path, handlers }),
            post: (path, ...handlers) => routes.push({ method: 'POST', path, handlers }),
            patch: (path, ...handlers) => routes.push({ method: 'PATCH', path, handlers }),
        };
        registerAdminDisputeRoutes(app, {
            db: { query: vi.fn() },
            auth: (_req, _res, next) => next(),
            requireRoles,
            requireAdminRoles,
            formatError: (error) => error.message,
            toInteger: (value) => Number(value),
            escrowService: {},
            appendOrderTrackingEvent: vi.fn(),
            uploadFile: vi.fn(),
            uuid: vi.fn(),
        });

        const route = routes.find((candidate) => candidate.path === '/api/admin/disputes/:id/resolve');
        const req = {
            user: { id: 'audit-1', role: 'admin', admin_role: 'AUDIT_VIEWER' },
            headers: {},
        };
        const res = responseDouble();
        let nextCount = 0;
        for (const handler of route.handlers.slice(0, -1)) {
            handler(req, res, () => { nextCount += 1; });
        }

        expect(res.statusCode).toBe(403);
        expect(nextCount).toBe(2);
    });

    it('allows the documented dispute-resolution specialist through the route gate', () => {
        const routes = [];
        const app = {
            get: (path, ...handlers) => routes.push({ method: 'GET', path, handlers }),
            post: (path, ...handlers) => routes.push({ method: 'POST', path, handlers }),
            patch: (path, ...handlers) => routes.push({ method: 'PATCH', path, handlers }),
        };
        registerAdminDisputeRoutes(app, {
            db: { query: vi.fn() },
            auth: (_req, _res, next) => next(),
            requireRoles,
            requireAdminRoles,
            formatError: (error) => error.message,
            toInteger: (value) => Number(value),
            escrowService: {},
            appendOrderTrackingEvent: vi.fn(),
            uploadFile: vi.fn(),
            uuid: vi.fn(),
        });

        const route = routes.find((candidate) => candidate.path === '/api/admin/disputes/:id/resolve');
        const req = {
            user: { id: 'dispute-admin-1', role: 'admin', admin_role: 'DISPUTE_RESOLUTION_SPECIALIST' },
            headers: {},
        };
        const res = responseDouble();
        let nextCount = 0;
        for (const handler of route.handlers.slice(0, -1)) {
            handler(req, res, () => { nextCount += 1; });
        }

        expect(res.statusCode).toBe(200);
        expect(nextCount).toBe(3);
    });

    it('rejects QR buyer/order tampering and accepts only a valid signed payload', () => {
        const token = createQrToken({
            orderId: 'order-1',
            buyerId: 'buyer-1',
            secret: 'test-secret',
            now: Date.parse('2026-08-20T00:00:00Z'),
        });
        const [body, signature] = token.split('.');
        const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));

        expect(verifyQrToken(token, {
            secret: 'test-secret',
            now: Date.parse('2026-08-20T00:01:00Z'),
        })).toMatchObject({ orderId: 'order-1', buyerId: 'buyer-1' });
        expect(() => verifyQrToken(
            `${Buffer.from(JSON.stringify({ ...payload, buyerId: 'attacker' })).toString('base64url')}.${signature}`,
            { secret: 'test-secret', now: Date.parse('2026-08-20T00:01:00Z') }
        )).toThrow('Invalid QR payload');
        expect(() => verifyQrToken(
            `${Buffer.from(JSON.stringify({ ...payload, orderId: 'order-2' })).toString('base64url')}.${signature}`,
            { secret: 'test-secret', now: Date.parse('2026-08-20T00:01:00Z') }
        )).toThrow('Invalid QR payload');
        expect(() => verifyQrToken(token, {
            secret: 'test-secret',
            now: Date.parse('2026-08-20T02:00:00Z'),
        })).toThrow('Expired or invalid QR payload');
    });

    it('keeps schema, bootstrap reconciliation, and migration aligned for P1.5 fields', () => {
        const schema = readFileSync('schema.sql', 'utf8');
        const migration = readFileSync('scripts/migrations/20260820_p15_security_authorization.sql', 'utf8');
        const server = readFileSync('server.cjs', 'utf8');

        expect(schema).toContain('CREATE TABLE IF NOT EXISTS order_handover_tokens');
        expect(schema).toContain('resolution_note TEXT');
        expect(schema).toContain('resolved_by UUID REFERENCES users(id)');
        expect(migration).toContain('ALTER TABLE disputes ADD COLUMN IF NOT EXISTS resolution_note TEXT');
        expect(migration).toContain('ALTER TABLE disputes ADD COLUMN IF NOT EXISTS resolved_by UUID');
        expect(server).toContain('async function ensureP15AuthorizationSchema()');
        expect(server).toContain('await ensureP15AuthorizationSchema();');
    });
});
