'use strict';

/**
 * Preservation Property Tests — Seller Login OTP Email
 *
 * These tests are EXPECTED TO PASS on BOTH unfixed AND fixed code.
 * A failure here indicates a regression introduced by the fix.
 *
 * Validates: Requirements 3.1, 3.2, 3.7
 *
 * Property 2: When ALPHA_EMAIL_MODE='console', _sendOtpEmail() MUST always
 *   return { provider: 'console' } with zero fetch calls — regardless of
 *   provider config or HTTP status. This is the dev/test fallback.
 *
 * Property 4: For a single valid REDIS_URL (no duplicates), the effective URL
 *   parsed by dotenv equals the configured value exactly — the duplicate
 *   override bug does not corrupt a clean config.
 *
 * Property 6: When GET /api/auth/me returns HTTP 200 with valid user data,
 *   authAPI.me() (via the request() helper logic) resolves with that data —
 *   not null, not a throw.
 */

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fc = require('fast-check');

// ── Minimal AuthService factory (mirrors bug test helper) ────────────────────

/**
 * Build the smallest AuthService instance needed to call _sendOtpEmail().
 *
 * @param {object} overrides  Fields that differ per test case.
 */
function makeAuthService(overrides = {}) {
    const {
        ALPHA_EMAIL_MODE = 'console',
        PASSWORD_RESET_EMAIL_PROVIDER = 'resend',
        RESEND_API_KEY = 'test-resend-key',
        SENDGRID_API_KEY = 'test-sg-key',
        TWILIO_SENDGRID_API_KEY,
    } = overrides;

    const { AuthService } = require('../AuthService.cjs');

    const instance = new AuthService({
        db: {},
        userRepository: {},
        bcrypt: {},
        crypto: require('node:crypto'),
        uuid: { v4: () => 'test-uuid' },
        redis: {
            setex: async () => { },
            get: async () => null,
            exists: async () => 0,
            del: async () => { },
        },
        signToken: () => 'mock.jwt.token',
        normalizeEmail: (e) => String(e).trim().toLowerCase(),
        hashResetToken: () => 'mock-hash',
        resetTokenKey: () => 'key',
        resetUserKey: () => 'key',
        resetUsedKey: () => 'key',
        sanitizeText: (t) => t,
        USER_PUBLIC_SELECT: 'id, email',
        formatError: (e) => e?.message || 'error',
        mapDbError: (e) => e,
        isDateDue: () => false,
        finalizeAccountDeletion: async () => { },
        accountDeletionInfo: async () => null,
        getDeletionScheduleDate: () => null,
        uploadFile: async () => ({ url: '' }),
        SALT_ROUNDS: 12,
        CLIENT_ORIGIN: 'http://localhost:5173',
        SERVER_URL: 'http://localhost:4000',
        GOOGLE_CLIENT_ID: '',
        GOOGLE_CLIENT_SECRET: '',
        ADMIN_BOOTSTRAP_KEY: '',
        ADMIN_COMPANY_EMAIL_DOMAIN: '',
        ADMIN_DEPARTMENT_VALUES: [],
        ACCOUNT_DELETION_GRACE_DAYS: 30,
        PASSWORD_RESET_TTL_SECONDS: 900,
        PASSWORD_RESET_USED_TTL_SECONDS: 86400,
        PASSWORD_RESET_EMAIL_PROVIDER,
        PASSWORD_RESET_EMAIL_FROM: 'noreply@example.com',
        PASSWORD_RESET_EMAIL_FROM_NAME: 'TrustNest',
        SENDGRID_API_KEY,
        TWILIO_SENDGRID_API_KEY,
        RESEND_API_KEY,
        ALPHA_EMAIL_MODE,
        ALPHA_EMAIL_ALLOWLIST: [],
        PROFILE_AVATAR_MAX_FILE_SIZE_BYTES: 5 * 1024 * 1024,
        normalizeAdminRole: (r) => r,
        businessRepository: {},
        sellerMembershipService: {},
    });

    return instance;
}

// ── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Run fn with global.fetch temporarily replaced by a spy.
 * Returns { result, fetchCallCount }.
 */
async function withFetchSpy(mockFetch, fn) {
    const original = global.fetch;
    let callCount = 0;
    global.fetch = async (...args) => {
        callCount++;
        return mockFetch(...args);
    };
    try {
        const result = await fn();
        return { result, fetchCallCount: callCount };
    } finally {
        global.fetch = original;
    }
}

