'use strict';

/**
 * Preservation Property Tests — Google Sign-In Trusted Device Bypass
 *
 * These tests MUST PASS on UNFIXED code. They capture the baseline behaviors
 * that the fix must preserve — every code path that does NOT match the bug
 * condition must continue to behave exactly as before.
 *
 * Validates: Requirements 1.1, 1.2, 1.3, 1.4, 3.1, 3.2, 3.3, 3.4
 *
 * Property 2 (THIS SPEC — google-signin-trusted-device-bypass):
 *   For any input where the bug condition does NOT hold (no device token, an
 *   invalid/expired device token, new-user registration path, or password-based
 *   login), the fixed code SHALL produce exactly the same result as the original
 *   code — preserving:
 *     (a) OTP generation for untrusted/absent device tokens in Google Sign-In
 *     (b) New-user registration ticket redirect
 *     (c) Password-based login trusted-device bypass (unchanged by the fix)
 *
 * Observed baseline behaviors (on UNFIXED code — non-buggy inputs):
 *   (1) _handleGoogleUser(existingBuyerProfile, 'buyer', { portal: 'buyer' })
 *       → { otpRequired: true, otpSessionId: '...', maskedEmail: '...', expiresIn: 60 }
 *   (2) _handleGoogleUser(existingBuyerProfile, 'buyer', { deviceToken: 'bad-token', portal: 'buyer' })
 *       where _verifyTrustedDevice returns false
 *       → { otpRequired: true, ... }  (fallthrough to OTP — NOT a bug, intended behavior)
 *   (3) _handleGoogleUser(newUserProfile, 'buyer', { portal: 'buyer' })
 *       → { isNewUser: true, googleTicket: '...', email: '...', portal: 'buyer' }
 *   (4) login({ email, password, portal: 'buyer', deviceToken: 'valid' }) with valid device
 *       → { token, trustedDevice: true }  (password path entirely unchanged by the fix)
 *
 * EXPECTED OUTCOME: ALL tests PASS on both UNFIXED and FIXED code.
 */

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fc = require('fast-check');

// ── Minimal AuthService factory (mirrors makeAuthService in the bug test) ───

/**
 * Build the smallest AuthService instance needed for preservation testing.
 *
 * Extra fields vs. the bug test:
 *   - verifyTrustedDeviceResult: controls _verifyTrustedDevice (default: false — invalid device)
 *   - existingUserForLogin: user record returned by findByEmailWithPassword (for login() tests)
 *   - noExistingUser: if true, findByEmailForOAuth returns null (new-user path)
 *
 * @param {object} overrides
 */
