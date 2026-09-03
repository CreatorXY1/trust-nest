'use strict';

/**
 * Preservation Property Tests — Seller Email Verification Link
 *
 * These tests MUST PASS on UNFIXED code. They establish the baseline behaviors
 * that must remain unchanged after the fix is applied in task 3.
 *
 * Property 2 (THIS SPEC — seller-email-verification-link):
 *   For any userId where _sendEmailVerificationEmail() does NOT throw (returns
 *   { provider: 'console' } or { provider: 'resend'|'sendgrid', messageId }),
 *   requestEmailVerification() resolves and returns a well-shaped response object.
 *
 *   Example tests cover:
 *     - Already-verified users: returns { verified: true } without calling _sendEmailVerificationEmail
 *     - Successful delivery: returns { sent: true, message: '...' }
 *     - Console mode: returns { sent: false, verificationUrl } in dev
 *
 * EXPECTED OUTCOME: All tests PASS on unfixed code (confirms baseline to preserve).
 *
 * Validates: Requirements 2.2, 2.3, 3.1, 3.2, 3.3, 3.4, 3.6
 */

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fc = require('fast-check');

// ── Minimal AuthService factory ─────────────────────────────────────────────

/**
 * Build the smallest AuthService instance that lets us call
 * requestEmailVerification(userId) with the given user and delivery overrides.
 *
 * @param {object} overrides  Fields that differ per test case.
 */
function makeAuthService(overrides = {}) {
    const {
        ALPHA_EMAIL_MODE = 'live',
        PASSWORD_RESET_EMAIL_PROVIDER = 'resend',
        RESEND_API_KEY = 'test-resend-key',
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
 * Build a mock fetch that returns a Response-like object with a 2xx status,
 * simulating a successful provider call.
 */
function makeSuccessFetch({ provider, messageId }) {
    return async () => ({
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ id: messageId }),
        json: async () => ({ id: messageId }),
        headers: { get: () => (provider === 'sendgrid' ? messageId : null) },
    });
}

// ═══════════════════════════════════════════════════════════════════════════
// Example test: Already-verified user
//
// requestEmailVerification() must return { verified: true } immediately
// without calling _sendEmailVerificationEmail at all.
//
// Validates: Requirement 3.4
// ═══════════════════════════════════════════════════════════════════════════

describe('Preservation — already-verified user: returns { verified: true } without calling _sendEmailVerificationEmail', () => {

    it('user with email_verification_status=VERIFIED: resolves immediately with { verified: true }', async () => {
        /**
         * When the user is already verified, requestEmailVerification() must
         * short-circuit before generating a token or calling any delivery helper.
         *
         * We use a fetch mock that throws if called — confirming _sendEmailVerificationEmail
         * was never invoked (it calls fetch internally).
         *
         * EXPECTED OUTCOME: PASSES on both unfixed and fixed code.
         *
         * Validates: Requirement 3.4
         */
        const service = makeAuthService({
            user: {
                id: 'user-verified',
                email: 'verified@example.com',
                role: 'seller',
                email_verified_at: new Date().toISOString(),
                email_verification_status: 'VERIFIED',
                deleted_at: null,
                deletion_scheduled_for: null,
            },
        });

        // If fetch is called, the test fails — meaning _sendEmailVerificationEmail ran
        const fetchShouldNotBeCalled = async () => {
            throw new Error('[Preservation - 3.4] _sendEmailVerificationEmail was called for an already-verified user');
        };

        const result = await withMockFetch(
            fetchShouldNotBeCalled,
            () => service.requestEmailVerification('user-verified')
        );

        assert.equal(
            result?.verified,
            true,
            `[Preservation - 3.4] Expected { verified: true } for already-verified user but got: ${JSON.stringify(result)}`
        );
        assert.ok(
            typeof result.message === 'string' && result.message.length > 0,
            `[Preservation - 3.4] Expected a message string in the response but got: ${JSON.stringify(result)}`
        );
        // 'sent' should not be set to true (no email was sent)
        assert.ok(
            !result.sent,
            `[Preservation - 3.4] sent should be falsy for already-verified user, got: ${result.sent}`
        );
    });

    it('user with non-null email_verified_at: also resolves immediately with { verified: true }', async () => {
        /**
         * The already-verified check uses both email_verified_at timestamp AND
         * email_verification_status. This test covers the timestamp path.
         *
         * Validates: Requirement 3.4
         */
        const service = makeAuthService({
            user: {
                id: 'user-verified-ts',
                email: 'verified-ts@example.com',
                role: 'seller',
                email_verified_at: '2024-01-15T10:00:00Z',
                email_verification_status: 'PENDING', // status still PENDING but timestamp is set
                deleted_at: null,
                deletion_scheduled_for: null,
            },
        });

        const fetchShouldNotBeCalled = async () => {
            throw new Error('[Preservation - 3.4] _sendEmailVerificationEmail was called despite email_verified_at being set');
        };

        const result = await withMockFetch(
            fetchShouldNotBeCalled,
            () => service.requestEmailVerification('user-verified-ts')
        );

        assert.equal(
            result?.verified,
            true,
            `[Preservation - 3.4] Expected { verified: true } when email_verified_at is set but got: ${JSON.stringify(result)}`
        );
    });

});