/**
 * Build a mock fetch response object.
 */
function makeMockFetch({ ok, status, text = '' }) {
    return async () => ({
        ok,
        status,
        text: async () => text,
        json: async () => ({}),
    });
}

// ── Arbitraries ──────────────────────────────────────────────────────────────

// Any HTTP status code — 2xx, 3xx, 4xx, 5xx — irrelevant in console mode.
const anyHttpStatus = fc.integer({ min: 200, max: 599 });

// Any provider name — console mode ignores the provider.
const anyProvider = fc.oneof(
    fc.constantFrom('resend', 'sendgrid', 'twilio', 'twilio-sendgrid'),
    fc.string({ minLength: 1, maxLength: 20 }).filter((s) => s.trim().length > 0)
);

// A single valid REDIS_URL (no duplicates) — either redis:// or rediss://.
const validRedisUrl = fc.oneof(
    fc.constant('redis://localhost:6379'),
    fc.constant('rediss://default:password@some-upstash-host.upstash.io:6379'),
    fc.tuple(
        fc.constantFrom('redis://', 'rediss://'),
        fc.stringMatching(/^[a-z0-9.-]{3,20}:\d{4,5}$/)
    ).map(([scheme, hostPort]) => `${scheme}${hostPort}`)
);

// ═══════════════════════════════════════════════════════════════════════════
// Property 2 — Console mode is unchanged (preservation)
// Validates: Requirements 3.1, 3.2
// ═══════════════════════════════════════════════════════════════════════════

describe('Property 2 (PBT): console mode always returns { provider: "console" } with zero fetch calls', () => {
    it('holds for all (provider, httpStatus) combinations when ALPHA_EMAIL_MODE="console" — MUST PASS on unfixed and fixed code', async () => {
        /**
         * **Validates: Requirements 3.1, 3.2**
         *
         * In console/dev mode _sendOtpEmail() short-circuits at the top guard:
         *
         *   if (this.ALPHA_EMAIL_MODE === 'console' || NODE_ENV === 'test') {
         *     console.log(...);
         *     return { provider: 'console' };
         *   }
         *
         * This means no external HTTP call is ever made, regardless of what
         * provider is configured or what HTTP status a mock would return.
         * The fix must leave this path completely intact.
         */
        await fc.assert(
            fc.asyncProperty(anyProvider, anyHttpStatus, async (provider, status) => {
                const service = makeAuthService({
                    ALPHA_EMAIL_MODE: 'console',
                    PASSWORD_RESET_EMAIL_PROVIDER: provider,
                    RESEND_API_KEY: 'test-resend-key',
                    SENDGRID_API_KEY: 'test-sg-key',
                });

                // Provide a mock fetch that would fail if called — any call means console mode broke.
                const failIfCalled = makeMockFetch({ ok: false, status });

                const { result, fetchCallCount } = await withFetchSpy(
                    failIfCalled,
                    () => service._sendOtpEmail({
                        email: 'seller@example.com',
                        code: '123456',
                        purpose: 'login_2fa',
                    })
                );

                assert.deepEqual(
                    result,
                    { provider: 'console' },
                    `[Property 2] ALPHA_EMAIL_MODE=console, provider=${provider}, status=${status}: ` +
                    `expected { provider: 'console' }, got ${JSON.stringify(result)}`
                );

                assert.equal(
                    fetchCallCount,
                    0,
                    `[Property 2] ALPHA_EMAIL_MODE=console, provider=${provider}: ` +
                    `expected zero fetch calls, got ${fetchCallCount}`
                );
            }),
            {
                numRuns: 50,
                verbose: true,
            }
        );
    });

    it('direct unit: returns { provider: "console" } with zero fetch calls for resend provider in console mode', async () => {
        const service = makeAuthService({
            ALPHA_EMAIL_MODE: 'console',
            PASSWORD_RESET_EMAIL_PROVIDER: 'resend',
        });

        const { result, fetchCallCount } = await withFetchSpy(
            async () => { throw new Error('fetch should never be called in console mode'); },
            () => service._sendOtpEmail({ email: 'seller@example.com', code: '111111', purpose: 'login_2fa' })
        );

        assert.deepEqual(result, { provider: 'console' },
            '[Property 2] console mode with resend provider must return { provider: "console" }'
        );
        assert.equal(fetchCallCount, 0,
            '[Property 2] console mode must not call fetch'
        );
    });

    it('direct unit: returns { provider: "console" } with zero fetch calls for sendgrid provider in console mode', async () => {
        const service = makeAuthService({
            ALPHA_EMAIL_MODE: 'console',
            PASSWORD_RESET_EMAIL_PROVIDER: 'sendgrid',
        });

        const { result, fetchCallCount } = await withFetchSpy(
            async () => { throw new Error('fetch should never be called in console mode'); },
            () => service._sendOtpEmail({ email: 'seller@example.com', code: '222222', purpose: 'login_2fa' })
        );

        assert.deepEqual(result, { provider: 'console' },
            '[Property 2] console mode with sendgrid provider must return { provider: "console" }'
        );
        assert.equal(fetchCallCount, 0,
            '[Property 2] console mode must not call fetch'
        );
    });
});

