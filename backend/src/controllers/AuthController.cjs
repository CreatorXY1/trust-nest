'use strict';

const { AuthServiceError } = require('../services/AuthService.cjs');
const { mapAvatarUploadError } = require('../utils/authHelpers.cjs');

class AuthController {
    constructor({ authService, formatError, mapDbError, profileAvatarUpload, PROFILE_AVATAR_MAX_FILE_SIZE_BYTES, securityLogger, revokeToken }) {
        this.authService = authService;
        this.formatError = formatError;
        this.mapDbError = mapDbError;
        this.profileAvatarUpload = profileAvatarUpload;
        this.PROFILE_AVATAR_MAX_FILE_SIZE_BYTES = PROFILE_AVATAR_MAX_FILE_SIZE_BYTES;
        this.securityLogger = securityLogger;
        this.revokeToken = revokeToken;
    }

    // ── Registration & Login ─────────────────────────────

    register = async (req, res) => {
        try {
            const clientIp = req.ip || req.connection?.remoteAddress;
            const result = await this.authService.register(req.body, { clientIp });
            this.securityLogger?.info('auth_register_otp_initiated', req, { email: req.body?.email, role: req.body?.role || req.body?.accountType });
            return res.status(200).json(result);
        } catch (err) {
            if (err instanceof AuthServiceError) {
                this.securityLogger?.warn('auth_register_failure', req, {
                    status: err.status,
                    reason: err.message,
                    email: req.body?.email,
                    accountType: req.body?.accountType,
                });
                return res.status(err.status).json({ message: err.message });
            }
            this.securityLogger?.error('auth_register_unexpected_error', req, {
                email: req.body?.email,
                accountType: req.body?.accountType,
                message: err?.message,
                code: err?.code,
                detail: err?.detail,
                constraint: err?.constraint,
            });
            console.error('[Register]', this.formatError(err));
            const mapped = this.mapDbError(err, 'Registration failed. Please try again.');
            return res.status(mapped.status).json({ message: mapped.message });
        }
    };

    login = async (req, res) => {
        try {
            const clientIp = req.ip || req.connection?.remoteAddress;
            const result = await this.authService.login(req.body, { clientIp });
            this.securityLogger?.info('auth_login_otp_initiated', req, { email: req.body?.email });
            return res.json(result);
        } catch (err) {
            if (err instanceof AuthServiceError) {
                this.securityLogger?.warn('auth_login_failure', req, { status: err.status, reason: err.message, email: req.body?.email });
                return res.status(err.status).json({ message: err.message });
            }
            console.error('[Login]', err.message);
            const mapped = this.mapDbError(err, 'Login failed. Please try again.');
            return res.status(mapped.status).json({ message: mapped.message });
        }
    };

    verifyOtp = async (req, res) => {
        try {
            const clientIp = req.ip || req.connection?.remoteAddress;
            const result = await this.authService.verifyOtp(req.body, { clientIp });
            this.securityLogger?.info('auth_otp_verify_success', req, { userId: result.user?.id, role: result.user?.role });
            return res.json(result);
        } catch (err) {
            if (err instanceof AuthServiceError) {
                this.securityLogger?.warn('auth_otp_verify_failure', req, { status: err.status, reason: err.message });
                return res.status(err.status).json({
                    message: err.message,
                    ...(err.details ? { ...err.details } : {}),
                });
            }
            console.error('[VerifyOtp]', err.message);
            const mapped = this.mapDbError(err, 'Verification failed. Please try again.');
            return res.status(mapped.status).json({ message: mapped.message });
        }
    };

    resendOtp = async (req, res) => {
        try {
            const clientIp = req.ip || req.connection?.remoteAddress;
            const result = await this.authService.resendOtp(req.body, { clientIp });
            this.securityLogger?.info('auth_otp_resend_success', req, { otpSessionId: req.body?.otpSessionId });
            return res.json(result);
        } catch (err) {
            if (err instanceof AuthServiceError) {
                this.securityLogger?.warn('auth_otp_resend_failure', req, { status: err.status, reason: err.message });
                return res.status(err.status).json({ message: err.message });
            }
            console.error('[ResendOtp]', err.message);
            return res.status(500).json({ message: 'Failed to resend verification code. Please try again.' });
        }
    };

