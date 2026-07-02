'use strict';

const { UserRepository } = require('../repositories/UserRepository.cjs');
const { AuthService } = require('../services/AuthService.cjs');
const { AuthController } = require('../controllers/AuthController.cjs');

function registerAuthRoutes(app, deps) {
    const {
        db,
        auth,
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
        SERVER_URL,
        GOOGLE_CLIENT_ID,
        GOOGLE_CLIENT_SECRET,
        ADMIN_BOOTSTRAP_KEY,
        ADMIN_COMPANY_EMAIL_DOMAIN,
        ADMIN_DEPARTMENT_VALUES,
        ACCOUNT_DELETION_GRACE_DAYS,
        PASSWORD_RESET_TTL_SECONDS,
        PASSWORD_RESET_USED_TTL_SECONDS,
        PASSWORD_RESET_EMAIL_PROVIDER,
        PASSWORD_RESET_EMAIL_FROM,
        PASSWORD_RESET_EMAIL_FROM_NAME,
        SENDGRID_API_KEY,
        TWILIO_SENDGRID_API_KEY,
        RESEND_API_KEY,
        PROFILE_AVATAR_MAX_FILE_SIZE_BYTES,
        normalizeAdminRole,
    } = deps;

    const userRepository = new UserRepository({ db });

    const authService = new AuthService({
        userRepository,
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
        SALT_ROUNDS,
        CLIENT_ORIGIN,
        SERVER_URL,
        GOOGLE_CLIENT_ID,
        GOOGLE_CLIENT_SECRET,
        ADMIN_BOOTSTRAP_KEY,
        ADMIN_COMPANY_EMAIL_DOMAIN,
        ADMIN_DEPARTMENT_VALUES,
        ACCOUNT_DELETION_GRACE_DAYS,
        PASSWORD_RESET_TTL_SECONDS,
        PASSWORD_RESET_USED_TTL_SECONDS,
        PASSWORD_RESET_EMAIL_PROVIDER,
        PASSWORD_RESET_EMAIL_FROM,
        PASSWORD_RESET_EMAIL_FROM_NAME,
        SENDGRID_API_KEY,
        TWILIO_SENDGRID_API_KEY,
        RESEND_API_KEY,
        PROFILE_AVATAR_MAX_FILE_SIZE_BYTES,
        normalizeAdminRole,
    });

    const authController = new AuthController({
        authService,
        formatError,
        mapDbError,
        profileAvatarUpload,
        PROFILE_AVATAR_MAX_FILE_SIZE_BYTES,
    });

    // Google OAuth
    app.get('/api/auth/google', authController.initiateGoogleOAuth);
    app.get('/api/auth/google/callback', authController.handleGoogleCallback);

    // Registration & Login
    app.post('/api/auth/register', authController.register);
    app.post('/api/auth/login', authController.login);
    app.post('/api/auth/logout', auth, authController.logout);

    // Admin Registration
    app.post('/api/admin/bootstrap-register', authController.bootstrapAdmin);
    app.post('/api/admin/register', authController.registerAdmin);

    // Password Reset
    app.post('/api/auth/forgot-password', authController.forgotPassword);
    app.post('/api/auth/reset-password', authController.resetPassword);

    // Authenticated Profile
    app.get('/api/auth/me', auth, authController.getMe);
    app.put('/api/auth/profile', auth, authController.updateProfile);
    app.post('/api/auth/profile-photo', auth, authController.uploadProfilePhoto);
    app.delete('/api/auth/profile-photo', auth, authController.deleteProfilePhoto);

    // Seller Onboarding
    app.get('/api/auth/seller-onboarding', auth, authController.getSellerOnboarding);
    app.put('/api/auth/seller-onboarding', auth, authController.updateSellerOnboarding);

    // Password Change
    app.put('/api/auth/password', auth, authController.changePassword);

    // Account Deletion
    app.post('/api/auth/account-deletion/request', auth, authController.requestAccountDeletion);
    app.post('/api/auth/account-deletion/cancel', auth, authController.cancelAccountDeletion);
    app.post('/api/auth/account-deletion/delete-now', auth, authController.deleteAccountNow);
}

module.exports = { registerAuthRoutes };