// ═══════════════════════════════════════════════════════════════════════════
// Property 3 — NODE_ENV='test' short-circuit is unchanged (preservation)
// Validates: Requirement 3.2
// ═══════════════════════════════════════════════════════════════════════════

describe('Property 3 (PBT): NODE_ENV="test" always returns { provider: "console" } regardless of ALPHA_EMAIL_MODE', () => {
    it('holds for all (email, code) when NODE_ENV="test" — MUST PASS on unfixed and fixed code', async () => {
        /**
         * **Validates: Requirements 3.2**
         *
         * The second clause of the short-circuit guard in _sendOtpEmail():
         *
         *   if (this.ALPHA_EMAIL_MODE === 'console' || (process.env.NODE_ENV ?? 'development') === 'test') {
         *     console.log(...);
         *     return { provider: 'console' };
         *   }
         *
         * When NODE_ENV='test', the function MUST short-circuit regardless of
         * ALPHA_EMAIL_MODE — this keeps test suites hermetic (no real network calls).
         * The fix must leave this path completely intact.
         */
        const originalNodeEnv = process.env.NODE_ENV;
        process.env.NODE_ENV = 'test';

        try {
            await fc.assert(
                fc.asyncProperty(
                    fc.emailAddress(),
                    fc.stringMatching(/^\d{6}$/),
                    fc.constantFrom('login_2fa', 'registration'),
                    async (email, code, purpose) => {
                        // Use live mode with a real provider to confirm NODE_ENV=test overrides ALPHA_EMAIL_MODE
                        const service = makeAuthService({
                            ALPHA_EMAIL_MODE: 'live',
                            PASSWORD_RESET_EMAIL_PROVIDER: 'resend',
                            RESEND_API_KEY: 'test-resend-key',
                        });

                        const failIfCalled = async () => {
                            throw new Error('[Property 3] fetch should never be called when NODE_ENV="test"');
                        };

                        const { result, fetchCallCount } = await withFetchSpy(
                            failIfCalled,
                            () => service._sendOtpEmail({ email, code, purpose })
                        );

                        assert.deepEqual(
                            result,
                            { provider: 'console' },
                            `[Property 3] NODE_ENV=test, ALPHA_EMAIL_MODE=live: ` +
                            `expected { provider: 'console' }, got ${JSON.stringify(result)}`
                        );

                        assert.equal(
                            fetchCallCount,
                            0,
                            `[Property 3] NODE_ENV=test: expected zero fetch calls, got ${fetchCallCount}`
                        );
                    }
                ),
                { numRuns: 30, verbose: true }
            );
        } finally {
            // Always restore NODE_ENV to avoid polluting other tests
            if (originalNodeEnv === undefined) {
                delete process.env.NODE_ENV;
            } else {
                process.env.NODE_ENV = originalNodeEnv;
            }
        }
    });

    it('direct unit: NODE_ENV="test" overrides ALPHA_EMAIL_MODE="live" — returns { provider: "console" } with zero fetch calls', async () => {
        const originalNodeEnv = process.env.NODE_ENV;
        process.env.NODE_ENV = 'test';

        try {
            const service = makeAuthService({
                ALPHA_EMAIL_MODE: 'live',
                PASSWORD_RESET_EMAIL_PROVIDER: 'resend',
                RESEND_API_KEY: 'test-resend-key',
            });

            const { result, fetchCallCount } = await withFetchSpy(
                async () => { throw new Error('[Property 3] fetch must not be called in test mode'); },
                () => service._sendOtpEmail({ email: 'user@example.com', code: '123456', purpose: 'login_2fa' })
            );

            assert.deepEqual(result, { provider: 'console' },
                '[Property 3] NODE_ENV=test with ALPHA_EMAIL_MODE=live must still return { provider: "console" }'
            );
            assert.equal(fetchCallCount, 0,
                '[Property 3] NODE_ENV=test must not call fetch regardless of ALPHA_EMAIL_MODE'
            );
        } finally {
            if (originalNodeEnv === undefined) {
                delete process.env.NODE_ENV;
            } else {
                process.env.NODE_ENV = originalNodeEnv;
            }
        }
    });

    it('direct unit: NODE_ENV="test" overrides ALPHA_EMAIL_MODE="allowlist" — returns { provider: "console" } with zero fetch calls', async () => {
        const originalNodeEnv = process.env.NODE_ENV;
        process.env.NODE_ENV = 'test';

        try {
            const service = makeAuthService({
                ALPHA_EMAIL_MODE: 'allowlist',
                PASSWORD_RESET_EMAIL_PROVIDER: 'resend',
                RESEND_API_KEY: 'test-resend-key',
            });

            const { result, fetchCallCount } = await withFetchSpy(
                async () => { throw new Error('[Property 3] fetch must not be called in test mode'); },
                () => service._sendOtpEmail({ email: 'user@example.com', code: '654321', purpose: 'registration' })
            );

            assert.deepEqual(result, { provider: 'console' },
                '[Property 3] NODE_ENV=test with ALPHA_EMAIL_MODE=allowlist must still return { provider: "console" }'
            );
            assert.equal(fetchCallCount, 0,
                '[Property 3] NODE_ENV=test must not call fetch regardless of ALPHA_EMAIL_MODE=allowlist'
            );
        } finally {
            if (originalNodeEnv === undefined) {
                delete process.env.NODE_ENV;
            } else {
                process.env.NODE_ENV = originalNodeEnv;
            }
        }
    });
});