    getGoogleRegistrationContext = async (req, res) => {
        try {
            const result = await this.authService.getGoogleRegistrationContext(req.query.ticket);
            return res.json(result);
        } catch (err) {
            if (err instanceof AuthServiceError) {
                return res.status(err.status).json({ message: err.message });
            }
            console.error('[GoogleRegContext]', err.message);
            return res.status(400).json({ message: 'Failed to retrieve Google registration details.' });
        }
    };

    requestEmailVerification = async (req, res) => {
        try {
            return res.json(await this.authService.requestEmailVerification(req.user.id));
        } catch (err) {
            if (err instanceof AuthServiceError) return res.status(err.status).json({ message: err.message });
            console.error('[EmailVerificationRequest]', this.formatError(err));
            return res.status(503).json({ message: 'Email verification service is unavailable. Please try again later.' });
        }
    };

    verifyEmail = async (req, res) => {
        try {
            return res.json(await this.authService.verifyEmail(req.body?.token));
        } catch (err) {
            if (err instanceof AuthServiceError) return res.status(err.status).json({ message: err.message });
            console.error('[EmailVerification]', this.formatError(err));
            return res.status(400).json({ message: 'Email verification could not be completed.' });
        }
    };

    logout = async (req, res) => {
        try {
            if (typeof this.revokeToken !== 'function') throw new Error('Token revocation is not configured');
            await this.revokeToken(req.authToken, req.authTokenPayload?.exp);
            this.securityLogger?.info('auth_logout', req, { userId: req.user?.id });
            return res.json({ success: true, revoked: true });
        } catch (err) {
            this.securityLogger?.error('auth_logout_failed', req, { message: err?.message });
            return res.status(503).json({ message: 'Logout could not be completed safely' });
        }
    };

    // ── Get Me ───────────────────────────────────────────

    getMe = async (req, res) => {
        try {
            const result = await this.authService.getMe(
                req.user.id,
                req.authTokenPayload?.businessId ?? null,
                req.authTokenPayload?.storeHub === true ? req.authTokenPayload : null
            );
            return res.json(result);
        } catch (err) {
            if (err instanceof AuthServiceError) {
                return res.status(err.status).json({ message: err.message, ...(err.details ? { details: err.details } : {}) });
            }
            return res.status(500).json({ message: 'Server error' });
        }
    };