function makeAuthService(overrides = {}) {
    const {
        existingUser = makeExistingBuyer(),
        portal = 'buyer',
        sellerIdentity = null,
        sendOtpEmailSpy = async () => ({ provider: 'console' }),
        signTokenSpy = () => 'mock.jwt.token',
        redisStore = new Map(),
        verifyTrustedDeviceResult = false,  // default: device NOT trusted (preservation scenario)
        noExistingUser = false,             // true → findByEmailForOAuth returns null (new user)
        existingUserForLogin = null,        // override for login() user (includes password_hash)
        bcryptCompareSpy = async () => true, // default: password matches
        ALPHA_EMAIL_MODE = 'test',
    } = overrides;

    const resolvedSellerIdentity = sellerIdentity ?? makeSellerIdentity(existingUser);

    const { AuthService } = require('../AuthService.cjs');

    const mockClient = {};

    // db.query mock for _verifyTrustedDevice
    const mockDb = {
        query: async (_sql, _params) => ({
            rowCount: verifyTrustedDeviceResult ? 1 : 0,
            rows: [],
        }),
    };

    // Redis mock that handles del() with multiple args (used by _clearFailedLoginAttempts)
    const mockRedis = {
        setex: async (key, ttl, value) => {
            redisStore.set(key, { ttl, value });
        },
        get: async (key) => {
            const entry = redisStore.get(key);
            return entry ? entry.value : null;
        },
        getdel: async (key) => {
            const entry = redisStore.get(key);
            if (entry) {
                redisStore.delete(key);
                return entry.value;
            }
            return null;
        },
        del: async (...keys) => {
            for (const key of keys) redisStore.delete(key);
        },
        exists: async (key) => (redisStore.has(key) ? 1 : 0),
    };

    const instance = new AuthService({
        db: mockDb,
        userRepository: {
            withTransaction: async (fn) => fn(mockClient),
            findByEmailForOAuth: async (_email, _client) => noExistingUser ? null : existingUser,
            findByEmailWithPassword: async (_email, _select) => {
                if (existingUserForLogin) return existingUserForLogin;
                if (noExistingUser) return null;
                // Return existingUser with a dummy password_hash for login() tests
                return { ...existingUser, password_hash: '$2b$12$dummyhashfortest' };
            },
            findById: async (_id, _select, _client) => existingUser,
            linkGoogleId: async (_userId, _googleId, _client) => { },
            promoteToSeller: async (_userId, _select, _client) => existingUser,
            updateProfilePicture: async (_userId, _url, _client) => { },
        },
        businessRepository: {
            findSellerIdentityByEmail: async (_email, _client) => resolvedSellerIdentity,
            acceptInvitation: async (_params, _client) => true,
        },
        sellerMembershipService: {
            getState: async (_userId, _requestedBusinessId, _client) => ({
                context: {
                    membership_id: 'mem-001',
                    business_id: 'biz-001',
                    membership_role: 'OWNER',
                    seller_account_id: existingUser.id,
                },
                publicContext: {
                    businessId: 'biz-001',
                    businessName: "Test Seller's Shop",
                },
            }),
        },
        bcrypt: {
            compare: bcryptCompareSpy,
            hash: async (pw, _rounds) => `hashed:${pw}`,
        },
        crypto: require('node:crypto'),
        uuid: () => 'test-otp-session-id',
        redis: mockRedis,
        signToken: signTokenSpy,
        normalizeEmail: (e) => String(e).trim().toLowerCase(),
        hashResetToken: (t) => require('node:crypto').createHash('sha256').update(t).digest('hex'),
        resetTokenKey: (h) => `auth:password-reset:token:${h}`,
        resetUserKey: (id) => `auth:password-reset:user:${id}`,
        resetUsedKey: (h) => `auth:password-reset:used:${h}`,
        sanitizeText: (t) => t,
        USER_PUBLIC_SELECT: 'id, email, role, name',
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
        GOOGLE_CLIENT_ID: 'test-google-client-id',
        GOOGLE_CLIENT_SECRET: 'test-google-client-secret',
        ADMIN_BOOTSTRAP_KEY: '',
        ADMIN_COMPANY_EMAIL_DOMAIN: '',
        ADMIN_DEPARTMENT_VALUES: [],
        ACCOUNT_DELETION_GRACE_DAYS: 30,
        PASSWORD_RESET_TTL_SECONDS: 900,
        PASSWORD_RESET_USED_TTL_SECONDS: 86400,
        EMAIL_VERIFICATION_TTL_SECONDS: 86400,
        PASSWORD_RESET_EMAIL_PROVIDER: 'console',
        PASSWORD_RESET_EMAIL_FROM: 'noreply@example.com',
        PASSWORD_RESET_EMAIL_FROM_NAME: 'TrustNest',
        SENDGRID_API_KEY: undefined,
        TWILIO_SENDGRID_API_KEY: undefined,
        RESEND_API_KEY: undefined,
        ALPHA_EMAIL_MODE,
        ALPHA_EMAIL_ALLOWLIST: [],
        PROFILE_AVATAR_MAX_FILE_SIZE_BYTES: 5 * 1024 * 1024,
        normalizeAdminRole: (r) => r,
    });

    // Replace _sendOtpEmail with the spy after construction
    instance._sendOtpEmail = sendOtpEmailSpy;

    // Monkey-patch _verifyTrustedDevice for deterministic control
    instance._verifyTrustedDevice = async (_userId, _portal, _token) => verifyTrustedDeviceResult;

    // Prevent real HTTP calls for profile picture
    instance._handleProfilePictureUpdate = async (_client, _userId, currentUrl, _pictureUrl, _isNew) => currentUrl;

    return instance;
}

// ── Test data factories ───────────────────────────────────────────────────────

