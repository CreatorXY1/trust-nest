'use strict';

/**
 * Bug Condition Exploration Tests — Google Sign-In Trusted Device Bypass
 *
 * These tests are EXPECTED TO FAIL on unfixed code. A test failure here means
 * the bug is confirmed and the root-cause analysis is correct.
 *
 * Validates: Requirements 1.1, 1.4
 *
 * Property 1 (THIS SPEC — google-signin-trusted-device-bypass):
 *   For any existing user (buyer or seller) completing Google Sign-In
 *   where `stateData.deviceToken` is present AND _verifyTrustedDevice returns true,
 *   _handleGoogleUser() MUST return a direct session with `trustedDevice: true` and
 *   MUST NOT return `{ otpRequired: true }`, MUST NOT call _sendOtpEmail, and
 *   MUST NOT write an OTP session to Redis.
 *
 *   Bug condition:
 *     input.loginMethod === 'google'
 *     AND input.rawDeviceToken is non-empty
 *     AND _verifyTrustedDevice(userId, portal, rawDeviceToken) returns true
 *
 *   On UNFIXED code: _handleGoogleUser() ignores stateData.deviceToken entirely,
 *   proceeds to OTP generation, and returns { otpRequired: true, otpSessionId, ... }.
 *   The test assertions that expect { token, trustedDevice: true } FAIL, confirming
 *   the bug.
 *
 * Expected counterexample (buyer):
 *   _handleGoogleUser(existingBuyerProfile, 'buyer', { deviceToken: 'valid-device-token-abc', portal: 'buyer', ... })
 *   → { otpRequired: true, otpSessionId: '...', maskedEmail: '...', expiresIn: 60 }
 *   (OTP generated despite valid trusted-device token — this is the bug)
 *
 * Expected counterexample (seller):
 *   _handleGoogleUser(existingSellerProfile, 'seller', { deviceToken: 'valid-device-token-abc', ... })
 *   → { otpRequired: true, otpSessionId: '...' }
 *   (same bug on the seller path)
 */

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fc = require('fast-check');

// ── Minimal AuthService factory ─────────────────────────────────────────────

/**
 * Build the smallest AuthService instance that allows calling _handleGoogleUser().
 *
 * Key departures from makeAuthService in the googleOtp bug test:
 *   - verifyTrustedDeviceResult: controls what _verifyTrustedDevice returns (default: true)
 *   - db: provides a minimal mock for _verifyTrustedDevice's db.query call
 *     (we also monkey-patch the instance after construction for full control)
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
        verifyTrustedDeviceResult = true,   // true = device is trusted
        ALPHA_EMAIL_MODE = 'test',
    } = overrides;

    const resolvedSellerIdentity = sellerIdentity ?? makeSellerIdentity(existingUser);

    const { AuthService } = require('../AuthService.cjs');

    const mockClient = {};

    // db.query mock for _verifyTrustedDevice — returns rowCount > 0 for a valid device
    const mockDb = {
        query: async (_sql, _params) => ({
            rowCount: verifyTrustedDeviceResult ? 1 : 0,
            rows: [],
        }),
    };

    const instance = new AuthService({
        db: mockDb,
        userRepository: {
            withTransaction: async (fn) => fn(mockClient),
            findByEmailForOAuth: async (_email, _client) => existingUser,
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
            /**
             * Minimal seller state with the context shape AuthService expects.
             * _sellerContextClaims reads: membership_id, business_id, membership_role, seller_account_id
             */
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
        bcrypt: {},
        crypto: require('node:crypto'),
        uuid: () => 'test-otp-session-id',
        redis: {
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
            del: async (key) => {
                redisStore.delete(key);
            },
            exists: async (key) => (redisStore.has(key) ? 1 : 0),
        },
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

    // Also monkey-patch _verifyTrustedDevice directly for full control.
    // This takes precedence over db.query and removes any async DB variance.
    instance._verifyTrustedDevice = async (_userId, _portal, _token) => verifyTrustedDeviceResult;

    // Prevent profile picture update from making real HTTP calls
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

/**
 * Build stateData that includes a valid deviceToken.
 * This is the input shape that triggers the bug condition.
 */
function makeStateDataWithDeviceToken(portal, user, deviceToken = 'valid-device-token-abc') {
    return {
        portal,
        intendedEmail: portal === 'seller' ? user.email : undefined,
        deviceToken,
        nonce: 'test-nonce',
        timestamp: Date.now(),
    };
}

