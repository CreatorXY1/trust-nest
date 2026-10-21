'use strict';

/**
 * Bug Condition Exploration Tests — Valid OTP rejected & no 5-minute lockout
 *
 * These tests are EXPECTED TO FAIL on unfixed code. A failure here means the
 * bug is confirmed and the root-cause analysis is correct.
 *
 * Roots of the reported bug ("Verification failed. Please try again." when the
 * user enters a correct email OTP):
 *   1. verifyOtp() treated trusted-device persistence (Remember Me) as a hard
 *      dependency: a DB check-violation persisting a 'store_hub' device token
 *      escaped as a generic error, so a VALID code was rejected with a 500.
 *   2. verifyOtp() deleted the OTP session after five incorrect attempts, so the
 *      code in the user's email could never be entered afterwards, and there was
 *      NO 5-minute entry lockout with a notification.
 *
 * Validates the required behaviour:
 *   - A correct OTP is always accepted (device-trust failure must not reject it).
 *   - Repeated incorrect OTP submissions prevent further entry for ~5 minutes
 *     and notify the user; after the duration passes the SAME emailed code works again.
 */

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

// ── Minimal AuthService factory ─────────────────────────────────────────────

function makeAuthService(overrides = {}) {
    const { AuthService } = require('../AuthService.cjs');
    const redisStore = new Map();

    const instance = new AuthService({
        db: {},
        userRepository: overrides.userRepository ?? {},
        businessRepository: overrides.businessRepository ?? {},
        sellerMembershipService: overrides.sellerMembershipService ?? {},
        bcrypt: { hash: async () => 'hash', compare: async () => true },
        crypto: require('node:crypto'),
        uuid: () => 'otp-session-uuid',
        redis: {
            setex: async (key, ttl, value) => { redisStore.set(key, { ttl, value }); },
            get: async (key) => (redisStore.get(key)?.value ?? null),
            del: async (key) => { redisStore.delete(key); },
            exists: async (key) => (redisStore.has(key) ? 1 : 0),
        },
        signToken: () => 'mock.jwt.token',
        normalizeEmail: (e) => String(e).trim().toLowerCase(),
        hashResetToken: () => 'hash',
        resetTokenKey: () => 'key',
        resetUserKey: () => 'key',
        resetUsedKey: () => 'key',
        sanitizeText: (t) => t,
        USER_PUBLIC_SELECT: 'id, email, role, name',
        formatError: (e) => e?.message || 'error',
        mapDbError: (e) => e,
        isDateDue: () => false,
        finalizeAccountDeletion: async () => {},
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
        PASSWORD_RESET_EMAIL_PROVIDER: 'console',
        PASSWORD_RESET_EMAIL_FROM: 'noreply@example.com',
        PASSWORD_RESET_EMAIL_FROM_NAME: 'TrustNest',
        SENDGRID_API_KEY: undefined,
        TWILIO_SENDGRID_API_KEY: undefined,
        RESEND_API_KEY: undefined,
        ALPHA_EMAIL_MODE: 'test',
        ALPHA_EMAIL_ALLOWLIST: [],
        PROFILE_AVATAR_MAX_FILE_SIZE_BYTES: 5 * 1024 * 1024,
        normalizeAdminRole: (r) => r,
    });

    // Apply test-specific method overrides (e.g. trusted-device failure).
    for (const [name, fn] of Object.entries(overrides.methods ?? {})) {
        instance[name] = fn;
    }

    return { service: instance, redisStore };
}

const SESSION_KEY = 'auth:otp:session:otp-session-uuid';

/**
 * Seed an in-memory 'login_2fa' session exactly like login() would.
 */
function seedLoginSession(redisStore, service, overrides = {}) {
    const code = overrides.code ?? '123456';
    const sessionPayload = {
        otpSessionId: 'otp-session-uuid',
        purpose: 'login_2fa',
        userId: 'user-1',
        email: 'buyer@example.com',
        portal: overrides.portal ?? 'buyer',
        rememberMe: Boolean(overrides.rememberMe ?? false),
        otpHash: service._hashOtp(code),
        resendCount: 0,
        failedAttempts: overrides.failedAttempts ?? 0,
        lockedUntil: overrides.lockedUntil ?? null,
        expiresAt: overrides.expiresAt ?? Date.now() + 10 * 60 * 1000,
        clientIp: '127.0.0.1',
    };
    redisStore.set(SESSION_KEY, { ttl: 900, value: JSON.stringify(sessionPayload) });
}