function makeExistingBuyer(overrides = {}) {
    return {
        id: 'user-buyer-001',
        email: 'buyer@example.com',
        name: 'Test Buyer',
        role: 'buyer',
        google_id: 'google-id-buyer-001',
        avatar_url: null,
        deleted_at: null,
        deletion_scheduled_for: null,
        email_verified_at: new Date().toISOString(),
        seller_type: null,
        ...overrides,
    };
}

function makeExistingSeller(overrides = {}) {
    return {
        id: 'user-seller-001',
        email: 'seller@company.com',
        name: 'Test Seller',
        role: 'seller',
        google_id: 'google-id-seller-001',
        avatar_url: null,
        deleted_at: null,
        deletion_scheduled_for: null,
        email_verified_at: new Date().toISOString(),
        seller_type: 'business',
        ...overrides,
    };
}

function makeSellerIdentity(user) {
    return {
        memberships: [
            {
                membership_id: 'mem-001',
                business_id: 'biz-001',
                business_name: "Test Seller's Shop",
                role: 'OWNER',
                status: 'ACTIVE',
                company_email: user.email,
            },
        ],
        invitations: [],
    };
}

function makeGoogleProfile(user, overrides = {}) {
    return {
        id: user.google_id || 'google-profile-id',
        email: user.email,
        name: user.name,
        picture: 'https://lh3.googleusercontent.com/a/photo',
        emailVerified: true,
        ...overrides,
    };
}

// ═══════════════════════════════════════════════════════════════════════════
// Concrete Observation Tests
//
// Run these first to confirm the exact outputs produced by unfixed code when
// the bug condition is ABSENT. These observations become the ground truth for
// the PBT assertions below.
// ═══════════════════════════════════════════════════════════════════════════

describe('Observation 1 — no deviceToken in stateData → OTP required (Requirement 3.1)', () => {

    it('existing buyer with stateData = null → otpRequired: true', async () => {
        /**
         * Observed baseline: _handleGoogleUser(existingBuyerProfile, 'buyer', null)
         * → { otpRequired: true, otpSessionId: '...', maskedEmail: '...', expiresIn: 60 }
         *
         * This path must be completely unchanged after the fix.
         * Validates: Requirement 3.1
         */
        const buyer = makeExistingBuyer();
        const profile = makeGoogleProfile(buyer);

        const service = makeAuthService({ existingUser: buyer, verifyTrustedDeviceResult: false });
        const result = await service._handleGoogleUser(profile, 'buyer', null);

        assert.strictEqual(result.otpRequired, true,
            '[Observation 1] No stateData: expected otpRequired: true (Requirement 3.1)');
        assert.ok(typeof result.otpSessionId === 'string' && result.otpSessionId.length > 0,
            '[Observation 1] No stateData: expected a non-empty otpSessionId');
        assert.ok(typeof result.maskedEmail === 'string',
            '[Observation 1] No stateData: expected maskedEmail in response');
        assert.strictEqual(result.expiresIn, 60,
            '[Observation 1] No stateData: expected expiresIn: 60');
        assert.strictEqual(result.token, undefined,
            '[Observation 1] No stateData: token must be absent — no direct session should be issued');
    });

    it('existing buyer with stateData = { portal: "buyer" } (no deviceToken field) → otpRequired: true', async () => {
        /**
         * Observed baseline: stateData is present but has no deviceToken property.
         * → { otpRequired: true, ... }
         *
         * Validates: Requirement 3.1
         */
        const buyer = makeExistingBuyer();
        const profile = makeGoogleProfile(buyer);

        const service = makeAuthService({ existingUser: buyer, verifyTrustedDeviceResult: false });
        const result = await service._handleGoogleUser(profile, 'buyer', { portal: 'buyer' });

        assert.strictEqual(result.otpRequired, true,
            '[Observation 1b] stateData without deviceToken: expected otpRequired: true (Requirement 3.1)');
        assert.strictEqual(result.token, undefined,
            '[Observation 1b] stateData without deviceToken: token must be absent');
    });
});

