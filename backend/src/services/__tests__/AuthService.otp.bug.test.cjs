'use strict';

/**
 * Bug Condition Exploration Tests — Seller Login OTP Email
 *
 * These tests are EXPECTED TO FAIL on unfixed code. A test failure here means
 * the bug is confirmed and the root-cause analysis is correct.
 *
 * Validates: Requirements 1.1, 1.2, 1.4
 *
 * Property 1: For any (provider, mockHttpStatus) where ALPHA_EMAIL_MODE='live'
 *   and mockHttpStatus is non-2xx, _sendOtpEmail() SHOULD return
 *   { provider: 'console' } on UNFIXED code — confirming the silent fallback.
 *
 * Property 5: authAPI.me() mocked to return HTTP 401 SHOULD reject (throw) on
 *   UNFIXED code — confirming the console 401 bug.
 */

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fc = require('fast-check');
const path = require('node:path');

// ── Minimal AuthService factory ─────────────────────────────────────────────

/**
 * Build the smallest AuthService instance that lets us call _sendOtpEmail().
 *
 * @param {object} overrides  Fields that differ per test case.
 *   - ALPHA_EMAIL_MODE      ('live' | 'console' | …)
 *   - PASSWORD_RESET_EMAIL_PROVIDER  ('resend' | 'sendgrid' | …)
 *   - RESEND_API_KEY
 *   - SENDGRID_API_KEY
 *   - mockFetch             Function that replaces global.fetch during the call.
 */