// ═══════════════════════════════════════════════════════════════════════════
// Example test: Successful delivery returns { sent: true, message: '...' }
//
// When _sendEmailVerificationEmail returns { provider: 'resend', messageId },
// requestEmailVerification() must resolve with { sent: true } and the green
// success banner message.
//
// Validates: Requirements 2.2, 2.3
// ═══════════════════════════════════════════════════════════════════════════

describe('Preservation — successful delivery: returns { sent: true, message: "..." }', () => {

    it('Resend delivery success: resolves with { sent: true, message contains "sent" }', async () => {
        /**
         * Mock Resend returns 200 with a message ID. The method should resolve
         * with { sent: true } and a non-empty message the frontend can display
         * in the green success banner.
         *
         * EXPECTED OUTCOME: PASSES on both unfixed and fixed code.
         *
         * Validates: Requirements 2.2, 2.3
         */
        const service = makeAuthService({
            ALPHA_EMAIL_MODE: 'live',
            PASSWORD_RESET_EMAIL_PROVIDER: 'resend',
            RESEND_API_KEY: 'test-resend-key',
        });

        const result = await withMockFetch(
            makeSuccessFetch({ provider: 'resend', messageId: 'resend-msg-abc123' }),
            () => service.requestEmailVerification('user-123')
        );

        assert.equal(
            result?.verified,
            false,
            `[Preservation - 2.2] verified should be false (user not yet verified): ${JSON.stringify(result)}`
        );
        assert.equal(
            result?.sent,
            true,
            `[Preservation - 2.2] sent should be true after successful Resend delivery, got: ${JSON.stringify(result)}`
        );
        assert.ok(
            typeof result?.message === 'string' && result.message.length > 0,
            `[Preservation - 2.3] message should be a non-empty string for the green banner, got: ${JSON.stringify(result)}`
        );
        // Confirm verificationUrl is NOT included in the response for external delivery
        assert.equal(
            result?.verificationUrl,
            undefined,
            `[Preservation - 2.2] verificationUrl should not be in the response for real email delivery, got: ${result?.verificationUrl}`
        );
    });

    it('SendGrid delivery success: resolves with { sent: true }', async () => {
        /**
         * Same assertion as Resend, but using the sendgrid provider path.
         *
         * Validates: Requirements 2.2, 2.3
         */
        const service = makeAuthService({
            ALPHA_EMAIL_MODE: 'live',
            PASSWORD_RESET_EMAIL_PROVIDER: 'sendgrid',
            SENDGRID_API_KEY: 'SG.test-key',
        });

        const result = await withMockFetch(
            makeSuccessFetch({ provider: 'sendgrid', messageId: 'sg-x-message-id-456' }),
            () => service.requestEmailVerification('user-123')
        );

        assert.equal(result?.sent, true,
            `[Preservation - 2.2] sent should be true for SendGrid success, got: ${JSON.stringify(result)}`
        );
        assert.ok(typeof result?.message === 'string' && result.message.length > 0,
            `[Preservation - 2.3] message should be non-empty for green banner`
        );
    });

});

