'use strict';

const { UserRepository } = require('../repositories/UserRepository.cjs');
const { BusinessRepository } = require('../repositories/BusinessRepository.cjs');
const { AuthService } = require('../services/AuthService.cjs');
const { SellerMembershipService } = require('../services/SellerMembershipService.cjs');
const { AuthController } = require('../controllers/AuthController.cjs');

function registerAuthRoutes(app, deps) {
    const {
        db,
        businessRepository: providedBusinessRepository,
        auth,
        revokeToken,
        bcrypt,
        crypto,
        uuid,
        redis,
        signToken,
        normalizeEmail,
        hashResetToken,
        resetTokenKey,
        resetUserKey,
        resetUsedKey,
        sanitizeText,
        USER_PUBLIC_SELECT,
        formatError,
        mapDbError,
        isDateDue,
        finalizeAccountDeletion,
        accountDeletionInfo,
        getDeletionScheduleDate,
        uploadFile,
        profileAvatarUpload,
        SALT_ROUNDS,
        CLIENT_ORIGIN,
        SELLER_CLIENT_ORIGIN,
        CLIENT_URL,
        SELLER_CLIENT_URL,
        SERVER_URL,
        GOOGLE_CLIENT_ID,
        GOOGLE_CLIENT_SECRET,
        ADMIN_BOOTSTRAP_KEY,
        ADMIN_COMPANY_EMAIL_DOMAIN,
        ADMIN_DEPARTMENT_VALUES,
        ACCOUNT_DELETION_GRACE_DAYS,
        PASSWORD_RESET_TTL_SECONDS,
        PASSWORD_RESET_USED_TTL_SECONDS,
        EMAIL_VERIFICATION_TTL_SECONDS,
        PASSWORD_RESET_EMAIL_PROVIDER,
        PASSWORD_RESET_EMAIL_FROM,
        PASSWORD_RESET_EMAIL_FROM_NAME,
        SENDGRID_API_KEY,
        TWILIO_SENDGRID_API_KEY,
        RESEND_API_KEY,
        ALPHA_EMAIL_MODE,
        ALPHA_EMAIL_ALLOWLIST,
        PROFILE_AVATAR_MAX_FILE_SIZE_BYTES,
        normalizeAdminRole,
        createRateLimiter,
        createRateLimitKey,
        securityLogger,
        requireSellerType,
        requireSellerMembershipRole,
    } = deps;
    const pass = (_req, _res, next) => next();
    const limiter = (options) => createRateLimiter
        ? createRateLimiter({ redis, logger: securityLogger, ...options })
        : pass;

    const loginLimiter = limiter({
        namespace: 'auth_login',
        windowMs: 15 * 60 * 1000,
        max: 8,
        keyGenerator: (req) => createRateLimitKey(req, ['email']),
        message: 'Too many login attempts. Please wait before trying again.',
    });
    const registrationLimiter = limiter({
        namespace: 'auth_registration',
        windowMs: 60 * 60 * 1000,
        max: 12,
        message: 'Too many registration attempts. Please wait before trying again.',
    });
    const passwordResetRequestLimiter = limiter({
        namespace: 'auth_password_reset_request',
        windowMs: 15 * 60 * 1000,
        max: 5,
        keyGenerator: (req) => createRateLimitKey(req, ['email']),
        message: 'Too many password reset requests. Please wait before trying again.',
    });
    const passwordResetSubmitLimiter = limiter({
        namespace: 'auth_password_reset_submit',
        windowMs: 15 * 60 * 1000,
        max: 10,
        message: 'Too many password reset attempts. Please wait before trying again.',
    });
    const emailVerificationLimiter = limiter({
        namespace: 'auth_email_verification',
        windowMs: 15 * 60 * 1000,
        max: 10,
        message: 'Too many email verification attempts. Please wait before trying again.',
    });
    const oauthLimiter = limiter({
        namespace: 'auth_oauth',
        windowMs: 10 * 60 * 1000,
        max: 30,
        keyGenerator: (req) => createRateLimitKey(req, ['state', 'portal']),
        message: 'Too many OAuth attempts. Please wait before trying again.',
    });
    // Admin and Store Hub portal login limiters use Employee ID identifiers.
    const adminLoginLimiter = limiter({
        namespace: 'admin_login',
        windowMs: 15 * 60 * 1000,
        max: 8,
        keyGenerator: (req) => {
            const portal = String(req.body?.portal ?? 'buyer').toLowerCase();
            if (portal === 'admin' || portal === 'store_hub') {
                return createRateLimitKey(req, ['employeeId']);
            }
            return createRateLimitKey(req, ['email']);
        },
        message: 'Too many login attempts. Please wait before trying again.',
    });
    const otpVerifyLimiter = limiter({
        namespace: 'auth_otp_verify',
        windowMs: 15 * 60 * 1000,
        max: 20,
        message: 'Too many verification attempts. Please wait before trying again.',
    });
    const otpResendLimiter = limiter({
        namespace: 'auth_otp_resend',
        windowMs: 15 * 60 * 1000,
        max: 10,
        message: 'Too many resend attempts. Please wait before trying again.',
    });
    const adminRegistrationLimiter = limiter({
        namespace: 'admin_registration',
        windowMs: 60 * 60 * 1000,
        max: 6,
        keyGenerator: (req) => createRateLimitKey(req, ['email']),
        message: 'Too many admin registration attempts. Please wait before trying again.',
    });
    // Gate 3 — enrollment-credential registration limiter (keyed by employeeId)
    const adminEnrollmentRegistrationLimiter = limiter({
        namespace: 'admin_enrollment_registration',
        windowMs: 60 * 60 * 1000,
        max: 6,
        keyGenerator: (req) => createRateLimitKey(req, ['employeeId']),
        message: 'Too many enrollment registration attempts. Please wait before trying again.',
    });

    const userRepository = new UserRepository({ db });
    const businessRepository = providedBusinessRepository || new BusinessRepository({ db });
    const sellerMembershipService = new SellerMembershipService({ businessRepository });

    const buyerClientOrigin = CLIENT_ORIGIN ?? CLIENT_URL ?? 'http://localhost:5173';
    const sellerClientOrigin = SELLER_CLIENT_ORIGIN ?? SELLER_CLIENT_URL ?? buyerClientOrigin;

    const authService = new AuthService({
        db,
        userRepository,
        businessRepository,
        sellerMembershipService,
        redis,
        bcrypt,
        crypto,
        uuid,
        signToken,
        normalizeEmail,
        hashResetToken,
        resetTokenKey,
        resetUserKey,
        resetUsedKey,
        sanitizeText,
        USER_PUBLIC_SELECT,
        formatError,
        mapDbError,
        isDateDue,
        finalizeAccountDeletion,
        accountDeletionInfo,
        getDeletionScheduleDate,
        uploadFile,
        SALT_ROUNDS,
        SERVER_URL,
        CLIENT_ORIGIN: buyerClientOrigin,
        SELLER_CLIENT_ORIGIN: sellerClientOrigin,
        GOOGLE_CLIENT_ID,
        GOOGLE_CLIENT_SECRET,
        ADMIN_BOOTSTRAP_KEY,
        ADMIN_COMPANY_EMAIL_DOMAIN,
        ADMIN_DEPARTMENT_VALUES,
        ACCOUNT_DELETION_GRACE_DAYS,
        PASSWORD_RESET_TTL_SECONDS,
        PASSWORD_RESET_USED_TTL_SECONDS,
        EMAIL_VERIFICATION_TTL_SECONDS,
        PASSWORD_RESET_EMAIL_PROVIDER,
        PASSWORD_RESET_EMAIL_FROM,
        PASSWORD_RESET_EMAIL_FROM_NAME,
        SENDGRID_API_KEY,
        TWILIO_SENDGRID_API_KEY,
        RESEND_API_KEY,
        ALPHA_EMAIL_MODE,
        ALPHA_EMAIL_ALLOWLIST,
        PROFILE_AVATAR_MAX_FILE_SIZE_BYTES,
        normalizeAdminRole,
    });

    const authController = new AuthController({
        authService,
        formatError,
        mapDbError,
        profileAvatarUpload,
        PROFILE_AVATAR_MAX_FILE_SIZE_BYTES,
        securityLogger,
        revokeToken,
    });

    // Google OAuth
    app.get('/api/auth/google', oauthLimiter, authController.initiateGoogleOAuth);
    app.get('/api/auth/google/callback', oauthLimiter, authController.handleGoogleCallback);
    app.get('/api/auth/google-registration-context', authController.getGoogleRegistrationContext);

    // Registration, Login, and OTP Verification
    app.post('/api/auth/register', registrationLimiter, authController.register);
    app.post('/api/auth/login', adminLoginLimiter, authController.login);
    app.post('/api/auth/verify-otp', otpVerifyLimiter, authController.verifyOtp);
    app.post('/api/auth/resend-otp', otpResendLimiter, authController.resendOtp);
    app.post('/api/auth/save-device', auth, authController.saveDevice);
    app.post('/api/auth/logout', auth, authController.logout);
    app.post('/api/auth/email-verification/request', auth, emailVerificationLimiter, authController.requestEmailVerification);
    app.post('/api/auth/email-verification/verify', emailVerificationLimiter, authController.verifyEmail);
    app.post('/api/auth/seller/context', auth, (_req, res) => res.status(410).json({
        message: 'Business selection is no longer available. Sign in through Store Hub to open your assigned business workspace.',
    }));
    app.post('/api/auth/seller/invitations/accept', auth, authController.acceptSellerInvitation);
    app.post(
        '/api/auth/seller/invitations',
        auth,
        requireSellerType('business'),
        requireSellerMembershipRole('OWNER', 'MANAGER'),
        authController.inviteSellerEmployee
    );

    // Admin Registration
    // DEPRECATED (Job 2.9 decommission): /api/admin/bootstrap-register is superseded by the
    // out-of-band CLI bootstrap script (scripts/designate-platform-admin.cjs) per INV-T.
    // Any existing integrations or legacy clients pointing here will receive 410 Gone.
    app.post('/api/admin/bootstrap-register', (_req, res) => res.status(410).json({
        code: 'ENDPOINT_DECOMMISSIONED',
        message: 'This endpoint has been decommissioned. Platform Administrator provisioning is performed exclusively via the out-of-band CLI bootstrap script (designate-platform-admin.cjs). Contact your Platform Administrator.',
    }));
    app.post('/api/admin/register', adminRegistrationLimiter, authController.registerAdmin);
    // Gate 3 — Job 2.6.2: enrollment-credential registration
    app.post('/api/admin/register/enrollment', adminEnrollmentRegistrationLimiter, authController.registerAdminEnrollment);

    // Password Reset
    app.post('/api/auth/forgot-password', passwordResetRequestLimiter, authController.forgotPassword);
    app.post('/api/auth/reset-password', passwordResetSubmitLimiter, authController.resetPassword);

    // Authenticated Profile
    app.get('/api/auth/me', auth, authController.getMe);
    app.get('/api/auth/store-hub/context', auth, authController.getStoreHubContext);
    app.put('/api/auth/profile', auth, authController.updateProfile);
    app.post('/api/auth/profile-photo', auth, authController.uploadProfilePhoto);
    app.delete('/api/auth/profile-photo', auth, authController.deleteProfilePhoto);

    // Legacy seller onboarding contract. The five-step contract is mounted at
    // /api/seller/onboarding and is the only path allowed to collect or change
    // seller business, compliance, and payout onboarding data.
    const legacySellerOnboardingGone = (_req, res) => res.status(410).json({
        message: 'The legacy seller onboarding contract is retired. Use the five-step Seller Portal onboarding flow.',
    });
    app.get('/api/auth/seller-onboarding', auth, legacySellerOnboardingGone);
    app.put('/api/auth/seller-onboarding', auth, legacySellerOnboardingGone);

    // Password Change
    app.put('/api/auth/password', auth, authController.changePassword);

    // Account Deletion
    app.post('/api/auth/account-deletion/request', auth, authController.requestAccountDeletion);
    app.post('/api/auth/account-deletion/cancel', auth, authController.cancelAccountDeletion);
    app.post('/api/auth/account-deletion/delete-now', auth, authController.deleteAccountNow);
    return { authService };
}

module.exports = { registerAuthRoutes };