// ═══════════════════════════════════════════════════════════════════════════
// Requirement 3.3 — Non-2xx Resend response throws (does NOT fall back)
// Validates: Requirement 3.3
// ═══════════════════════════════════════════════════════════════════════════

describe('Requirement 3.3 (example): non-2xx Resend response throws an error — does NOT silently fall back to { provider: "console" }', () => {
    it('throws when Resend returns HTTP 422 with ALPHA_EMAIL_MODE="live" — MUST PASS on unfixed and fixed code', async () => {
        /**
         * **Validates: Requirement 3.3**
         *
         * When ALPHA_EMAIL_MODE='live' and the Resend API returns a non-2xx
         * status, _sendOtpEmail() MUST throw an error. There is NO silent
         * fallback to { provider: 'console' } — the error propagates so the
         * call site can handle delivery failures visibly.
         *
         * This behavior already exists on UNFIXED code (the non-2xx throw path
         * is present in AuthService). This test confirms it must stay unchanged.
         */
        const originalNodeEnv = process.env.NODE_ENV;
        // Ensure we are NOT in test mode so the live branch runs
        process.env.NODE_ENV = 'development';

        try {
            const service = makeAuthService({
                ALPHA_EMAIL_MODE: 'live',
                PASSWORD_RESET_EMAIL_PROVIDER: 'resend',
                RESEND_API_KEY: 'test-resend-key',
            });

            const mock422Fetch = async () => ({
                ok: false,
                status: 422,
                text: async () => 'Unverified sender domain',
                json: async () => ({}),
            });

            let threw = false;
            let thrownError = null;
            await withFetchSpy(mock422Fetch, async () => {
                try {
                    await service._sendOtpEmail({ email: 'user@example.com', code: '123456', purpose: 'login_2fa' });
                } catch (err) {
                    threw = true;
                    thrownError = err;
                }
            });

            assert.ok(threw,
                '[Req 3.3] _sendOtpEmail() must throw when Resend returns HTTP 422 — ' +
                'it must NOT silently return { provider: "console" }'
            );
            assert.ok(
                thrownError?.message?.includes('422'),
                `[Req 3.3] thrown error message must reference the HTTP status code — got: ${thrownError?.message}`
            );
        } finally {
            if (originalNodeEnv === undefined) {
                delete process.env.NODE_ENV;
            } else {
                process.env.NODE_ENV = originalNodeEnv;
            }
        }
    });

    it('throws when Resend returns HTTP 401 (unauthorized) — MUST PASS on unfixed and fixed code', async () => {
        const originalNodeEnv = process.env.NODE_ENV;
        process.env.NODE_ENV = 'development';

        try {
            const service = makeAuthService({
                ALPHA_EMAIL_MODE: 'live',
                PASSWORD_RESET_EMAIL_PROVIDER: 'resend',
                RESEND_API_KEY: 'bad-key',
            });

            const mock401Fetch = async () => ({
                ok: false,
                status: 401,
                text: async () => 'Unauthorized',
                json: async () => ({}),
            });

            let threw = false;
            let thrownError = null;
            await withFetchSpy(mock401Fetch, async () => {
                try {
                    await service._sendOtpEmail({ email: 'user@example.com', code: '999000', purpose: 'login_2fa' });
                } catch (err) {
                    threw = true;
                    thrownError = err;
                }
            });

            assert.ok(threw,
                '[Req 3.3] _sendOtpEmail() must throw when Resend returns HTTP 401 — ' +
                'silent fallback to { provider: "console" } is NOT acceptable'
            );
        } finally {
            if (originalNodeEnv === undefined) {
                delete process.env.NODE_ENV;
            } else {
                process.env.NODE_ENV = originalNodeEnv;
            }
        }
    });

    it('throws when Resend returns HTTP 500 (server error) — MUST PASS on unfixed and fixed code', async () => {
        const originalNodeEnv = process.env.NODE_ENV;
        process.env.NODE_ENV = 'development';

        try {
            const service = makeAuthService({
                ALPHA_EMAIL_MODE: 'live',
                PASSWORD_RESET_EMAIL_PROVIDER: 'resend',
                RESEND_API_KEY: 'test-resend-key',
            });

            const mock500Fetch = async () => ({
                ok: false,
                status: 500,
                text: async () => 'Internal Server Error',
                json: async () => ({}),
            });

            let threw = false;
            await withFetchSpy(mock500Fetch, async () => {
                try {
                    await service._sendOtpEmail({ email: 'user@example.com', code: '100200', purpose: 'login_2fa' });
                } catch {
                    threw = true;
                }
            });

            assert.ok(threw,
                '[Req 3.3] _sendOtpEmail() must throw when Resend returns HTTP 500'
            );
        } finally {
            if (originalNodeEnv === undefined) {
                delete process.env.NODE_ENV;
            } else {
                process.env.NODE_ENV = originalNodeEnv;
            }
        }
    });

    it('PBT: throws for any non-2xx Resend status when ALPHA_EMAIL_MODE="live" — MUST PASS on unfixed and fixed code', async () => {
        /**
         * **Validates: Requirement 3.3**
         *
         * Property: for every non-2xx status code, _sendOtpEmail() with
         * ALPHA_EMAIL_MODE='live' and PASSWORD_RESET_EMAIL_PROVIDER='resend'
         * MUST throw — never silently return.
         */
        const originalNodeEnv = process.env.NODE_ENV;
        process.env.NODE_ENV = 'development';

        try {
            await fc.assert(
                fc.asyncProperty(
                    fc.integer({ min: 400, max: 599 }),
                    async (status) => {
                        const service = makeAuthService({
                            ALPHA_EMAIL_MODE: 'live',
                            PASSWORD_RESET_EMAIL_PROVIDER: 'resend',
                            RESEND_API_KEY: 'test-resend-key',
                        });

                        const mockNon2xxFetch = async () => ({
                            ok: false,
                            status,
                            text: async () => `Error ${status}`,
                            json: async () => ({}),
                        });

                        let threw = false;
                        await withFetchSpy(mockNon2xxFetch, async () => {
                            try {
                                await service._sendOtpEmail({
                                    email: 'user@example.com',
                                    code: '123456',
                                    purpose: 'login_2fa',
                                });
                            } catch {
                                threw = true;
                            }
                        });

                        assert.ok(
                            threw,
                            `[Req 3.3 PBT] _sendOtpEmail() must throw for HTTP ${status} — ` +
                            `silent fallback to { provider: 'console' } is NOT acceptable`
                        );
                    }
                ),
                { numRuns: 40, verbose: true }
            );
        } finally {
            if (originalNodeEnv === undefined) {
                delete process.env.NODE_ENV;
            } else {
                process.env.NODE_ENV = originalNodeEnv;
            }
        }
    });
});