// ═══════════════════════════════════════════════════════════════════════════
// Example test: Console mode (ALPHA_EMAIL_MODE=console)
//
// When _sendEmailVerificationEmail returns { provider: 'console' },
// requestEmailVerification() must resolve with { sent: false, verificationUrl }
// in dev mode (NODE_ENV !== 'production').
//
// Validates: Requirements 3.1, 3.2
// ═══════════════════════════════════════════════════════════════════════════

describe('Preservation — console mode: resolves with { sent: false, verificationUrl } in dev', () => {

    it('ALPHA_EMAIL_MODE=console: resolves without throwing and includes verificationUrl in dev', async () => {
        /**
         * Console mode must NEVER throw. It returns { provider: 'console' } from
         * _sendEmailVerificationEmail and the overall response is { sent: false }
         * with verificationUrl for the developer to use locally.
         *
         * EXPECTED OUTCOME: PASSES on both unfixed and fixed code.
         *
         * Validates: Requirements 3.1, 3.2
         */
        const service = makeAuthService({
            ALPHA_EMAIL_MODE: 'console',
        });

        let result;
        let threw = false;
        try {
            result = await withMockFetch(
                // fetch should not be called in console mode, but set a safe mock anyway
                async () => { throw new Error('[Preservation - 3.1] fetch was called in console mode unexpectedly'); },
                () => service.requestEmailVerification('user-123')
            );
        } catch {
            threw = true;
        }

        assert.ok(
            !threw,
            '[Preservation - 3.1] console mode must NOT throw — it is the local dev workflow'
        );
        assert.equal(
            result?.verified,
            false,
            `[Preservation - 3.1] verified should be false in console mode: ${JSON.stringify(result)}`
        );
        assert.equal(
            result?.sent,
            false,
            `[Preservation - 3.1] sent should be false in console mode (no external email): ${JSON.stringify(result)}`
        );

        // In dev (NODE_ENV !== 'production'), verificationUrl must be present
        if (process.env.NODE_ENV !== 'production') {
            assert.ok(
                typeof result?.verificationUrl === 'string' && result.verificationUrl.startsWith('http'),
                `[Preservation - 3.2] verificationUrl must be in the response for local dev use, got: ${JSON.stringify(result)}`
            );
        }
    });

});

// ═══════════════════════════════════════════════════════════════════════════
// Property 2 (PBT): For all non-throwing delivery results, requestEmailVerification()
// resolves and returns a well-shaped response object.
//
// Generator covers:
//   - { provider: 'console' }
//   - { provider: 'resend', messageId: <string|null> }
//   - { provider: 'sendgrid', messageId: <string|null> }
//
// EXPECTED OUTCOME: PASSES on both unfixed and fixed code.
//
// Validates: Requirements 3.1, 3.2, 3.3
// ═══════════════════════════════════════════════════════════════════════════

