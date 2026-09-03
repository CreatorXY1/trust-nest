'use strict';

/**
 * Bug Condition Exploration Tests — Seller Email Verification Link
 *
 * These tests are EXPECTED TO FAIL on unfixed code. A test failure here means
 * the bug is confirmed and the root-cause analysis is correct.
 *
 * Validates: Requirements 1.2, 1.4
 *
 * Property 1 (THIS SPEC — seller-email-verification-link):
 *   For any userId where _sendEmailVerificationEmail() throws (missing
 *   RESEND_API_KEY, Resend non-2xx, or generic network error),
 *   requestEmailVerification(userId) SHOULD propagate the error (i.e., reject /
 *   throw) rather than resolving with { sent: false }.
 *
 *   On UNFIXED code: the catch block absorbs every thrown error and the method
 *   resolves with { verified: false, sent: false, message: '...' } — the test
 *   assertions that expect a throw will FAIL, confirming the bug.
 *
 * Sub-case (frontend defect §1.2–1.3):
 *   When _sendEmailVerificationEmail() returns { provider: 'console' }, the
 *   method resolves with { sent: false } and the frontend shows the green
 *   success banner. We confirm result.sent is false on unfixed code —
 *   this sub-case PASSES on unfixed code (the sent:false value is observable).
 */

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fc = require('fast-check');

// ── Minimal AuthService factory ─────────────────────────────────────────────

/**
 * Build the smallest AuthService instance that lets us call
 * requestEmailVerification(userId).
 *
 * @param {object} overrides  Fields that differ per test case.
 */