function readSession(redisStore) {
    const entry = redisStore.get(SESSION_KEY);
    return entry ? JSON.parse(entry.value) : null;
}
// ═══════════════════════════════════════════════════════════════════════════
// Bug 1 — invalid code must lock OTP entry for ~5 minutes without deleting the
// session (the emailed code must remain valid for when the lock lapses)
// ═══════════════════════════════════════════════════════════════════════════

describe('Bug 1: repeated incorrect codes lock OTP entry for ~5 minutes (session preserved)', () => {
    it('stores a lockedUntil ~5 minutes ahead on the fifth failed code and KEEPS the session — FAILS on unfixed code', async () => {
        const buyer = { id: 'user-1', email: 'buyer@example.com', role: 'buyer', name: 'Buyer' };
        const { service, redisStore } = makeAuthService({
            userRepository: { findById: async () => buyer },
        });
        const correctCode = '123456';
        seedLoginSession(redisStore, service, { code: correctCode, failedAttempts: 4 });

        const beforeLock = Date.now();
        try {
            await service.verifyOtp({ otpSessionId: 'otp-session-uuid', code: '000000' });
            assert.fail('An incorrect code must throw an AuthServiceError');
        } catch (err) {
            assert.equal(err.status, 400, 'wrong code is an invalid-code error');
        }

        const session = readSession(redisStore);
        // FAILS on unfixed code: lockedUntil was never written.
        assert.ok(session?.lockedUntil, '[Bug 1] lockedUntil must be persisted on the session');
        assert.ok(
            session.lockedUntil >= beforeLock + 4.9 * 60 * 1000,
            `[Bug 1] lock must last ~5 minutes (got ${Math.round((session.lockedUntil - beforeLock) / 1000)}s)`
        );
        assert.ok(session, '[Bug 1] the session must NOT be deleted so the emailed code stays valid');
        assert.ok(
            session.expiresAt >= session.lockedUntil,
            '[Bug 1] session expiry must be extended past the lock so the emailed code works afterwards'
        );
        assert.equal(
            session.otpHash,
            service._hashOtp(correctCode),
            '[Bug 1] the emailed code must remain the valid code after the lock'
        );
    });

    it('rejects even a CORRECT code while the lock is active, with a retryAfterSeconds payload — FAILS on unfixed code (it would be accepted)', async () => {
        const buyer = { id: 'user-1', email: 'buyer@example.com', role: 'buyer', name: 'Buyer' };
        const { service, redisStore } = makeAuthService({
            userRepository: { findById: async () => buyer },
        });
        const correctCode = '123456';
        seedLoginSession(redisStore, service, { code: correctCode, lockedUntil: Date.now() + 2 * 60 * 1000, failedAttempts: 1 });

        try {
            await service.verifyOtp({ otpSessionId: 'otp-session-uuid', code: correctCode });
            assert.fail('[Bug 1] a code submitted during the lock must be rejected with 429');
        } catch (err) {
            assert.equal(err.status, 429, '[Bug 1] locked attempts must be HTTP 429');
            assert.equal(err.details?.locked, true, '[Bug 1] lock payload must be flagged');
            assert.ok(
                err.details?.retryAfterSeconds >= 60,
                '[Bug 1] retryAfterSeconds must tell the UI how long to wait'
            );
        }
    });
});

// ═══════════════════════════════════════════════════════════════════════════
// Bug 2 — trusted-device persistence must never reject a valid OTP
// (the original live bug: a 'store_hub' device-token INSERT check violation was
//  surfaced as the generic "Verification failed. Please try again." 500)
// ═══════════════════════════════════════════════════════════════════════════