describe('Property 2 (PBT): requestEmailVerification() always resolves for any non-throwing delivery result', () => {

    it('resolves and returns a response object for all provider success outcomes — PASSES on unfixed and fixed code', async () => {
        /**
         * **Validates: Requirements 3.1, 3.2, 3.3**
         *
         * For any input where _sendEmailVerificationEmail does NOT throw, the
         * method must resolve with a response object that has at minimum:
         *   - verified: false
         *   - sent: boolean
         *   - message: string (non-empty)
         *
         * We inject the delivery result by patching _sendEmailVerificationEmail
         * directly on the instance so we bypass fetch entirely and control the
         * exact return value the method sees.
         *
         * Generator: non-throwing delivery outcomes from all three providers
         * plus the console mode.
         */

        // Arbitrary messageId values: non-empty strings or null
        const messageIdArb = fc.oneof(
            fc.constant(null),
            fc.string({ minLength: 1, maxLength: 40 }).filter(s => s.trim().length > 0)
        );

        // Arbitrary non-throwing delivery result
        const deliveryResultArb = fc.oneof(
            fc.constant({ provider: 'console' }),
            messageIdArb.map(messageId => ({ provider: 'resend', messageId })),
            messageIdArb.map(messageId => ({ provider: 'sendgrid', messageId }))
        );

        await fc.assert(
            fc.asyncProperty(deliveryResultArb, async (deliveryResult) => {
                const service = makeAuthService({
                    ALPHA_EMAIL_MODE: deliveryResult.provider === 'console' ? 'console' : 'live',
                    PASSWORD_RESET_EMAIL_PROVIDER: deliveryResult.provider === 'sendgrid' ? 'sendgrid' : 'resend',
                    RESEND_API_KEY: 'test-resend-key',
                    SENDGRID_API_KEY: 'SG.test-key',
                });

                // Patch the delivery method to return the generated result directly
                service._sendEmailVerificationEmail = async () => deliveryResult;

                let result;
                let threw = false;
                let thrownError = null;

                try {
                    result = await service.requestEmailVerification('user-123');
                } catch (err) {
                    threw = true;
                    thrownError = err;
                }

                // Must NOT throw when delivery does not throw
                assert.ok(
                    !threw,
                    `[Property 2] requestEmailVerification() threw unexpectedly for delivery result ` +
                    `${JSON.stringify(deliveryResult)}: ${thrownError?.message}`
                );

                // Must return an object
                assert.ok(
                    result !== null && typeof result === 'object',
                    `[Property 2] Expected a response object but got: ${JSON.stringify(result)}`
                );

                // verified must be false (user is not yet verified in this path)
                assert.equal(
                    result.verified,
                    false,
                    `[Property 2] verified should be false for delivery result ${JSON.stringify(deliveryResult)}, got: ${JSON.stringify(result)}`
                );

                // sent: true iff provider !== 'console'
                const expectedSent = deliveryResult.provider !== 'console';
                assert.equal(
                    result.sent,
                    expectedSent,
                    `[Property 2] sent should be ${expectedSent} for provider="${deliveryResult.provider}", got: ${JSON.stringify(result)}`
                );

                // message must be a non-empty string
                assert.ok(
                    typeof result.message === 'string' && result.message.length > 0,
                    `[Property 2] message should be a non-empty string, got: ${JSON.stringify(result)}`
                );
            }),
            {
                numRuns: 30,
                verbose: true,
            }
        );
    });

});

// ═══════════════════════════════════════════════════════════════════════════
// Preservation — Redis token storage is unchanged
//
// Token generation and Redis storage keys must be identical in all three
// non-error paths (console, successful delivery, already-verified short-circuit).
//
// Validates: Requirement 3.3
// ═══════════════════════════════════════════════════════════════════════════