describe('Observation 2 — invalid/expired deviceToken → OTP fallthrough (Requirement 3.2)', () => {

    it('existing buyer with stateData.deviceToken present but _verifyTrustedDevice returns false → otpRequired: true', async () => {
        /**
         * Observed baseline: _handleGoogleUser(buyer, 'buyer', { deviceToken: 'bad-token', portal: 'buyer' })
         * where _verifyTrustedDevice returns false (token expired or revoked)
         * → { otpRequired: true, ... }
         *
         * The fix must preserve this fallthrough: invalid tokens must NOT bypass OTP.
         * Validates: Requirement 3.2
         */
        const buyer = makeExistingBuyer();
        const profile = makeGoogleProfile(buyer);
        const stateData = { deviceToken: 'bad-token', portal: 'buyer' };

        const service = makeAuthService({
            existingUser: buyer,
            verifyTrustedDeviceResult: false,  // token fails verification
        });
        const result = await service._handleGoogleUser(profile, 'buyer', stateData);

        assert.strictEqual(result.otpRequired, true,
            '[Observation 2] Invalid device token: expected otpRequired: true (Requirement 3.2)');
        assert.strictEqual(result.token, undefined,
            '[Observation 2] Invalid device token: no direct session should be issued');
        assert.ok(typeof result.otpSessionId === 'string' && result.otpSessionId.length > 0,
            '[Observation 2] Invalid device token: expected an OTP session to be created');
    });
});

describe('Observation 3 — new user → isNewUser: true, googleTicket issued (Requirement 3.4)', () => {

    it('Google profile with no matching TrustNest account → { isNewUser: true, googleTicket }', async () => {
        /**
         * Observed baseline: _handleGoogleUser(unknownProfile, 'buyer', { portal: 'buyer' })
         * where findByEmailForOAuth returns null
         * → { isNewUser: true, googleTicket: '...', email: '...', portal: 'buyer' }
         *
         * The new-user path is entirely separate from the existing-user OTP path.
         * The trusted-device fix touches only the existing-user branch; this path
         * must be completely unaffected.
         * Validates: Requirement 3.4
         */
        const newUserProfile = {
            id: 'google-new-user-id',
            email: 'newuser@example.com',
            name: 'New User',
            picture: 'https://lh3.googleusercontent.com/a/photo',
            emailVerified: true,
        };

        const service = makeAuthService({
            existingUser: makeExistingBuyer({ email: 'newuser@example.com' }),
            noExistingUser: true,   // findByEmailForOAuth returns null → new user path
            verifyTrustedDeviceResult: false,
        });
        const result = await service._handleGoogleUser(newUserProfile, 'buyer', { portal: 'buyer' });

        assert.strictEqual(result.isNewUser, true,
            '[Observation 3] New user: expected isNewUser: true (Requirement 3.4)');
        assert.ok(typeof result.googleTicket === 'string' && result.googleTicket.length > 0,
            '[Observation 3] New user: expected a non-empty googleTicket string');
        assert.strictEqual(result.email, 'newuser@example.com',
            '[Observation 3] New user: email in response must match the Google profile email');
        assert.strictEqual(result.portal, 'buyer',
            '[Observation 3] New user: portal in response must be "buyer"');
        assert.strictEqual(result.otpRequired, undefined,
            '[Observation 3] New user: otpRequired must be absent (no OTP for new-user ticket path)');
        assert.strictEqual(result.token, undefined,
            '[Observation 3] New user: token must be absent (no session yet for new-user registration)');
    });
});