// ═══════════════════════════════════════════════════════════════════════════
// Bug Condition — Direct unit assertions
//
// Each case calls _handleGoogleUser() for an existing user WITH a valid
// deviceToken in stateData and asserts the EXPECTED CORRECT (fixed) behavior:
//   - result.token is a non-empty string (direct session issued)
//   - result.trustedDevice === true
//   - result.otpRequired is undefined or false
//   - _sendOtpEmail was NOT called
//   - Redis does NOT contain an auth:otp:session:* key
//
// On UNFIXED code:
//   - _handleGoogleUser() ignores stateData.deviceToken
//   - result is { otpRequired: true, otpSessionId: '...', ... }
//   - result.token is undefined → assertion on result.token being a string FAILS
//   - result.trustedDevice is undefined → assertion FAILS
//   - _sendOtpEmail WAS called → assertion (not called) FAILS
//   - Redis HAS the OTP session key → assertion (absent) FAILS
//
// THESE TESTS ARE EXPECTED TO FAIL on unfixed code. Failure = bug confirmed.
// Validates: Requirements 1.1, 1.4
// ═══════════════════════════════════════════════════════════════════════════

describe('Bug Condition — existing buyer with valid deviceToken should bypass OTP (EXPECTED TO FAIL on unfixed code)', () => {

    it('Case 1 — existing buyer: should return { token, trustedDevice:true } but returns { otpRequired:true } on unfixed code', async () => {
        /**
         * Bug condition:
         *   - Existing buyer with a valid trusted-device token in stateData
         *   - _verifyTrustedDevice is mocked to return true
         *
         * On UNFIXED code: _handleGoogleUser() ignores stateData.deviceToken entirely
         *   and returns { otpRequired: true, otpSessionId: '...', ... }.
         *   - result.token is undefined  → assertion that it's a non-empty string FAILS
         *   - result.trustedDevice is undefined → assertion FAILS
         *   - _sendOtpEmail was called   → "not called" assertion FAILS
         *   - Redis has an OTP session   → "absent" assertion FAILS
         *
         * EXPECTED OUTCOME: Test FAILS on unfixed code.
         * Counterexample:
         *   _handleGoogleUser(existingBuyerProfile, 'buyer', { deviceToken: 'valid-device-token-abc' })
         *   → { otpRequired: true, otpSessionId: 'test-otp-session-id', maskedEmail: '...', expiresIn: 60 }
         *   (OTP generated despite valid trusted-device token — this is the bug, Requirement 1.1 + 1.4)
         */
        const buyer = makeExistingBuyer();
        const profile = makeGoogleProfile(buyer);
        const stateData = makeStateDataWithDeviceToken('buyer', buyer);

        const sendOtpEmailCalls = [];
        const redisStore = new Map();

        const service = makeAuthService({
            existingUser: buyer,
            portal: 'buyer',
            verifyTrustedDeviceResult: true,
            sendOtpEmailSpy: async (params) => {
                sendOtpEmailCalls.push(params);
                return { provider: 'console' };
            },
            redisStore,
        });

        let result;
        try {
            result = await service._handleGoogleUser(profile, 'buyer', stateData);
        } catch (err) {
            assert.fail(
                `[Bug Condition - Case 1] _handleGoogleUser() threw unexpectedly: ${err.message}. ` +
                `Expected it to return either the buggy { otpRequired } or the fixed { token, trustedDevice } result.`
            );
        }

        // ── P1: Direct session token must be present ─────────────────────
        // On UNFIXED code: result.token is undefined → this assertion FAILS.
        // Counterexample: result = { otpRequired: true, otpSessionId: '...', maskedEmail: '...' }
        assert.ok(
            typeof result.token === 'string' && result.token.length > 0,
            `[Bug Condition - Case 1] UNFIXED counterexample: ` +
            `_handleGoogleUser(existingBuyerProfile, 'buyer', { deviceToken: 'valid-device-token-abc', ... }) ` +
            `returned { otpRequired: ${result.otpRequired}, otpSessionId: '${result.otpSessionId}' } ` +
            `instead of { token: '<jwt>', trustedDevice: true }. ` +
            `OTP was generated despite a valid trusted-device token (Requirement 1.1, 1.4).`
        );

        // ── P1: trustedDevice flag must be true ───────────────────────────
        // On UNFIXED code: result.trustedDevice is undefined → assertion FAILS.
        assert.equal(
            result.trustedDevice,
            true,
            `[Bug Condition - Case 1] UNFIXED: result.trustedDevice is '${result.trustedDevice}' ` +
            `(expected true). The trusted-device bypass flag is absent (Requirement 2.1).`
        );

        // ── P2: No OTP required flag ──────────────────────────────────────
        // On UNFIXED code: result.otpRequired is true → assertion FAILS.
        assert.ok(
            !result.otpRequired,
            `[Bug Condition - Case 1] UNFIXED: result.otpRequired is '${result.otpRequired}' ` +
            `(expected undefined or false). OTP should be skipped for a trusted device (Requirement 2.4).`
        );

        // ── P3: _sendOtpEmail must NOT have been called ───────────────────
        // On UNFIXED code: sendOtpEmailCalls.length === 1 → assertion FAILS.
        assert.equal(
            sendOtpEmailCalls.length,
            0,
            `[Bug Condition - Case 1] UNFIXED: _sendOtpEmail was called ${sendOtpEmailCalls.length} time(s) ` +
            `(expected 0). An OTP email was sent even though the device is trusted (Requirement 2.4).`
        );

        // ── P4: Redis must NOT contain an OTP session key ─────────────────
        // On UNFIXED code: Redis has the OTP session key → assertion FAILS.
        const hasOtpSession = [...redisStore.keys()].some(k => k.startsWith('auth:otp:session:'));
        assert.equal(
            hasOtpSession,
            false,
            `[Bug Condition - Case 1] UNFIXED: Redis contains an OTP session key even though ` +
            `the device is trusted. Keys: ${JSON.stringify([...redisStore.keys()])}. ` +
            `No OTP session should be created for a trusted device (Requirement 2.4).`
        );
    });

    it('Case 2 — existing seller: should return { token, trustedDevice:true } but returns { otpRequired:true } on unfixed code', async () => {
        /**
         * Bug condition (seller portal):
         *   - Existing seller with a valid trusted-device token in stateData
         *   - _verifyTrustedDevice is mocked to return true
         *
         * On UNFIXED code: returns { otpRequired: true, otpSessionId: '...', ... }.
         *
         * EXPECTED OUTCOME: Test FAILS on unfixed code.
         * Counterexample:
         *   _handleGoogleUser(existingSellerProfile, 'seller', { deviceToken: 'valid-device-token-abc' })
         *   → { otpRequired: true, otpSessionId: '...' }
         *   (OTP generated despite valid trusted-device token)
         */
        const seller = makeExistingSeller();
        const profile = makeGoogleProfile(seller);
        const stateData = makeStateDataWithDeviceToken('seller', seller);
        const identity = makeSellerIdentity(seller);

        const sendOtpEmailCalls = [];
        const redisStore = new Map();

        const service = makeAuthService({
            existingUser: seller,
            portal: 'seller',
            sellerIdentity: identity,
            verifyTrustedDeviceResult: true,
            sendOtpEmailSpy: async (params) => {
                sendOtpEmailCalls.push(params);
                return { provider: 'console' };
            },
            redisStore,
        });

        let result;
        try {
            result = await service._handleGoogleUser(profile, 'seller', stateData);
        } catch (err) {
            assert.fail(
                `[Bug Condition - Case 2] _handleGoogleUser() threw unexpectedly: ${err.message}. ` +
                `Expected either the buggy { otpRequired } or the fixed { token, trustedDevice } result.`
            );
        }

        // ── P1: Direct session token must be present ─────────────────────
        // On UNFIXED code: result.token is undefined → assertion FAILS.
        assert.ok(
            typeof result.token === 'string' && result.token.length > 0,
            `[Bug Condition - Case 2] UNFIXED counterexample: ` +
            `_handleGoogleUser(existingSellerProfile, 'seller', { deviceToken: 'valid-device-token-abc', ... }) ` +
            `returned { otpRequired: ${result.otpRequired}, otpSessionId: '${result.otpSessionId}' } ` +
            `instead of { token: '<jwt>', trustedDevice: true }. ` +
            `OTP was generated despite a valid trusted-device token (Requirement 1.1, 1.4).`
        );

        // ── P1: trustedDevice flag must be true ───────────────────────────
        assert.equal(
            result.trustedDevice,
            true,
            `[Bug Condition - Case 2] UNFIXED: result.trustedDevice is '${result.trustedDevice}' ` +
            `(expected true). Trusted-device bypass absent for seller (Requirement 2.1).`
        );

        // ── P2: No OTP required ────────────────────────────────────────────
        assert.ok(
            !result.otpRequired,
            `[Bug Condition - Case 2] UNFIXED: result.otpRequired is '${result.otpRequired}' ` +
            `(expected undefined or false) for seller portal (Requirement 2.4).`
        );

        // ── P3: _sendOtpEmail must NOT have been called ───────────────────
        assert.equal(
            sendOtpEmailCalls.length,
            0,
            `[Bug Condition - Case 2] UNFIXED: _sendOtpEmail was called ${sendOtpEmailCalls.length} time(s) ` +
            `for seller with a trusted device (expected 0) (Requirement 2.4).`
        );

        // ── P4: Redis must NOT contain an OTP session key ─────────────────
        const hasOtpSession = [...redisStore.keys()].some(k => k.startsWith('auth:otp:session:'));
        assert.equal(
            hasOtpSession,
            false,
            `[Bug Condition - Case 2] UNFIXED: Redis has an OTP session key for a trusted seller. ` +
            `Keys: ${JSON.stringify([...redisStore.keys()])} (Requirement 2.4).`
        );
    });

    it('Case 3 — seller result must include sellerContext when trustedDevice bypass fires', async () => {
        /**
         * Verifies the seller session shape specifically:
         * When the trusted-device bypass fires for a seller, the result must
         * include sellerContext (from _sellerSession) alongside trustedDevice: true.
         *
         * On UNFIXED code: result has no token → first assertion FAILS.
         *
         * EXPECTED OUTCOME: Test FAILS on unfixed code.
         */
        const seller = makeExistingSeller();
        const profile = makeGoogleProfile(seller);
        const stateData = makeStateDataWithDeviceToken('seller', seller);

        const service = makeAuthService({
            existingUser: seller,
            portal: 'seller',
            verifyTrustedDeviceResult: true,
        });

        let result;
        try {
            result = await service._handleGoogleUser(profile, 'seller', stateData);
        } catch (err) {
            assert.fail(
                `[Bug Condition - Case 3] _handleGoogleUser() threw: ${err.message}`
            );
        }

        // On UNFIXED code: no token → FAILS
        assert.ok(
            typeof result.token === 'string' && result.token.length > 0,
            `[Bug Condition - Case 3] UNFIXED: result.token absent. ` +
            `Trusted-device seller bypass was not applied (Requirement 1.1, 1.4).`
        );

        assert.equal(
            result.trustedDevice,
            true,
            `[Bug Condition - Case 3] UNFIXED: result.trustedDevice is '${result.trustedDevice}'.`
        );

        // The seller session shape includes a sellerContext property (can be null or object)
        // when _sellerSession is called; the key should exist on the result.
        assert.ok(
            'sellerContext' in result,
            `[Bug Condition - Case 3] UNFIXED: result.sellerContext key absent. ` +
            `The seller trusted-device session should include sellerContext from _sellerSession().`
        );
    });
});

