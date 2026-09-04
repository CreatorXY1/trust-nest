'use strict';

/**
 * Bug Condition Exploration Tests — Google Sign-In Missing OTP Verification
 *
 * These tests are EXPECTED TO FAIL on unfixed code. A test failure here means
 * the bug is confirmed and the root-cause analysis is correct.
 *
 * Validates: Requirements 1.1, 1.2, 1.3
 *
 * Property 1 (THIS SPEC — google-signin-otp-bypass):
 *   For any existing user (buyer or seller) completing Google Sign-In,
 *   _handleGoogleUser() MUST return { otpRequired: true, otpSessionId, maskedEmail }
 *   and MUST NOT return a live JWT token.
 *
 *   Bug condition:
 *     input.userExists === true
 *     AND input.loginMethod === 'google'
 *     AND input.otpVerified === false
 *
 *   On UNFIXED code: _handleGoogleUser() calls this.signToken() and returns
 *   { user, token: '<jwt>', isNewUser: false } — no OTP session is created and
 *   no OTP email is sent. The test assertions that expect otpRequired/otpSessionId
 *   and the absence of a token will FAIL, confirming the bug exists.
 *
 * Expected counterexample (buyer):
 *   _handleGoogleUser(existingBuyerProfile, 'buyer', stateData)
 *   → { user: {...}, token: '<jwt>', isNewUser: false }
 *   (OTP was never generated; token was issued without verification)
 *
 * Expected counterexample (seller):
 *   _handleGoogleUser(existingSellerProfile, 'seller', stateData)
 *   → { user: {...}, token: '<jwt>', isNewUser: false }
 *   (OTP was never generated; token was issued without verification)
 */

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fc = require('fast-check');

// ── Minimal AuthService factory ─────────────────────────────────────────────

/**
 * Build the smallest AuthService instance that allows calling _handleGoogleUser().
 *
 * We mock the minimum set of dependencies required:
 *   - userRepository: withTransaction (executes callback with a mock client),
 *     findByEmailForOAuth (returns the existing user), linkGoogleId (no-op),
 *     findById (returns the existing user), promoteToSeller (no-op),
 *     updateProfilePicture (no-op)
 *   - businessRepository: findSellerIdentityByEmail (returns identity for seller),
 *     acceptInvitation (no-op)
 *   - redis: a Map-backed in-memory store (setex/get/del/exists)
 *   - signToken: captured spy to verify it is NOT called
 *   - _sendOtpEmail: replaced in each test to spy on calls
 *
 * @param {object} overrides
 *   - existingUser: user object returned by findByEmailForOAuth (defaults to buyer)
 *   - portal: 'buyer' | 'seller' (default: 'buyer')
 *   - sellerIdentity: override for seller portal identity object
 *   - sendOtpEmailSpy: function to capture _sendOtpEmail calls
 *   - signTokenSpy: function to capture signToken calls
 *   - redisStore: Map to capture Redis setex calls
 */