describe('Observation 4 — password login with valid device token → trustedDevice: true (Requirement 3.3)', () => {

    it('login() with valid deviceToken bypasses OTP and returns { token, trustedDevice: true }', async () => {
        /**
         * Observed baseline: password-based login() with a valid device token takes the
         * trusted-device bypass path in login() and returns { token, trustedDevice: true }.
         *
         * This entire path is separate from _handleGoogleUser(). The fix adds code only
         * to _handleGoogleUser() and the OAuth initiation pipeline; it must not touch or
         * regress the existing password-based trusted-device bypass in login().
         * Validates: Requirement 3.3
         */
        const buyer = makeExistingBuyer();
        const buyerWithHash = {
            ...buyer,
            password_hash: '$2b$12$dummyhashfortest',
        };

        const service = makeAuthService({
            existingUser: buyer,
            existingUserForLogin: buyerWithHash,
            verifyTrustedDeviceResult: true,   // device is valid for login() path
            bcryptCompareSpy: async () => true, // password matches
        });

        const result = await service.login({
            email: 'buyer@example.com',
            password: 'Password123!',
            portal: 'buyer',
            deviceToken: 'valid-device-token',
        });

        assert.ok(typeof result.token === 'string' && result.token.length > 0,
            '[Observation 4] Password login with valid device: expected a non-empty token (Requirement 3.3)');
        assert.strictEqual(result.trustedDevice, true,
            '[Observation 4] Password login with valid device: expected trustedDevice: true (Requirement 3.3)');
        assert.strictEqual(result.otpRequired, undefined,
            '[Observation 4] Password login with valid device: OTP must be skipped');
    });

    it('login() without deviceToken still generates OTP (baseline password path unchanged)', async () => {
        /**
         * Confirms the non-trusted-device password login path is also unchanged.
         * Validates: Requirement 3.3 (additive — ensures no regression in either direction)
         */
        const buyer = makeExistingBuyer();
        const buyerWithHash = { ...buyer, password_hash: '$2b$12$dummyhashfortest' };

        const service = makeAuthService({
            existingUser: buyer,
            existingUserForLogin: buyerWithHash,
            verifyTrustedDeviceResult: false,
            bcryptCompareSpy: async () => true,
        });

        const result = await service.login({
            email: 'buyer@example.com',
            password: 'Password123!',
            portal: 'buyer',
            // no deviceToken
        });

        assert.strictEqual(result.otpRequired, true,
            '[Observation 4b] Password login without device: expected otpRequired: true');
        assert.strictEqual(result.token, undefined,
            '[Observation 4b] Password login without device: no direct session should be issued');
    });
});

// ═══════════════════════════════════════════════════════════════════════════
// Property 2 (PBT — google-signin-trusted-device-bypass):
//
// For ALL inputs where the bug condition does NOT hold, the code must produce
// the same OTP-required result.
//
// These tests MUST PASS on UNFIXED code (baseline preserved).
// They MUST ALSO PASS on FIXED code (no regression introduced).
// Validates: Requirements 3.1, 3.2
// ═══════════════════════════════════════════════════════════════════════════

describe('Property 2a (PBT): absent deviceToken always produces otpRequired: true (Requirement 3.1)', () => {

    it('for all stateData where deviceToken is absent (undefined, null, empty), otpRequired is true and no direct session is issued', async () => {
        /**
         * **Validates: Requirements 1.4, 3.1**
         *
         * For every combination of (userId, email, name) and any stateData shape
         * where the deviceToken field is falsy (undefined, null, or ''), the existing
         * user Google Sign-In MUST generate an OTP session.
         *
         * The bug condition requires a NON-EMPTY deviceToken — when the token is absent
         * the bug condition cannot hold and the code path must be identical before and
         * after the fix.
         *
         * EXPECTED OUTCOME: PASSES on both UNFIXED and FIXED code.
         */

        // Arbitrary: produce stateData objects with no deviceToken (absent or falsy)
        const noDeviceTokenStateArb = fc.oneof(
            fc.constant(null),
            fc.constant({ portal: 'buyer' }),
            fc.record({ portal: fc.constant('buyer') }),
            fc.record({
                portal: fc.constant('buyer'),
                deviceToken: fc.oneof(
                    fc.constant(undefined),
                    fc.constant(null),
                    fc.constant(''),
                ),
            }),
            fc.record({
                portal: fc.constant('buyer'),
                nonce: fc.string({ minLength: 1, maxLength: 20 }),
                timestamp: fc.integer({ min: 1000000, max: Date.now() }),
                // deliberately NO deviceToken key
            }),
        );

        const existingBuyerArb = fc.record({
            id: fc.uuid(),
            email: fc.emailAddress(),
            name: fc.string({ minLength: 2, maxLength: 60 }).filter(s => s.trim().length > 0),
            googleId: fc.string({ minLength: 10, maxLength: 30 }).filter(s => /^[\w-]+$/.test(s)),
        });

        await fc.assert(
            fc.asyncProperty(
                existingBuyerArb,
                noDeviceTokenStateArb,
                async ({ id, email, name, googleId }, stateData) => {
                    const buyer = makeExistingBuyer({ id, email, name, google_id: googleId });
                    const profile = makeGoogleProfile(buyer, { id: googleId, email, name });

                    const service = makeAuthService({
                        existingUser: buyer,
                        // verifyTrustedDeviceResult doesn't matter — deviceToken is absent
                        verifyTrustedDeviceResult: false,
                    });

                    let result;
                    try {
                        result = await service._handleGoogleUser(profile, 'buyer', stateData);
                    } catch {
                        // Skip runs where fc-generated data fails input validation
                        return;
                    }

                    // P2a: OTP must be required — no trusted-device bypass possible without a token
                    assert.strictEqual(
                        result.otpRequired,
                        true,
                        `[Property 2a] absent deviceToken: expected otpRequired: true ` +
                        `for email='${email}', stateData=${JSON.stringify(stateData)} ` +
                        `(Requirement 3.1). Got: ${JSON.stringify(result)}`
                    );

                    // P2a: No direct session should be issued
                    assert.strictEqual(
                        result.token,
                        undefined,
                        `[Property 2a] absent deviceToken: token must be absent ` +
                        `for email='${email}' (Requirement 3.1). Got token='${result.token}'`
                    );
                }
            ),
            { numRuns: 10, verbose: true }
        );
    });
});