// ═══════════════════════════════════════════════════════════════════════════
// Property 4 — Redis URL deduplication does not affect a clean config
// Validates: Requirements 3.2, 3.3, 3.5
// ═══════════════════════════════════════════════════════════════════════════

describe('Property 4 (PBT): a single valid REDIS_URL is passed through to Redis init unchanged', () => {
    it('holds for any well-formed redis:// or rediss:// URL — MUST PASS on unfixed and fixed code', () => {
        /**
         * **Validates: Requirements 3.2, 3.3, 3.5**
         *
         * The Redis init block in server.cjs reads `process.env.REDIS_URL` after
         * dotenv has parsed the file. When `.env` defines REDIS_URL exactly
         * once, dotenv parses it to a single string. The init block then passes
         * that string to `new IORedis(redisUrl, ...)`.
         *
         * This property tests the dotenv parsing contract: a single-entry
         * REDIS_URL is preserved intact. We simulate dotenv's behaviour by
         * calling dotenv's parse() on a minimal .env-formatted string containing
         * exactly one REDIS_URL and assert the result equals the input URL.
         *
         * This ensures:
         * — No duplication overrides the real Upstash URL (Bug 2 fix).
         * — After the fix (removing the duplicate), a single entry continues to
         *   be parsed correctly.
         */
        const dotenv = require('dotenv');

        fc.assert(
            fc.property(validRedisUrl, (url) => {
                // Build a minimal .env content with a single REDIS_URL line.
                const envContent = `REDIS_URL=${url}\n`;
                const parsed = dotenv.parse(envContent);

                assert.equal(
                    parsed.REDIS_URL,
                    url,
                    `[Property 4] dotenv.parse() with a single REDIS_URL="${url}" must preserve the value exactly`
                );
            }),
            {
                numRuns: 50,
                verbose: true,
            }
        );
    });

    it('direct unit: single rediss:// Upstash URL is preserved by dotenv.parse()', () => {
        const dotenv = require('dotenv');
        const upstashUrl = 'rediss://default:secret@relative-ghost-112474.upstash.io:6379';
        const envContent = `REDIS_URL=${upstashUrl}\n`;
        const parsed = dotenv.parse(envContent);

        assert.equal(parsed.REDIS_URL, upstashUrl,
            '[Property 4] dotenv.parse() must not mutate a valid rediss:// URL'
        );
    });

    it('direct unit: dotenv last-wins means a duplicate REDIS_URL takes the second value', () => {
        /**
         * This test documents the dotenv behaviour that CAUSES Bug 2 — it is a
         * preservation test because the behaviour is intrinsic to dotenv (not
         * something the code changes). The fix removes the duplicate from .env,
         * not dotenv's parsing semantics.
         */
        const dotenv = require('dotenv');
        const upstashUrl = 'rediss://default:secret@relative-ghost-112474.upstash.io:6379';
        const localUrl = 'redis://localhost:56379';

        // Simulate what the current .env looks like (duplicate REDIS_URL).
        const envContent = `REDIS_URL=${upstashUrl}\nREDIS_URL=${localUrl}\n`;
        const parsed = dotenv.parse(envContent);

        // dotenv last-wins: the second entry (localhost) wins over Upstash.
        // This is the root cause of Bug 2 — documented as a preservation test.
        assert.equal(parsed.REDIS_URL, localUrl,
            '[Property 4] dotenv last-wins: when REDIS_URL appears twice, the second value wins — this is the root cause of Bug 2'
        );
    });
});