describe('Bug 2: trusted-device persistence failure must not reject a valid OTP', () => {
    it('accepts a correct Store Hub code even when _createTrustedDevice throws — FAILS on unfixed code', async () => {
        const user = { id: 'user-1', email: 'seller@example.com', role: 'seller', name: 'Seller' };
        const { service, redisStore } = makeAuthService({
            userRepository: { findById: async () => user },
            methods: {
                // Simulates the live DB CHECK violation:
                //   trusted_devices_portal_check CHECK (portal = ANY ('buyer','seller'))
                _createTrustedDevice: async () => {
                    const err = new Error('new row for relation "trusted_devices" violates check constraint "trusted_devices_portal_check"');
                    err.code = '23514';
                    throw err;
                },
                getStoreHubContext: async () => ({
                    relationshipId: 'relationship-1',
                    businessId: 'business-1',
                    relationshipType: 'SELLER',
                    interface: 'seller',
                    accessMode: 'OPERATIONAL',
                }),
            },
        });
        const correctCode = '246810';
        seedLoginSession(redisStore, service, { code: correctCode, portal: 'store_hub', rememberMe: true });

        let result;
        try {
            result = await service.verifyOtp({ otpSessionId: 'otp-session-uuid', code: correctCode });
        } catch (err) {
            // FAILS on unfixed code: the persistence error escaped and rejected
            // the VALID code (the caller then returned "Verification failed. Please try again.").
            assert.fail(`[Bug 2] a valid OTP must be accepted even if trusted-device persistence fails — got: ${err?.message}`);
        }

        assert.ok(result?.token, '[Bug 2] a valid OTP must yield a session token');
        assert.ok(
            result.storeHubContext,
            '[Bug 2] the Store Hub context must still be returned'
        );
        assert.equal(
            result.deviceToken,
            undefined,
            '[Bug 2] no device token is issued when persistence fails, but the sign-in succeeds'
        );
    });

    it('still issues the device token when persistence succeeds (Store Hub, Remember Me)', async () => {
        const user = { id: 'user-1', email: 'seller@example.com', role: 'seller', name: 'Seller' };
        const { service, redisStore } = makeAuthService({
            userRepository: { findById: async () => user },
            methods: {
                _createTrustedDevice: async (userId, portal) => `device-token-${portal}`,
                getStoreHubContext: async () => ({
                    relationshipId: 'relationship-1',
                    businessId: 'business-1',
                    relationshipType: 'SELLER',
                    interface: 'seller',
                    accessMode: 'OPERATIONAL',
                }),
            },
        });
        const correctCode = '246810';
        seedLoginSession(redisStore, service, { code: correctCode, portal: 'store_hub', rememberMe: true });

        const result = await service.verifyOtp({ otpSessionId: 'otp-session-uuid', code: correctCode });

        assert.equal(result.deviceToken, 'device-token-store_hub');
        assert.equal(result.storeHubContext.relationshipId, 'relationship-1');
    });
});

// ═══════════════════════════════════════════════════════════════════════════
// Bug 3 — the emailed code must be accepted after the lock duration passes
// ═══════════════════════════════════════════════════════════════════════════

describe('Bug 3: the SAME emailed code is accepted once the 5-minute lock passes', () => {
    it('accepts the emailed code after lockedUntil has lapsed and consumes the session', async () => {
        const buyer = { id: 'user-1', email: 'buyer@example.com', role: 'buyer', name: 'Buyer' };
        const { service, redisStore } = makeAuthService({
            userRepository: { findById: async () => buyer },
        });
        const correctCode = '123456';
        // The lock ended 1 second ago; the emailed code must now verify.
        seedLoginSession(redisStore, service, { code: correctCode, lockedUntil: Date.now() - 1000, failedAttempts: 1 });

        const result = await service.verifyOtp({ otpSessionId: 'otp-session-uuid', code: correctCode });

        assert.ok(result?.token, '[Bug 3] the emailed code must work after the lock duration passed');
        // The session is consumed after a successful verification.
        assert.equal(redisStore.get(SESSION_KEY), undefined, '[Bug 3] a successful verification consumes the session');
    });
});