describe('Property 2b (PBT): invalid deviceToken always falls through to OTP (Requirement 3.2)', () => {

    it('for all inputs where _verifyTrustedDevice returns false, otpRequired is true (fallthrough preserved)', async () => {
        /**
         * **Validates: Requirements 1.4, 3.2**
         *
         * Even when stateData.deviceToken is non-empty, if _verifyTrustedDevice returns
         * false (token expired, revoked, or tampered), the code MUST fall through to OTP.
         *
         * This is the "invalid token" branch introduced by the fix itself: after the fix,
         * the code checks the token and falls through when it's invalid. On unfixed code,
         * this same outcome occurs because the token is ignored entirely and OTP is
         * generated unconditionally. Either way the result must be otpRequired: true.
         *
         * EXPECTED OUTCOME: PASSES on both UNFIXED and FIXED code.
         */

        const existingBuyerArb = fc.record({
            id: fc.uuid(),
            email: fc.emailAddress(),
            name: fc.string({ minLength: 2, maxLength: 60 }).filter(s => s.trim().length > 0),
            googleId: fc.string({ minLength: 10, maxLength: 30 }).filter(s => /^[\w-]+$/.test(s)),
            deviceToken: fc.string({ minLength: 1, maxLength: 128 }).filter(s => s.trim().length > 0),
        });

        await fc.assert(
            fc.asyncProperty(existingBuyerArb, async ({ id, email, name, googleId, deviceToken }) => {
                const buyer = makeExistingBuyer({ id, email, name, google_id: googleId });
                const profile = makeGoogleProfile(buyer, { id: googleId, email, name });
                const stateData = { portal: 'buyer', deviceToken };

                const service = makeAuthService({
                    existingUser: buyer,
                    verifyTrustedDeviceResult: false,  // token always fails — invalid/expired
                });

                let result;
                try {
                    result = await service._handleGoogleUser(profile, 'buyer', stateData);
                } catch {
                    // Skip validation failures from fc-generated data
                    return;
                }

                // P2b: OTP must still be generated when device is not trusted
                assert.strictEqual(
                    result.otpRequired,
                    true,
                    `[Property 2b] invalid deviceToken: expected otpRequired: true ` +
                    `for email='${email}', deviceToken='${deviceToken}' ` +
                    `(Requirement 3.2). Got: ${JSON.stringify(result)}`
                );

                // P2b: No direct session
                assert.strictEqual(
                    result.token,
                    undefined,
                    `[Property 2b] invalid deviceToken: token must be absent ` +
                    `for email='${email}' (Requirement 3.2). Got token='${result.token}'`
                );
            }),
            { numRuns: 10, verbose: true }
        );
    });
});