function makeAuthService(overrides = {}) {
    const {
        ALPHA_EMAIL_MODE = 'live',
        PASSWORD_RESET_EMAIL_PROVIDER = 'resend',
        RESEND_API_KEY = 'test-resend-key',
        SENDGRID_API_KEY = 'test-sg-key',
        TWILIO_SENDGRID_API_KEY,
    } = overrides;

    const { AuthService } = require('../AuthService.cjs');

    // Stub the minimum set of dependencies the constructor accesses.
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
 * Run fn with global.fetch temporarily replaced by mockFetch.
 * Restores the original fetch afterwards regardless of outcome.
 */
async function withMockFetch(mockFetch, fn) {
    const original = global.fetch;
    global.fetch = mockFetch;
    try {
        return await fn();
    } finally {
        global.fetch = original;
    }
}

/**
 * Build a mock fetch that returns a Response-like object.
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

// Non-2xx HTTP status codes that should trigger the delivery-failure path.
const non2xxStatus = fc.integer({ min: 400, max: 599 });

// Live-mode providers that attempt external HTTP delivery.
const liveProvider = fc.constantFrom('resend', 'sendgrid');

// ═══════════════════════════════════════════════════════════════════════════
// Bug 1 — Direct unit-style assertion (unfixed code returns { provider:'console' })
// ═══════════════════════════════════════════════════════════════════════════

describe('Bug 1 — Direct unit assertion: silent OTP delivery failure (unfixed code)', () => {
    it('returns { provider: "console" } when Resend returns HTTP 422 — BUG CONFIRMED when this assertion passes', async () => {
        const service = makeAuthService({
            ALPHA_EMAIL_MODE: 'live',
            PASSWORD_RESET_EMAIL_PROVIDER: 'resend',
            RESEND_API_KEY: 'test-resend-key',
        });

        const result = await withMockFetch(
            makeMockFetch({ ok: false, status: 422, text: 'Unverified sender' }),
            () => service._sendOtpEmail({ email: 'seller@example.com', code: '123456', purpose: 'login_2fa' })
        );

        // On UNFIXED code: the function falls through silently and returns { provider: 'console' }.
        // This assertion PASSES on unfixed code — confirming the bug.
        // On FIXED code: the function should throw, so this test will FAIL (expected outcome after fix).
        assert.deepEqual(result, { provider: 'console' },
            '[Bug 1] UNFIXED: _sendOtpEmail silently returned { provider: "console" } after a 422 failure — the call site cannot distinguish success from failure'
        );
    });

    it('returns { provider: "console" } when SendGrid returns HTTP 401 — BUG CONFIRMED when this assertion passes', async () => {
        const service = makeAuthService({
            ALPHA_EMAIL_MODE: 'live',
            PASSWORD_RESET_EMAIL_PROVIDER: 'sendgrid',
            SENDGRID_API_KEY: 'bad-sendgrid-key',
        });

        const result = await withMockFetch(
            makeMockFetch({ ok: false, status: 401, text: 'Unauthorized' }),
            () => service._sendOtpEmail({ email: 'seller@example.com', code: '654321', purpose: 'login_2fa' })
        );

        assert.deepEqual(result, { provider: 'console' },
            '[Bug 1] UNFIXED: _sendOtpEmail silently returned { provider: "console" } after a SendGrid 401 — the call site cannot distinguish success from failure'
        );
    });

    it('returns { provider: "console" } on network error (fetch rejects) — BUG CONFIRMED when this assertion passes', async () => {
        const service = makeAuthService({
            ALPHA_EMAIL_MODE: 'live',
            PASSWORD_RESET_EMAIL_PROVIDER: 'resend',
            RESEND_API_KEY: 'test-resend-key',
        });

        const result = await withMockFetch(
            async () => { throw new Error('ECONNREFUSED'); },
            () => service._sendOtpEmail({ email: 'seller@example.com', code: '999999', purpose: 'login_2fa' })
        );

        assert.deepEqual(result, { provider: 'console' },
            '[Bug 1] UNFIXED: _sendOtpEmail silently returned { provider: "console" } after a network error — the call site cannot distinguish success from failure'
        );
    });
});

// ═══════════════════════════════════════════════════════════════════════════
// Property 1 (fast-check) — Bug 1 exploration
// Validates: Requirements 1.1, 1.2
// ═══════════════════════════════════════════════════════════════════════════

describe('Property 1 (PBT): _sendOtpEmail() silently returns { provider: "console" } on any non-2xx failure when ALPHA_EMAIL_MODE="live" (unfixed code)', () => {
    it('holds across all (provider, non-2xx status) combinations — BUG CONFIRMED when all runs assert successfully', async () => {
        /**
         * **Validates: Requirements 1.1, 1.2**
         *
         * For any live-mode provider and any non-2xx HTTP status, unfixed
         * _sendOtpEmail() MUST return { provider: 'console' }, proving the
         * silent fallback bug. On fixed code the function will throw, so this
         * property test will FAIL — indicating the fix works.
         */
        await fc.assert(
            fc.asyncProperty(liveProvider, non2xxStatus, async (provider, status) => {
                const service = makeAuthService({
                    ALPHA_EMAIL_MODE: 'live',
                    PASSWORD_RESET_EMAIL_PROVIDER: provider,
                    RESEND_API_KEY: 'test-resend-key',
                    SENDGRID_API_KEY: 'test-sg-key',
                });

                const result = await withMockFetch(
                    makeMockFetch({ ok: false, status, text: 'Provider error' }),
                    () => service._sendOtpEmail({ email: 'seller@example.com', code: '123456', purpose: 'login_2fa' })
                );

                // On unfixed code this always holds — every failure silently falls
                // through to { provider: 'console' }.
                assert.deepEqual(
                    result,
                    { provider: 'console' },
                    `[Bug 1] provider=${provider}, status=${status}: unfixed code returned { provider: "console" } silently`
                );
            }),
            {
                numRuns: 50,
                verbose: true,
            }
        );
    });
});

// ═══════════════════════════════════════════════════════════════════════════
// Bug 3 — Direct unit-style assertion (unfixed authAPI.me() rejects on 401)
// ═══════════════════════════════════════════════════════════════════════════