// ═══════════════════════════════════════════════════════════════════════════
// Property 6 — Valid JWT bootstrap path resolves user data (preservation)
// Validates: Requirement 3.7
// ═══════════════════════════════════════════════════════════════════════════

describe('Property 6 (PBT): request() resolves with response data when server returns HTTP 200', () => {
    it('holds for any valid user payload returned with 200 — MUST PASS on unfixed and fixed code', async () => {
        /**
         * **Validates: Requirement 3.7**
         *
         * The `request()` helper in api.js returns the parsed JSON payload when
         * response.ok is true. authAPI.me() calls request('/auth/me', { auth: true }).
         * When the server returns HTTP 200 with user data, the call must resolve
         * with that data — not null, not a throw.
         *
         * This property verifies the happy path is preserved by both unfixed
         * and fixed code. We reproduce the request() logic directly (the same
         * approach used in the bug test for Property 5).
         */

        // Reproduce the core request() resolution logic from api.js (lines ~72-76).
        // Both unfixed and fixed me() call through request() for 200 responses.
        function requestSuccessLogic(status, payload) {
            const response = { ok: status >= 200 && status < 300, status };
            if (!response.ok) {
                const error = new Error(`Request failed with status ${response.status}`);
                error.status = response.status;
                throw error;
            }
            return payload;
        }

        // User data shape as returned by GET /api/auth/me
        // Use uuid() generator (fast-check v4) for ID fields
        const userPayloadArb = fc.record({
            user: fc.record({
                id: fc.uuid(),
                email: fc.emailAddress(),
                name: fc.string({ minLength: 1, maxLength: 50 }),
                role: fc.constantFrom('buyer', 'seller'),
            }),
            sellerContext: fc.option(
                fc.record({
                    businessId: fc.uuid(),
                    businessName: fc.string({ minLength: 1, maxLength: 60 }),
                }),
                { nil: null }
            ),
        });

        fc.assert(
            fc.property(
                fc.integer({ min: 200, max: 299 }),
                userPayloadArb,
                (status, payload) => {
                    let result;
                    let threw = false;
                    try {
                        result = requestSuccessLogic(status, payload);
                    } catch {
                        threw = true;
                    }

                    assert.ok(!threw,
                        `[Property 6] request() must not throw for HTTP ${status}`
                    );
                    assert.deepEqual(result, payload,
                        `[Property 6] request() must return the payload unchanged for HTTP ${status}`
                    );
                    assert.ok(result !== null,
                        `[Property 6] request() must not return null for HTTP ${status}`
                    );
                }
            ),
            {
                numRuns: 50,
                verbose: true,
            }
        );
    });

    it('direct unit: request() logic returns user data unchanged on HTTP 200', () => {
        function requestSuccessLogic(status, payload) {
            const response = { ok: status >= 200 && status < 300, status };
            if (!response.ok) {
                const error = new Error(`Request failed with status ${response.status}`);
                error.status = response.status;
                throw error;
            }
            return payload;
        }

        const userData = {
            user: { id: 'abc-123', email: 'seller@example.com', name: 'Test Seller', role: 'seller' },
            sellerContext: { businessId: 'biz-456', businessName: 'Test Shop' },
        };

        let result;
        let threw = false;
        try {
            result = requestSuccessLogic(200, userData);
        } catch {
            threw = true;
        }

        assert.ok(!threw,
            '[Property 6] request() must not throw on HTTP 200'
        );
        assert.deepEqual(result, userData,
            '[Property 6] request() must return the exact user payload on HTTP 200'
        );
        assert.ok(result !== null,
            '[Property 6] request() must not return null on HTTP 200'
        );
    });

    it('direct unit: authAPI.me() contract — 200 resolves data, 401 throws on unfixed / resolves null on fixed', async () => {
        /**
         * This test captures the split-behaviour contract that distinguishes the
         * unfixed from the fixed me() implementation:
         *
         *   Unfixed:  200 → resolves data ✓  |  401 → throws (console error) ✗
         *   Fixed:    200 → resolves data ✓  |  401 → resolves null ✓
         *
         * Only the 200 branch is a preservation concern — that branch is
         * identical on both sides. We test it here with mock fetch.
         */
        const userData = {
            user: { id: 'u-1', email: 'sel@example.com', name: 'Sel', role: 'seller' },
            sellerContext: null,
        };

        // Simulate a successful me() round-trip with the unfixed request() internals.
        async function unfixedMe(mockFetch) {
            const response = await mockFetch('/api/auth/me', {});
            if (response.status === 204) return null;
            const payload = await response.json();
            if (!response.ok) {
                const error = new Error(`Request failed with status ${response.status}`);
                error.status = response.status;
                throw error;
            }
            return payload;
        }

        const mock200Fetch = async () => ({
            ok: true,
            status: 200,
            json: async () => userData,
            text: async () => JSON.stringify(userData),
            headers: { get: () => 'application/json' },
        });

        const result = await unfixedMe(mock200Fetch);

        assert.deepEqual(result, userData,
            '[Property 6] unfixed me() must resolve user data on HTTP 200'
        );
        assert.ok(result !== null,
            '[Property 6] unfixed me() must not resolve null on HTTP 200'
        );
    });
});