    getStoreHubContext = async (req, res) => {
        try {
            const context = await this.authService.getStoreHubContext(req.user.id, req.authTokenPayload);
            return res.json({ context });
        } catch (err) {
            if (err instanceof AuthServiceError) {
                return res.status(err.status).json({ message: err.message });
            }
            console.error('[StoreHubContext]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to resolve Store Hub account relationship.' });
        }
    };

    inviteSellerEmployee = async (req, res) => {
        try {
            const result = await this.authService.inviteSellerEmployee(
                req.user.id,
                req.currentBusiness?.business_id,
                req.body ?? {}
            );
            return res.status(201).json(result);
        } catch (err) {
            if (err instanceof AuthServiceError) {
                return res.status(err.status).json({ message: err.message });
            }
            const mapped = this.mapDbError(err, 'Failed to create seller invitation');
            return res.status(mapped.status).json({ message: mapped.message });
        }
    };

    acceptSellerInvitation = async (req, res) => {
        try {
            const result = await this.authService.acceptSellerInvitation(req.user.id, req.body?.token);
            return res.json(result);
        } catch (err) {
            if (err instanceof AuthServiceError) {
                return res.status(err.status).json({ message: err.message });
            }
            const mapped = this.mapDbError(err, 'Failed to accept seller invitation');
            return res.status(mapped.status).json({ message: mapped.message });
        }
    };

    // ── Admin Registration ───────────────────────────────

    bootstrapAdmin = async (req, res) => {
        try {
            const result = await this.authService.bootstrapAdmin(req.body ?? {});
            this.securityLogger?.warn('admin_bootstrap_register_success', req, { userId: result.user?.id, email: result.user?.email });
            return res.status(201).json(result);
        } catch (err) {
            if (err instanceof AuthServiceError) {
                this.securityLogger?.warn('admin_bootstrap_register_failure', req, { status: err.status, reason: err.message, email: req.body?.email });
                return res.status(err.status).json({ message: err.message });
            }
            console.error('[AdminBootstrapRegister]', this.formatError(err));
            const mapped = this.mapDbError(err, 'Failed to create bootstrap admin account.');
            return res.status(mapped.status).json({ message: mapped.message });
        }
    };

    registerAdmin = async (req, res) => {
        try {
            const result = await this.authService.registerAdmin(req.body ?? {});
            this.securityLogger?.warn('admin_register_success', req, { userId: result.user?.id, email: result.user?.email, adminRole: result.user?.admin_role });
            return res.status(201).json(result);
        } catch (err) {
            if (err instanceof AuthServiceError) {
                this.securityLogger?.warn('admin_register_failure', req, { status: err.status, reason: err.message, email: req.body?.email });
                return res.status(err.status).json({ message: err.message });
            }
            console.error('[AdminRegister]', this.formatError(err));
            const mapped = this.mapDbError(err, 'Failed to register admin account.');
            return res.status(mapped.status).json({ message: mapped.message });
        }
    };

    // Gate 3 — Job 2.6.2: enrollment-credential registration
    registerAdminEnrollment = async (req, res) => {
        try {
            const result = await this.authService.registerAdminEnrollment(req.body ?? {});
            this.securityLogger?.warn('admin_enrollment_register_success', req, {
                userId:      result.user?.id,
                employeeId:  req.body?.employeeId,
                adminRole:   result.user?.admin_role,
            });
            return res.status(201).json(result);
        } catch (err) {
            if (err instanceof AuthServiceError) {
                this.securityLogger?.warn('admin_enrollment_register_failure', req, {
                    status:     err.status,
                    reason:     err.message,
                    employeeId: req.body?.employeeId,
                });
                // §G.x envelope: codes travel in {error:{code,message}} while a
                // top-level `message` keeps apiClient parsing rewrite-free.
                const payload = err.code
                    ? { error: { code: err.code, message: err.message }, code: err.code, message: err.message }
                    : { message: err.message };
                return res.status(err.status).json(payload);
            }
            console.error('[AdminEnrollmentRegister]', this.formatError(err));
            const mapped = this.mapDbError(err, 'Failed to register admin account.');
            return res.status(mapped.status).json({ message: mapped.message });
        }
    };

    // ── Password Reset ───────────────────────────────────

    forgotPassword = async (req, res) => {
        try {
            const result = await this.authService.forgotPassword(req.body);
            this.securityLogger?.info('password_reset_requested', req, { emailPresent: Boolean(req.body?.email) });
            return res.json(result);
        } catch (err) {
            if (err instanceof AuthServiceError) {
                this.securityLogger?.warn('password_reset_request_failure', req, { status: err.status, reason: err.message, emailPresent: Boolean(req.body?.email) });
                return res.status(err.status).json({ message: err.message });
            }
            console.error('[ForgotPassword]', err.message);
            return res.status(500).json({ message: 'Failed to process password reset request' });
        }
    };

    resetPassword = async (req, res) => {
        try {
            const result = await this.authService.resetPassword(req.body);
            this.securityLogger?.warn('password_reset_completed', req);
            return res.json(result);
        } catch (err) {
            if (err instanceof AuthServiceError) {
                this.securityLogger?.warn('password_reset_failure', req, { status: err.status, reason: err.message });
                return res.status(err.status).json({ message: err.message });
            }
            console.error('[ResetPassword]', err.message);
            return res.status(500).json({ message: 'Failed to reset password' });
        }
    };

    // ── Password Change ──────────────────────────────────

    changePassword = async (req, res) => {
        try {
            const result = await this.authService.changePassword(req.user.id, req.body);
            this.securityLogger?.warn('password_change_success', req, { userId: req.user.id });
            return res.json(result);
        } catch (err) {
            if (err instanceof AuthServiceError) {
                this.securityLogger?.warn('password_change_failure', req, { status: err.status, reason: err.message, userId: req.user?.id });
                return res.status(err.status).json({ message: err.message });
            }
            return res.status(500).json({ message: 'Password change failed' });
        }
    };

    // ── Profile ──────────────────────────────────────────

    updateProfile = async (req, res) => {
        try {
            const result = await this.authService.updateProfile(req.user.id, req.body);
            return res.json(result);
        } catch (err) {
            if (err instanceof AuthServiceError) {
                return res.status(err.status).json({ message: err.message });
            }
            const mapped = this.mapDbError(err, 'Update failed');
            return res.status(mapped.status).json({ message: mapped.message });
        }
    };

    uploadProfilePhoto = (req, res) => {
        this.profileAvatarUpload.single('file')(req, res, async (err) => {
            if (err) {
                return res.status(400).json({ message: mapAvatarUploadError(err, this.PROFILE_AVATAR_MAX_FILE_SIZE_BYTES) });
            }

            try {
                const result = await this.authService.uploadProfilePhoto(req.user.id, req.file);
                return res.json(result);
            } catch (serviceErr) {
                if (serviceErr instanceof AuthServiceError) {
                    return res.status(serviceErr.status).json({ message: serviceErr.message });
                }
                console.error('[ProfilePhotoUpload]', this.formatError(serviceErr));
                return res.status(500).json({ message: 'Failed to upload profile picture.' });
            }
        });
    };

    deleteProfilePhoto = async (req, res) => {
        try {
            const result = await this.authService.deleteProfilePhoto(req.user.id);
            return res.json(result);
        } catch (err) {
            if (err instanceof AuthServiceError) {
                return res.status(err.status).json({ message: err.message });
            }
            const mapped = this.mapDbError(err, 'Failed to remove profile picture');
            return res.status(mapped.status).json({ message: mapped.message });
        }
    };

    // ── Seller Onboarding ────────────────────────────────

    getSellerOnboarding = async (req, res) => {
        try {
            const result = await this.authService.getSellerOnboarding(req.user.id);
            return res.json(result);
        } catch (err) {
            if (err instanceof AuthServiceError) {
                return res.status(err.status).json({ message: err.message });
            }
            const mapped = this.mapDbError(err, 'Failed to load seller onboarding');
            return res.status(mapped.status).json({ message: mapped.message });
        }
    };

    updateSellerOnboarding = async (req, res) => {
        try {
            const result = await this.authService.updateSellerOnboarding(req.user.id, req.body);
            return res.json(result);
        } catch (err) {
            if (err instanceof AuthServiceError) {
                return res.status(err.status).json({ message: err.message });
            }
            const mapped = this.mapDbError(err, 'Failed to update seller onboarding');
            return res.status(mapped.status).json({ message: mapped.message });
        }
    };

    // ── Account Deletion ─────────────────────────────────

    requestAccountDeletion = async (req, res) => {
        try {
            const result = await this.authService.requestAccountDeletion(req.user.id, req.body?.currentPassword);
            return res.json(result);
        } catch (err) {
            if (err instanceof AuthServiceError) {
                return res.status(err.status).json({ message: err.message });
            }
            const mapped = this.mapDbError(err, 'Failed to schedule account deletion');
            return res.status(mapped.status).json({ message: mapped.message });
        }
    };

    cancelAccountDeletion = async (req, res) => {
        try {
            const result = await this.authService.cancelAccountDeletion(req.user.id);
            return res.json(result);
        } catch (err) {
            if (err instanceof AuthServiceError) {
                return res.status(err.status).json({ message: err.message });
            }
            const mapped = this.mapDbError(err, 'Failed to recover account');
            return res.status(mapped.status).json({ message: mapped.message });
        }
    };

    deleteAccountNow = async (req, res) => {
        try {
            const result = await this.authService.deleteAccountNow(req.user.id, req.body?.currentPassword);
            return res.json(result);
        } catch (err) {
            if (err instanceof AuthServiceError) {
                return res.status(err.status).json({ message: err.message });
            }
            const mapped = this.mapDbError(err, 'Failed to delete account permanently');
            return res.status(mapped.status).json({ message: mapped.message });
        }
    };

    // ── Google OAuth ─────────────────────────────────────

    initiateGoogleOAuth = async (req, res) => {
        const { portal, deviceToken } = req.query;
        const context = {
            portal,
            deviceToken,
            userAgent: req.get('User-Agent'),
            ip: req.ip || req.connection.remoteAddress,
            source: 'oauth_init'
        };

        const wantsJson = Boolean(
            req.xhr ||
            (req.headers.accept && req.headers.accept.includes('application/json') && !req.headers.accept.includes('text/html'))
        );

        const redirectWithError = (errorBody, statusCode = 302) => {
            if (wantsJson) {
                return res.status(statusCode).json(errorBody);
            }
            const targetPortal = portal === 'seller' ? 'seller' : 'buyer';
            const clientOrigin = this.authService?.getPortalClientOrigin
                ? this.authService.getPortalClientOrigin(targetPortal)
                : (targetPortal === 'seller' ? (process.env.SELLER_CLIENT_ORIGIN || process.env.CLIENT_ORIGIN || 'http://localhost:5173') : (process.env.CLIENT_ORIGIN || 'http://localhost:5173'));
            const loginPath = targetPortal === 'seller' ? '/seller/login' : '/login';
            const errorParams = new URLSearchParams({
                portal: targetPortal,
                error: errorBody?.message || 'Authentication failed. Please try again.',
                type: errorBody?.type || 'UNKNOWN_ERROR',
                source: errorBody?.source || 'oauth_init',
                retryable: String(errorBody?.retryable ?? false),
            });
            if (errorBody?.suggestedAction) {
                errorParams.set('suggestedAction', errorBody.suggestedAction);
            }
            return res.redirect(`${clientOrigin}${loginPath}?${errorParams.toString()}`);
        };

        try {
            const result = await this.authService.initiateGoogleOAuth(portal, context);

            if (result.type === 'error') {
                return redirectWithError(result.body, result.status);
            }
            return res.redirect(result.url);
        } catch (err) {
            const { createGoogleOAuthErrorResponse } = require('../utils/authHelpers.cjs');
            const errorResponse = createGoogleOAuthErrorResponse(err, portal || 'buyer', 'oauth_init');
            this.securityLogger?.warn('oauth_init_failure', req, { portal, reason: errorResponse.type });

            return redirectWithError(errorResponse, 500);
        }
    };

    handleGoogleCallback = async (req, res) => {
        const { code, state, error } = req.query;
        const context = {
            userAgent: req.get('User-Agent'),
            ip: req.ip || req.connection.remoteAddress,
            source: 'oauth_callback'
        };

        const result = await this.authService.handleGoogleCallback(code, state, error, context);
        if (result.url.includes('/login?')) {
            this.securityLogger?.warn('oauth_callback_failure', req, { statePresent: Boolean(state), providerError: Boolean(error) });
        } else {
            this.securityLogger?.info('oauth_callback_success', req, { statePresent: Boolean(state) });
        }

        // The service always returns a redirect result (success or error)
        return res.redirect(result.url);
    };

    saveDevice = async (req, res) => {
        try {
            const { userId, portal } = req.body;

            // Must be saving their own device
            if (!req.user || req.user.id !== userId) {
                return res.status(403).json({ message: 'Forbidden: cannot save device for another user.' });
            }

            // Validate portal
            if (!['buyer', 'seller'].includes(portal)) {
                return res.status(400).json({ message: 'Invalid portal. Must be "buyer" or "seller".' });
            }

            const result = await this.authService.saveDevice(userId, portal);
            return res.json(result);
        } catch (err) {
            if (err instanceof AuthServiceError) {
                return res.status(err.status).json({ message: err.message });
            }
            console.error('[SaveDevice]', err.message);
            return res.status(500).json({ message: 'Failed to save device. Please try again.' });
        }
    };
}

module.exports = { AuthController };