function makeAuthService(overrides = {}) {
    const {
        existingUser = makeExistingBuyer(),
        portal = 'buyer',
        sellerIdentity = makeSellerIdentity(existingUser),
        sendOtpEmailSpy = async () => ({ provider: 'console' }),
        signTokenSpy = () => 'mock.jwt.token',
        redisStore = new Map(),
        ALPHA_EMAIL_MODE = 'test',
    } = overrides;

    const { AuthService } = require('../AuthService.cjs');

    const mockClient = {}; // passed to repository methods but not used in our mocks

    const instance = new AuthService({
        db: {},
        userRepository: {
            /**
             * withTransaction runs the callback immediately with a fake client.
             * This avoids needing a real PostgreSQL connection.
             */
            withTransaction: async (fn) => fn(mockClient),
            findByEmailForOAuth: async (_email, _client) => existingUser,
            findById: async (_id, _select, _client) => existingUser,
            linkGoogleId: async (_userId, _googleId, _client) => { },
            promoteToSeller: async (_userId, _select, _client) => existingUser,
            updateProfilePicture: async (_userId, _url, _client) => { },
        },
        businessRepository: {
            findSellerIdentityByEmail: async (_email, _client) => sellerIdentity,
            acceptInvitation: async (_params, _client) => true,
        },
        sellerMembershipService: {
            /**
             * sellerMembershipService.getState() is called by _getSellerState().
             * Return a minimal state object with the context shape AuthService expects.
             * _sellerContextClaims() reads: membership_id, business_id, membership_role, seller_account_id
             */
            getState: async (_userId, _requestedBusinessId, _client) => ({
                context: {
                    membership_id: 'mem-001',
                    business_id: 'biz-001',
                    membership_role: 'OWNER',
                    seller_account_id: 'user-seller-001',
                },
                publicContext: {
                    businessId: 'biz-001',
                    businessName: "Test Seller's Shop",
                },
            }),
        },
        bcrypt: {},
        crypto: require('node:crypto'),
        /**
         * uuid must be passed as a callable function — AuthService calls this.uuid()
         * directly (not this.uuid.v4()).
         */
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

    // Replace _sendOtpEmail with the provided spy after construction.
    // This lets us capture calls without touching the constructor.
    instance._sendOtpEmail = sendOtpEmailSpy;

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

/**
 * Make a seller identity — returned by findSellerIdentityByEmail.
 * Must have at least one membership for the seller path to proceed
 * without redirecting to the invitation flow.
 */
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

/**
 * Build a realistic Google OAuth profile for an existing user.
 * emailVerified = true is required for the seller portal path.
 */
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
 * Build the OAuth state data expected by _handleGoogleUser.
 * For seller portal, intendedEmail must match the profile email.
 */
function makeStateData(portal, user) {
    return {
        portal,
        intendedEmail: portal === 'seller' ? user.email : undefined,
        nonce: 'test-nonce',
        timestamp: Date.now(),
    };
}

// ═══════════════════════════════════════════════════════════════════════════
// Bug Condition — Direct unit assertions
//
// Each case calls _handleGoogleUser() for an existing user and asserts the
// CORRECT (fixed) behavior:
//   - result.otpRequired === true
//   - result.otpSessionId exists
//   - result.token is absent
//   - _sendOtpEmail was called once
//   - Redis contains the OTP session key
//
// On UNFIXED code:
//   - result has { user, token: '<jwt>', isNewUser: false }
//   - result.otpRequired is undefined → assertions FAIL
//   - _sendOtpEmail was never called → assertion FAILS
//   - Redis has no OTP session key → assertion FAILS
//
// THESE TESTS ARE EXPECTED TO FAIL on unfixed code. Failure = bug confirmed.
// Validates: Requirements 1.1, 1.2, 1.3
// ═══════════════════════════════════════════════════════════════════════════

describe('Bug Condition — Direct unit: _handleGoogleUser() issues JWT without OTP for existing users (EXPECTED TO FAIL on unfixed code)', () => {

    it('Case 1 — existing buyer: should return otpRequired:true but returns { user, token } on unfixed code', async () => {
        /**
         * Bug condition:
         *   - Existing buyer with google_id already linked
         *   - loginMethod = 'google', userExists = true, otpVerified = false
         *
         * On UNFIXED code: returns { user: {...}, token: '<jwt>', isNewUser: false }
         *   - result.token exists     → proves JWT was issued without OTP
         *   - result.otpRequired is undefined → proves no OTP gate
         *   - signToken was called    → proves token was generated prematurely
         *   - _sendOtpEmail not called → proves no OTP was sent
         *   - Redis has no OTP session key → proves no session was created
         *
         * EXPECTED OUTCOME: Test FAILS on unfixed code.
         * Counterexample: _handleGoogleUser(existingBuyerProfile, 'buyer', stateData)
         *   → { user: { id: 'user-buyer-001', ... }, token: 'mock.jwt.token', isNewUser: false }
         */
        const buyer = makeExistingBuyer();
        const profile = makeGoogleProfile(buyer);
        const stateData = makeStateData('buyer', buyer);

        const signTokenCalls = [];
        const sendOtpEmailCalls = [];
        const redisStore = new Map();

        const service = makeAuthService({
            existingUser: buyer,
            portal: 'buyer',
            signTokenSpy: (user, claims) => {
                signTokenCalls.push({ user, claims });
                return 'mock.jwt.token';
            },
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
                `Expected it to return either the buggy { token } result or the fixed { otpRequired } result.`
            );
        }

        // ── P1: No premature token ──────────────────────────────────────────
        // On UNFIXED code: result.token is 'mock.jwt.token' → this assertion FAILS.
        // On FIXED code: result.token is absent → assertion PASSES.
        assert.equal(
            result.token,
            undefined,
            `[Bug Condition - Case 1] UNFIXED counterexample: ` +
            `_handleGoogleUser(existingBuyerProfile, 'buyer', stateData) returned ` +
            `{ user: ${JSON.stringify(result.user?.id)}, token: '${result.token}', isNewUser: ${result.isNewUser} }. ` +
            `A live JWT was issued without OTP verification — this is the bug (Requirement 1.1).`
        );

        // ── P1: otpRequired must be true ────────────────────────────────────
        // On UNFIXED code: result.otpRequired is undefined → this assertion FAILS.
        assert.equal(
            result.otpRequired,
            true,
            `[Bug Condition - Case 1] UNFIXED: result.otpRequired is '${result.otpRequired}' ` +
            `(expected true). No OTP gate was present — the buyer logged in without 2FA (Requirement 1.1).`
        );

        // ── P2: otpSessionId must be present ───────────────────────────────
        // On UNFIXED code: result.otpSessionId is undefined → this assertion FAILS.
        assert.ok(
            typeof result.otpSessionId === 'string' && result.otpSessionId.length > 0,
            `[Bug Condition - Case 1] UNFIXED: result.otpSessionId is absent ('${result.otpSessionId}'). ` +
            `No OTP session was created for the existing buyer (Requirement 1.2).`
        );

        // ── P3: _sendOtpEmail must have been called once ────────────────────
        // On UNFIXED code: sendOtpEmailCalls.length is 0 → this assertion FAILS.
        assert.equal(
            sendOtpEmailCalls.length,
            1,
            `[Bug Condition - Case 1] UNFIXED: _sendOtpEmail was called ${sendOtpEmailCalls.length} time(s) ` +
            `(expected 1). No OTP email was sent to the buyer (Requirement 1.3).`
        );

        // ── P2: Redis must contain the OTP session key ─────────────────────
        // On UNFIXED code: Redis is empty → this assertion FAILS.
        const otpSessionKey = `auth:otp:session:${result.otpSessionId ?? 'test-otp-session-id'}`;
        assert.ok(
            redisStore.has(otpSessionKey),
            `[Bug Condition - Case 1] UNFIXED: Redis key '${otpSessionKey}' does not exist. ` +
            `No OTP session was stored (Requirement 1.2, Expected Behavior P2).`
        );

        // ── P2: Redis session must have purpose 'google_login_2fa' ─────────
        if (redisStore.has(otpSessionKey)) {
            const stored = JSON.parse(redisStore.get(otpSessionKey).value);
            assert.equal(
                stored.purpose,
                'google_login_2fa',
                `[Bug Condition - Case 1] UNFIXED: Redis session purpose is '${stored.purpose}' ` +
                `(expected 'google_login_2fa'). Wrong OTP purpose stored (Requirement 2.2).`
            );
        }
    });

    it('Case 2 — existing seller: should return otpRequired:true but returns { user, token } on unfixed code', async () => {
        /**
         * Bug condition:
         *   - Existing seller with google_id already linked and active membership
         *   - loginMethod = 'google', userExists = true, otpVerified = false
         *
         * On UNFIXED code: returns { user: {...}, token: '<jwt>', isNewUser: false }
         *
         * EXPECTED OUTCOME: Test FAILS on unfixed code.
         * Counterexample: _handleGoogleUser(existingSellerProfile, 'seller', stateData)
         *   → { user: { id: 'user-seller-001', ... }, token: 'mock.jwt.token', isNewUser: false }
         */
        const seller = makeExistingSeller();
        const profile = makeGoogleProfile(seller);
        const stateData = makeStateData('seller', seller);
        const identity = makeSellerIdentity(seller);

        const signTokenCalls = [];
        const sendOtpEmailCalls = [];
        const redisStore = new Map();

        const service = makeAuthService({
            existingUser: seller,
            portal: 'seller',
            sellerIdentity: identity,
            signTokenSpy: (user, claims) => {
                signTokenCalls.push({ user, claims });
                return 'mock.jwt.token';
            },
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
                `Expected it to return either the buggy { token } result or the fixed { otpRequired } result.`
            );
        }

        // ── P1: No premature token ──────────────────────────────────────────
        // On UNFIXED code: result.token is 'mock.jwt.token' → this assertion FAILS.
        assert.equal(
            result.token,
            undefined,
            `[Bug Condition - Case 2] UNFIXED counterexample: ` +
            `_handleGoogleUser(existingSellerProfile, 'seller', stateData) returned ` +
            `{ user: ${JSON.stringify(result.user?.id)}, token: '${result.token}', isNewUser: ${result.isNewUser} }. ` +
            `A live JWT was issued for an existing seller without OTP verification (Requirement 1.2).`
        );

        // ── P1: otpRequired must be true ────────────────────────────────────
        assert.equal(
            result.otpRequired,
            true,
            `[Bug Condition - Case 2] UNFIXED: result.otpRequired is '${result.otpRequired}' ` +
            `(expected true). Seller completed Google Sign-In without 2FA (Requirement 1.2).`
        );

        // ── P2: otpSessionId must be present ───────────────────────────────
        assert.ok(
            typeof result.otpSessionId === 'string' && result.otpSessionId.length > 0,
            `[Bug Condition - Case 2] UNFIXED: result.otpSessionId is absent ('${result.otpSessionId}'). ` +
            `No OTP session was created for the existing seller (Requirement 1.2).`
        );

        // ── P3: _sendOtpEmail must have been called once ────────────────────
        assert.equal(
            sendOtpEmailCalls.length,
            1,
            `[Bug Condition - Case 2] UNFIXED: _sendOtpEmail was called ${sendOtpEmailCalls.length} time(s) ` +
            `(expected 1). No OTP email was sent to the seller (Requirement 1.3).`
        );

        // ── P2: Redis must contain the OTP session key ─────────────────────
        const otpSessionKey = `auth:otp:session:${result.otpSessionId ?? 'test-otp-session-id'}`;
        assert.ok(
            redisStore.has(otpSessionKey),
            `[Bug Condition - Case 2] UNFIXED: Redis key '${otpSessionKey}' does not exist. ` +
            `No OTP session was stored for seller (Requirement 1.2, Expected Behavior P2).`
        );

        // ── P2: Redis session purpose must be 'google_login_2fa' ───────────
        if (redisStore.has(otpSessionKey)) {
            const stored = JSON.parse(redisStore.get(otpSessionKey).value);
            assert.equal(
                stored.purpose,
                'google_login_2fa',
                `[Bug Condition - Case 2] UNFIXED: Redis session purpose is '${stored.purpose}' ` +
                `(expected 'google_login_2fa'). Wrong OTP purpose stored (Requirement 2.2).`
            );
        }
    });

    it('Case 3 — signToken must NOT be called for existing users: called prematurely on unfixed code', async () => {
        /**
         * Confirms the root-cause: signToken() is called inside _handleGoogleUser()
         * for existing users on unfixed code, issuing a token without OTP.
         *
         * On UNFIXED code: signTokenCalls.length === 1 → the assertion FAILS,
         * proving that signToken() was called prematurely.
         *
         * EXPECTED OUTCOME: Test FAILS on unfixed code.
         * Counterexample: signToken() was called with { id: 'user-buyer-001', ... }
         *   before any OTP was generated or verified.
         */
        const buyer = makeExistingBuyer();
        const profile = makeGoogleProfile(buyer);
        const stateData = makeStateData('buyer', buyer);

        const signTokenCalls = [];

        const service = makeAuthService({
            existingUser: buyer,
            portal: 'buyer',
            signTokenSpy: (user, claims) => {
                signTokenCalls.push({ userId: user?.id, claims });
                return 'mock.jwt.token';
            },
        });

        try {
            await service._handleGoogleUser(profile, 'buyer', stateData);
        } catch {
            // We only care about signToken call count — not whether the method threw.
        }

        // On UNFIXED code: signToken was called once (premature token issuance).
        // This assertion FAILS on unfixed code.
        assert.equal(
            signTokenCalls.length,
            0,
            `[Bug Condition - Case 3] UNFIXED: signToken() was called ${signTokenCalls.length} time(s) ` +
            `(expected 0 — no token should be issued before OTP verification). ` +
            `Counterexample: signToken called with userId='${signTokenCalls[0]?.userId}'. ` +
            `This confirms the root cause: _handleGoogleUser() calls this.signToken() ` +
            `for existing users without any OTP gate (Requirement 1.1, 1.3).`
        );
    });
});

// ═══════════════════════════════════════════════════════════════════════════
// Property 1 (PBT — google-signin-otp-bypass):
// For ANY existing buyer or seller profile completing Google Sign-In,
// _handleGoogleUser() MUST return { otpRequired: true, otpSessionId } and
// MUST NOT return a token.
//
// THIS TEST IS EXPECTED TO FAIL on unfixed code — failure confirms the bug.
// Validates: Requirements 1.1, 1.2, 1.3 — Expected Behavior Properties P1, P2, P3
// ═══════════════════════════════════════════════════════════════════════════

describe('Property 1 (PBT): _handleGoogleUser() must require OTP for all existing users — EXPECTED TO FAIL on unfixed code', () => {

    it('asserts otpRequired and no token for all existing buyer profiles — FAILS on unfixed code with counterexample', async () => {
        /**
         * **Validates: Requirements 1.1, 1.2, 1.3**
         *
         * Scoped PBT: existing buyer (role='buyer') completing Google Sign-In.
         * For every (userId, email, name) combination, _handleGoogleUser() MUST:
         *   - Return result.otpRequired === true  (P1)
         *   - Return result.otpSessionId as a non-empty string  (P2)
         *   - NOT return result.token  (P1)
         *
         * On UNFIXED code: returns { user, token, isNewUser: false } for every input.
         * The otpRequired assertion fails and fast-check reports the counterexample.
         *
         * Counter-example format (unfixed code):
         *   _handleGoogleUser({ id: <googleId>, email: <email>, name: <name>, ... }, 'buyer', stateData)
         *   → { user: { id: <userId>, ... }, token: 'mock.jwt.token', isNewUser: false }
         *   (expected: { otpRequired: true, otpSessionId: '...', maskedEmail: '...', expiresIn: 60 })
         *
         * EXPECTED OUTCOME: FAILS on unfixed code (every input trips the assertion).
         */

        // Scoped arbitraries: realistic user/profile data for existing buyers
        const existingBuyerArb = fc.record({
            id: fc.uuid(),
            email: fc.emailAddress(),
            name: fc.string({ minLength: 2, maxLength: 60 }).filter(s => s.trim().length > 0),
            googleId: fc.string({ minLength: 10, maxLength: 30 }).filter(s => /^[\w-]+$/.test(s)),
        });

        await fc.assert(
            fc.asyncProperty(existingBuyerArb, async ({ id, email, name, googleId }) => {
                const buyer = makeExistingBuyer({ id, email, name, google_id: googleId });
                const profile = makeGoogleProfile(buyer, { id: googleId, email, name });
                const stateData = makeStateData('buyer', buyer);

                const signTokenCalls = [];
                const redisStore = new Map();

                const service = makeAuthService({
                    existingUser: buyer,
                    portal: 'buyer',
                    signTokenSpy: (u, c) => {
                        signTokenCalls.push({ userId: u?.id });
                        return 'mock.jwt.token';
                    },
                    redisStore,
                });

                let result;
                try {
                    result = await service._handleGoogleUser(profile, 'buyer', stateData);
                } catch {
                    // If the method throws due to validation issues with fc-generated data,
                    // skip this run — we're testing the OTP gate, not input validation.
                    return;
                }

                // P1: No premature token — FAILS on unfixed code (result.token exists).
                assert.equal(
                    result.token,
                    undefined,
                    `[Property 1 - Buyer PBT] UNFIXED counterexample: ` +
                    `_handleGoogleUser({ email: '${email}', id: '${googleId}' }, 'buyer', ...) ` +
                    `→ { token: '${result.token}', isNewUser: ${result.isNewUser} }. ` +
                    `JWT was issued without OTP for email='${email}' (Requirement 1.1).`
                );

                // P1: otpRequired must be true — FAILS on unfixed code.
                assert.equal(
                    result.otpRequired,
                    true,
                    `[Property 1 - Buyer PBT] UNFIXED counterexample: ` +
                    `result.otpRequired='${result.otpRequired}' for buyer email='${email}'. ` +
                    `No OTP gate applied (Requirement 1.1).`
                );

                // P2: otpSessionId must be present — FAILS on unfixed code.
                assert.ok(
                    typeof result.otpSessionId === 'string' && result.otpSessionId.length > 0,
                    `[Property 1 - Buyer PBT] UNFIXED counterexample: ` +
                    `result.otpSessionId absent for email='${email}' (Requirement 1.2).`
                );
            }),
            {
                numRuns: 10,
                verbose: true,
            }
        );
    });

    it('asserts otpRequired and no token for all existing seller profiles — FAILS on unfixed code with counterexample', async () => {
        /**
         * **Validates: Requirements 1.1, 1.2, 1.3**
         *
         * Same as the buyer PBT but for seller portal.
         * The seller path goes through a different code branch in _handleGoogleUser()
         * (includes _getSellerState and _sellerContextClaims before signing the token).
         * Both branches have the same bug.
         *
         * Counter-example format (unfixed code):
         *   _handleGoogleUser({ email: <email>, id: <googleId>, ... }, 'seller', stateData)
         *   → { user: {...}, token: 'mock.jwt.token', isNewUser: false }
         *
         * EXPECTED OUTCOME: FAILS on unfixed code.
         */

        const existingSellerArb = fc.record({
            id: fc.uuid(),
            email: fc.emailAddress(),
            name: fc.string({ minLength: 2, maxLength: 60 }).filter(s => s.trim().length > 0),
            googleId: fc.string({ minLength: 10, maxLength: 30 }).filter(s => /^[\w-]+$/.test(s)),
        });

        await fc.assert(
            fc.asyncProperty(existingSellerArb, async ({ id, email, name, googleId }) => {
                const seller = makeExistingSeller({ id, email, name, google_id: googleId });
                const profile = makeGoogleProfile(seller, { id: googleId, email, name });
                const stateData = makeStateData('seller', seller);
                const identity = makeSellerIdentity(seller);

                const signTokenCalls = [];
                const redisStore = new Map();

                const service = makeAuthService({
                    existingUser: seller,
                    portal: 'seller',
                    sellerIdentity: identity,
                    signTokenSpy: (u, c) => {
                        signTokenCalls.push({ userId: u?.id });
                        return 'mock.jwt.token';
                    },
                    redisStore,
                });

                let result;
                try {
                    result = await service._handleGoogleUser(profile, 'seller', stateData);
                } catch {
                    // Skip runs where fc-generated data fails input validation.
                    return;
                }

                // P1: No premature token — FAILS on unfixed code.
                assert.equal(
                    result.token,
                    undefined,
                    `[Property 1 - Seller PBT] UNFIXED counterexample: ` +
                    `_handleGoogleUser({ email: '${email}', id: '${googleId}' }, 'seller', ...) ` +
                    `→ { token: '${result.token}', isNewUser: ${result.isNewUser} }. ` +
                    `JWT was issued without OTP for seller email='${email}' (Requirement 1.2).`
                );

                // P1: otpRequired must be true — FAILS on unfixed code.
                assert.equal(
                    result.otpRequired,
                    true,
                    `[Property 1 - Seller PBT] UNFIXED counterexample: ` +
                    `result.otpRequired='${result.otpRequired}' for seller email='${email}'. ` +
                    `No OTP gate applied to seller portal (Requirement 1.2).`
                );

                // P2: otpSessionId must be present — FAILS on unfixed code.
                assert.ok(
                    typeof result.otpSessionId === 'string' && result.otpSessionId.length > 0,
                    `[Property 1 - Seller PBT] UNFIXED counterexample: ` +
                    `result.otpSessionId absent for seller email='${email}' (Requirement 1.2).`
                );
            }),
            {
                numRuns: 10,
                verbose: true,
            }
        );
    });
});