describe('Preservation — Redis token storage: token keys and TTL are unaffected in non-error paths', () => {

    it('console mode: token stored in Redis with correct key prefixes and TTL before delivery', async () => {
        /**
         * Even in console mode (no external email), a token must be generated and
         * stored in Redis so the developer can verify via the URL in the response.
         *
         * Validates: Requirement 3.3
         */
        const storedKeys = {};
        const ttls = {};

        const { AuthService } = require('../AuthService.cjs');
        const service = new AuthService({
            db: {},
            userRepository: {
                findById: async () => ({
                    id: 'user-redis-test',
                    email: 'redis@example.com',
                    role: 'seller',
                    email_verified_at: null,
                    email_verification_status: 'PENDING',
                }),
            },
            bcrypt: {},
            crypto: require('node:crypto'),
            uuid: { v4: () => 'test-uuid' },
            redis: {
                setex: async (key, ttl, value) => {
                    storedKeys[key] = value;
                    ttls[key] = ttl;
                },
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
            PASSWORD_RESET_EMAIL_PROVIDER: 'resend',
            PASSWORD_RESET_EMAIL_FROM: 'noreply@example.com',
            PASSWORD_RESET_EMAIL_FROM_NAME: 'TrustNest',
            SENDGRID_API_KEY: undefined,
            TWILIO_SENDGRID_API_KEY: undefined,
            RESEND_API_KEY: 'test-key',
            ALPHA_EMAIL_MODE: 'console',
            ALPHA_EMAIL_ALLOWLIST: [],
            PROFILE_AVATAR_MAX_FILE_SIZE_BYTES: 5 * 1024 * 1024,
            normalizeAdminRole: (r) => r,
            businessRepository: {},
            sellerMembershipService: {},
        });

        await service.requestEmailVerification('user-redis-test');

        const storedKeyNames = Object.keys(storedKeys);

        // Exactly two keys must be written: token key and user key
        assert.equal(
            storedKeyNames.length,
            2,
            `[Preservation - 3.3] Expected 2 Redis writes (token + user key) but got ${storedKeyNames.length}: ${storedKeyNames.join(', ')}`
        );

        // One key must start with the token prefix
        const tokenKey = storedKeyNames.find(k => k.startsWith('auth:email-verification:token:'));
        assert.ok(
            tokenKey,
            `[Preservation - 3.3] Expected a Redis key with prefix auth:email-verification:token: but got: ${storedKeyNames.join(', ')}`
        );

        // One key must start with the user prefix
        const userKey = storedKeyNames.find(k => k.startsWith('auth:email-verification:user:'));
        assert.ok(
            userKey,
            `[Preservation - 3.3] Expected a Redis key with prefix auth:email-verification:user: but got: ${storedKeyNames.join(', ')}`
        );

        // Both keys must be stored with EMAIL_VERIFICATION_TTL_SECONDS = 86400
        assert.equal(
            ttls[tokenKey],
            86400,
            `[Preservation - 3.3] Token key TTL should be 86400 but got: ${ttls[tokenKey]}`
        );
        assert.equal(
            ttls[userKey],
            86400,
            `[Preservation - 3.3] User key TTL should be 86400 but got: ${ttls[userKey]}`
        );
    });

    it('already-verified user: NO Redis writes occur (token not generated)', async () => {
        /**
         * When the user is already verified, requestEmailVerification() short-circuits
         * before any token generation. No Redis writes should occur.
         *
         * Validates: Requirement 3.4 (unchanged flow for verified users)
         */
        const storedKeys = {};

        const { AuthService } = require('../AuthService.cjs');
        const service = new AuthService({
            db: {},
            userRepository: {
                findById: async () => ({
                    id: 'user-already-verified',
                    email: 'done@example.com',
                    role: 'seller',
                    email_verified_at: '2024-01-01T00:00:00Z',
                    email_verification_status: 'VERIFIED',
                }),
            },
            bcrypt: {},
            crypto: require('node:crypto'),
            uuid: { v4: () => 'test-uuid' },
            redis: {
                setex: async (key, ttl, value) => { storedKeys[key] = value; },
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
            PASSWORD_RESET_EMAIL_PROVIDER: 'resend',
            PASSWORD_RESET_EMAIL_FROM: 'noreply@example.com',
            PASSWORD_RESET_EMAIL_FROM_NAME: 'TrustNest',
            SENDGRID_API_KEY: undefined,
            TWILIO_SENDGRID_API_KEY: undefined,
            RESEND_API_KEY: 'test-key',
            ALPHA_EMAIL_MODE: 'live',
            ALPHA_EMAIL_ALLOWLIST: [],
            PROFILE_AVATAR_MAX_FILE_SIZE_BYTES: 5 * 1024 * 1024,
            normalizeAdminRole: (r) => r,
            businessRepository: {},
            sellerMembershipService: {},
        });

        await service.requestEmailVerification('user-already-verified');

        assert.equal(
            Object.keys(storedKeys).length,
            0,
            `[Preservation - 3.4] No Redis writes should occur for already-verified users, but got keys: ${Object.keys(storedKeys).join(', ')}`
        );
    });

});