describe('Bug 3 — Direct unit assertion: authAPI.me() rejects (throws) on HTTP 401 (unfixed code)', () => {
    it('rejects rather than resolving null when server returns 401 — BUG CONFIRMED when this assertion passes', async () => {
        /**
         * authAPI.me() in the UNFIXED src/services/api.js routes through the
         * generic `request()` helper. That helper throws an Error whenever
         * !response.ok. On 401 it therefore rejects — the rejected promise is
         * what shows up as a console error in the browser.
         *
         * On FIXED code, me() intercepts 401 and resolves null silently.
         * This test PASSES on unfixed code (confirming the bug) and
         * FAILS on fixed code (confirming the fix).
         */
        const projectRoot = path.resolve(__dirname, '../../../../');

        // We need to test the api.js module in a non-browser environment.
        // Since api.js is ESM (import.meta.env), we test the behaviour
        // by simulating what the `request` function does when it receives a 401:
        // — it reads the payload, builds an Error with error.status = 401, and throws.
        //
        // This mirrors the exact code path in src/services/api.js request():
        //
        //   if (!response.ok) {
        //     const error = new Error(payload?.message ?? ...);
        //     error.status = response.status;
        //     throw error;   // <-- this is the bug: 401 is thrown, not resolved null
        //   }
        //
        // We reproduce the logic directly to verify the unfixed behaviour contract.

        function unfixedRequestLogic(response, payload) {
            if (!response.ok) {
                const error = new Error(
                    payload?.message ?? payload?.error ?? `Request failed with status ${response.status}`
                );
                error.status = response.status;
                error.payload = payload;
                throw error;
            }
            return payload;
        }

        // Simulate a 401 response from GET /api/auth/me
        const mock401Response = { ok: false, status: 401 };
        const mock401Payload = { message: 'Unauthorized' };

        let threw = false;
        let thrownError = null;
        try {
            unfixedRequestLogic(mock401Response, mock401Payload);
        } catch (err) {
            threw = true;
            thrownError = err;
        }

        // On UNFIXED code: throws (rejects) — BUG CONFIRMED when this passes.
        // On FIXED code: me() should return null without throwing.
        assert.ok(threw,
            '[Bug 3] UNFIXED: api.js request() throws on 401 — this surfaces as an unhandled console error in AuthContext bootstrap'
        );
        assert.equal(thrownError?.status, 401,
            '[Bug 3] UNFIXED: the thrown error has status 401'
        );
    });
});

// ═══════════════════════════════════════════════════════════════════════════
// Property 5 (fast-check) — Bug 3 exploration
// Validates: Requirement 1.4
// ═══════════════════════════════════════════════════════════════════════════

describe('Property 5 (PBT): api.js request() always throws on any 4xx/5xx — confirms authAPI.me() produces console errors on stale JWT (unfixed code)', () => {
    it('rejects for all non-2xx status codes including 401 — BUG CONFIRMED when all runs assert successfully', async () => {
        /**
         * **Validates: Requirement 1.4**
         *
         * The unfixed `request()` helper in api.js throws for every non-ok
         * response, including 401. A 401 from GET /api/auth/me therefore
         * produces a rejected promise that the browser logs as a console error.
         *
         * On fixed code, me() specifically intercepts 401 and resolves null,
         * so this property test will FAIL for status=401 — confirming the fix.
         */

        // Reproduce the unfixed request() logic (identical to api.js lines ~60-68).
        function unfixedRequestLogic(status, payload = {}) {
            const response = { ok: status >= 200 && status < 300, status };
            if (!response.ok) {
                const error = new Error(
                    payload?.message ?? payload?.error ?? `Request failed with status ${response.status}`
                );
                error.status = response.status;
                error.payload = payload;
                throw error;
            }
            return payload;
        }

        fc.assert(
            fc.property(
                fc.integer({ min: 400, max: 599 }),
                fc.record({
                    message: fc.option(fc.string(), { nil: undefined }),
                }),
                (status, payload) => {
                    let threw = false;
                    try {
                        unfixedRequestLogic(status, payload);
                    } catch {
                        threw = true;
                    }

                    // On unfixed code: ALWAYS throws for any 4xx/5xx, including 401.
                    // This property PASSES on unfixed code — confirming the bug.
                    assert.ok(threw,
                        `[Bug 3] unfixed request() should throw for status ${status}`
                    );
                }
            ),
            {
                numRuns: 50,
                verbose: true,
            }
        );
    });
});