// ═══════════════════════════════════════════════════════════════════════════
// Property 1 (PBT — google-signin-trusted-device-bypass):
//
// For ANY (userId, email, name) tuple where _verifyTrustedDevice returns true,
// _handleGoogleUser() with stateData.deviceToken present MUST return a direct
// session with trustedDevice: true — and MUST NOT generate an OTP session.
//
// THIS TEST IS EXPECTED TO FAIL on unfixed code — failure confirms the bug.
// Validates: Requirements 1.1, 1.4
// ═══════════════════════════════════════════════════════════════════════════

describe('Property 1 (PBT): _handleGoogleUser() must return direct session for all trusted-device buyer inputs — EXPECTED TO FAIL on unfixed code', () => {

    it('asserts { token, trustedDevice:true } for all existing buyer profiles with valid device token — FAILS on unfixed code', async () => {
        /**
         * **Validates: Requirements 1.1, 1.4**
         *
         * Scoped PBT: existing buyer completing Google Sign-In where:
         *   - stateData contains a non-empty deviceToken
         *   - _verifyTrustedDevice is mocked to always return true
         *
         * For every (userId, email, name, deviceToken) combination:
         *   - result.token must be a non-empty string (direct session)
         *   - result.trustedDevice must be true
         *   - result.otpRequired must be absent/false
         *   - _sendOtpEmail must NOT be called
         *   - Redis must NOT contain an auth:otp:session:* key
         *
         * On UNFIXED code: result.otpRequired === true for every input.
         * The first assertion fails and fast-check reports the counterexample.
         *
         * Counter-example format (unfixed code):
         *   _handleGoogleUser({ email: <email>, id: <googleId>, ... }, 'buyer',
         *     { deviceToken: '<token>', portal: 'buyer', ... })
         *   → { otpRequired: true, otpSessionId: 'test-otp-session-id', maskedEmail: '...', expiresIn: 60 }
         *   (expected: { token: 'mock.jwt.token', trustedDevice: true, user: {...} })
         *
         * EXPECTED OUTCOME: FAILS on unfixed code (every input trips the assertion).
         */

        const existingBuyerArb = fc.record({
            id: fc.uuid(),
            email: fc.emailAddress(),
            name: fc.string({ minLength: 2, maxLength: 60 }).filter(s => s.trim().length > 0),
            googleId: fc.string({ minLength: 10, maxLength: 30 }).filter(s => /^[\w-]+$/.test(s)),
            deviceToken: fc.string({ minLength: 10, maxLength: 64 }).filter(s => s.trim().length > 0),
        });

        await fc.assert(
            fc.asyncProperty(existingBuyerArb, async ({ id, email, name, googleId, deviceToken }) => {
                const buyer = makeExistingBuyer({ id, email, name, google_id: googleId });
                const profile = makeGoogleProfile(buyer, { id: googleId, email, name });
                const stateData = makeStateDataWithDeviceToken('buyer', buyer, deviceToken);

                const sendOtpEmailCalls = [];
                const redisStore = new Map();

                const service = makeAuthService({
                    existingUser: buyer,
                    portal: 'buyer',
                    verifyTrustedDeviceResult: true,
                    sendOtpEmailSpy: async (p) => { sendOtpEmailCalls.push(p); return { provider: 'console' }; },
                    redisStore,
                });

                let result;
                try {
                    result = await service._handleGoogleUser(profile, 'buyer', stateData);
                } catch {
                    // If the method throws due to fc-generated data failing validation,
                    // skip this run — we're testing the trusted-device bypass, not input validation.
                    return;
                }

                // P1: Direct session token — FAILS on unfixed code (result.token is undefined).
                assert.ok(
                    typeof result.token === 'string' && result.token.length > 0,
                    `[Property 1 - Buyer PBT] UNFIXED counterexample: ` +
                    `_handleGoogleUser({ email: '${email}' }, 'buyer', { deviceToken: '${deviceToken}' }) ` +
                    `→ { otpRequired: ${result.otpRequired}, otpSessionId: '${result.otpSessionId}' }. ` +
                    `OTP generated despite valid trusted-device token for email='${email}' (Requirement 1.1, 1.4).`
                );

                // P1: trustedDevice flag — FAILS on unfixed code.
                assert.equal(
                    result.trustedDevice,
                    true,
                    `[Property 1 - Buyer PBT] UNFIXED: result.trustedDevice='${result.trustedDevice}' ` +
                    `for email='${email}', deviceToken='${deviceToken}' (Requirement 2.1).`
                );

                // P2: No OTP required — FAILS on unfixed code.
                assert.ok(
                    !result.otpRequired,
                    `[Property 1 - Buyer PBT] UNFIXED: result.otpRequired='${result.otpRequired}' ` +
                    `for buyer email='${email}' with valid device token (Requirement 2.4).`
                );

                // P3: _sendOtpEmail not called — FAILS on unfixed code.
                assert.equal(
                    sendOtpEmailCalls.length,
                    0,
                    `[Property 1 - Buyer PBT] UNFIXED: _sendOtpEmail called ${sendOtpEmailCalls.length} time(s) ` +
                    `for buyer email='${email}' with trusted device (Requirement 2.4).`
                );

                // P4: No OTP session in Redis — FAILS on unfixed code.
                const hasOtpSession = [...redisStore.keys()].some(k => k.startsWith('auth:otp:session:'));
                assert.equal(
                    hasOtpSession,
                    false,
                    `[Property 1 - Buyer PBT] UNFIXED: Redis has OTP session for trusted buyer ` +
                    `email='${email}'. Keys: ${JSON.stringify([...redisStore.keys()])} (Requirement 2.4).`
                );
            }),
            {
                numRuns: 10,
                verbose: true,
            }
        );
    });

    it('asserts { token, trustedDevice:true } for all existing seller profiles with valid device token — FAILS on unfixed code', async () => {
        /**
         * **Validates: Requirements 1.1, 1.4**
         *
         * Same as the buyer PBT but for seller portal.
         * The seller path in _handleGoogleUser() calls _getSellerState before
         * returning the session — the trusted-device check must also skip OTP
         * on the seller branch.
         *
         * Counter-example format (unfixed code):
         *   _handleGoogleUser({ email: <email>, id: <googleId>, ... }, 'seller',
         *     { deviceToken: '<token>', intendedEmail: <email>, ... })
         *   → { otpRequired: true, otpSessionId: '...' }
         *
         * EXPECTED OUTCOME: FAILS on unfixed code.
         */

        const existingSellerArb = fc.record({
            id: fc.uuid(),
            email: fc.emailAddress(),
            name: fc.string({ minLength: 2, maxLength: 60 }).filter(s => s.trim().length > 0),
            googleId: fc.string({ minLength: 10, maxLength: 30 }).filter(s => /^[\w-]+$/.test(s)),
            deviceToken: fc.string({ minLength: 10, maxLength: 64 }).filter(s => s.trim().length > 0),
        });

        await fc.assert(
            fc.asyncProperty(existingSellerArb, async ({ id, email, name, googleId, deviceToken }) => {
                const seller = makeExistingSeller({ id, email, name, google_id: googleId });
                const profile = makeGoogleProfile(seller, { id: googleId, email, name });
                const stateData = makeStateDataWithDeviceToken('seller', seller, deviceToken);
                const identity = makeSellerIdentity(seller);

                const sendOtpEmailCalls = [];
                const redisStore = new Map();

                const service = makeAuthService({
                    existingUser: seller,
                    portal: 'seller',
                    sellerIdentity: identity,
                    verifyTrustedDeviceResult: true,
                    sendOtpEmailSpy: async (p) => { sendOtpEmailCalls.push(p); return { provider: 'console' }; },
                    redisStore,
                });

                let result;
                try {
                    result = await service._handleGoogleUser(profile, 'seller', stateData);
                } catch {
                    // Skip runs where fc-generated data fails seller-portal validation
                    return;
                }

                // P1: Direct session token — FAILS on unfixed code.
                assert.ok(
                    typeof result.token === 'string' && result.token.length > 0,
                    `[Property 1 - Seller PBT] UNFIXED counterexample: ` +
                    `_handleGoogleUser({ email: '${email}' }, 'seller', { deviceToken: '${deviceToken}' }) ` +
                    `→ { otpRequired: ${result.otpRequired}, otpSessionId: '${result.otpSessionId}' }. ` +
                    `OTP generated despite valid trusted-device token for seller email='${email}' (Requirement 1.1, 1.4).`
                );

                // P1: trustedDevice flag — FAILS on unfixed code.
                assert.equal(
                    result.trustedDevice,
                    true,
                    `[Property 1 - Seller PBT] UNFIXED: result.trustedDevice='${result.trustedDevice}' ` +
                    `for seller email='${email}' (Requirement 2.1).`
                );

                // P2: No OTP required — FAILS on unfixed code.
                assert.ok(
                    !result.otpRequired,
                    `[Property 1 - Seller PBT] UNFIXED: result.otpRequired='${result.otpRequired}' ` +
                    `for seller email='${email}' with valid device token (Requirement 2.4).`
                );

                // P3: _sendOtpEmail not called — FAILS on unfixed code.
                assert.equal(
                    sendOtpEmailCalls.length,
                    0,
                    `[Property 1 - Seller PBT] UNFIXED: _sendOtpEmail called ${sendOtpEmailCalls.length} time(s) ` +
                    `for seller email='${email}' with trusted device (Requirement 2.4).`
                );

                // P4: No OTP session in Redis — FAILS on unfixed code.
                const hasOtpSession = [...redisStore.keys()].some(k => k.startsWith('auth:otp:session:'));
                assert.equal(
                    hasOtpSession,
                    false,
                    `[Property 1 - Seller PBT] UNFIXED: Redis has OTP session for trusted seller ` +
                    `email='${email}'. Keys: ${JSON.stringify([...redisStore.keys()])} (Requirement 2.4).`
                );
            }),
            {
                numRuns: 10,
                verbose: true,
            }
        );
    });
});
