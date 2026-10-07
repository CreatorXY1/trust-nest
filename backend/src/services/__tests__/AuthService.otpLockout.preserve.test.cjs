'use strict';

/**
 * Preservation Property Tests — OTP verification acceptance contracts
 *
 * These tests are EXPECTED TO PASS on BOTH unfixed AND fixed code.
 * A failure here indicates a regression introduced by the fix.
 *
 * Validates:
 *   - A correct OTP on the first attempt always authenticates (no lock).
 *   - An incorrect OTP is reported as an invalid code error.
 *   - A successful verification consumes the OTP session.
 */

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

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

    for (const [name, fn] of Object.entries(overrides.methods ?? {})) {
        instance[name] = fn;
    }

    return { service: instance, redisStore };
}

const SESSION_KEY = 'auth:otp:session:otp-session-uuid';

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
// ═══════════════════════════════════════════════════════════════════════════
// Preservation — OTP acceptance contracts (unaffected by the lockout fix)
// ═══════════════════════════════════════════════════════════════════════════

describe('Preserve: a correct OTP verifies on the first attempt', () => {
    it('authenticates a buyer without any lock', async () => {
        const buyer = { id: 'user-1', email: 'buyer@example.com', role: 'buyer', name: 'Buyer' };
        const { service, redisStore } = makeAuthService({
            userRepository: { findById: async () => buyer },
        });
        const correctCode = '123456';
        seedLoginSession(redisStore, service, { code: correctCode });

        const result = await service.verifyOtp({ otpSessionId: 'otp-session-uuid', code: correctCode });

        assert.equal(result.token, 'mock.jwt.token');
        assert.equal(result.user.id, 'user-1');
        assert.equal(redisStore.get(SESSION_KEY), undefined, 'session is consumed after success');
    });

    it('authenticates a Store Hub login (device trust not required)', async () => {
        const user = { id: 'user-1', email: 'seller@example.com', role: 'seller', name: 'Seller' };
        const { service, redisStore } = makeAuthService({
            userRepository: { findById: async () => user },
            methods: {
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
        seedLoginSession(redisStore, service, { code: correctCode, portal: 'store_hub' });

        const result = await service.verifyOtp({ otpSessionId: 'otp-session-uuid', code: correctCode });

        assert.equal(result.storeHubContext.relationshipId, 'relationship-1');
        assert.equal(redisStore.get(SESSION_KEY), undefined);
    });
});

describe('Preserve: an incorrect OTP is still an invalid-code error', () => {
    it('throws a 400 invalid verification code error', async () => {
        const buyer = { id: 'user-1', email: 'buyer@example.com', role: 'buyer', name: 'Buyer' };
        const { service, redisStore } = makeAuthService({
            userRepository: { findById: async () => buyer },
        });
        seedLoginSession(redisStore, service, { code: '123456' });

        try {
            await service.verifyOtp({ otpSessionId: 'otp-session-uuid', code: '999999' });
            assert.fail('a wrong code must throw');
        } catch (err) {
            assert.equal(err.status, 400);
            assert.match(err.message, /[Ii]nvalid verification code/);
        }
    });
});

describe('Preserve: once a lock has elapsed, the same emailed code works', () => {
    it('accepts the emailed code when lockedUntil is in the past', async () => {
        const buyer = { id: 'user-1', email: 'buyer@example.com', role: 'buyer', name: 'Buyer' };
        const { service, redisStore } = makeAuthService({
            userRepository: { findById: async () => buyer },
        });
        const correctCode = '123456';
        seedLoginSession(redisStore, service, { code: correctCode, lockedUntil: Date.now() - 5000, failedAttempts: 1 });

        const result = await service.verifyOtp({ otpSessionId: 'otp-session-uuid', code: correctCode });

        assert.equal(result.token, 'mock.jwt.token');
    });
});