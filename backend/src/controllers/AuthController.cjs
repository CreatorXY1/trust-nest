'use strict';

const { AuthServiceError } = require('../services/AuthService.cjs');
const { mapAvatarUploadError } = require('../utils/authHelpers.cjs');

class AuthController {
    constructor({ authService, formatError, mapDbError, profileAvatarUpload, PROFILE_AVATAR_MAX_FILE_SIZE_BYTES }) {
        this.authService = authService;
        this.formatError = formatError;
        this.mapDbError = mapDbError;
        this.profileAvatarUpload = profileAvatarUpload;
        this.PROFILE_AVATAR_MAX_FILE_SIZE_BYTES = PROFILE_AVATAR_MAX_FILE_SIZE_BYTES;
    }

    // ── Registration & Login ─────────────────────────────

    register = async (req, res) => {
        try {
            const result = await this.authService.register(req.body);
            return res.status(201).json(result);
        } catch (err) {
            if (err instanceof AuthServiceError) {
                return res.status(err.status).json({ message: err.message });
            }
            console.error('[Register]', err.message);
            const mapped = this.mapDbError(err, 'Registration failed. Please try again.');
            return res.status(mapped.status).json({ message: mapped.message });
        }
    };

    login = async (req, res) => {
        try {
            const result = await this.authService.login(req.body);
            return res.json(result);
        } catch (err) {
            if (err instanceof AuthServiceError) {
                return res.status(err.status).json({ message: err.message });
            }
            console.error('[Login]', err.message);
            const mapped = this.mapDbError(err, 'Login failed. Please try again.');
            return res.status(mapped.status).json({ message: mapped.message });
        }
    };

    logout = (req, res) => {
        return res.json({ success: true });
    };

    // ── Get Me ───────────────────────────────────────────

    getMe = async (req, res) => {
        try {
            const result = await this.authService.getMe(req.user.id);
            return res.json(result);
        } catch (err) {
            if (err instanceof AuthServiceError && err.status === 404) {
                return res.status(404).json({ message: err.message });
            }
            return res.status(500).json({ message: 'Server error' });
        }
    };

    // ── Admin Registration ───────────────────────────────

    bootstrapAdmin = async (req, res) => {
        try {
            const result = await this.authService.bootstrapAdmin(req.body ?? {});
            return res.status(201).json(result);
        } catch (err) {
            if (err instanceof AuthServiceError) {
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
            return res.status(201).json(result);
        } catch (err) {
            if (err instanceof AuthServiceError) {
                return res.status(err.status).json({ message: err.message });
            }
            console.error('[AdminRegister]', this.formatError(err));
            const mapped = this.mapDbError(err, 'Failed to register admin account.');
            return res.status(mapped.status).json({ message: mapped.message });
        }
    };

    // ── Password Reset ───────────────────────────────────

    forgotPassword = async (req, res) => {
        try {
            const result = await this.authService.forgotPassword(req.body);
            return res.json(result);
        } catch (err) {
            if (err instanceof AuthServiceError) {
                return res.status(err.status).json({ message: err.message });
            }
            console.error('[ForgotPassword]', err.message);
            return res.status(500).json({ message: 'Failed to process password reset request' });
        }
    };

    resetPassword = async (req, res) => {
        try {
            const result = await this.authService.resetPassword(req.body);
            return res.json(result);
        } catch (err) {
            if (err instanceof AuthServiceError) {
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
            return res.json(result);
        } catch (err) {
            if (err instanceof AuthServiceError) {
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
        const { portal } = req.query;
        const context = {
            portal,
            userAgent: req.get('User-Agent'),
            ip: req.ip || req.connection.remoteAddress,
            source: 'oauth_init'
        };

        try {
            const result = await this.authService.initiateGoogleOAuth(portal, context);

            if (result.type === 'error') {
                return res.status(result.status).json(result.body);
            }
            return res.redirect(result.url);
        } catch (err) {
            const { createGoogleOAuthErrorResponse } = require('../utils/authHelpers.cjs');
            const errorResponse = createGoogleOAuthErrorResponse(err, portal || 'buyer', 'oauth_init');

            const errorParams = new URLSearchParams({
                portal: portal || 'buyer',
                error: errorResponse.message,
                source: 'oauth_init',
                type: errorResponse.type
            });

            const CLIENT_ORIGIN = this.authService.CLIENT_ORIGIN;
            return res.redirect(`${CLIENT_ORIGIN}/login?${errorParams.toString()}`);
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

        // The service always returns a redirect result (success or error)
        return res.redirect(result.url);
    };
}

module.exports = { AuthController };