function makeAuthService(overrides = {}) {
    const {
        ALPHA_EMAIL_MODE = 'live',
        PASSWORD_RESET_EMAIL_PROVIDER = 'resend',
        RESEND_API_KEY = undefined, // absent by default — triggers the bug
        SENDGRID_API_KEY,
        user = {
            id: 'user-123',
            email: 'seller@example.com',
            role: 'seller',
            email_verified_at: null,
            email_verification_status: 'PENDING',
            deleted_at: null,
            deletion_scheduled_for: null,
        },
    } = overrides;

    const { AuthService } = require('../AuthService.cjs');

    const instance = new AuthService({
        db: {},
        userRepository: {
            findById: async () => user,
        },
        bcrypt: {},
        crypto: require('node:crypto'),
        uuid: { v4: () => 'test-uuid' },
        redis: {
            setex: async () => { },
            get: async () => null,
            getdel: async () => null,
            exists: async () => 0,
            del: async () => { },
        },
        signToken: () => 'mock.jwt.token',
        normalizeEmail: (e) => String(e).trim().toLowerCase(),
        hashResetToken: (t) => require('node:crypto').createHash('sha256').update(t).digest('hex'),
        resetTokenKey: (h) => `auth:password-reset:token:${h}`,
        resetUserKey: (id) => `auth:password-reset:user:${id}`,
        resetUsedKey: (h) => `auth:password-reset:used:${h}`,
        sanitizeText: (t) => t,
        USER_PUBLIC_SELECT: 'id, email, role, email_verified_at, email_verification_status',
        formatError: (e) => e?.message || 'error',
        mapDbError: (e) => e,
        isDateDue: () => false,
        finalizeAccountDeletion: async () => { },
        accountDeletionInfo: async () => null,
        getDeletionScheduleDate: () => null,
        uploadFile: async () => ({ url: '' }),
        SALT_ROUNDS: 12,
        CLIENT_ORIGIN: 'http://localhost:5173',
        SELLER_CLIENT_ORIGIN: 'http://localhost:5174',
        SERVER_URL: 'http://localhost:4000',
        GOOGLE_CLIENT_ID: '',
        GOOGLE_CLIENT_SECRET: '',
        ADMIN_BOOTSTRAP_KEY: '',
        ADMIN_COMPANY_EMAIL_DOMAIN: '',
        ADMIN_DEPARTMENT_VALUES: [],
        ACCOUNT_DELETION_GRACE_DAYS: 30,
        PASSWORD_RESET_TTL_SECONDS: 900,
        PASSWORD_RESET_USED_TTL_SECONDS: 86400,
        EMAIL_VERIFICATION_TTL_SECONDS: 86400,
        PASSWORD_RESET_EMAIL_PROVIDER,
        PASSWORD_RESET_EMAIL_FROM: 'noreply@example.com',
        PASSWORD_RESET_EMAIL_FROM_NAME: 'TrustNest',
        SENDGRID_API_KEY,
        TWILIO_SENDGRID_API_KEY: undefined,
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
 * Build a mock fetch that returns a Response-like object with a non-2xx status.
 */
function makeMockFetch({ ok, status, text = '', json = {} }) {
    return async () => ({
        ok,
        status,
        text: async () => text,
        json: async () => json,
        headers: { get: () => null },
    });
}

// ═══════════════════════════════════════════════════════════════════════════
// Bug Condition — Direct unit assertions
//
// Each test case triggers requestEmailVerification() with a delivery failure
// scenario and asserts that the method THROWS (rejects).
//
// On UNFIXED code: the catch block absorbs the error and the method RESOLVES
// with { sent: false } — these assertions FAIL, confirming the bug exists.
//
// Validates: Requirements 1.2, 1.4
// ═══════════════════════════════════════════════════════════════════════════

describe('Bug Condition — Direct unit: requestEmailVerification() silently swallows delivery errors (EXPECTED TO FAIL on unfixed code)', () => {

    it('Case 1 — missing RESEND_API_KEY: should throw but resolves with { sent: false } on unfixed code', async () => {
        /**
         * Bug condition: ALPHA_EMAIL_MODE=live, PASSWORD_RESET_EMAIL_PROVIDER=resend,
         * but RESEND_API_KEY is absent (not set in the Render dashboard).
         *
         * _sendEmailVerificationEmail() throws:
         *   "RESEND_API_KEY is required for resend provider"
         *
         * On UNFIXED code: the catch block catches the throw and sets
         * deliveryMode = 'email-failed', then the method resolves normally with
         * { verified: false, sent: false, message: '...' } → HTTP 200.
         * The frontend shows the green success banner.
         *
         * EXPECTED OUTCOME: Test FAILS on unfixed code because requestEmailVerification()
         * resolves instead of rejecting.
         *
         * Counterexample documented:
         *   requestEmailVerification('user-123') resolves with
         *   { verified: false, sent: false, message: 'Email verification is pending...' }
         *   when _sendEmailVerificationEmail() throws 'RESEND_API_KEY is required for resend provider'
         */
        const service = makeAuthService({
            ALPHA_EMAIL_MODE: 'live',
            PASSWORD_RESET_EMAIL_PROVIDER: 'resend',
            RESEND_API_KEY: undefined, // missing key — triggers the throw inside _sendEmailVerificationEmail
        });

        let resolved = false;
        let resolvedValue = null;
        let threw = false;
        let thrownError = null;

        try {
            resolvedValue = await withMockFetch(
                // fetch won't even be reached — the missing key throws before the HTTP call
                makeMockFetch({ ok: true, status: 200 }),
                () => service.requestEmailVerification('user-123')
            );
            resolved = true;
        } catch (err) {
            threw = true;
            thrownError = err;
        }

        // This assertion FAILS on unfixed code: resolved is true, threw is false.
        assert.ok(
            threw,
            `[Bug Condition - Case 1] UNFIXED: requestEmailVerification() RESOLVED instead of throwing. ` +
            `Counterexample: resolved value = ${JSON.stringify(resolvedValue)}. ` +
            `_sendEmailVerificationEmail() threw "RESEND_API_KEY is required for resend provider" ` +
            `but the catch block absorbed it and returned HTTP 200 with { sent: false }.`
        );
        assert.ok(
            !resolved,
            `[Bug Condition - Case 1] UNFIXED: the method should have thrown AuthServiceError(503) ` +
            `but instead resolved with ${JSON.stringify(resolvedValue)}`
        );
    });

    it('Case 2 — Resend non-2xx (401 Unauthorized): should throw but resolves with { sent: false } on unfixed code', async () => {
        /**
         * Bug condition: ALPHA_EMAIL_MODE=live, PASSWORD_RESET_EMAIL_PROVIDER=resend,
         * RESEND_API_KEY present but Resend returns HTTP 401 (invalid/expired key).
         *
         * _sendEmailVerificationEmail() throws after receiving the 401:
         *   "Resend error (401): Unauthorized"  (via _formatProviderError)
         *
         * On UNFIXED code: the catch block absorbs the throw and resolves
         * { verified: false, sent: false }.
         *
         * EXPECTED OUTCOME: Test FAILS on unfixed code.
         *
         * Counterexample documented:
         *   requestEmailVerification('user-123') resolves with { sent: false }
         *   when Resend returns HTTP 401
         */
        const service = makeAuthService({
            ALPHA_EMAIL_MODE: 'live',
            PASSWORD_RESET_EMAIL_PROVIDER: 'resend',
            RESEND_API_KEY: 'test-resend-key',
        });

        let resolved = false;
        let resolvedValue = null;
        let threw = false;

        try {
            resolvedValue = await withMockFetch(
                makeMockFetch({ ok: false, status: 401, text: 'Unauthorized' }),
                () => service.requestEmailVerification('user-123')
            );
            resolved = true;
        } catch (err) {
            threw = true;
        }

        // This assertion FAILS on unfixed code: the method resolves with { sent: false }.
        assert.ok(
            threw,
            `[Bug Condition - Case 2] UNFIXED: requestEmailVerification() RESOLVED instead of throwing. ` +
            `Counterexample: resolved value = ${JSON.stringify(resolvedValue)}. ` +
            `_sendEmailVerificationEmail() threw after Resend returned HTTP 401, ` +
            `but the catch block absorbed it and returned HTTP 200 with { sent: false }.`
        );
        assert.ok(!resolved);
    });

    it('Case 3 — generic network error (fetch rejects): should throw but resolves with { sent: false } on unfixed code', async () => {
        /**
         * Bug condition: ALPHA_EMAIL_MODE=live, PASSWORD_RESET_EMAIL_PROVIDER=resend,
         * RESEND_API_KEY present, but the fetch() call itself throws a network error.
         *
         * _sendEmailVerificationEmail() propagates the network error:
         *   TypeError: fetch failed
         *
         * On UNFIXED code: the catch block absorbs it and resolves { sent: false }.
         *
         * EXPECTED OUTCOME: Test FAILS on unfixed code.
         *
         * Counterexample documented:
         *   requestEmailVerification('user-123') resolves with { sent: false }
         *   when fetch throws TypeError('fetch failed')
         */
        const service = makeAuthService({
            ALPHA_EMAIL_MODE: 'live',
            PASSWORD_RESET_EMAIL_PROVIDER: 'resend',
            RESEND_API_KEY: 'test-resend-key',
        });

        let resolved = false;
        let resolvedValue = null;
        let threw = false;

        try {
            resolvedValue = await withMockFetch(
                async () => { throw new TypeError('fetch failed'); },
                () => service.requestEmailVerification('user-123')
            );
            resolved = true;
        } catch (err) {
            threw = true;
        }

        // This assertion FAILS on unfixed code: the method resolves with { sent: false }.
        assert.ok(
            threw,
            `[Bug Condition - Case 3] UNFIXED: requestEmailVerification() RESOLVED instead of throwing. ` +
            `Counterexample: resolved value = ${JSON.stringify(resolvedValue)}. ` +
            `_sendEmailVerificationEmail() threw TypeError('fetch failed'), ` +
            `but the catch block absorbed it and returned HTTP 200 with { sent: false }.`
        );
        assert.ok(!resolved);
    });

});

// ═══════════════════════════════════════════════════════════════════════════
// Property 1 (PBT — seller-email-verification-link):
// For the three concrete error cases (missing key, 401, network error),
// requestEmailVerification() MUST propagate the error (reject), not resolve.
//
// THESE TESTS ARE EXPECTED TO FAIL on unfixed code — failure confirms the bug.
// Validates: Requirements 1.2, 1.4
// ═══════════════════════════════════════════════════════════════════════════

describe('Property 1 (PBT): requestEmailVerification() must reject when _sendEmailVerificationEmail() throws — EXPECTED TO FAIL on unfixed code', () => {

    it('asserts rejection across all three error types — FAILS on unfixed code because catch block resolves instead of throwing', async () => {
        /**
         * **Validates: Requirements 1.2, 1.4**
         *
         * Scoped PBT: iterates over the three concrete bug-triggering scenarios.
         * For each, requestEmailVerification() should reject (throw). On UNFIXED
         * code it resolves with { sent: false } — the assertion fails and
         * fast-check reports the counterexample.
         *
         * Counter-example format:
         *   requestEmailVerification('user-123') resolves with
         *   { verified: false, sent: false, message: '...' }
         *   when _sendEmailVerificationEmail() threw <errorDescription>
         *
         * EXPECTED OUTCOME: FAILS on unfixed code (all three cases resolve).
         */

        // The three concrete error scenarios described in the spec.
        const errorScenarios = fc.constantFrom(
            {
                name: 'missing RESEND_API_KEY',
                RESEND_API_KEY: undefined,
                mockFetch: makeMockFetch({ ok: true, status: 200 }),
            },
            {
                name: 'Resend non-2xx (401)',
                RESEND_API_KEY: 'test-resend-key',
                mockFetch: makeMockFetch({ ok: false, status: 401, text: 'Unauthorized' }),
            },
            {
                name: 'network error (fetch rejects)',
                RESEND_API_KEY: 'test-resend-key',
                mockFetch: async () => { throw new TypeError('fetch failed'); },
            }
        );

        await fc.assert(
            fc.asyncProperty(errorScenarios, async (scenario) => {
                const service = makeAuthService({
                    ALPHA_EMAIL_MODE: 'live',
                    PASSWORD_RESET_EMAIL_PROVIDER: 'resend',
                    RESEND_API_KEY: scenario.RESEND_API_KEY,
                });

                let resolved = false;
                let resolvedValue = null;
                let threw = false;

                try {
                    resolvedValue = await withMockFetch(
                        scenario.mockFetch,
                        () => service.requestEmailVerification('user-123')
                    );
                    resolved = true;
                } catch {
                    threw = true;
                }

                // On unfixed code: resolves with { sent: false } → assertion fails.
                // fast-check will report the scenario as the counterexample.
                assert.ok(
                    threw,
                    `[Property 1] UNFIXED counterexample — scenario "${scenario.name}": ` +
                    `requestEmailVerification() RESOLVED with ${JSON.stringify(resolvedValue)} ` +
                    `instead of throwing. The catch block swallowed the delivery error.`
                );
                assert.ok(!resolved,
                    `[Property 1] UNFIXED: method should have thrown but resolved=true for scenario "${scenario.name}"`
                );
            }),
            {
                numRuns: 10,
                verbose: true,
            }
        );
    });

});

// ═══════════════════════════════════════════════════════════════════════════
// Frontend defect sub-case (bugfix.md §1.2–1.3):
// When _sendEmailVerificationEmail() returns { provider: 'console' } (console
// mode), requestEmailVerification() resolves with { sent: false } on BOTH
// unfixed and fixed code — confirming the frontend has no signal to avoid the
// green banner in this case.
//
// This sub-case PASSES on unfixed code (verifying the observable sent:false).
// After the frontend fix (task 3.2), SellerOnboardingPage guards the banner on
// result.sent — so result.sent being false in console mode will correctly
// trigger the error banner instead.
//
// Validates: Requirements 1.3 (frontend defect observable on unfixed code)
// ═══════════════════════════════════════════════════════════════════════════

describe('Frontend defect sub-case — console mode: result.sent is false, frontend shows misleading green banner (observable on unfixed code)', () => {

    it('console mode returns { sent: false } — confirming the frontend has no signal to avoid the green banner', async () => {
        /**
         * When ALPHA_EMAIL_MODE=console, _sendEmailVerificationEmail() returns
         * { provider: 'console' } without throwing. The method resolves with
         * { sent: false }. On UNFIXED SellerOnboardingPage, setMessage() is called
         * unconditionally, rendering the green banner despite no email being sent.
         *
         * This test PASSES on unfixed code (the sent:false is observable).
         * After the frontend fix in task 3.2, the page will call setError()
         * when sent is false — correcting the misleading banner.
         *
         * Validates: Requirement 1.3
         */
        const service = makeAuthService({
            ALPHA_EMAIL_MODE: 'console',
            PASSWORD_RESET_EMAIL_PROVIDER: 'resend',
            RESEND_API_KEY: 'test-resend-key',
        });

        const result = await withMockFetch(
            // fetch won't be called — console mode short-circuits before any HTTP call
            makeMockFetch({ ok: true, status: 200 }),
            () => service.requestEmailVerification('user-123')
        );

        // Confirms: result.sent is false — the green banner appears despite no email
        assert.equal(result?.sent, false,
            `[Frontend Defect §1.3] requestEmailVerification() in console mode returned ` +
            `{ sent: ${result?.sent} } — the frontend has no signal to avoid the green banner`
        );

        // Also confirms: result.verified is false (not the already-verified path)
        assert.equal(result?.verified, false,
            `[Frontend Defect §1.3] result.verified should be false in console mode`
        );

        // Also confirms: in dev mode (NODE_ENV !== 'production'), verificationUrl is present
        // so the developer at least has the URL in the response body (visible in DevTools)
        if (process.env.NODE_ENV !== 'production') {
            assert.ok(
                typeof result?.verificationUrl === 'string' && result.verificationUrl.length > 0,
                `[Frontend Defect §1.3] In dev mode, verificationUrl should be present in response ` +
                `for local testing, but got: ${JSON.stringify(result)}`
            );
        }
    });

    it('console mode: message field is present — the setMessage() call in SellerOnboardingPage finds content to display in the green banner', async () => {
        /**
         * Confirms the second half of the frontend defect: SellerOnboardingPage calls
         * setMessage(result.message ?? 'Check your email...'), which will find a
         * non-null message string and display it in the green banner — even though
         * no email was sent.
         *
         * Validates: Requirement 1.3
         */
        const service = makeAuthService({
            ALPHA_EMAIL_MODE: 'console',
            PASSWORD_RESET_EMAIL_PROVIDER: 'resend',
            RESEND_API_KEY: 'test-resend-key',
        });

        const result = await withMockFetch(
            makeMockFetch({ ok: true, status: 200 }),
            () => service.requestEmailVerification('user-123')
        );

        assert.ok(
            typeof result?.message === 'string' && result.message.length > 0,
            `[Frontend Defect §1.3] result.message is "${result?.message}" — ` +
            `setMessage(result.message) in SellerOnboardingPage will render the green banner ` +
            `even though result.sent is false and no email was delivered`
        );
        assert.equal(result?.sent, false,
            `[Frontend Defect §1.3] sent should be false in console mode (no email delivered)`
        );
    });

});
