'use strict';

const {
    normalizeAccountType,
    evaluateSellerQualification,
    isAllowedAdminCompanyEmail,
    hashInviteCode,
    normalizeAdminDepartment,
    mapAvatarUploadError,
    sanitizeAvatarUrl,
    buildPasswordResetEmail,
    buildGoogleAuthUrl,
    logGoogleOAuthError,
    createGoogleOAuthErrorResponse,
    extractPortalSuggestion,
    verifyDataMinimizationCompliance,
    isValidGoogleProfilePictureUrl,
    getDefaultProfilePictureUrl,
    getPortalRole,
    getCorrectPortal,
    isPortalMatchUser,
    getRoleDescription,
    getSellerTypeForPortal,
} = require('../utils/authHelpers.cjs');
const { getActiveAdminAssignment } = require('../../middleware/auth.cjs');

const OTP_TTL_SECONDS = 5 * 60;
// After repeated incorrect verification-code attempts the user is prevented
// from submitting more codes for ~5 minutes (see verifyOtp). The OTP session
// is preserved through the lock so the user can re-enter the SAME code they
// received by email as soon as the wait period lapses.
const OTP_LOCKOUT_SECONDS = 5 * 60;
// Allow normal retries before applying the temporary lockout.
const OTP_MAX_FAILED_ATTEMPTS = 5;
// Redis TTL for a locked session: the code must stay valid for another full
// 5 minutes after the lock ends, so the session outlives the lock.
const OTP_LOCKED_SESSION_TTL_SECONDS = OTP_LOCKOUT_SECONDS + OTP_TTL_SECONDS;

class AuthServiceError extends Error {
    constructor(message, status = 500, details = null, code = null) {
        super(message);
        this.status = status;
        // Optional structured fields (e.g. lockedUntil, retryAfterSeconds) that
        // controllers pass through to the client so the UI can show a countdown.
        this.details = details;
        // §G.x contract: machine-readable error code (e.g. ENROLLMENT_NOT_FOUND).
        this.code = code;
    }
}

class AuthService {
    constructor({
        db,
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
        EMAIL_VERIFICATION_TTL_SECONDS = 86400,
        PASSWORD_RESET_EMAIL_PROVIDER,
        PASSWORD_RESET_EMAIL_FROM,
        PASSWORD_RESET_EMAIL_FROM_NAME,
        SENDGRID_API_KEY,
        TWILIO_SENDGRID_API_KEY,
        RESEND_API_KEY,
        ALPHA_EMAIL_MODE = 'console',
        ALPHA_EMAIL_ALLOWLIST = [],
        PROFILE_AVATAR_MAX_FILE_SIZE_BYTES,
        normalizeAdminRole,
        businessRepository,
        sellerMembershipService,
        SELLER_CLIENT_ORIGIN,
    }) {
        this.userRepository = userRepository;
        this.db = db;
        this.bcrypt = bcrypt;
        this.crypto = crypto;
        this.uuid = uuid;
        this.redis = redis;
        this.signToken = signToken;
        this.normalizeEmail = normalizeEmail || ((email) => String(email || '').trim().toLowerCase());
        this.hashResetToken = hashResetToken;
        this.resetTokenKey = resetTokenKey;
        this.resetUserKey = resetUserKey;
        this.resetUsedKey = resetUsedKey;
        this.sanitizeText = sanitizeText || ((text) => typeof text === 'string' ? text.trim() : text);
        this.USER_PUBLIC_SELECT = USER_PUBLIC_SELECT;
        this.formatError = formatError || ((err) => err?.message || 'Error occurred');
        this.mapDbError = mapDbError || ((err) => err);
        this.isDateDue = isDateDue || ((date) => Boolean(date && new Date(date) <= new Date()));
        this.finalizeAccountDeletion = finalizeAccountDeletion;
        this.accountDeletionInfo = accountDeletionInfo;
        this.getDeletionScheduleDate = getDeletionScheduleDate;
        this.uploadFile = uploadFile;
        this.SALT_ROUNDS = SALT_ROUNDS;
        this.CLIENT_ORIGIN = CLIENT_ORIGIN;
        this.SELLER_CLIENT_ORIGIN = SELLER_CLIENT_ORIGIN || CLIENT_ORIGIN;
        this.SERVER_URL = SERVER_URL;
        this.GOOGLE_CLIENT_ID = GOOGLE_CLIENT_ID;
        this.GOOGLE_CLIENT_SECRET = GOOGLE_CLIENT_SECRET;
        this.ADMIN_BOOTSTRAP_KEY = ADMIN_BOOTSTRAP_KEY;
        this.ADMIN_COMPANY_EMAIL_DOMAIN = ADMIN_COMPANY_EMAIL_DOMAIN;
        this.ADMIN_DEPARTMENT_VALUES = ADMIN_DEPARTMENT_VALUES;
        this.ACCOUNT_DELETION_GRACE_DAYS = ACCOUNT_DELETION_GRACE_DAYS;
        this.PASSWORD_RESET_TTL_SECONDS = PASSWORD_RESET_TTL_SECONDS;
        this.PASSWORD_RESET_USED_TTL_SECONDS = PASSWORD_RESET_USED_TTL_SECONDS;
        this.EMAIL_VERIFICATION_TTL_SECONDS = EMAIL_VERIFICATION_TTL_SECONDS;
        const rawProvider = String(PASSWORD_RESET_EMAIL_PROVIDER ?? '').trim().toLowerCase();
        const KNOWN_PROVIDERS = Object.freeze(['console', 'sendgrid', 'twilio', 'twilio-sendgrid', 'twilio_sendgrid', 'resend']);
        const normalizedProvider = KNOWN_PROVIDERS.includes(rawProvider) ? rawProvider : 'console';
        if (rawProvider !== '' && !KNOWN_PROVIDERS.includes(rawProvider)) {
            console.warn(
                `[AuthConfig] Unknown PASSWORD_RESET_EMAIL_PROVIDER value "${rawProvider}". Falling back to "console" (local-only, no external delivery). ` +
                `Valid values are: ${KNOWN_PROVIDERS.join(', ')}. ` +
                'If this is unexpected, check the .env value for typos and restart the backend server so process.env is reloaded.'
            );
        }
        this.PASSWORD_RESET_EMAIL_PROVIDER = normalizedProvider;
        this.PASSWORD_RESET_EMAIL_FROM = PASSWORD_RESET_EMAIL_FROM;
        this.PASSWORD_RESET_EMAIL_FROM_NAME = PASSWORD_RESET_EMAIL_FROM_NAME;
        this.SENDGRID_API_KEY = SENDGRID_API_KEY;
        this.TWILIO_SENDGRID_API_KEY = TWILIO_SENDGRID_API_KEY;
        this.RESEND_API_KEY = RESEND_API_KEY;
        this.ALPHA_EMAIL_MODE = (String(ALPHA_EMAIL_MODE ?? '').trim().toLowerCase() || 'console');
        // Warn at startup if Resend is configured with an unverified free-tier sender domain.
        // Resend's free tier only allows delivery from verified custom domains; @resend.dev addresses
        // will be rejected with a 4xx error at send time, causing OTP delivery to silently fail.
        if (
            normalizedProvider === 'resend' &&
            String(PASSWORD_RESET_EMAIL_FROM ?? '').trim().toLowerCase().endsWith('@resend.dev') &&
            (String(ALPHA_EMAIL_MODE ?? '').trim().toLowerCase() || 'console') !== 'console'
        ) {
            console.warn(
                '[AuthConfig] WARNING: PASSWORD_RESET_EMAIL_FROM is set to an @resend.dev address ' +
                `("${PASSWORD_RESET_EMAIL_FROM}"). Resend's free tier only delivers from verified ` +
                'custom domains — OTP emails will be rejected with a non-2xx response at runtime. ' +
                'Set PASSWORD_RESET_EMAIL_FROM to a verified sender address to fix this.'
            );
        }
        this.ALPHA_EMAIL_ALLOWLIST = (Array.isArray(ALPHA_EMAIL_ALLOWLIST)
            ? ALPHA_EMAIL_ALLOWLIST
            : String(ALPHA_EMAIL_ALLOWLIST ?? '').split(','))
            .map((value) => String(value).trim().toLowerCase())
            .filter(Boolean);
        this.PROFILE_AVATAR_MAX_FILE_SIZE_BYTES = PROFILE_AVATAR_MAX_FILE_SIZE_BYTES;
        this.normalizeAdminRole = normalizeAdminRole;
        this.businessRepository = businessRepository;
        this.sellerMembershipService = sellerMembershipService;
        // 30-day TTL for trusted devices
        this.TRUSTED_DEVICE_TTL_DAYS = 30;
    }

    // ── Trusted-Device Helpers ───────────────────────────

    /**
     * Generate a cryptographically random device token and return both the
     * plaintext (sent to the client once) and its SHA-256 hash (stored in DB).
     */
    _generateDeviceToken() {
        const plaintext = this.crypto.randomBytes(32).toString('hex');
        const hash = this.crypto.createHash('sha256').update(plaintext).digest('hex');
        return { plaintext, hash };
    }

    _hashDeviceToken(plaintext) {
        return this.crypto.createHash('sha256').update(String(plaintext)).digest('hex');
    }

    /**
     * Persist a trusted-device record after successful OTP + rememberMe.
     * Returns the plaintext token to be sent to the client.
     */
    async _createTrustedDevice(userId, portal) {
        const { plaintext, hash } = this._generateDeviceToken();
        const expiresAt = new Date(Date.now() + this.TRUSTED_DEVICE_TTL_DAYS * 24 * 60 * 60 * 1000);
        await this.db.query(
            `INSERT INTO trusted_devices (user_id, portal, device_token_hash, expires_at)
             VALUES ($1, $2, $3, $4)
             ON CONFLICT (user_id, portal, device_token_hash) DO UPDATE
               SET last_used_at = NOW(), expires_at = $4`,
            [userId, portal, hash, expiresAt]
        );
        return plaintext;
    }

    /**
     * Check whether a submitted device token is valid for the given user+portal.
     * Returns true and bumps last_used_at if valid; false otherwise.
     */
    async _verifyTrustedDevice(userId, portal, deviceToken) {
        if (!deviceToken || !userId || !portal) return false;
        const hash = this._hashDeviceToken(deviceToken);
        const result = await this.db.query(
            `UPDATE trusted_devices
                SET last_used_at = NOW()
              WHERE user_id = $1
                AND portal    = $2
                AND device_token_hash = $3
                AND expires_at > NOW()
              RETURNING id`,
            [userId, portal, hash]
        );
        return result.rowCount > 0;
    }

    /**
     * Revoke all trusted devices for a user (optionally scoped to a portal).
     * Called on password change, password reset, etc.
     */
    async _revokeAllTrustedDevices(userId, portal = null) {
        if (!this.db) return;
        if (portal) {
            await this.db.query(
                'DELETE FROM trusted_devices WHERE user_id = $1 AND portal = $2',
                [userId, portal]
            );
        } else {
            await this.db.query(
                'DELETE FROM trusted_devices WHERE user_id = $1',
                [userId]
            );
        }
    }

    /**
     * Public entry point for post-OTP device saving (Google Sign-In flow).
     * Thin wrapper around _createTrustedDevice — no logic duplication.
     * Returns { deviceToken: string } — same shape as the password rememberMe flow.
     */
    async saveDevice(userId, portal) {
        if (!userId || !portal) throw new AuthServiceError('userId and portal are required', 400);
        const plaintext = await this._createTrustedDevice(userId, portal);
        return { deviceToken: plaintext };
    }

    getPortalClientOrigin(portal) {
        return portal === 'seller' ? this.SELLER_CLIENT_ORIGIN : this.CLIENT_ORIGIN;
    }

    normalizeEmail(email) {
        return String(email || '').trim().toLowerCase();
    }

    _sellerContextClaims(row) {
        return row
            ? {
                membershipId: row.membership_id,
                businessId: row.business_id,
                membershipRole: row.membership_role,
                sellerAccountId: row.seller_account_id,
            }
            : null;
    }

    _sellerOwnerFromMembership(row, fallbackUser) {
        if (!row) return fallbackUser;
        return {
            ...fallbackUser,
            id: row.seller_account_id ?? fallbackUser?.id,
            email: row.seller_account_email ?? fallbackUser?.email,
            role: row.seller_account_role ?? 'seller',
            seller_type: row.seller_account_type ?? 'business',
            seller_can_sell: row.seller_can_sell,
            seller_onboarding_step: row.seller_onboarding_step,
            seller_onboarding_completed: row.seller_onboarding_completed,
            business_type: row.seller_business_type,
            store_name: row.seller_store_name,
            business_address: row.seller_business_address,
            business_city: row.seller_business_city,
            business_country: row.seller_business_country,
            preferred_currency: row.seller_preferred_currency,
            verification_status: row.seller_verification_status,
            deleted_at: row.seller_deleted_at,
        };
    }

    _sellerOnboarding(user, state) {
        const owner = this._sellerOwnerFromMembership(state?.context, user);
        const qualification = evaluateSellerQualification(owner, this.sanitizeText);
        const legacyQualificationSatisfied = Boolean(owner?.seller_can_sell
            && String(owner?.verification_status ?? '').toUpperCase() === 'VERIFIED');
        const canSell = Boolean(
            (qualification.canSell || legacyQualificationSatisfied)
            && owner?.seller_can_sell
            && String(owner?.verification_status ?? '').toUpperCase() === 'VERIFIED'
            && !owner?.deleted_at
        );
        return { ...qualification, canSell };
    }

    async _getSellerState(userId, requestedBusinessId = null, client) {
        if (!this.sellerMembershipService) {
            throw new AuthServiceError('Seller business membership is not configured.', 503);
        }
        try {
            return await this.sellerMembershipService.getState(userId, requestedBusinessId, client);
        } catch (err) {
            if (err?.status) throw new AuthServiceError(err.message, err.status);
            throw err;
        }
    }

    async _getOptionalSellerState(userId, client) {
        try {
            return await this._getSellerState(userId, null, client);
        } catch (err) {
            if (err?.status === 403 && /not associated|membership|business context/i.test(String(err.message))) {
                return null;
            }
            throw err;
        }
    }

    _sellerSession(user, state) {
        const selected = state?.context ?? null;
        return {
            token: this.signToken(user, this._sellerContextClaims(selected)),
            user,
            sellerContext: state?.publicContext ?? null,
            onboarding: this._sellerOnboarding(user, state),
        };
    }

    _storeHubSession(user, context) {
        return {
            token: this.signToken(user, {
                storeHub: true,
                storeHubRelationshipId: context.relationshipId,
                storeHubBusinessId: context.businessId,
                storeHubRelationshipType: context.relationshipType,
            }),
            user,
            storeHubContext: context,
        };
    }

    async _storeHubLoginResult(user, extra = {}) {
        if (String(user.role ?? '').toLowerCase() !== 'store_hub') {
            throw new AuthServiceError('Store Hub access is limited to registered Store Hub accounts.', 403);
        }
        let hasRelationship = false;
        try {
            hasRelationship = Boolean(await this.businessRepository?.hasStoreHubRelationshipForUser?.(user.id));
        } catch (err) {
            if (!['42P01', '42703'].includes(err?.code)) throw err;
        }

        if (hasRelationship) {
            return {
                ...this._storeHubSession(user, await this.getStoreHubContext(user.id)),
                ...extra,
            };
        }

        if (String(user.role ?? '').toLowerCase() !== 'store_hub') {
            throw new AuthServiceError('This account has no Store Hub business relationship.', 403);
        }

        return {
            token: this.signToken(user),
            user,
            onboarding: null,
            storeHubSetupRequired: true,
            ...extra,
        };
    }

    _hashIdentifier(str) {
        return this.crypto.createHash('sha256').update(String(str ?? 'unknown')).digest('hex').slice(0, 32);
    }

    _generateOtpCode() {
        return String(this.crypto.randomInt(100000, 1000000));
    }

    _hashOtp(code) {
        return this.crypto.createHash('sha256').update(String(code ?? '').trim()).digest('hex');
    }

    _maskEmail(email) {
        const str = String(email ?? '');
        const [user, domain] = str.split('@');
        if (!domain) return str;
        const maskedUser = user.length <= 2 ? user[0] + '***' : user[0] + '***' + user[user.length - 1];
        return `${maskedUser}@${domain}`;
    }

    _formatOtpLockWait(totalSeconds) {
        const minutes = Math.floor(totalSeconds / 60);
        const seconds = totalSeconds % 60;
        if (minutes > 0) {
            return seconds > 0
                ? `about ${minutes} minute${minutes === 1 ? '' : 's'} ${seconds} second${seconds === 1 ? '' : 's'}`
                : `about ${minutes} minute${minutes === 1 ? '' : 's'}`;
        }
        return `${seconds} second${seconds === 1 ? '' : 's'}`;
    }

    async _sendOtpEmail({ email, code, purpose, businessName }) {
        const normalizedEmail = String(email ?? '').trim().toLowerCase();
        const isRegistration = purpose?.includes('registration');
        const isStoreHubRecoveryCode = purpose === 'store_hub_recovery_code';
        const isStoreHubManagerSetup = purpose === 'store_hub_manager_setup';
        const safeBusinessName = String(businessName ?? '').slice(0, 180).replace(/[&<>"']/g, (character) => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
        })[character]);
        const subject = isStoreHubRecoveryCode
            ? 'TrustNest business recovery code'
            : isStoreHubManagerSetup
                ? 'TrustNest Store Hub Manager account setup'
            : isRegistration
                ? 'TrustNest Verification Code for Registration'
                : 'TrustNest Login Verification Code';
        const text = isStoreHubRecoveryCode
            ? `Your verified business Owner recovery code${businessName ? ` for ${businessName}` : ''} is: ${code}\n\nKeep it private. It can only open a TrustNest Admin recovery case and cannot sign in or transfer Manager access by itself. It expires in 365 days.`
            : isStoreHubManagerSetup
                ? `The business Owner designated you as the Store Hub Manager for ${businessName ?? 'a TrustNest business'}. Use this one-time setup code to create your account: ${code}\n\nYour Store Hub Employee ID will be issued during setup. The code expires in 7 days. If you were not expecting this, contact TrustNest support.`
            : `Your TrustNest verification code is: ${code}\n\nThis code expires in 5 minutes. Do not share this code with anyone.`;
        const html = `
            <div style="font-family: Arial, sans-serif; max-width: 500px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px;">
                <h2 style="color: #0f172a; margin-bottom: 8px;">${isStoreHubRecoveryCode ? 'Business recovery code' : isStoreHubManagerSetup ? 'Store Hub Manager account setup' : 'TrustNest Verification'}</h2>
                <p style="color: #475569; font-size: 14px;">${isStoreHubRecoveryCode ? `Business: ${safeBusinessName}. Keep this private Owner recovery code. It can only open a TrustNest Admin recovery case and cannot sign in or transfer Manager access by itself.` : isStoreHubManagerSetup ? `The business Owner designated you as Manager for ${safeBusinessName}. Enter this one-time code to create your Store Hub account. Your Employee ID is assigned during setup.` : `Enter the following verification code to complete your ${isRegistration ? 'registration' : 'sign in'}:`}</p>
                <div style="background: #f1f5f9; padding: 16px; text-align: center; border-radius: 6px; margin: 20px 0;">
                    <span style="font-size: ${isStoreHubRecoveryCode ? '18px' : '24px'}; font-weight: bold; letter-spacing: 3px; color: #0284c7; word-break:break-all;">${code}</span>
                </div>
                <p style="color: #dc2626; font-size: 13px; font-weight: bold;">${isStoreHubRecoveryCode ? 'This code expires in 365 days.' : isStoreHubManagerSetup ? 'This code expires in 7 days.' : 'This code expires in 5 minutes.'}</p>
                <p style="color: #94a3b8; font-size: 12px; margin-top: 24px;">If you did not request this code, please ignore this email.</p>
            </div>
        `;

        if (this.ALPHA_EMAIL_MODE === 'console' || (process.env.NODE_ENV ?? 'development') === 'test') {
            console.log(`[AuthOTP] OTP generated for ${normalizedEmail} (value redacted — console mode)`);
            return { provider: 'console' };
        }

        const isSendGridProvider = ['sendgrid', 'twilio', 'twilio-sendgrid', 'twilio_sendgrid'].includes(this.PASSWORD_RESET_EMAIL_PROVIDER);
        if (isSendGridProvider) {
            const effectiveKey = this.SENDGRID_API_KEY || this.TWILIO_SENDGRID_API_KEY;
            if (effectiveKey && typeof fetch === 'function') {
                const response = await fetch('https://api.sendgrid.com/v3/mail/send', {
                    method: 'POST',
                    headers: { Authorization: `Bearer ${effectiveKey}`, 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        personalizations: [{ to: [{ email: normalizedEmail }] }],
                        from: { email: this.PASSWORD_RESET_EMAIL_FROM, name: this.PASSWORD_RESET_EMAIL_FROM_NAME },
                        subject,
                        content: [{ type: 'text/plain', value: text }, { type: 'text/html', value: html }],
                    }),
                });
                if (response.ok) return { provider: 'sendgrid' };
                const body = await response.text().catch(() => '');
                throw new Error(
                    `[AuthOTP] SendGrid delivery failed — HTTP ${response.status}: ${body.slice(0, 200)}`
                );
            }
        } else if (this.PASSWORD_RESET_EMAIL_PROVIDER === 'resend' && this.RESEND_API_KEY && typeof fetch === 'function') {
            const response = await fetch('https://api.resend.com/emails', {
                method: 'POST',
                headers: { Authorization: `Bearer ${this.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    from: `${this.PASSWORD_RESET_EMAIL_FROM_NAME} <${this.PASSWORD_RESET_EMAIL_FROM}>`,
                    to: [normalizedEmail], subject, text, html,
                }),
            });
            if (response.ok) return { provider: 'resend' };
            const body = await response.text().catch(() => '');
            throw new Error(
                `[AuthOTP] Resend delivery failed — HTTP ${response.status}: ${body.slice(0, 200)}`
            );
        }
    }

    async _checkLoginLockout({ email, employeeId, clientIp }) {
        const ipHash = this._hashIdentifier(clientIp);

        // Admin portal uses employeeId for lockout keying
        if (employeeId) {
            const normalizedEmployeeId = String(employeeId).trim();
            const ipAccLockoutKey = `auth:lockout:ip_acc:${ipHash}:emp:${normalizedEmployeeId}`;
            if (await this.redis.exists(ipAccLockoutKey)) {
                throw new AuthServiceError('Too many incorrect login attempts. Please wait a few minutes before trying again.', 429);
            }
            const ipLockoutKey = `auth:lockout:ip:${ipHash}`;
            if (await this.redis.exists(ipLockoutKey)) {
                throw new AuthServiceError('Too many incorrect login attempts. Please wait a few minutes before trying again.', 429);
            }
            return;
        }

        // Existing email-based lockout for buyer/seller/store_hub
        const normalizedEmail = this.normalizeEmail(email);
        const ipAccLockoutKey = `auth:lockout:ip_acc:${ipHash}:${normalizedEmail}`;
        if (await this.redis.exists(ipAccLockoutKey)) {
            throw new AuthServiceError('Too many incorrect login attempts. Please wait a few minutes before trying again.', 429);
        }

        const ipLockoutKey = `auth:lockout:ip:${ipHash}`;
        if (await this.redis.exists(ipLockoutKey)) {
            throw new AuthServiceError('Too many incorrect login attempts. Please wait a few minutes before trying again.', 429);
        }
    }

    async _recordFailedLoginAttempt({ email, employeeId, clientIp }) {
        const ipHash = this._hashIdentifier(clientIp);

        // Admin portal uses employeeId
        if (employeeId) {
            const normalizedEmployeeId = String(employeeId).trim();
            const ipAccKey = `auth:failed:ip_acc:${ipHash}:emp:${normalizedEmployeeId}`;
            const ipAccAttempts = Number.parseInt((await this.redis.get(ipAccKey)) || '0', 10) + 1;
            await this.redis.setex(ipAccKey, 900, String(ipAccAttempts));

            if (ipAccAttempts >= 5) {
                await this.redis.setex(`auth:lockout:ip_acc:${ipHash}:emp:${normalizedEmployeeId}`, 300, '1');
            }

            const ipKey = `auth:failed:ip:${ipHash}`;
            const ipAttempts = Number.parseInt((await this.redis.get(ipKey)) || '0', 10) + 1;
            await this.redis.setex(ipKey, 900, String(ipAttempts));

            if (ipAttempts >= 15) {
                await this.redis.setex(`auth:lockout:ip:${ipHash}`, 300, '1');
            }
            return;
        }

        // Existing email-based for buyer/seller/store_hub
        const normalizedEmail = this.normalizeEmail(email);

        const ipAccKey = `auth:failed:ip_acc:${ipHash}:${normalizedEmail}`;
        const ipAccAttempts = Number.parseInt((await this.redis.get(ipAccKey)) || '0', 10) + 1;
        await this.redis.setex(ipAccKey, 900, String(ipAccAttempts));

        if (ipAccAttempts >= 5) {
            await this.redis.setex(`auth:lockout:ip_acc:${ipHash}:${normalizedEmail}`, 300, '1');
        }

        const ipKey = `auth:failed:ip:${ipHash}`;
        const ipAttempts = Number.parseInt((await this.redis.get(ipKey)) || '0', 10) + 1;
        await this.redis.setex(ipKey, 900, String(ipAttempts));

        if (ipAttempts >= 15) {
            await this.redis.setex(`auth:lockout:ip:${ipHash}`, 300, '1');
        }
    }

    async _clearFailedLoginAttempts({ email, employeeId, clientIp }) {
        const ipHash = this._hashIdentifier(clientIp);

        // Admin portal uses employeeId
        if (employeeId) {
            const normalizedEmployeeId = String(employeeId).trim();
            await Promise.all([
                this.redis.del(`auth:failed:ip_acc:${ipHash}:emp:${normalizedEmployeeId}`),
                this.redis.del(`auth:lockout:ip_acc:${ipHash}:emp:${normalizedEmployeeId}`),
            ]);
            return;
        }

        // Existing email-based for buyer/seller/store_hub
        const normalizedEmail = this.normalizeEmail(email);
        await Promise.all([
            this.redis.del(`auth:failed:ip_acc:${ipHash}:${normalizedEmail}`),
            this.redis.del(`auth:lockout:ip_acc:${ipHash}:${normalizedEmail}`),
        ]);
    }

    validatePassword(password) {
        if (typeof password !== 'string' || password.length <= 8) {
            throw new AuthServiceError('Password must contain more than 8 characters', 400);
        }
        if (!/[A-Z]/.test(password)) {
            throw new AuthServiceError('Password must contain at least one uppercase letter (A-Z)', 400);
        }
        if (!/[a-z]/.test(password)) {
            throw new AuthServiceError('Password must contain at least one lowercase letter (a-z)', 400);
        }
        if (!/[0-9]/.test(password)) {
            throw new AuthServiceError('Password must contain at least one number (0-9)', 400);
        }
        if (!/[^A-Za-z0-9]/.test(password)) {
            throw new AuthServiceError('Password must contain at least one symbol or special character', 400);
        }
    }

    validateRegistrationPayload(data = {}, normalizedAccountType, { invitation = false } = {}) {
        const firstName = String(data.firstName ?? '').trim();
        const lastName = String(data.lastName ?? '').trim();
        const name = String(data.name ?? '').trim() || [firstName, lastName].filter(Boolean).join(' ');
        const email = String(data.email ?? '').trim();
        const password = String(data.password ?? '');
        const isSellerRegistration = normalizedAccountType !== 'buyer';

        if ((!isSellerRegistration && !name) || (isSellerRegistration && (!firstName || !lastName)) || !email || !password) {
            throw new AuthServiceError(isSellerRegistration
                ? 'First name, last name, email, and password are required'
                : 'Name, email, and password are required', 400);
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            throw new AuthServiceError('Please enter a valid email address', 400);
        }
        this.validatePassword(password);
        if (data.confirmPassword !== undefined && password !== String(data.confirmPassword)) {
            throw new AuthServiceError('Password confirmation does not match', 400);
        }
        if (!isSellerRegistration || invitation) {
            return;
        }
    }

    // ── Registration (Generates OTP) ──────────────────────

    async register(data, { clientIp } = {}) {
        const {
            name, firstName, middleName, lastName, email, password, confirmPassword, phone,
            accountType, role, sellerType,
            businessType, storeName, businessAddress, businessCity, businessCountry,
            governmentIdNumber, businessRegistrationNumber, taxIdentificationNumber,
            payoutMethod, payoutAccount, preferredCurrency,
            portal, sellerInvitationToken, googleTicket,
        } = data;

        const normalizedAccountType = normalizeAccountType(accountType ?? role ?? sellerType);
        const accountRole = normalizedAccountType === 'buyer'
            ? 'buyer'
            : normalizedAccountType === 'store_hub' ? 'store_hub' : 'seller';
        const normalizedSellerType = accountRole === 'seller' ? 'business' : null;
        const invitationToken = String(sellerInvitationToken ?? '').trim();
        const isInvitationRegistration = accountRole === 'seller' && Boolean(invitationToken);

        if (accountRole === 'seller') {
            throw new AuthServiceError('Seller and Delivery Worker accounts are created by the business Manager. Register the business through Store Hub or accept a Manager-issued setup code.', 410);
        }

        if (accountRole === 'seller' && String(portal ?? '').trim().toLowerCase() !== 'seller') {
            throw new AuthServiceError('Seller registration is available through the Seller Portal.', 400);
        }
        if (accountRole === 'buyer' && String(portal ?? '').trim().toLowerCase() === 'seller') {
            throw new AuthServiceError('Buyer registration is available through the buyer portal.', 400);
        }
        if ((accountRole === 'store_hub') !== (String(portal ?? '').trim().toLowerCase() === 'store_hub')) {
            throw new AuthServiceError('Store Hub registration must use the Store Hub portal.', 400);
        }
        this.validateRegistrationPayload(data, normalizedAccountType, { invitation: isInvitationRegistration });

        const normalizedEmail = this.normalizeEmail(email);

        let googleData = null;
        if (googleTicket) {
            const storedTicket = await this.redis.get(`google_reg_ticket:${googleTicket}`);
            if (!storedTicket) {
                throw new AuthServiceError('Google registration session has expired. Please sign in with Google again.', 400);
            }
            googleData = JSON.parse(storedTicket);
            if (this.normalizeEmail(googleData.email) !== normalizedEmail) {
                throw new AuthServiceError('Registration email must match the verified Google account.', 400);
            }
        }

        if (await this.userRepository.emailExists(normalizedEmail)) {
            throw new AuthServiceError('An account with this email already exists', 409);
        }

        if (accountRole === 'seller' && preferredCurrency !== undefined
            && String(preferredCurrency).trim().toUpperCase() !== 'PHP') {
            throw new AuthServiceError('TrustNest seller registration is fixed to PHP.', 400);
        }

        if (accountRole === 'seller' && (!this.businessRepository || !this.sellerMembershipService)) {
            throw new AuthServiceError('Seller business membership is not configured.', 503);
        }

        if (await this.redis.exists(`auth:otp_cooldown:${normalizedEmail}`)) {
            throw new AuthServiceError('You have requested too many verification codes. Please wait a few minutes before requesting another code.', 429);
        }

        const code = this._generateOtpCode();
        const otpSessionId = this.uuid();
        const otpHash = this._hashOtp(code);

        const sessionPayload = {
            otpSessionId,
            purpose: googleData ? 'google_registration' : 'registration',
            email: normalizedEmail,
            googleTicket: googleTicket || null,
            googleId: googleData?.googleId || null,
            googlePicture: googleData?.picture || null,
            registrationData: {
                ...data,
                normalizedAccountType,
                accountRole,
                normalizedSellerType,
                isInvitationRegistration,
                invitationToken,
            },
            otpHash,
            resendCount: 0,
            failedAttempts: 0,
            expiresAt: Date.now() + OTP_TTL_SECONDS * 1000,
            clientIp,
        };

        await this.redis.setex(`auth:otp:session:${otpSessionId}`, 900, JSON.stringify(sessionPayload));
        await this._sendOtpEmail({ email: normalizedEmail, code, purpose: sessionPayload.purpose });

        const response = {
            otpRequired: true,
            otpSessionId,
            maskedEmail: this._maskEmail(normalizedEmail),
            expiresIn: OTP_TTL_SECONDS,
            message: 'Enter the verification code sent to your email. This code expires in 5 minutes.',
        };

        if ((process.env.NODE_ENV ?? 'development') === 'test' || this.ALPHA_EMAIL_MODE === 'console') {
            response.devOtp = code;
        }

        return response;
    }

    // ── Login (Generates 2-Step OTP) ──────────────────────

    async login({ email, password, portal = 'buyer', employeeId, rememberMe = false, deviceToken = null }, { clientIp } = {}) {
        const normalizedPortal = String(portal ?? 'buyer').trim().toLowerCase();
        if (!['buyer', 'seller', 'store_hub', 'admin'].includes(normalizedPortal)) {
            throw new AuthServiceError('Invalid portal specified.', 400);
        }

        // Admin portal uses Employee ID + password
        if (normalizedPortal === 'admin') {
            if (!employeeId || !password) {
                throw new AuthServiceError('Employee ID and password are required', 400);
            }
            if (!/^[0-9]{6}$/.test(String(employeeId).trim())) {
                throw new AuthServiceError('Employee ID must be exactly 6 digits', 400, null, 'EMPLOYEE_ID_INVALID');
            }

            const normalizedEmployeeId = String(employeeId).trim();

            // Lockout keyed on employeeId for admin portal
            await this._checkLoginLockout({ employeeId: normalizedEmployeeId, clientIp });

            const user = await this.userRepository.findByEmployeeIdWithPassword(normalizedEmployeeId, this.USER_PUBLIC_SELECT);
            if (!user) {
                await this._recordFailedLoginAttempt({ employeeId: normalizedEmployeeId, clientIp });
                // Generic message to avoid employeeId enumeration (C-01)
                throw new AuthServiceError('Invalid Employee ID or password', 401);
            }

            if (user.deleted_at) {
                throw new AuthServiceError('This account has been permanently deleted.', 403);
            }
            if (this.isDateDue(user.deletion_scheduled_for)) {
                await this.finalizeAccountDeletion(user.id);
                throw new AuthServiceError('This account has been permanently deleted after the 30-day recovery window.', 403);
            }

            const valid = await this.bcrypt.compare(password, user.password_hash);
            if (!valid) {
                await this._recordFailedLoginAttempt({ employeeId: normalizedEmployeeId, clientIp });
                throw new AuthServiceError('Invalid Employee ID or password', 401);
            }
            if (String(user.account_status ?? 'ACTIVE').toUpperCase() === 'SUSPENDED') {
                throw new AuthServiceError('This account is suspended. Contact TrustNest support.', 403);
            }

            await this._clearFailedLoginAttempts({ employeeId: normalizedEmployeeId, clientIp });

            const { password_hash: _, ...safe } = user;
            // No OTP for admin portal (preserves current admin login behaviour)
            const userWithEmployeeId = {
                ...safe,
                employee_id: safe.admin_employee_id ?? null,
            };
            return {
                token: this.signToken(safe),
                user: userWithEmployeeId,
                onboarding: null,
                adminLogin: true,
            };
        }

        // Store Hub employees sign in with their assigned Employee ID. Their
        // verified email remains the OTP/contact destination, not the login key.
        let normalizedEmail;
        let user;
        let normalizedStoreHubEmployeeId = null;
        if (normalizedPortal === 'store_hub') {
            if (!employeeId || !password) {
                throw new AuthServiceError('Employee ID and password are required', 400);
            }
            normalizedStoreHubEmployeeId = String(employeeId).trim().toUpperCase();
            if (!/^SH-[0-9]{9}$/.test(normalizedStoreHubEmployeeId)) {
                throw new AuthServiceError('Enter a valid Store Hub Employee ID.', 400, null, 'EMPLOYEE_ID_INVALID');
            }
            await this._checkLoginLockout({ employeeId: normalizedStoreHubEmployeeId, clientIp });
            user = await this.userRepository.findByStoreHubEmployeeIdWithPassword(
                normalizedStoreHubEmployeeId,
                this.USER_PUBLIC_SELECT
            );
            if (!user) {
                await this._recordFailedLoginAttempt({ employeeId: normalizedStoreHubEmployeeId, clientIp });
                throw new AuthServiceError('Invalid Employee ID or password', 401);
            }
            normalizedEmail = this.normalizeEmail(user.email);
        } else {
            if (!email || !password) {
                throw new AuthServiceError('Email and password are required', 400);
            }
            normalizedEmail = this.normalizeEmail(email);
            await this._checkLoginLockout({ email: normalizedEmail, clientIp });
            user = await this.userRepository.findByEmailWithPassword(normalizedEmail, this.USER_PUBLIC_SELECT);
            if (!user) {
                await this._recordFailedLoginAttempt({ email: normalizedEmail, clientIp });
                throw new AuthServiceError('Invalid email or password', 401);
            }
        }

        if (user.deleted_at) {
            throw new AuthServiceError('This account has been permanently deleted.', 403);
        }
        if (this.isDateDue(user.deletion_scheduled_for)) {
            await this.finalizeAccountDeletion(user.id);
            throw new AuthServiceError('This account has been permanently deleted after the 30-day recovery window.', 403);
        }

        const valid = await this.bcrypt.compare(password, user.password_hash);
        if (!valid) {
            if (normalizedStoreHubEmployeeId) {
                await this._recordFailedLoginAttempt({ employeeId: normalizedStoreHubEmployeeId, clientIp });
                throw new AuthServiceError('Invalid Employee ID or password', 401);
            }
            await this._recordFailedLoginAttempt({ email: normalizedEmail, clientIp });
            throw new AuthServiceError('Invalid email or password', 401);
        }

        if (String(user.account_status ?? 'ACTIVE').toUpperCase() === 'SUSPENDED') {
            throw new AuthServiceError('This account is suspended. Contact TrustNest support.', 403);
        }

        if (normalizedStoreHubEmployeeId) {
            await this._clearFailedLoginAttempts({ employeeId: normalizedStoreHubEmployeeId, clientIp });
        } else {
            await this._clearFailedLoginAttempts({ email: normalizedEmail, clientIp });
        }

        const { password_hash: _, ...safe } = user;
        const role = String(safe.role ?? '').toLowerCase();
        if (normalizedPortal === 'store_hub' && role === 'admin') {
            throw new AuthServiceError('Administrator accounts use the TrustNest Admin sign-in.', 403);
        }
        let hasStoreHubRelationship = false;
        if (this.businessRepository?.hasStoreHubRelationshipForUser) {
            try {
                hasStoreHubRelationship = await this.businessRepository.hasStoreHubRelationshipForUser(safe.id);
            } catch (err) {
                if (!['42P01', '42703'].includes(err?.code)) throw err;
            }
        }
        if (role === 'store_hub' && normalizedPortal !== 'store_hub') {
            throw new AuthServiceError('This account is Store Hub-only. Please sign in through Store Hub.', 403);
        }
        if (normalizedPortal !== 'store_hub' && hasStoreHubRelationship) {
            throw new AuthServiceError('This account must sign in through Store Hub.', 403);
        }
        if (normalizedPortal === 'store_hub' && role !== 'store_hub' && !hasStoreHubRelationship) {
            throw new AuthServiceError('This account has no Store Hub invitation or business relationship.', 403);
        }
        if (normalizedPortal === 'seller' && role !== 'seller') {
            throw new AuthServiceError('This account belongs to the buyer portal. Please sign in there instead.', 403);
        }
        if (normalizedPortal === 'buyer' && role !== 'buyer' && role !== 'admin') {
            const correctPortal = role === 'seller' ? 'seller' : role === 'store_hub' ? 'store_hub' : 'admin';
            throw new AuthServiceError(`This account belongs to the ${correctPortal} portal. Please sign in there instead.`, 403);
        }

        // Admin accounts are intentionally allowed through the buyer portal's
        // email/password flow. The dedicated admin portal remains employee-ID based,
        // while this compatibility path issues the existing admin session without OTP.
        if (role === 'admin') {
            return {
                token: this.signToken(safe),
                user: safe,
                onboarding: null,
                adminLogin: true,
            };
        }

        // ── Trusted-Device Check ──────────────────────────────────────────────
        // A device token is only honoured for the portal it was issued for, and
        // it is verified server-side against the trusted_devices record for this
        // exact user. An unknown, expired, or revoked token falls through to the
        // normal OTP challenge. Remember Me therefore trusts a specific device —
        // it never disables OTP globally and is never satisfied by a client flag.
        if (deviceToken) {
            const isTrusted = await this._verifyTrustedDevice(safe.id, normalizedPortal, deviceToken);
            if (isTrusted) {
                if (normalizedPortal === 'store_hub') {
                    return this._storeHubLoginResult(safe, { trustedDevice: true });
                }
                if (normalizedPortal === 'seller') {
                    return {
                        ...this._sellerSession(safe, await this._getOptionalSellerState(safe.id)),
                        trustedDevice: true,
                    };
                }
                return {
                    token: this.signToken(safe),
                    user: safe,
                    onboarding: null,
                    trustedDevice: true,
                };
            }
            // Token supplied but not valid (expired/revoked) — fall through to OTP.
        }

        if (await this.redis.exists(`auth:otp_cooldown:${normalizedEmail}`)) {
            throw new AuthServiceError('You have requested too many verification codes. Please wait a few minutes before requesting another code.', 429);
        }

        const code = this._generateOtpCode();
        const otpSessionId = this.uuid();
        const otpHash = this._hashOtp(code);

        const sessionPayload = {
            otpSessionId,
            purpose: 'login_2fa',
            userId: safe.id,
            email: safe.email,
            portal: normalizedPortal,
            accountRole: role,
            authTokenVersion: Number(safe.auth_token_version ?? 0),
            // Remember Me registers a trusted device after the OTP step so that
            // subsequent logins from this same device skip OTP. The trust is
            // scoped to the portal and verified server-side (see verifyOtp).
            rememberMe: Boolean(rememberMe),
            otpHash,
            resendCount: 0,
            failedAttempts: 0,
            expiresAt: Date.now() + OTP_TTL_SECONDS * 1000,
            clientIp,
        };

        await this.redis.setex(`auth:otp:session:${otpSessionId}`, 900, JSON.stringify(sessionPayload));
        await this._sendOtpEmail({ email: safe.email, code, purpose: 'login_2fa' });

        const response = {
            otpRequired: true,
            otpSessionId,
            maskedEmail: this._maskEmail(safe.email),
            expiresIn: OTP_TTL_SECONDS,
            message: 'Enter the verification code sent to your email. This code expires in 5 minutes.',
        };

        if ((process.env.NODE_ENV ?? 'development') === 'test' || this.ALPHA_EMAIL_MODE === 'console') {
            response.devOtp = code;
        }

        return response;
    }

    // ── OTP Verification & Resend ────────────────────────

    async _assertOtpPortalIdentity(user, session) {
        const currentRole = String(user?.role ?? '').trim().toLowerCase();
        const requestedPortal = String(session?.portal ?? '').trim().toLowerCase();
        const capturedRole = String(session?.accountRole ?? '').trim().toLowerCase();

        if (capturedRole && currentRole !== capturedRole) {
            throw new AuthServiceError('Account access changed while verification was pending. Please sign in again.', 409);
        }
        if (session?.authTokenVersion !== undefined
            && Number(user?.auth_token_version ?? 0) !== Number(session.authTokenVersion)) {
            throw new AuthServiceError('Account access changed while verification was pending. Please sign in again.', 409);
        }

        const portalAllowsRole = requestedPortal === 'store_hub'
            ? currentRole === 'store_hub'
            : requestedPortal === 'seller'
                ? currentRole === 'seller'
                : requestedPortal === 'buyer'
                    ? currentRole === 'buyer' || currentRole === 'admin'
                    : false;
        if (!portalAllowsRole) {
            throw new AuthServiceError('Account access no longer matches this portal. Please sign in again.', 409);
        }

        if (requestedPortal !== 'store_hub' && this.businessRepository?.hasStoreHubRelationshipForUser) {
            try {
                if (await this.businessRepository.hasStoreHubRelationshipForUser(user.id)) {
                    throw new AuthServiceError('This account must sign in through Store Hub.', 409);
                }
            } catch (err) {
                if (err instanceof AuthServiceError) throw err;
                if (!['42P01', '42703'].includes(err?.code)) {
                    throw new AuthServiceError('Account access could not be verified. Please try again.', 503);
                }
            }
        }
    }

    async verifyOtp({ otpSessionId, code }, { clientIp } = {}) {
        const normalizedSessionId = String(otpSessionId ?? '').trim();
        const normalizedCode = String(code ?? '').trim();

        if (!normalizedSessionId || !normalizedCode) {
            throw new AuthServiceError('Verification session ID and code are required.', 400);
        }

        const sessionKey = `auth:otp:session:${normalizedSessionId}`;
        const rawSession = await this.redis.get(sessionKey);
        if (!rawSession) {
            throw new AuthServiceError('Invalid or expired verification session. Please request a new code.', 400);
        }

        let session;
        try {
            session = JSON.parse(rawSession);
        } catch {
            await this.redis.del(sessionKey);
            throw new AuthServiceError('Invalid verification session. Please request a new code.', 400);
        }

        if (Date.now() > session.expiresAt) {
            throw new AuthServiceError('Verification code has expired. Please request a new code.', 400);
        }

        // ── Entry lockout after incorrect attempts ─────────────────────────────
        // Once the user submits a wrong code they are prevented from entering any
        // further code for ~5 minutes. The session (and the emailed code) is kept
        // alive so the user can re-enter the SAME code once the lock lapses.
        if (session.lockedUntil && Date.now() < session.lockedUntil) {
            const waitSeconds = Math.max(1, Math.ceil((session.lockedUntil - Date.now()) / 1000));
            throw new AuthServiceError(
                `Too many incorrect verification attempts. Please wait ${this._formatOtpLockWait(waitSeconds)} and try again with the code sent to your email.`,
                429,
                { lockedUntil: session.lockedUntil, retryAfterSeconds: waitSeconds, locked: true }
            );
        }
        if (session.lockedUntil && Date.now() >= session.lockedUntil) {
            // Lock expired — allow entry again with the original emailed code.
            session.lockedUntil = null;
            session.failedAttempts = 0;
        }

        if (session.otpHash !== this._hashOtp(normalizedCode)) {
            const failedAttempts = (session.failedAttempts || 0) + 1;
            session.failedAttempts = failedAttempts;
            if (failedAttempts < OTP_MAX_FAILED_ATTEMPTS) {
                session.lockedUntil = null;
                await this.redis.setex(sessionKey, OTP_TTL_SECONDS, JSON.stringify(session));
                throw new AuthServiceError(
                    'Invalid verification code. Please check the code sent to your email and try again.',
                    400,
                    {
                        remainingAttempts: OTP_MAX_FAILED_ATTEMPTS - failedAttempts,
                        locked: false,
                    }
                );
            }
            // An incorrect code locks OTP entry for ~5 minutes and tells the user
            // to wait. Unlike the previous behaviour (which deleted the session
            // after five attempts), the session is preserved and its expiry is
            // pushed out so the user can still use the SAME emailed code after the
            // lock — no restart of the login flow is required.
            session.lockedUntil = Date.now() + OTP_LOCKOUT_SECONDS * 1000;
            session.expiresAt = Math.max(
                session.expiresAt,
                session.lockedUntil + OTP_TTL_SECONDS * 1000
            );
            await this.redis.setex(sessionKey, OTP_LOCKED_SESSION_TTL_SECONDS, JSON.stringify(session));
            throw new AuthServiceError(
                'Invalid verification code. Too many incorrect attempts lock verification for 5 minutes. Wait and then try again with the code sent to your email.',
                400,
                { lockedUntil: session.lockedUntil, retryAfterSeconds: OTP_LOCKOUT_SECONDS, remainingAttempts: 0 }
            );
        }

        await this.redis.del(sessionKey);

        if (session.purpose === 'login_2fa') {
            const user = await this.userRepository.findById(session.userId, this.USER_PUBLIC_SELECT);
            if (!user) throw new AuthServiceError('User not found', 404);
            await this._assertOtpPortalIdentity(user, session);

            // ── Remember Me: create trusted-device record ─────────────────────
            // Generate a device token if the user opted in; return it alongside
            // the session token so the client can persist it for future logins.
            // This applies to every portal, including Store Hub — the trust is
            // recorded against the exact user + portal so it stays isolated.
            let newDeviceToken = null;
            if (session.rememberMe) {
                try {
                    newDeviceToken = await this._createTrustedDevice(user.id, session.portal);
                } catch (err) {
                    // Remember Me is an enhancement, never a gate on a valid OTP.
                    // If the trusted_devices store rejects the portal (for example
                    // the schema has not been widened to accept it), log the failure
                    // and continue WITHOUT a device token — the user's correct code
                    // still authenticates them and they simply see OTP again next
                    // sign-in. This prevents a DataError/check violation from being
                    // surfaced as a generic 500 "Verification failed" for a
                    // perfectly valid verification code.
                    console.error('[AuthService.verifyOtp] Trusted-device persistence failed (OTP still accepted):', err?.message);
                }
            }

            if (session.portal === 'store_hub') {
                return this._storeHubLoginResult(user, newDeviceToken ? { deviceToken: newDeviceToken } : {});
            }

            if (session.portal === 'seller') {
                const sellerResult = this._sellerSession(user, await this._getOptionalSellerState(user.id));
                return {
                    ...sellerResult,
                    ...(newDeviceToken ? { deviceToken: newDeviceToken } : {}),
                };
            }
            return {
                token: this.signToken(user),
                user,
                onboarding: null,
                ...(newDeviceToken ? { deviceToken: newDeviceToken } : {}),
            };
        }

        if (session.purpose === 'google_login_2fa') {
            const user = await this.userRepository.findById(session.userId, this.USER_PUBLIC_SELECT);
            if (!user) throw new AuthServiceError('User not found', 404);
            await this._assertOtpPortalIdentity(user, session);

            if (session.portal === 'seller') {
                const sellerState = await this._getOptionalSellerState(user.id);
                return this._sellerSession(user, sellerState);
            }

            if (session.portal === 'store_hub') return this._storeHubLoginResult(user);
            const extraClaims = session.sellerContext || {};
            const token = this.signToken(user, extraClaims);
            return { token, user };
        }

        if (session.purpose === 'registration' || session.purpose === 'google_registration') {
            const reg = session.registrationData;
            const hash = await this.bcrypt.hash(reg.password, this.SALT_ROUNDS);
            const normalizedFirstName = this.sanitizeText(reg.firstName, 80);
            const normalizedMiddleName = this.sanitizeText(reg.middleName, 80);
            const normalizedLastName = this.sanitizeText(reg.lastName, 80);
            const accountName = reg.accountRole === 'seller'
                ? [normalizedFirstName, normalizedMiddleName, normalizedLastName].filter(Boolean).join(' ')
                : String(reg.name).trim();

            const user = await this.userRepository.withTransaction(async (client) => {
                if (await this.userRepository.emailExistsInTransaction(session.email, client)) {
                    throw new AuthServiceError('An account with this email already exists', 409);
                }

                let invitation = null;
                if (reg.isInvitationRegistration) {
                    const tokenHash = this.crypto.createHash('sha256').update(reg.invitationToken).digest('hex');
                    invitation = await this.businessRepository.findPendingInvitationByTokenHash(tokenHash, client);
                    if (!invitation || this.normalizeEmail(invitation.email) !== session.email) {
                        throw new AuthServiceError('Invalid or expired seller invitation.', 400);
                    }
                }

                const createdUser = await this.userRepository.createUser({
                    id: this.uuid(),
                    name: accountName,
                    firstName: normalizedFirstName,
                    middleName: normalizedMiddleName,
                    lastName: normalizedLastName,
                    email: session.email,
                    passwordHash: hash,
                    phone: this.sanitizeText(reg.phone, 40),
                    role: reg.accountRole,
                    sellerType: reg.normalizedSellerType,
                    sellerOnboardingStep: reg.isInvitationRegistration ? 1 : (reg.accountRole === 'seller' ? 2 : 1),
                    sellerOnboardingCompleted: false,
                    sellerCanSell: false,
                    businessType: null,
                    storeName: null,
                    businessAddress: null,
                    businessCity: null,
                    businessCountry: null,
                    governmentIdNumber: null,
                    businessRegistrationNumber: null,
                    taxIdentificationNumber: null,
                    payoutMethod: null,
                    payoutAccount: null,
                    preferredCurrency: reg.accountRole === 'seller' ? 'PHP' : this.sanitizeText(reg.preferredCurrency, 12)?.toUpperCase() ?? null,
                    emailVerificationStatus: 'VERIFIED',
                    phoneVerificationStatus: 'UNVERIFIED',
                    verificationStatus: 'UNVERIFIED',
                }, this.USER_PUBLIC_SELECT, client);

                if (session.googleId) {
                    await this.userRepository.linkGoogleId(createdUser.id, session.googleId, client);
                    createdUser.google_id = session.googleId;
                    if (session.googlePicture) {
                        const avatarUrl = await this._handleProfilePictureUpdate(client, createdUser.id, null, session.googlePicture, true);
                        createdUser.avatar_url = avatarUrl;
                    }
                }

                if (reg.accountRole === 'seller') {
                    if (reg.isInvitationRegistration) {
                        const accepted = await this.businessRepository.acceptInvitation({
                            invitationId: invitation.invitation_id,
                            userId: createdUser.id,
                            email: session.email,
                        }, client);
                        if (!accepted) throw new AuthServiceError('Seller invitation is no longer available.', 409);
                    }
                }

                return createdUser;
            });

            if (session.googleTicket) {
                await this.redis.del(`google_reg_ticket:${session.googleTicket}`);
            }

            if (reg.accountRole !== 'seller') {
                return { token: this.signToken(user), user, onboarding: null, ...(reg.accountRole === 'store_hub' ? { storeHubSetupRequired: true } : {}) };
            }

            const sellerState = reg.isInvitationRegistration ? await this._getSellerState(user.id) : null;
            return {
                ...this._sellerSession(user, sellerState),
                accountCreated: true,
                emailVerificationRequired: false,
                onboarding: reg.isInvitationRegistration ? this._sellerOnboarding(user, sellerState) : {
                    canSell: false,
                    step: 2,
                    completed: false,
                    status: 'ACCOUNT_CREATED',
                },
            };
        }

        throw new AuthServiceError('Unknown verification session purpose.', 400);
    }

    async resendOtp({ otpSessionId }, { clientIp } = {}) {
        const normalizedSessionId = String(otpSessionId ?? '').trim();
        if (!normalizedSessionId) {
            throw new AuthServiceError('Verification session ID is required.', 400);
        }

        const sessionKey = `auth:otp:session:${normalizedSessionId}`;
        const rawSession = await this.redis.get(sessionKey);
        if (!rawSession) {
            throw new AuthServiceError('Invalid or expired verification session. Please start over.', 400);
        }

        let session;
        try {
            session = JSON.parse(rawSession);
        } catch {
            await this.redis.del(sessionKey);
            throw new AuthServiceError('Invalid verification session. Please start over.', 400);
        }

        if (await this.redis.exists(`auth:otp_cooldown:${session.email}`)) {
            throw new AuthServiceError('You have requested too many verification codes. Please wait a few minutes before requesting another code.', 429);
        }

        if (session.resendCount >= 5) {
            await this.redis.setex(`auth:otp_cooldown:${session.email}`, 300, '1');
            await this.redis.del(sessionKey);
            throw new AuthServiceError('You have requested too many verification codes. Please wait a few minutes before requesting another code.', 429);
        }

        session.resendCount = (session.resendCount || 0) + 1;
        const newCode = this._generateOtpCode();
        session.otpHash = this._hashOtp(newCode);
        session.expiresAt = Date.now() + OTP_TTL_SECONDS * 1000;
        session.failedAttempts = 0;

        await this.redis.setex(sessionKey, 900, JSON.stringify(session));
        await this._sendOtpEmail({ email: session.email, code: newCode, purpose: session.purpose });

        const response = {
            success: true,
            expiresIn: OTP_TTL_SECONDS,
            resendCount: session.resendCount,
            maxResends: 5,
            message: 'A new verification code has been sent to your email.',
        };

        if ((process.env.NODE_ENV ?? 'development') === 'test' || this.ALPHA_EMAIL_MODE === 'console') {
            response.devOtp = newCode;
        }

        return response;
    }

    async getGoogleRegistrationContext(ticket) {
        if (!ticket || typeof ticket !== 'string') {
            throw new AuthServiceError('A registration ticket is required.', 400);
        }
        const ticketData = await this.redis.get(`google_reg_ticket:${ticket}`);
        if (!ticketData) {
            throw new AuthServiceError('This Google registration session is invalid or has expired. Please sign in with Google again.', 400);
        }
        try {
            const parsed = JSON.parse(ticketData);
            return {
                email: parsed.email,
                name: parsed.name,
                picture: parsed.picture,
                portal: parsed.portal,
            };
        } catch {
            throw new AuthServiceError('Corrupted registration session. Please sign in with Google again.', 400);
        }
    }

    // ── Get Me ───────────────────────────────────────────

    async getMe(userId, requestedBusinessId = null, storeHubClaims = null) {
        const user = await this.userRepository.findById(userId, this.USER_PUBLIC_SELECT);
        if (!user) {
            throw new AuthServiceError('User not found', 404);
        }
        if (storeHubClaims?.storeHub === true) {
            const storeHubContext = await this.getStoreHubContext(userId, storeHubClaims);
            return { user, storeHubContext, onboarding: null };
        }
        if (this.businessRepository?.hasStoreHubRelationshipForUser) {
            try {
                if (await this.businessRepository.hasStoreHubRelationshipForUser(userId)) {
                    throw new AuthServiceError('This account must sign in through Store Hub.', 403);
                }
            } catch (err) {
                if (err instanceof AuthServiceError) throw err;
                if (!['42P01', '42703'].includes(err?.code)) throw err;
            }
        }
        if (String(user.role).toLowerCase() === 'seller') {
            const state = requestedBusinessId
                ? await this._getSellerState(userId, requestedBusinessId)
                : await this._getOptionalSellerState(userId);
            return { user, sellerContext: state?.publicContext ?? null, onboarding: this._sellerOnboarding(user, state) };
        }
        if (String(user.role).toLowerCase() === 'admin') {
            let adminContext = {
                assignmentId: null,
                assignmentStatus: 'UNASSIGNED',
                team: null,
                functionalRole: null,
                modules: [],
                effectivePermissions: [],
            };
            const assignment = await getActiveAdminAssignment(userId);
            if (assignment) {
                adminContext = {
                    assignmentId: assignment.id,
                    assignmentStatus: assignment.status,
                    team: assignment.team,
                    functionalRole: assignment.functionalRole,
                    modules: assignment.modules || [],
                    effectivePermissions: assignment.effectivePermissions || [],
                };
            }
            // Add employee_id alias for Gate 6 conformance (T35)
            const userWithEmployeeId = {
                ...user,
                employee_id: user.admin_employee_id ?? null,
            };
            return { user: userWithEmployeeId, adminContext, onboarding: null };
        }
        return { user, onboarding: null };
    }

    async getStoreHubContext(userId, expectedClaims = null) {
        const user = await this.userRepository.findById(userId, this.USER_PUBLIC_SELECT);
        if (!user || user.deleted_at) {
            throw new AuthServiceError('User not found', 404);
        }
        if (String(user.role ?? '').toLowerCase() !== 'store_hub') {
            throw new AuthServiceError('This account is not registered for Store Hub access.', 403);
        }

        let relationships;
        try {
            relationships = await this.businessRepository.findActiveStoreHubRelationshipsForUser(userId);
        } catch (err) {
            // A missing Store Hub migration is unavailable authority, never a
            // reason to fall back to legacy Seller roles or memberships.
            if (['42P01', '42703'].includes(err?.code)) {
                throw new AuthServiceError('Store Hub account relationships are not available yet.', 503);
            }
            throw err;
        }

        if (relationships.length === 0) {
            throw new AuthServiceError('No active Store Hub business relationship is assigned to this account.', 403);
        }
        if (relationships.length !== 1) {
            throw new AuthServiceError('This account has conflicting Store Hub relationships and requires account resolution.', 409);
        }

        const relationship = relationships[0];
        const relationshipType = String(relationship.relationship_type ?? '').toUpperCase();
        const interfaceByRelationship = {
            MANAGER: 'manager',
            SELLER: 'seller',
            DELIVERY_WORKER: 'delivery',
        };
        const portal = interfaceByRelationship[relationshipType];
        if (!portal) {
            throw new AuthServiceError('The assigned Store Hub relationship is invalid.', 403);
        }
        if (expectedClaims?.storeHub === true
            && (String(expectedClaims.storeHubRelationshipId ?? '') !== String(relationship.relationship_id)
                || String(expectedClaims.storeHubBusinessId ?? '') !== String(relationship.business_id)
                || String(expectedClaims.storeHubRelationshipType ?? '').toUpperCase() !== relationshipType)) {
            throw new AuthServiceError('Your Store Hub access changed. Sign in again to continue.', 403);
        }

        const businessStatus = String(relationship.business_verification_status ?? 'UNVERIFIED').toUpperCase();
        let accessMode = 'BLOCKED';
        if (businessStatus === 'VERIFIED') {
            accessMode = 'OPERATIONAL';
        } else if (relationshipType === 'MANAGER'
            && ['PENDING', 'UNVERIFIED'].includes(businessStatus)) {
            accessMode = 'SETUP_ONLY';
        } else if (['PENDING', 'UNVERIFIED'].includes(businessStatus)) {
            accessMode = 'BUSINESS_REVIEW_REQUIRED';
        }

        return {
            relationshipId: relationship.relationship_id,
            businessId: relationship.business_id,
            businessName: relationship.business_display_name,
            relationshipType,
            interface: portal,
            businessStatus: relationship.business_status,
            businessVerificationStatus: businessStatus,
            accessMode,
        };
    }

    async inviteSellerEmployee(userId, businessId, data = {}) {
        if (!businessId) throw new AuthServiceError('A business ID is required.', 400);
        const email = this.normalizeEmail(data.email ?? '');
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            throw new AuthServiceError('Please enter a valid company email address.', 400);
        }
        const businessRole = String(data.businessRole ?? 'STAFF').trim().toUpperCase();
        if (!['MANAGER', 'STAFF'].includes(businessRole)) {
            throw new AuthServiceError('Business role must be MANAGER or STAFF.', 400);
        }

        if (!this.businessRepository || !this.sellerMembershipService) {
            throw new AuthServiceError('Seller business membership is not configured.', 503);
        }

        const rawToken = this.crypto.randomBytes(32).toString('hex');
        const tokenHash = this.crypto.createHash('sha256').update(rawToken).digest('hex');
        const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

        const invitation = await this.businessRepository.withTransaction(async (client) => {
            const state = await this._getSellerState(userId, businessId, client);
            const membership = state.context;
            if (!membership || !['OWNER', 'MANAGER'].includes(String(membership.membership_role).toUpperCase())) {
                throw new AuthServiceError('Your business membership does not allow this action.', 403);
            }
            if (email === this.normalizeEmail(membership.seller_account_email ?? '')) {
                throw new AuthServiceError('The business owner already has access.', 409);
            }
            const existingMembership = await this.businessRepository.findMembershipByBusinessAndEmail(
                businessId,
                email,
                client
            );
            if (existingMembership) {
                throw new AuthServiceError('This email already has access to the business.', 409);
            }
            return this.businessRepository.createInvitation({
                id: this.uuid(),
                businessId,
                email,
                tokenHash,
                businessRole,
                invitedBy: userId,
                expiresAt,
            }, client);
        });

        return {
            invitation,
            token: rawToken,
            registrationUrl: `${this.SELLER_CLIENT_ORIGIN}/seller/register?invite=${encodeURIComponent(rawToken)}`,
        };
    }

    async acceptSellerInvitation(userId, token) {
        const rawToken = String(token ?? '').trim();
        if (!rawToken) throw new AuthServiceError('Invitation token is required.', 400);
        if (!this.businessRepository || !this.sellerMembershipService) {
            throw new AuthServiceError('Seller business membership is not configured.', 503);
        }

        const current = await this.userRepository.findById(userId, this.USER_PUBLIC_SELECT);
        if (!current) throw new AuthServiceError('User not found', 404);
        if (String(current.role).toLowerCase() === 'admin') {
            throw new AuthServiceError('Admin accounts cannot accept seller employee invitations.', 403);
        }

        const tokenHash = this.crypto.createHash('sha256').update(rawToken).digest('hex');
        const normalizedEmail = this.normalizeEmail(current.email);
        const user = await this.userRepository.withTransaction(async (client) => {
            const invitation = await this.businessRepository.findPendingInvitationByTokenHash(tokenHash, client);
            if (!invitation || this.normalizeEmail(invitation.email) !== normalizedEmail) {
                throw new AuthServiceError('Invalid or expired seller invitation.', 400);
            }

            let updatedUser = current;
            if (String(current.role).toLowerCase() === 'buyer') {
                updatedUser = await this.userRepository.promoteToSeller(userId, this.USER_PUBLIC_SELECT, client);
                if (!updatedUser) {
                    throw new AuthServiceError('This account has a Store Hub relationship or its account role changed. It cannot be promoted through a legacy Seller invitation.', 409);
                }
            } else if (String(current.role).toLowerCase() !== 'seller' || current.seller_type !== 'business') {
                throw new AuthServiceError('This account cannot be added to a seller business.', 403);
            }

            const accepted = await this.businessRepository.acceptInvitation({
                invitationId: invitation.invitation_id,
                userId,
                email: normalizedEmail,
            }, client);
            if (!accepted) throw new AuthServiceError('Seller invitation is no longer available.', 409);
            return updatedUser;
        });

        return this._sellerSession(user, await this._getSellerState(userId));
    }

    // ── Bootstrap Admin Registration ─────────────────────

    async bootstrapAdmin({ name, email, password, employeeId, department, bootstrapKey }) {
        if (!this.ADMIN_BOOTSTRAP_KEY) {
            throw new AuthServiceError('Admin bootstrap is not configured. Set ADMIN_BOOTSTRAP_KEY in .env first.', 503);
        }
        if (String(bootstrapKey ?? '') !== String(this.ADMIN_BOOTSTRAP_KEY)) {
            throw new AuthServiceError('Invalid bootstrap key', 403);
        }
        if (!name || !email || !password) {
            throw new AuthServiceError('Name, company email, and password are required', 400);
        }
        if (String(password).length < 10) {
            throw new AuthServiceError('Admin password must be at least 10 characters', 400);
        }
        if (!isAllowedAdminCompanyEmail(email, this.ADMIN_COMPANY_EMAIL_DOMAIN, this.normalizeEmail)) {
            throw new AuthServiceError(
                this.ADMIN_COMPANY_EMAIL_DOMAIN
                    ? `Admin registration requires a @${this.ADMIN_COMPANY_EMAIL_DOMAIN} company email.`
                    : 'Admin registration requires an approved company email.',
                400
            );
        }

        const normalizedEmail = this.normalizeEmail(email);
        return await this.userRepository.withTransaction(async (client) => {
            const existingAdminCount = await this.userRepository.countAdmins(client);
            if (existingAdminCount > 0) {
                throw new AuthServiceError('An admin account already exists. Use an Admin Invite Code to register additional admins.', 409);
            }

            const emailExists = await this.userRepository.emailExistsInTransaction(normalizedEmail, client);
            if (emailExists) {
                throw new AuthServiceError('An account with this email already exists', 409);
            }

            const passwordHash = await this.bcrypt.hash(password, this.SALT_ROUNDS);

            const user = await this.userRepository.createBootstrapAdmin({
                id: this.uuid(),
                name: String(name).trim(),
                email: normalizedEmail,
                passwordHash,
                employeeId: this.sanitizeText(employeeId, 80),
                department: null,
            }, this.USER_PUBLIC_SELECT, client);

            return {
                token: this.signToken(user),
                user,
                message: 'Bootstrap admin created successfully.',
            };
        });
    }

    // ── Admin Registration (Enrollment Credential) ────────
    // Gate 3 — Job 2.6.2 §F.3 step 3, Corrected(5).
    //
    // Authenticates an Admin applicant against an admin_enrollments record:
    //   1. Find unconsumed + unrevoked enrollment by employee_id.
    //   2. Verify credential via constant-time SHA-256 comparison (D-11).
    //   3. Inside a serializable transaction:
    //      a. Re-classify status (D-15 in-transaction re-check).
    //      b. Validate registrant fields.
    //      c. Check email uniqueness (if email provided).
    //      d. Create user row (admin role; admin_employee_id from enrollment).
    //      e. Insert admin_assignments with enrollment provenance (enrollment_id FK).
    //      f. Mark enrollment consumed (consumed_at, consumed_by = new userId).
    //   4. Issue JWT and return token + user.
    //
    // email is nullable — future email-free Admin registrations (Gate 1e §F.2).
    // All fields validated/sanitised before any DB write.

    async registerAdminEnrollment({
        employeeId,
        credential,
        name,
        email,
        password,
        confirmPassword,
        birthdate,
        age,
        sex,
        fullAddress,
        inviteCode,
    }) {
        const crypto = this.crypto;

        // D.2 step 1 — legacy payload shape is rejected on the enrollment
        // contract (the dual-path discriminator lives in the endpoint choice).
        if (inviteCode) {
            throw new AuthServiceError(
                'This endpoint accepts enrollment-credential registration only',
                400, null, 'LEGACY_REGISTRATION_CONTRACT'
            );
        }

        // ── Input validation (D.2 steps 2–5 — all pre-transaction) ──────────
        if (!employeeId || typeof employeeId !== 'string' || !/^[0-9]{6}$/.test(employeeId.trim())) {
            throw new AuthServiceError('employeeId must be exactly 6 ASCII digits', 400, null, 'EMPLOYEE_ID_INVALID');
        }
        if (!credential || typeof credential !== 'string' || !/^[0-9]{10}$/.test(String(credential).trim())) {
            throw new AuthServiceError('credential must be a 10-digit numeric code', 400);
        }
        if (!name || !String(name).trim()) {
            throw new AuthServiceError('Name is required', 400);
        }
        if (!password || String(password).length < 10) {
            throw new AuthServiceError('Password must be at least 10 characters', 400);
        }
        // D.2 step 2 — server-side confirmPassword equality (Gate 5 conformance).
        if (typeof confirmPassword !== 'string' || confirmPassword !== password) {
            throw new AuthServiceError('Passwords do not match', 400);
        }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(String(birthdate || ''))) {
            throw new AuthServiceError('Birthdate must be in YYYY-MM-DD format', 400);
        }
        const bd = new Date(String(birthdate));
        if (isNaN(bd.getTime())) throw new AuthServiceError('Invalid birthdate value', 400);
        const today = new Date();
        let computedAge = today.getFullYear() - bd.getFullYear();
        if (
            today.getMonth() < bd.getMonth() ||
            (today.getMonth() === bd.getMonth() && today.getDate() < bd.getDate())
        ) computedAge--;
        const ageInt = parseInt(String(age), 10);
        if (isNaN(ageInt) || ageInt < 18 || ageInt !== computedAge) {
            throw new AuthServiceError('Age must match birthdate and be at least 18 years old', 400);
        }
        const normalizedSex = String(sex || '').trim().toLowerCase();
        if (!['male', 'female', 'other'].includes(normalizedSex)) {
            throw new AuthServiceError('Sex must be Male, Female, or Other', 400);
        }
        if (!String(fullAddress || '').trim() || String(fullAddress).trim().length < 8) {
            throw new AuthServiceError('Full address is required (minimum 8 characters)', 400);
        }
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim())) {
            throw new AuthServiceError('A valid email address is required', 400);
        }

        const eid = employeeId.trim();
        const credentialTrim = String(credential).trim();

        // ── One transaction: D-15 classification (lock, NO status filter) →
        //    identity insert → assignment insert → consumption (Phase 4 Tx). ──
        const txResult = await this.userRepository.withTransaction(async (client) => {
            // D-15 / C-02: lock ALL enrollment rows for this employeeId so
            // REVOKED/CONSUMED/EXPIRED remain reachable and differentiated
            // instead of collapsing into a generic miss (T21/T22, §G.x).
            const rowsRes = await client.query(
                `SELECT id, credential_hash, expires_at, consumed_at, revoked_at,
                        target_team, target_functional_role, target_modules, target_permissions,
                        CASE
                            WHEN revoked_at  IS NOT NULL THEN 'REVOKED'
                            WHEN consumed_at IS NOT NULL THEN 'CONSUMED'
                            WHEN expires_at  >  NOW()    THEN 'REDEEMABLE'
                            ELSE 'EXPIRED'
                        END AS status
                   FROM admin_enrollments
                  WHERE employee_id = $1
                  ORDER BY created_at DESC
                  FOR UPDATE`,
                [eid]
            );
            const rows = rowsRes.rows;

            if (rows.length === 0) {
                throw new AuthServiceError(
                    'No enrollment exists for this Employee ID. Ask your Team Leader to provision one.',
                    400, null, 'ENROLLMENT_NOT_FOUND'
                );
            }

            // candidate := unconsumed AND unrevoked (≤1 — partial unique index backstop)
            const candidate = rows.find((r) => !r.consumed_at && !r.revoked_at) ?? null;
            let enrollment;

            if (candidate) {
                if (candidate.status === 'EXPIRED') {
                    // Expiry is decided BEFORE any credential comparison (T60c/T60f).
                    throw new AuthServiceError(
                        'This enrollment credential has expired. Request a new one from your Team Leader.',
                        400, null, 'ENROLLMENT_EXPIRED'
                    );
                }
                // D-11: single constant-time full compare; constant code AND
                // constant message for every wrong guess (C-02, T21).
                const providedHash = crypto.createHash('sha256').update(credentialTrim).digest('hex');
                const expectedBuf = Buffer.from(candidate.credential_hash, 'hex');
                const providedBuf = Buffer.from(providedHash, 'hex');
                const credentialOk = expectedBuf.length === providedBuf.length
                    && crypto.timingSafeEqual(expectedBuf, providedBuf);
                if (!credentialOk) {
                    throw new AuthServiceError(
                        'The enrollment credential is invalid.',
                        400, null, 'INVALID_ENROLLMENT_CREDENTIAL'
                    );
                }
                enrollment = candidate;
            } else {
                // No candidate — the most recent row decides (D-15/C-02).
                const latest = rows[0];
                if (latest.status === 'REVOKED') {
                    throw new AuthServiceError(
                        'This enrollment credential has been revoked.',
                        400, null, 'ENROLLMENT_REVOKED'
                    );
                }
                throw new AuthServiceError(
                    'This enrollment credential has already been used.',
                    400, null, 'ENROLLMENT_CONSUMED'
                );
            }

            // C-15: ordinary registration is new-identity-only — an Employee ID
            // already bound to a users row can never be rebound here (T23/T59a).
            const bound = await client.query(
                'SELECT id FROM users WHERE admin_employee_id = $1',
                [eid]
            );
            if (bound.rows.length > 0) {
                throw new AuthServiceError(
                    'This Employee ID is already bound to an existing account.',
                    409, null, 'EMPLOYEE_ID_IN_USE'
                );
            }

            // ── Email uniqueness (optional email — Gate 1e §F.2) ──────────────
            let normalizedEmail = null;
            if (email) {
                normalizedEmail = this.normalizeEmail(String(email).trim());
                if (normalizedEmail) {
                    const emailExists = await this.userRepository.emailExistsInTransaction(normalizedEmail, client);
                    if (emailExists) {
                        throw new AuthServiceError('An account with this email already exists', 409, null, 'EMAIL_IN_USE');
                    }
                }
            }

            // (Registrant field validation ran pre-transaction — D.2 steps 2–5.)

            // (Email uniqueness already checked above — Gate 1e §F.2.)

            // ── Create admin user (23505 → §G.x codes, never 500 — T23) ───────
            const passwordHash = await this.bcrypt.hash(password, this.SALT_ROUNDS);
            const userId = this.uuid();

            let user;
            try {
                user = await this.userRepository.createAdminUser({
                    id: userId,
                    name: this.sanitizeText(String(name).trim(), 120),
                    email: normalizedEmail,        // may be null (nullable column, Gate 1e)
                    passwordHash,
                    adminRole: 'ADMIN',
                    employeeId: eid,                    // six-digit authoritative from enrollment
                    department: null,
                    birthdate: bd.toISOString().slice(0, 10),
                    age: ageInt,
                    sex: this.sanitizeText(normalizedSex, 12),
                    livesIn: this.sanitizeText(String(fullAddress).trim(), 512),
                }, this.USER_PUBLIC_SELECT, client);
            } catch (err) {
                if (err?.code === '23505') {
                    const frag = `${err.constraint ?? ''} ${err.message ?? ''}`;
                    if (frag.includes('admin_employee_id')) {
                        throw new AuthServiceError('This Employee ID is already bound to an existing account.', 409, null, 'EMPLOYEE_ID_IN_USE');
                    }
                    if (frag.includes('email')) {
                        throw new AuthServiceError('An account with this email already exists', 409, null, 'EMAIL_IN_USE');
                    }
                }
                throw err;
            }

            // ── Compute canonical bounded modules + permissions ────────────────
            // Path corrected at Gate 5: '../middleware/...' resolved to the
            // non-existent backend/src/middleware/ and made every successful
            // registration throw MODULE_NOT_FOUND (500) at this step.
            const { computeEffectiveModules, computeEffectivePermissions } =
                require('../../middleware/adminPolicy.cjs');

            const boundModules = computeEffectiveModules(
                enrollment.target_modules ?? [],
                enrollment.target_team,
                enrollment.target_functional_role
            );
            const boundPermissions = computeEffectivePermissions(
                enrollment.target_permissions ?? [],
                enrollment.target_team,
                enrollment.target_functional_role
            );

            // ── Create admin_assignments row with enrollment_id FK ────────────
            // INV-A/INV-M partial unique indexes are the final race guard —
            // violations map to a clean 409 with full tx rollback (T26).
            let assignmentRow;
            try {
                const assignmentRes = await client.query(
                    `INSERT INTO admin_assignments (
                        user_id,
                        team,
                        functional_role,
                        modules,
                        permissions,
                        status,
                        enrollment_id,
                        assigned_at
                    ) VALUES ($1,$2,$3,$4,$5,'ACTIVE',$6,NOW())
                    RETURNING id`,
                    [
                        userId,
                        enrollment.target_team,
                        enrollment.target_functional_role,
                        boundModules,
                        JSON.stringify(boundPermissions),
                        enrollment.id,
                    ]
                );
                assignmentRow = assignmentRes.rows[0];
            } catch (err) {
                if (err?.code === '23505') {
                    const frag = `${err.constraint ?? ''} ${err.message ?? ''}`;
                    if (frag.includes('team_leader')) {
                        throw new AuthServiceError(
                            'This team already has an active Team Leader (INV-M).',
                            409, null, 'ASSIGNMENT_CONFLICT'
                        );
                    }
                    if (frag.includes('per_admin')) {
                        throw new AuthServiceError(
                            'This administrator already has an active assignment (INV-A).',
                            409, null, 'ASSIGNMENT_CONFLICT'
                        );
                    }
                }
                throw err;
            }

            // ── Mark enrollment consumed ──────────────────────────────────────
            await client.query(
                `UPDATE admin_enrollments
                    SET consumed_at = NOW(),
                        consumed_by = $1
                  WHERE id = $2
                    AND consumed_at IS NULL
                    AND revoked_at  IS NULL`,
                [userId, enrollment.id]
            );

            return {
                user,
                assignmentId: assignmentRow?.id ?? null,
                team: enrollment.target_team,
                functionalRole: enrollment.target_functional_role,
                boundModules,
                boundPermissions,
            };
        });

        // ── Token is signed ONLY after COMMIT (T20/T27, Phase 4 checkpoint —
        //    a failed COMMIT can never yield a token for an uncommitted user). ──
        const token = this.signToken(txResult.user);
        const adminContext = {
            assignmentId: txResult.assignmentId,
            assignmentStatus: 'ACTIVE',
            team: txResult.team,
            functionalRole: txResult.functionalRole,
            modules: txResult.boundModules,
            effectivePermissions: txResult.boundPermissions,
        };
        // Add employee_id alias for Gate 6 conformance (T35)
        const userWithEmployeeId = {
            ...txResult.user,
            employee_id: txResult.user.admin_employee_id ?? null,
        };
        return {
            token,
            user: userWithEmployeeId,
            adminContext,
            message: 'Admin account created from enrollment credential.',
        };
    }

    // ── Admin Registration (Invite Code) ─────────────────

    async registerAdmin({ name, email, password, inviteCode, employeeId, department, birthdate, age, sex, fullAddress }) {
        throw new AuthServiceError('Legacy invite registration is decommissioned under Job 2.6.2 Gate 9. Use enrollment credential registration.', 400, null, 'LEGACY_REGISTRATION_CONTRACT');
        if (!name || !email || !password || !inviteCode || !birthdate || !age || !sex || !fullAddress) {
            throw new AuthServiceError('Name, company email, password, birthdate, age, sex, full address, and invite code are required', 400);
        }
        if (String(password).length < 10) {
            throw new AuthServiceError('Admin password must be at least 10 characters', 400);
        }
        if (!isAllowedAdminCompanyEmail(email, this.ADMIN_COMPANY_EMAIL_DOMAIN, this.normalizeEmail)) {
            throw new AuthServiceError(
                this.ADMIN_COMPANY_EMAIL_DOMAIN
                    ? `Admin registration requires a @${this.ADMIN_COMPANY_EMAIL_DOMAIN} company email.`
                    : 'Admin registration requires an approved company email.',
                400
            );
        }

        const normalizedEmail = this.normalizeEmail(email);
        const inviteHash = hashInviteCode(inviteCode);

        return await this.userRepository.withTransaction(async (client) => {
            const emailExists = await this.userRepository.emailExistsInTransaction(normalizedEmail, client);
            if (emailExists) {
                throw new AuthServiceError('An account with this email already exists', 409);
            }

            // Look for matching admin_invite or admin_codes
            let invite = await this.userRepository.findInviteCode(normalizedEmail, inviteHash, client);
            let codeSource = 'admin_invites';
            if (!invite) {
                invite = await this.userRepository.findAccessCode(inviteHash, client);
                if (invite) codeSource = 'admin_codes';
            }
            if (!invite) {
                throw new AuthServiceError('Invalid or expired access code', 400);
            }

            // Validate assigned employee ID
            const inviteAssignedId = invite.assigned_employee_id ? String(invite.assigned_employee_id).trim() : null;
            if (inviteAssignedId) {
                if (!employeeId || String(employeeId).trim() !== inviteAssignedId) {
                    throw new AuthServiceError('Employee ID does not match the one assigned to this access code. Use the employee ID provided by IT.', 400);
                }
            }
            if (employeeId && !/^[0-9]{6}$/.test(String(employeeId))) {
                throw new AuthServiceError('Employee ID must be a 6-digit numeric code.', 400);
            }

            // Validate additional applicant qualifications
            if (!/^\d{4}-\d{2}-\d{2}$/.test(String(birthdate || ''))) {
                throw new AuthServiceError('Birthdate must be in YYYY-MM-DD format.', 400);
            }
            const bd = new Date(String(birthdate));
            if (isNaN(bd.getTime())) {
                throw new AuthServiceError('Invalid birthdate value.', 400);
            }
            const today = new Date();
            let computedAge = today.getFullYear() - bd.getFullYear();
            if (today.getMonth() < bd.getMonth() || (today.getMonth() === bd.getMonth() && today.getDate() < bd.getDate())) computedAge--;
            const ageInt = parseInt(String(age), 10);
            if (isNaN(ageInt) || ageInt < 18 || ageInt !== computedAge) {
                throw new AuthServiceError('Age must match birthdate and be at least 18 years old.', 400);
            }
            const normalizedSex = String(sex || '').trim().toLowerCase();
            if (!['male', 'female', 'other'].includes(normalizedSex)) {
                throw new AuthServiceError('Sex must be Male, Female, or Other.', 400);
            }
            if (!String(fullAddress || '').trim() || String(fullAddress).trim().length < 8) {
                throw new AuthServiceError('Full address is required.', 400);
            }

            const passwordHash = await this.bcrypt.hash(password, this.SALT_ROUNDS);
            const userId = this.uuid();

            const user = await this.userRepository.createAdminUser({
                id: userId,
                name: String(name).trim(),
                email: normalizedEmail,
                passwordHash,
                adminRole: 'ADMIN',
                employeeId: this.sanitizeText(employeeId, 80),
                department: null,
                birthdate: bd.toISOString().slice(0, 10),
                age: ageInt,
                sex: this.sanitizeText(normalizedSex, 12),
                livesIn: this.sanitizeText(fullAddress, 512),
            }, this.USER_PUBLIC_SELECT, client);

            await this.userRepository.markInviteUsed(invite.id, userId, codeSource, client);

            return {
                token: this.signToken(user),
                user,
                message: 'Admin account created from invite.',
            };
        });
    }

    // ── Forgot Password ──────────────────────────────────

    async requestEmailVerification(userId) {
        const user = await this.userRepository.findById(userId, this.USER_PUBLIC_SELECT);
        if (!user) throw new AuthServiceError('User not found', 404);
        const emailVerified = Boolean(user.email_verified_at)
            || String(user.email_verification_status ?? '').toUpperCase() === 'VERIFIED';
        if (emailVerified) {
            return { verified: true, message: 'Your email address is already verified.' };
        }
        if (!this.redis?.setex || !this.redis?.get || !this.redis?.del) {
            throw new AuthServiceError('Email verification service is unavailable. Please try again later.', 503);
        }

        const userKey = `auth:email-verification:user:${user.id}`;
        const previousTokenHash = await this.redis.get(userKey);
        if (previousTokenHash) await this.redis.del(`auth:email-verification:token:${previousTokenHash}`);

        const token = this.crypto.randomBytes(32).toString('hex');
        const tokenHash = this.hashResetToken(token);
        const tokenKey = `auth:email-verification:token:${tokenHash}`;
        await Promise.all([
            this.redis.setex(tokenKey, this.EMAIL_VERIFICATION_TTL_SECONDS, JSON.stringify({ userId: user.id, email: user.email })),
            this.redis.setex(userKey, this.EMAIL_VERIFICATION_TTL_SECONDS, tokenHash),
        ]);

        const portal = String(user.role ?? '').toLowerCase() === 'seller' ? 'seller' : 'buyer';
        const verificationUrl = `${this.getPortalClientOrigin(portal)}/verify-email?token=${encodeURIComponent(token)}`;
        let sentByEmail = false;
        let deliveryMode = null;
        const isDevelopment = (process.env.NODE_ENV ?? 'development') !== 'production';
        try {
            const result = await this._sendEmailVerificationEmail({
                email: user.email,
                verificationUrl,
                expiresSeconds: this.EMAIL_VERIFICATION_TTL_SECONDS,
            });
            deliveryMode = result.provider === 'console' ? 'console' : 'email';
            sentByEmail = result.provider !== 'console';
            if (sentByEmail) console.log(`[Auth] Email verification sent via ${result.provider}${result.messageId ? ' with provider message id' : ''}`);
        } catch (emailError) {
            console.error('[EmailVerificationDelivery]', this.formatError(emailError));
            throw new AuthServiceError(
                'Email verification delivery failed. Please try again or contact support.',
                503
            );
        }

        const response = {
            verified: false,
            sent: sentByEmail,
            message: sentByEmail
                ? 'Verification instructions have been sent to your email address.'
                : 'Email verification is pending. Configure the approved email delivery provider and request a new link.',
        };
        if (deliveryMode === 'console' && isDevelopment) {
            response.verificationUrl = verificationUrl;
        }
        return response;
    }

    async verifyEmail(token) {
        const normalizedToken = String(token ?? '').trim();
        if (!normalizedToken || normalizedToken.length > 256) throw new AuthServiceError('A valid email verification token is required.', 400);
        const tokenHash = this.hashResetToken(normalizedToken);
        const tokenKey = `auth:email-verification:token:${tokenHash}`;
        const payloadText = typeof this.redis?.getdel === 'function'
            ? await this.redis.getdel(tokenKey)
            : await this.redis.get(tokenKey);
        if (!payloadText) throw new AuthServiceError('This email verification link is invalid or expired.', 400);

        let payload;
        try {
            payload = JSON.parse(payloadText);
        } catch {
            throw new AuthServiceError('This email verification link is invalid or expired.', 400);
        }
        if (!payload?.userId) throw new AuthServiceError('This email verification link is invalid or expired.', 400);

        const user = await this.userRepository.markEmailVerified(payload.userId, this.USER_PUBLIC_SELECT);
        if (!user) throw new AuthServiceError('User not found', 404);
        await Promise.all([
            this.redis.del(`auth:email-verification:user:${payload.userId}`),
            this.redis.del(tokenKey),
        ]);
        return { verified: true, message: 'Your email address has been verified.', user };
    }

    /**
     * True when the account holds at least one active Store Hub relationship
     * (Manager, Seller, or Delivery Worker). Used by the business forgot-password
     * flow to scope resets to business-side accounts. A missing Store Hub schema
     * is treated as "no relationship" so the public endpoint never 503s or leaks
     * schema state; the login/context paths remain the authority for access.
     */
    async _hasActiveStoreHubRelationship(userId) {
        if (!this.businessRepository?.findActiveStoreHubRelationshipsForUser) return false;
        try {
            const relationships = await this.businessRepository.findActiveStoreHubRelationshipsForUser(userId);
            return Array.isArray(relationships) && relationships.length > 0;
        } catch (err) {
            if (['42P01', '42703'].includes(err?.code)) return false;
            throw err;
        }
    }

    async forgotPassword({ email, portal = 'buyer' }) {
        if (!email?.trim()) {
            throw new AuthServiceError('Email is required', 400);
        }

        const normalizedPortal = String(portal ?? 'buyer').trim().toLowerCase();
        if (!['buyer', 'seller', 'store_hub'].includes(normalizedPortal)) {
            throw new AuthServiceError('Invalid portal specified.', 400);
        }

        const normalizedEmail = this.normalizeEmail(email);
        const user = await this.userRepository.findByEmailWithPassword(normalizedEmail, 'id, email');

        const response = {
            message: 'If an account exists, password reset instructions have been sent.',
        };
        const isDevelopment = (process.env.NODE_ENV ?? 'development') !== 'production';

        // The Store Hub (business) reset flow is scoped to accounts that hold an
        // active Store Hub relationship. A buyer-only account — or any account
        // without a Manager/Seller/Delivery Worker relationship — can never be
        // reset through the business flow. It falls through to the same generic
        // response, so no account existence is exposed.
        const scopeAllowsReset = normalizedPortal !== 'store_hub'
            || (user ? await this._hasActiveStoreHubRelationship(user.id) : false);

        if (user && scopeAllowsReset) {
            const existingTokenHash = await this.redis.get(this.resetUserKey(user.id));
            if (existingTokenHash) {
                await Promise.all([
                    this.redis.del(this.resetTokenKey(existingTokenHash)),
                    this.redis.del(this.resetUserKey(user.id)),
                ]);
            }

            const resetToken = this.crypto.randomBytes(32).toString('hex');
            const tokenHash = this.hashResetToken(resetToken);
            const tokenPayload = JSON.stringify({
                userId: user.id,
                email: user.email,
                issuedAt: Date.now(),
            });

            await Promise.all([
                this.redis.setex(this.resetTokenKey(tokenHash), this.PASSWORD_RESET_TTL_SECONDS, tokenPayload),
                this.redis.setex(this.resetUserKey(user.id), this.PASSWORD_RESET_TTL_SECONDS, tokenHash),
            ]);

            const resetPath = normalizedPortal === 'seller'
                ? '/seller/reset-password'
                : normalizedPortal === 'store_hub'
                    ? '/store-hub/reset-password'
                    : '/reset-password';
            const resetUrl = `${this.getPortalClientOrigin(normalizedPortal)}${resetPath}?token=${encodeURIComponent(resetToken)}`;
            let sentByEmail = false;
            let deliveryMode = null;

            try {
                const result = await this._sendPasswordResetEmail({
                    email: user.email,
                    resetUrl,
                    expiresSeconds: this.PASSWORD_RESET_TTL_SECONDS,
                });
                deliveryMode = result.provider === 'console' ? 'console' : 'email';
                sentByEmail = result.provider !== 'console';
                if (sentByEmail) {
                    console.log(`[Auth] Password reset email sent via ${result.provider}${result.messageId ? ' with provider message id' : ''}`);
                }
            } catch (emailErr) {
                deliveryMode = 'email-failed';
                const details = this.formatError(emailErr);
                console.error('[ForgotPasswordEmail]', details);
            }

            if (deliveryMode === 'console') {
                console.log('[Auth] Password reset prepared without external delivery (console mode).');
                if (isDevelopment) {
                    response.resetToken = resetToken;
                    response.resetUrl = resetUrl;
                    response.expiresInSeconds = this.PASSWORD_RESET_TTL_SECONDS;
                }
            } else if (deliveryMode === 'email-failed') {
                if (isDevelopment) {
                    console.warn(
                        '[Auth][DEV] External password reset email delivery failed → logging reset URL to server terminal ONLY (NOT sent in HTTP response, NOT shown on page). ' +
                        'Use this link during local testing. Fix the provider config (see [ForgotPasswordEmail] error above) so real emails send in deployed envs.\n' +
                        `[Auth][DEV] Reset URL for user id=${user.id} email=${user.email} portal=${normalizedPortal}: ${resetUrl}`
                    );
                } else {
                    console.warn(
                        '[Auth] External password reset email delivery failed. Reset URL is NOT included in the HTTP response to avoid leaking it via the page. ' +
                        'Check the [ForgotPasswordEmail] error log above for provider-specific details (SendGrid API key, sender verification, quotas, network, or Resend credentials).'
                    );
                }
            }
        }

        return response;
    }

    // ── Reset Password ───────────────────────────────────

    async resetPassword({ token, newPassword }) {
        if (!token || !newPassword) {
            throw new AuthServiceError('Token and new password are required', 400);
        }
        this.validatePassword(newPassword);

        const tokenHash = this.hashResetToken(token);
        const key = this.resetTokenKey(tokenHash);
        const alreadyUsed = await this.redis.exists(this.resetUsedKey(tokenHash));
        if (alreadyUsed) {
            throw new AuthServiceError('This reset link has already been used. Please request a new one.', 400);
        }

        const payload = await this.redis.get(key);
        if (!payload) {
            throw new AuthServiceError('Invalid or expired reset token. Please request a new reset link.', 400);
        }

        const data = JSON.parse(payload);
        const userId = data?.userId;
        if (!userId) {
            await this.redis.del(key);
            throw new AuthServiceError('Invalid or expired reset token. Please request a new reset link.', 400);
        }

        const passwordHash = await this.bcrypt.hash(newPassword, this.SALT_ROUNDS);
        const updated = await this.userRepository.updatePasswordHash(userId, passwordHash);

        if (!updated) {
            await this.redis.del(key);
            throw new AuthServiceError('User not found', 404);
        }

        await Promise.all([
            this.redis.del(key),
            this.redis.del(this.resetUserKey(userId)),
            this.redis.setex(this.resetUsedKey(tokenHash), this.PASSWORD_RESET_USED_TTL_SECONDS, '1'),
        ]);

        // Revoke all trusted devices after a password reset — forces fresh OTP
        // on every device on next login, regardless of portal.
        await this._revokeAllTrustedDevices(userId);

        return { success: true, message: 'Password has been reset successfully' };
    }

    // ── Change Password ──────────────────────────────────

    async changePassword(userId, { currentPassword, newPassword }) {
        if (!newPassword) {
            throw new AuthServiceError('New password is required', 400);
        }
        this.validatePassword(newPassword);
        const hash = await this.userRepository.getPasswordHash(userId);
        if (!hash) {
            throw new AuthServiceError('User not found', 404);
        }
        const valid = await this.bcrypt.compare(currentPassword, hash);
        if (!valid) {
            throw new AuthServiceError('Current password is incorrect', 401);
        }
        const newHash = await this.bcrypt.hash(newPassword, this.SALT_ROUNDS);
        await this.userRepository.updatePasswordHash(userId, newHash);
        // Revoke all trusted devices after a password change — forces fresh OTP
        // on every device on next login.
        await this._revokeAllTrustedDevices(userId);
        return { success: true };
    }
    async updateProfile(userId, data) {
        const {
            name, phone, birthdate, age, sex,
            maritalStatus, marital_status, livesIn, lives_in, preferredCurrency, preferred_currency,
        } = data;

        const existing = await this.userRepository.getProfileFields(userId);
        if (!existing) {
            throw new AuthServiceError('User not found', 404);
        }

        const nextName = name !== undefined ? String(name).trim() : existing.name;
        const nextPhone = phone !== undefined ? (String(phone).trim() || null) : existing.phone;
        const nextBirthdate = birthdate !== undefined ? (String(birthdate).trim() || null) : existing.birthdate;
        const nextSex = sex !== undefined ? (String(sex).trim() || null) : existing.sex;
        const nextMaritalStatusRaw = maritalStatus ?? marital_status;
        const nextMaritalStatus = nextMaritalStatusRaw !== undefined
            ? (String(nextMaritalStatusRaw).trim() || null)
            : existing.marital_status;
        const nextLivesInRaw = livesIn ?? lives_in;
        const nextLivesIn = nextLivesInRaw !== undefined
            ? (String(nextLivesInRaw).trim() || null)
            : existing.lives_in;
        const nextPreferredCurrencyRaw = preferredCurrency ?? preferred_currency;
        const requestedPreferredCurrency = nextPreferredCurrencyRaw !== undefined
            ? (this.sanitizeText(nextPreferredCurrencyRaw, 12)?.toUpperCase() ?? null)
            : existing.preferred_currency;
        if (String(existing.role ?? '').toLowerCase() === 'seller'
            && nextPreferredCurrencyRaw !== undefined
            && requestedPreferredCurrency !== 'PHP') {
            throw new AuthServiceError('TrustNest seller financial values are fixed to PHP.', 400);
        }
        const nextPreferredCurrency = String(existing.role ?? '').toLowerCase() === 'seller'
            ? 'PHP'
            : requestedPreferredCurrency;

        let nextAge = existing.age;
        if (age !== undefined) {
            if (age === '' || age === null) {
                nextAge = null;
            } else {
                const parsedAge = parseInt(age, 10);
                if (Number.isNaN(parsedAge) || parsedAge < 0 || parsedAge > 130) {
                    throw new AuthServiceError('Age must be between 0 and 130', 400);
                }
                nextAge = parsedAge;
            }
        }

        if (!nextName) {
            throw new AuthServiceError('Full name is required', 400);
        }

        if (nextBirthdate) {
            const dateCheck = /^\d{4}-\d{2}-\d{2}$/.test(nextBirthdate);
            if (!dateCheck) {
                throw new AuthServiceError('Birthdate must be in YYYY-MM-DD format', 400);
            }
        }

        const user = await this.userRepository.updateProfile(userId, {
            name: nextName,
            phone: nextPhone,
            birthdate: nextBirthdate,
            age: nextAge,
            sex: nextSex,
            maritalStatus: nextMaritalStatus,
            livesIn: nextLivesIn,
            preferredCurrency: nextPreferredCurrency,
        }, this.USER_PUBLIC_SELECT);

        return {
            user,
            onboarding: String(user.role).toLowerCase() === 'seller' ? this._sellerOnboarding(user) : null,
        };
    }

    // ── Profile Photo Upload ─────────────────────────────

    async uploadProfilePhoto(userId, file) {
        if (!file) {
            throw new AuthServiceError('Profile picture file is required.', 400);
        }

        const key = `avatars/${userId}/${Date.now()}-${this.uuid()}`;
        const uploadedUrl = await this.uploadFile(file.buffer, file.mimetype, key);
        const safeAvatarUrl = sanitizeAvatarUrl(uploadedUrl, this.sanitizeText);
        if (!safeAvatarUrl) {
            throw new AuthServiceError('Profile picture URL is invalid after upload.', 500);
        }

        const user = await this.userRepository.updateAvatarUrl(userId, safeAvatarUrl, this.USER_PUBLIC_SELECT);
        if (!user) {
            throw new AuthServiceError('User not found', 404);
        }

        return {
            user,
            onboarding: String(user.role).toLowerCase() === 'seller' ? this._sellerOnboarding(user) : null,
        };
    }

    // ── Profile Photo Delete ─────────────────────────────

    async deleteProfilePhoto(userId) {
        const user = await this.userRepository.updateAvatarUrl(userId, null, this.USER_PUBLIC_SELECT);
        if (!user) {
            throw new AuthServiceError('User not found', 404);
        }

        return {
            user,
            onboarding: String(user.role).toLowerCase() === 'seller' ? this._sellerOnboarding(user) : null,
        };
    }

    // ── Seller Onboarding ────────────────────────────────

    async getSellerOnboarding(userId) {
        const user = await this.userRepository.findById(userId, this.USER_PUBLIC_SELECT);
        if (!user) {
            throw new AuthServiceError('User not found', 404);
        }
        const onboarding = this._sellerOnboarding(user);
        return { user, onboarding };
    }

    async updateSellerOnboarding(userId, data) {
        const {
            accountType,
            businessType, storeName, businessAddress, businessCity, businessCountry,
            governmentIdNumber, businessRegistrationNumber, taxIdentificationNumber,
            payoutMethod, payoutAccount, preferredCurrency,
        } = data;

        const existing = await this.userRepository.findById(userId, this.USER_PUBLIC_SELECT);
        if (!existing) {
            throw new AuthServiceError('User not found', 404);
        }

        const desiredAccountType = normalizeAccountType(
            accountType ?? (existing.role === 'seller' ? 'business_seller' : 'buyer')
        );

        let nextRole = existing.role;
        let nextSellerType = existing.seller_type;

        if (desiredAccountType === 'buyer') {
            throw new AuthServiceError('Seller onboarding requires seller account type', 400);
        }

        if (existing.role === 'buyer') {
            nextRole = 'seller';
            nextSellerType = 'business';
        } else if (existing.role === 'seller') {
            nextSellerType = 'business';
        } else if (existing.role !== 'admin') {
            throw new AuthServiceError('Unsupported account role for onboarding', 400);
        }

        const payload = {
            role: nextRole,
            seller_type: nextSellerType,
            business_type: businessType !== undefined ? this.sanitizeText(businessType, 80) : existing.business_type,
            store_name: storeName !== undefined ? this.sanitizeText(storeName, 120) : existing.store_name,
            business_address: businessAddress !== undefined ? this.sanitizeText(businessAddress, 240) : existing.business_address,
            business_city: businessCity !== undefined ? this.sanitizeText(businessCity, 120) : existing.business_city,
            business_country: businessCountry !== undefined ? this.sanitizeText(businessCountry, 120) : existing.business_country,
            government_id_number: governmentIdNumber !== undefined ? this.sanitizeText(governmentIdNumber, 120) : existing.government_id_number,
            business_registration_number: businessRegistrationNumber !== undefined ? this.sanitizeText(businessRegistrationNumber, 120) : existing.business_registration_number,
            tax_identification_number: taxIdentificationNumber !== undefined ? this.sanitizeText(taxIdentificationNumber, 120) : existing.tax_identification_number,
            payout_method: payoutMethod !== undefined ? this.sanitizeText(payoutMethod, 80) : existing.payout_method,
            payout_account: payoutAccount !== undefined ? this.sanitizeText(payoutAccount, 160) : existing.payout_account,
            preferred_currency: preferredCurrency !== undefined
                ? (this.sanitizeText(preferredCurrency, 12)?.toUpperCase() ?? null)
                : 'PHP',
        };
        if (payload.role === 'seller' && payload.preferred_currency !== 'PHP') {
            throw new AuthServiceError('TrustNest seller financial values are fixed to PHP.', 400);
        }

        const onboarding = this._sellerOnboarding({
            ...payload,
            seller_can_sell: existing.seller_can_sell,
            verification_status: existing.verification_status,
            deleted_at: existing.deleted_at,
        });

        const user = await this.userRepository.withTransaction(async (client) => {
            const updatedUser = await this.userRepository.updateSellerOnboarding(userId, {
                role: payload.role,
                sellerType: payload.seller_type,
                onboardingStep: onboarding.step,
                onboardingCompleted: onboarding.completed,
                canSell: onboarding.canSell,
                businessType: payload.business_type,
                storeName: payload.store_name,
                businessAddress: payload.business_address,
                businessCity: payload.business_city,
                businessCountry: payload.business_country,
                governmentIdNumber: payload.government_id_number,
                businessRegistrationNumber: payload.business_registration_number,
                taxIdentificationNumber: payload.tax_identification_number,
                payoutMethod: payload.payout_method,
                payoutAccount: payload.payout_account,
                preferredCurrency: payload.preferred_currency,
            }, this.USER_PUBLIC_SELECT, client);

            if (!updatedUser) {
                throw new AuthServiceError('This account has a Store Hub relationship or its account role changed. Legacy Seller onboarding cannot update it.', 409);
            }

            if (payload.role === 'seller' && this.businessRepository) {
                const memberships = await this.businessRepository.findActiveMembershipsForUser(userId, client);
                if (!memberships.length) {
                    const candidates = await this.businessRepository.findBusinessCandidatesForSeller(userId, client, true);
                    if (candidates.length > 1) {
                        const error = new Error('Seller business identity is ambiguous and requires governed resolution.');
                        error.status = 409;
                        throw error;
                    }
                    const business = candidates[0] ?? await this.businessRepository.createBusiness({
                        id: this.uuid(),
                        sellerAccountId: userId,
                        displayName: payload.store_name || `${updatedUser.name}'s business`,
                        legalName: payload.store_name,
                        businessType: payload.business_type,
                        businessAddress: payload.business_address,
                        businessCity: payload.business_city,
                        businessCountry: payload.business_country,
                        verificationStatus: 'UNVERIFIED',
                        migrationStatus: 'READY',
                    }, client);
                    await this.businessRepository.createMembership({
                        id: this.uuid(),
                        businessId: business.id,
                        userId,
                        companyEmail: this.normalizeEmail(updatedUser.email),
                        businessRole: 'OWNER',
                        status: 'ACTIVE',
                    }, client);
                } else {
                    await this.businessRepository.syncBusinessFromSellerUser(userId, {
                        ...payload,
                        verificationStatus: updatedUser.verification_status,
                    }, client);
                }
            }
            return updatedUser;
        });

        if (String(user.role).toLowerCase() === 'seller' && this.sellerMembershipService) {
            return this._sellerSession(user, await this._getSellerState(user.id));
        }
        return { token: this.signToken(user), user, onboarding: this._sellerOnboarding(user) };
    }

    // ── Account Deletion ─────────────────────────────────

    async requestAccountDeletion(userId, currentPassword) {
        if (!currentPassword) {
            throw new AuthServiceError('Current password is required to request account deletion.', 400);
        }

        const user = await this.userRepository.findByIdWithPassword(userId, this.USER_PUBLIC_SELECT);
        if (!user) throw new AuthServiceError('User not found', 404);
        if (user.deleted_at) {
            throw new AuthServiceError('This account is already permanently deleted.', 400);
        }

        if (this.isDateDue(user.deletion_scheduled_for)) {
            await this.finalizeAccountDeletion(userId);
            throw new AuthServiceError('This account has been permanently deleted after the 30-day recovery window.', 403);
        }

        const valid = await this.bcrypt.compare(currentPassword, user.password_hash);
        if (!valid) {
            throw new AuthServiceError('Current password is incorrect.', 401);
        }

        if (user.deletion_scheduled_for) {
            const { password_hash: _, ...safeUser } = user;
            return {
                success: true,
                message: 'Your account is already scheduled for deletion.',
                user: safeUser,
                deletion: this.accountDeletionInfo(safeUser),
            };
        }

        const scheduledFor = this.getDeletionScheduleDate().toISOString();
        const updatedUser = await this.userRepository.scheduleDeletion(userId, scheduledFor, this.USER_PUBLIC_SELECT);

        return {
            success: true,
            message: `Account scheduled for permanent deletion. You can recover it within ${this.ACCOUNT_DELETION_GRACE_DAYS} days.`,
            user: updatedUser,
            deletion: this.accountDeletionInfo(updatedUser),
        };
    }

    async cancelAccountDeletion(userId) {
        const user = await this.userRepository.findById(userId, this.USER_PUBLIC_SELECT);
        if (!user) throw new AuthServiceError('User not found', 404);
        if (user.deleted_at) {
            throw new AuthServiceError('This account is already permanently deleted.', 400);
        }
        if (!user.deletion_scheduled_for) {
            throw new AuthServiceError('This account is not scheduled for deletion.', 400);
        }

        if (this.isDateDue(user.deletion_scheduled_for)) {
            await this.finalizeAccountDeletion(userId);
            throw new AuthServiceError('This account has been permanently deleted after the 30-day recovery window.', 403);
        }

        const updatedUser = await this.userRepository.cancelDeletion(userId, this.USER_PUBLIC_SELECT);

        return {
            success: true,
            message: 'Account deletion canceled. Your account has been recovered.',
            user: updatedUser,
            deletion: this.accountDeletionInfo(updatedUser),
        };
    }

    async deleteAccountNow(userId, currentPassword) {
        if (!currentPassword) {
            throw new AuthServiceError('Current password is required to delete account permanently now.', 400);
        }

        const user = await this.userRepository.findByIdWithPassword(userId, this.USER_PUBLIC_SELECT);
        if (!user) throw new AuthServiceError('User not found', 404);
        if (user.deleted_at) {
            throw new AuthServiceError('This account is already permanently deleted.', 400);
        }
        if (!user.deletion_scheduled_for) {
            throw new AuthServiceError('Account deletion is not scheduled. Request deletion first.', 400);
        }

        const valid = await this.bcrypt.compare(currentPassword, user.password_hash);
        if (!valid) {
            throw new AuthServiceError('Current password is incorrect.', 401);
        }

        await this.finalizeAccountDeletion(userId);
        return { success: true, message: 'Account permanently deleted.' };
    }

    // ── Google OAuth ─────────────────────────────────────

    async initiateGoogleOAuth(portal, reqContext) {
        const validPortals = ['buyer', 'seller'];
        if (!portal || !validPortals.includes(portal)) {
            const error = new Error(`Invalid portal specified. Must be one of: ${validPortals.join(', ')}`);
            const errorResponse = createGoogleOAuthErrorResponse(error, portal || 'buyer', 'oauth_init');
            logGoogleOAuthError('OAuth Initiation - Portal Validation', error, reqContext);
            return { type: 'error', status: 400, body: { ...errorResponse, validPortals } };
        }

        if (!this.GOOGLE_CLIENT_ID || !this.GOOGLE_CLIENT_SECRET) {
            const error = new Error('Google sign-in is not available. Please use email/password authentication or contact support.');
            const errorResponse = createGoogleOAuthErrorResponse(error, portal, 'oauth_init');
            logGoogleOAuthError('OAuth Initiation - Configuration Check', error, reqContext);
            return { type: 'error', status: 503, body: { ...errorResponse, fallbackMethod: 'email_password' } };
        }

        const rawDeviceToken = typeof reqContext?.deviceToken === 'string'
            ? reqContext.deviceToken.trim().slice(0, 128)
            : '';

        const state = this.crypto.randomBytes(32).toString('hex');
        const stateData = {
            portal,
            ...(rawDeviceToken ? { deviceToken: rawDeviceToken } : {}),
            timestamp: Date.now(),
            nonce: this.crypto.randomBytes(16).toString('hex'),
            userAgent: reqContext?.userAgent,
            ip: reqContext?.ip,
        };

        await this.redis.setex(`oauth_state:${state}`, 600, JSON.stringify(stateData));

        const googleAuthUrl = buildGoogleAuthUrl(state, {
            GOOGLE_CLIENT_ID: this.GOOGLE_CLIENT_ID,
            SERVER_URL: this.SERVER_URL,
        });

        console.log(`[GoogleAuth] OAuth initiated successfully for ${portal} portal from IP: ${reqContext?.ip}`);

        return { type: 'redirect', url: googleAuthUrl };
    }

    async handleGoogleCallback(code, state, error, reqContext) {
        let portal = 'buyer';
        let oauthStateData = null;

        try {
            if (error) {
                const googleError = new Error(error);
                logGoogleOAuthError('OAuth Callback - Google Error', googleError, reqContext);
                throw googleError;
            }

            if (!code || !state) {
                const missingParamError = new Error('Missing authorization code or state parameter from Google');
                logGoogleOAuthError('OAuth Callback - Missing Parameters', missingParamError, reqContext);
                throw missingParamError;
            }

            if (!this.GOOGLE_CLIENT_ID || !this.GOOGLE_CLIENT_SECRET) {
                const configError = new Error('Google sign-in is not configured on this server. Please contact support.');
                logGoogleOAuthError('OAuth Callback - Configuration Missing', configError, reqContext);
                throw configError;
            }

            // Validate state for CSRF protection
            try {
                oauthStateData = await this._validateOAuthState(state);
                portal = oauthStateData.portal || 'buyer';
            } catch (stateError) {
                logGoogleOAuthError('OAuth Callback - State Validation', stateError, reqContext);
                throw stateError;
            }

            // Exchange code for tokens
            let tokenResponse;
            try {
                tokenResponse = await this._exchangeCodeForTokens(code);
                if (!tokenResponse.access_token) {
                    throw new Error('Failed to obtain access token from Google');
                }
            } catch (tokenError) {
                logGoogleOAuthError('OAuth Callback - Token Exchange', tokenError, reqContext);
                throw tokenError;
            }

            // Fetch Google profile
            let googleProfile;
            try {
                googleProfile = await this._fetchGoogleProfile(tokenResponse.access_token);
                if (!googleProfile.email || !googleProfile.email.includes('@')) {
                    throw new Error('Invalid email address received from Google profile');
                }
                if (!googleProfile.id || !googleProfile.name) {
                    throw new Error('Incomplete profile information received from Google');
                }
                if (portal === 'seller') {
                    if (googleProfile.emailVerified !== true) {
                        throw new Error('Google did not verify this company email. Please use a verified company Google account.');
                    }
                }

                console.log('[GoogleAuth] Processing minimal Google profile data:', {
                    hasId: !!googleProfile.id,
                    hasEmail: !!googleProfile.email,
                    hasName: !!googleProfile.name,
                    hasPicture: !!googleProfile.picture,
                });

                tokenResponse.access_token = null;
                tokenResponse = null;
            } catch (profileError) {
                if (tokenResponse) {
                    tokenResponse.access_token = null;
                    tokenResponse = null;
                }
                logGoogleOAuthError('OAuth Callback - Profile Fetch', profileError, reqContext);
                throw profileError;
            }

            // Create or link user
            let result;
            try {
                result = await this._handleGoogleUser(googleProfile, portal, oauthStateData);
            } catch (userError) {
                logGoogleOAuthError('OAuth Callback - User Account Handling', userError, reqContext);
                throw userError;
            }

            await this._ensureOAuthDataCleanup(state, null);

            if (result.isNewUser && result.googleTicket) {
                console.log(`[GoogleAuth] New Google user detected. Redirecting to registration with ticket (Portal: ${portal})`);
                const redirectParams = new URLSearchParams({
                    googleTicket: result.googleTicket,
                    portal: portal,
                });
                const regPath = portal === 'seller' ? '/seller/register' : '/register';
                return { type: 'redirect', url: `${this.getPortalClientOrigin(portal)}${regPath}?${redirectParams.toString()}` };
            }

            // Direct token (e.g. trusted device bypass): redirect with session token
            if (result.token) {
                console.log(`[GoogleAuth] Direct token issued (Portal: ${portal})`);
                const redirectParams = new URLSearchParams({
                    token: result.token,
                    portal: portal,
                });
                const callbackPath = portal === 'seller' ? '/seller/auth/callback' : '/auth/callback';
                return { type: 'redirect', url: `${this.getPortalClientOrigin(portal)}${callbackPath}?${redirectParams.toString()}` };
            }

            // OTP required: redirect with OTP session params (no live token)
            if (result.otpRequired) {
                console.log(`[GoogleAuth] OTP required for existing user via Google OAuth (Portal: ${portal}, IP: ${reqContext.ip})`);
                const redirectParams = new URLSearchParams({
                    otpRequired: 'true',
                    otpSessionId: result.otpSessionId,
                    maskedEmail: result.maskedEmail,
                    expiresIn: String(result.expiresIn || OTP_TTL_SECONDS),
                    portal,
                });
                if (result.devOtp) redirectParams.set('devOtp', result.devOtp);
                const callbackPath = portal === 'seller' ? '/seller/auth/callback' : '/auth/callback';
                return { type: 'redirect', url: `${this.getPortalClientOrigin(portal)}${callbackPath}?${redirectParams.toString()}` };
            }

        } catch (err) {
            const errorResponse = createGoogleOAuthErrorResponse(err, portal, 'oauth_callback');
            logGoogleOAuthError('OAuth Callback - Final Error Handler', err, reqContext);

            if (state) {
                try {
                    const storedStateData = await this.redis.get(`oauth_state:${state}`);
                    if (storedStateData) {
                        const parsed = JSON.parse(storedStateData);
                        oauthStateData = parsed;
                        portal = parsed.portal || 'buyer';
                    }
                } catch {
                    // Ignore state parsing errors
                }
            }

            const errorParams = new URLSearchParams({
                portal: portal,
                error: errorResponse.message,
                source: errorResponse.source,
                type: errorResponse.type,
                retryable: errorResponse.retryable.toString()
            });

            const portalSuggestion = extractPortalSuggestion(errorResponse.message);
            if (portalSuggestion) {
                errorParams.set('suggestedPortal', portalSuggestion);
            }

            const loginPath = portal === 'seller' ? '/seller/login' : '/login';
            return { type: 'redirect', url: `${this.getPortalClientOrigin(portal)}${loginPath}?${errorParams.toString()}` };
        }
    }

    // ── Private: Google OAuth Internals ──────────────────

    async _validateOAuthState(state) {
        if (!state) {
            const error = new Error('Missing OAuth state parameter - possible CSRF attack');
            error.code = 'MISSING_OAUTH_STATE';
            throw error;
        }

        if (typeof state !== 'string' || state.length !== 64) {
            const error = new Error('Invalid OAuth state parameter format - possible tampering');
            error.code = 'INVALID_OAUTH_STATE_FORMAT';
            throw error;
        }

        let stateData;
        try {
            const storedState = await this.redis.get(`oauth_state:${state}`);
            if (!storedState) {
                const error = new Error('Invalid or expired OAuth state - session may have timed out');
                error.code = 'EXPIRED_OAUTH_STATE';
                throw error;
            }
            stateData = JSON.parse(storedState);
        } catch (parseError) {
            if (parseError.code === 'EXPIRED_OAUTH_STATE') throw parseError;
            const error = new Error('Corrupted OAuth state data');
            error.code = 'CORRUPTED_OAUTH_STATE';
            error.cause = parseError;
            throw error;
        }

        if (!stateData.portal || !stateData.timestamp || !stateData.nonce) {
            const error = new Error('Invalid OAuth state data structure - missing required fields');
            error.code = 'INVALID_OAUTH_STATE_DATA';
            throw error;
        }

        const validPortals = ['buyer', 'seller'];
        if (!validPortals.includes(stateData.portal)) {
            const error = new Error('Invalid portal in OAuth state - possible tampering');
            error.code = 'INVALID_OAUTH_STATE_PORTAL';
            throw error;
        }

        const stateAge = Date.now() - stateData.timestamp;
        const maxAge = 10 * 60 * 1000;
        const minAge = -30 * 1000;

        if (stateAge > maxAge) {
            const error = new Error('OAuth state expired - please try signing in again');
            error.code = 'OAUTH_STATE_TOO_OLD';
            throw error;
        }

        if (stateAge < minAge) {
            const error = new Error('OAuth state timestamp is in the future - possible tampering');
            error.code = 'OAUTH_STATE_FUTURE_TIMESTAMP';
            throw error;
        }

        if (!/^[a-f0-9]{32}$/.test(stateData.nonce)) {
            const error = new Error('Invalid nonce format in OAuth state - possible tampering');
            error.code = 'INVALID_OAUTH_STATE_NONCE';
            throw error;
        }

        try {
            const deleted = await this.redis.del(`oauth_state:${state}`);
            if (deleted === 0) {
                console.warn('[GoogleAuth] OAuth state was already deleted or expired during validation');
            }
        } catch (cleanupError) {
            console.warn('[GoogleAuth] Failed to cleanup OAuth state:', this.formatError(cleanupError));
            setTimeout(async () => {
                try { await this.redis.del(`oauth_state:${state}`); } catch (retryError) {
                    console.error('[GoogleAuth] OAuth state cleanup retry failed:', this.formatError(retryError));
                }
            }, 1000);
        }

        return stateData;
    }

    async _exchangeCodeForTokens(code) {
        try {
            const response = await fetch('https://oauth2.googleapis.com/token', {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: new URLSearchParams({
                    client_id: this.GOOGLE_CLIENT_ID,
                    client_secret: this.GOOGLE_CLIENT_SECRET,
                    code: code,
                    grant_type: 'authorization_code',
                    redirect_uri: `${this.SERVER_URL}/api/auth/google/callback`
                })
            });

            if (!response.ok) {
                const errorText = await response.text();
                let errorMessage = 'Failed to exchange authorization code for tokens';
                try {
                    const errorData = JSON.parse(errorText);
                    if (errorData.error_description) errorMessage = `Google OAuth error: ${errorData.error_description}`;
                    else if (errorData.error) errorMessage = `Google OAuth error: ${errorData.error}`;
                } catch {
                    errorMessage = `Google OAuth error: ${response.status} ${response.statusText}`;
                }
                const error = new Error(errorMessage);
                error.code = 'GOOGLE_TOKEN_EXCHANGE_FAILED';
                error.status = response.status;
                throw error;
            }

            const tokenData = await response.json();
            if (!tokenData.access_token) {
                const error = new Error('No access token received from Google');
                error.code = 'MISSING_ACCESS_TOKEN';
                throw error;
            }

            console.log('[GoogleAuth] Token exchange completed with data minimization - only access_token retained temporarily');
            return { access_token: tokenData.access_token };
        } catch (error) {
            if (error.code === 'ENOTFOUND' || error.code === 'ECONNREFUSED' || error.code === 'ETIMEDOUT') {
                const networkError = new Error('Network error connecting to Google OAuth services');
                networkError.code = 'NETWORK_ERROR';
                networkError.cause = error;
                throw networkError;
            }
            throw error;
        }
    }

    async _fetchGoogleProfile(accessToken) {
        try {
            const response = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
                headers: { Authorization: `Bearer ${accessToken}` }
            });

            if (!response.ok) {
                let errorMessage = 'Failed to fetch user profile from Google';
                if (response.status === 401) errorMessage = 'Invalid or expired Google access token';
                else if (response.status === 403) errorMessage = 'Insufficient permissions to access Google profile';
                else errorMessage = `Google profile fetch error: ${response.status} ${response.statusText}`;
                const error = new Error(errorMessage);
                error.code = 'GOOGLE_PROFILE_FETCH_FAILED';
                error.status = response.status;
                throw error;
            }

            const profileData = await response.json();
            if (!profileData.id) { const e = new Error('Google profile missing required ID field'); e.code = 'INVALID_GOOGLE_PROFILE'; throw e; }
            if (!profileData.email) { const e = new Error('Google profile missing required email field'); e.code = 'INVALID_GOOGLE_PROFILE'; throw e; }
            if (!profileData.name) { const e = new Error('Google profile missing required name field'); e.code = 'INVALID_GOOGLE_PROFILE'; throw e; }

            console.log('[GoogleAuth] Profile data minimized - only storing essential fields (id, email, name, picture, verified_email)');
            return {
                id: profileData.id,
                email: profileData.email,
                name: profileData.name,
                picture: profileData.picture || null,
                emailVerified: profileData.verified_email === true,
            };
        } catch (error) {
            if (error.code === 'ENOTFOUND' || error.code === 'ECONNREFUSED' || error.code === 'ETIMEDOUT') {
                const networkError = new Error('Network error connecting to Google profile services');
                networkError.code = 'NETWORK_ERROR';
                networkError.cause = error;
                throw networkError;
            }
            throw error;
        }
    }

    async _handleGoogleUser(googleProfile, portal, stateData = null) {
        const { id: googleId, email, name, picture, emailVerified } = googleProfile;
        const normalizedEmail = this.normalizeEmail(email);

        if (!googleId || !email || !name) throw new Error('Incomplete Google profile information received');
        if (!email.includes('@') || email.length > 254) throw new Error('Invalid email address format received from Google');
        if (name.length > 100 || name.trim().length === 0) throw new Error('Invalid name field received from Google profile');
        if (portal === 'seller') {
            if (emailVerified !== true) {
                throw new Error('Google did not verify this company email. Please use a verified company Google account.');
            }
            if (!this.businessRepository || !this.sellerMembershipService) {
                throw new Error('Seller business membership is not configured.');
            }
        }

        return await this.userRepository.withTransaction(async (client) => {
            let user = await this.userRepository.findByEmailForOAuth(normalizedEmail, client);
            const sellerIdentity = portal === 'seller'
                ? await this.businessRepository.findSellerIdentityByEmail(normalizedEmail, client)
                : null;

            if (portal === 'seller' && !user) {
                throw new Error("This account hasn't been registered. Please create your seller account before signing in.");
            }
            if (portal === 'store_hub' && user && String(user.role ?? '').toLowerCase() !== 'store_hub') {
                throw new AuthServiceError('Store Hub access is limited to registered Store Hub accounts.', 403);
            }

            if (user) {
                if (user.deleted_at) throw new Error('This account has been permanently deleted and cannot be accessed.');
                if (String(user.account_status ?? 'ACTIVE').toUpperCase() === 'SUSPENDED') {
                    throw new AuthServiceError('This account is suspended. Contact TrustNest support.', 403);
                }
                if (this.isDateDue(user.deletion_scheduled_for)) {
                    await this.finalizeAccountDeletion(user.id);
                    throw new Error('This account has been permanently deleted after the 30-day recovery window.');
                }

                if (portal === 'buyer' && !isPortalMatchUser(portal, user)) {
                    const correctPortal = getCorrectPortal(user);
                    const roleDescription = getRoleDescription(user.role, user.seller_type);
                    if (!correctPortal) {
                        throw new AuthServiceError(`This ${roleDescription} account has an unrecognized role and cannot sign in to a portal. Contact support.`, 403);
                    }
                    throw new Error(`This ${roleDescription} account belongs to the ${correctPortal} portal. Please sign in at the ${correctPortal} portal instead.`);
                }
                if (portal === 'seller' && user.role !== 'seller' && !sellerIdentity?.invitations?.length) {
                    throw new Error('This customer account belongs to the buyer portal. Please sign in at the buyer portal instead.');
                }

                if (user.google_id && user.google_id !== googleId) {
                    throw new Error('This email is already linked to a different Google account. Please use the correct Google account or contact support.');
                }

                if (portal === 'seller' && user.role === 'buyer' && sellerIdentity?.invitations?.length) {
                    user = await this.userRepository.promoteToSeller(user.id, this.USER_PUBLIC_SELECT, client);
                    if (!user) {
                        throw new AuthServiceError('This account has a Store Hub relationship or its account role changed. It cannot be promoted through a legacy Seller invitation.', 409);
                    }
                } else if (portal === 'seller' && user.role !== 'seller') {
                    throw new Error('This account cannot be added to a seller business.');
                }

                if (!user.google_id) {
                    await this.userRepository.linkGoogleId(user.id, googleId, client);
                    user.google_id = googleId;
                }

                if (portal === 'seller' && !sellerIdentity?.memberships?.length && sellerIdentity?.invitations?.length) {
                    const invitation = sellerIdentity.invitations[0];
                    const accepted = await this.businessRepository.acceptInvitation({
                        invitationId: invitation.invitation_id,
                        userId: user.id,
                        email: normalizedEmail,
                    }, client);
                    if (!accepted) throw new Error('Seller invitation is no longer available.');
                }

                let sellerSessionState = null;
                if (portal === 'seller') {
                    sellerSessionState = await this._getOptionalSellerState(user.id, client);
                }

                const updatedAvatarUrl = await this._handleProfilePictureUpdate(client, user.id, user.avatar_url, picture, false);
                user.avatar_url = updatedAvatarUrl;
                const publicUser = portal === 'seller'
                    ? await this.userRepository.findById(user.id, this.USER_PUBLIC_SELECT, client)
                    : user;

                // ── Trusted-Device Check (mirrors login()) ────────────────────────────
                // Store Hub Alpha does not support remembered-device sessions.
                // Ignore its OAuth state token and preserve buyer/seller behavior.
                if (stateData?.deviceToken && portal !== 'store_hub') {
                    const isTrusted = await this._verifyTrustedDevice(
                        publicUser.id, portal, stateData.deviceToken
                    );
                    if (isTrusted) {
                        if (portal === 'seller') {
                            return {
                                ...this._sellerSession(publicUser, sellerSessionState),
                                trustedDevice: true,
                            };
                        }
                        return {
                            token: this.signToken(publicUser),
                            user: publicUser,
                            onboarding: null,
                            trustedDevice: true,
                        };
                    }
                    // Token present but invalid (expired/revoked) — fall through to OTP.
                }

                // OTP cooldown guard — same pattern as login()
                if (await this.redis.exists(`auth:otp_cooldown:${normalizedEmail}`)) {
                    throw new AuthServiceError('You have requested too many verification codes. Please wait a few minutes before requesting another code.', 429);
                }

                const code = this._generateOtpCode();
                const otpHash = this._hashOtp(code);
                const otpSessionId = this.uuid();

                const sessionPayload = {
                    otpSessionId,
                    purpose: 'google_login_2fa',
                    userId: user.id,
                    email: user.email,
                    portal,
                    accountRole: String(user.role ?? '').trim().toLowerCase(),
                    authTokenVersion: Number(user.auth_token_version ?? 0),
                    otpHash,
                    resendCount: 0,
                    failedAttempts: 0,
                };

                if (portal === 'seller') {
                    sessionPayload.sellerContext = this._sellerContextClaims(sellerSessionState?.context);
                }

                await this.redis.setex(`auth:otp:session:${otpSessionId}`, 900, JSON.stringify(sessionPayload));
                await this._sendOtpEmail({ email: user.email, code, purpose: 'google_login_2fa' });

                const response = {
                    otpRequired: true,
                    otpSessionId,
                    maskedEmail: this._maskEmail(user.email),
                    expiresIn: OTP_TTL_SECONDS,
                    portal,
                };
                if ((process.env.NODE_ENV ?? 'development') === 'test' || this.ALPHA_EMAIL_MODE === 'console') {
                    response.devOtp = code;
                }
                return response;
            }

            const role = getPortalRole(portal);
            const sellerType = getSellerTypeForPortal(portal);

            const ticketId = this.uuid();
            const ticketData = {
                ticketId,
                googleId,
                email: normalizedEmail,
                name: name.trim().slice(0, 100),
                picture: picture || null,
                portal,
                createdAt: Date.now(),
            };
            await this.redis.setex(`google_reg_ticket:${ticketId}`, 900, JSON.stringify(ticketData));

            return {
                isNewUser: true,
                googleTicket: ticketId,
                email: normalizedEmail,
                portal,
            };
        });
    }

    async _handleProfilePictureUpdate(client, userId, currentAvatarUrl, googlePictureUrl, isNewUser) {
        const isValidGooglePicture = googlePictureUrl && isValidGoogleProfilePictureUrl(googlePictureUrl);

        if (!isValidGooglePicture) {
            if (googlePictureUrl) {
                console.warn('[GoogleAuth] Invalid Google profile picture URL, skipping update:', googlePictureUrl);
            }
            return currentAvatarUrl;
        }

        let shouldUpdatePicture = false;
        let updateReason = '';

        if (isNewUser) {
            shouldUpdatePicture = true;
            updateReason = 'new_user';
        } else if (!currentAvatarUrl || currentAvatarUrl.trim() === '') {
            shouldUpdatePicture = true;
            updateReason = 'no_existing_picture';
        } else if (currentAvatarUrl === googlePictureUrl) {
            shouldUpdatePicture = false;
            updateReason = 'same_url';
        } else {
            shouldUpdatePicture = false;
            updateReason = 'preserve_existing';
            console.log('[GoogleAuth] Preserving existing profile picture for user:', userId);
        }

        if (shouldUpdatePicture) {
            try {
                await this.userRepository.updateProfilePicture(userId, googlePictureUrl, client);
                console.log(`[GoogleAuth] Updated profile picture for user ${userId} (reason: ${updateReason})`);
                return googlePictureUrl;
            } catch (error) {
                console.error('[GoogleAuth] Failed to update profile picture:', this.formatError(error));
                return currentAvatarUrl;
            }
        }

        return currentAvatarUrl;
    }

    async _ensureOAuthDataCleanup(state, accessToken = null) {
        const cleanupTasks = [];
        if (state) {
            cleanupTasks.push(
                this.redis.del(`oauth_state:${state}`).catch(err =>
                    console.warn('[Privacy] Failed to cleanup OAuth state:', this.formatError(err))
                )
            );
        }
        await Promise.allSettled(cleanupTasks);
        console.log('[Privacy] OAuth data cleanup completed');
    }

    // ── Private: Password Reset Email ────────────────────

    _assertExternalDeliveryConfigured(operationName) {
        const mode = this.ALPHA_EMAIL_MODE;
        const provider = this.PASSWORD_RESET_EMAIL_PROVIDER;
        const externalModes = ['live', 'production', 'allowlist'];
        if (!externalModes.includes(mode)) return;
        if (provider === 'console') {
            throw new Error(
                `${operationName} is configured with ALPHA_EMAIL_MODE="${mode}" which requires external email delivery, ` +
                `but PASSWORD_RESET_EMAIL_PROVIDER is "${provider}" (no external provider selected). ` +
                'Set PASSWORD_RESET_EMAIL_PROVIDER to "sendgrid" or "resend", and fill in the corresponding API key plus PASSWORD_RESET_EMAIL_FROM, ' +
                'then restart the backend server so process.env is reloaded. If you only want local/console delivery, set ALPHA_EMAIL_MODE="console".'
            );
        }
    }

    async _sendEmailVerificationEmail({ email, verificationUrl, expiresSeconds }) {
        const normalizedEmail = String(email ?? '').trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) throw new Error('Email verification recipient is invalid');
        if (this.ALPHA_EMAIL_MODE === 'console') return { provider: 'console' };
        this._assertExternalDeliveryConfigured('Email verification delivery');

        const requiresAllowlist = this.ALPHA_EMAIL_MODE === 'allowlist';
        const allowsExternalDelivery = requiresAllowlist || ['live', 'production'].includes(this.ALPHA_EMAIL_MODE);
        if (!allowsExternalDelivery) throw new Error('Alpha email delivery is disabled until a safe mode is configured');
        if (requiresAllowlist && (this.ALPHA_EMAIL_ALLOWLIST.length === 0 || !this.ALPHA_EMAIL_ALLOWLIST.includes(normalizedEmail))) {
            throw new Error('Email verification recipient is not allowlisted for Alpha email delivery');
        }
        if (typeof fetch !== 'function') throw new Error('Global fetch is not available in this Node runtime');

        const expiresHours = Math.max(1, Math.ceil(expiresSeconds / 3600));
        const subject = 'Verify your TrustNest email address';
        const text = `Verify your recorded TrustNest contact using this link: ${verificationUrl}\n\nThis link expires in ${expiresHours} hour(s). If you did not request this verification, you can ignore this message.`;
        const html = `<p>Verify your recorded TrustNest contact to continue the requested account or business verification.</p><p><a href="${verificationUrl}">Verify email address</a></p><p>This link expires in ${expiresHours} hour(s). If you did not request this verification, you can ignore this message.</p>`;

        const isSendGridProvider = ['sendgrid', 'twilio', 'twilio-sendgrid', 'twilio_sendgrid'].includes(this.PASSWORD_RESET_EMAIL_PROVIDER);
        if (isSendGridProvider) {
            const effectiveSendGridKey = this.SENDGRID_API_KEY || this.TWILIO_SENDGRID_API_KEY;
            if (!effectiveSendGridKey) throw new Error('SENDGRID_API_KEY or TWILIO_SENDGRID_API_KEY is required for sendgrid/twilio provider');
            const response = await fetch('https://api.sendgrid.com/v3/mail/send', {
                method: 'POST',
                headers: { Authorization: `Bearer ${effectiveSendGridKey}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    personalizations: [{ to: [{ email: normalizedEmail }] }],
                    from: { email: this.PASSWORD_RESET_EMAIL_FROM, name: this.PASSWORD_RESET_EMAIL_FROM_NAME },
                    subject,
                    content: [{ type: 'text/plain', value: text }, { type: 'text/html', value: html }],
                }),
            });
            if (!response.ok) throw new Error(this._formatProviderError('SendGrid', response.status, await this._readProviderErrorText(response)));
            return { provider: 'sendgrid', messageId: response.headers.get('x-message-id') ?? null };
        }
        if (this.PASSWORD_RESET_EMAIL_PROVIDER === 'resend') {
            if (!this.RESEND_API_KEY) throw new Error('RESEND_API_KEY is required for resend provider');
            const response = await fetch('https://api.resend.com/emails', {
                method: 'POST',
                headers: { Authorization: `Bearer ${this.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    from: `${this.PASSWORD_RESET_EMAIL_FROM_NAME} <${this.PASSWORD_RESET_EMAIL_FROM}>`,
                    to: [normalizedEmail], subject, text, html,
                }),
            });
            if (!response.ok) throw new Error(this._formatProviderError('Resend', response.status, await this._readProviderErrorText(response)));
            const data = await response.json().catch(() => null);
            return { provider: 'resend', messageId: data?.id ?? null };
        }
        return { provider: 'console' };
    }

    async sendStoreHubOwnerVerificationLink({ email, token, businessName }) {
        const verificationUrl = new URL('/store-hub/verify-owner', this.CLIENT_ORIGIN);
        verificationUrl.searchParams.set('token', String(token));
        verificationUrl.searchParams.set('business', String(businessName ?? ''));
        return this._sendEmailVerificationEmail({
            email,
            verificationUrl: verificationUrl.toString(),
            expiresSeconds: 24 * 60 * 60,
        });
    }

    async sendStoreHubOwnerRecoveryCode({ email, code, businessName }) {
        return this._sendOtpEmail({ email, code, purpose: 'store_hub_recovery_code', businessName });
    }

    async sendStoreHubManagerSetupCode({ email, code, businessName }) {
        return this._sendOtpEmail({ email, code, purpose: 'store_hub_manager_setup', businessName });
    }

    async _sendPasswordResetEmail({ email, resetUrl, expiresSeconds }) {
        const normalizedEmail = String(email ?? '').trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
            throw new Error('Password reset email recipient is invalid');
        }

        if (this.ALPHA_EMAIL_MODE === 'console') {
            return { provider: 'console' };
        }
        this._assertExternalDeliveryConfigured('Password reset email delivery');

        const requiresAllowlist = this.ALPHA_EMAIL_MODE === 'allowlist';
        const allowsExternalDelivery = requiresAllowlist || ['live', 'production'].includes(this.ALPHA_EMAIL_MODE);

        if (!allowsExternalDelivery) {
            throw new Error('Alpha email delivery is disabled until a safe mode is configured');
        }

        if (requiresAllowlist && this.ALPHA_EMAIL_ALLOWLIST.length === 0) {
            throw new Error('Alpha email allowlist is required for external delivery');
        }

        if (requiresAllowlist && !this.ALPHA_EMAIL_ALLOWLIST.includes(normalizedEmail)) {
            throw new Error('Password reset recipient is not allowlisted for Alpha email delivery');
        }

        if (typeof fetch !== 'function') {
            throw new Error('Global fetch is not available in this Node runtime');
        }

        const expiresMinutes = Math.max(1, Math.ceil(expiresSeconds / 60));
        const { subject, text, html } = buildPasswordResetEmail({ resetUrl, expiresMinutes });

        const isSendGridProvider = [
            'sendgrid', 'twilio', 'twilio-sendgrid', 'twilio_sendgrid',
        ].includes(this.PASSWORD_RESET_EMAIL_PROVIDER);

        if (isSendGridProvider) {
            const effectiveSendGridKey = this.SENDGRID_API_KEY || this.TWILIO_SENDGRID_API_KEY;
            if (!effectiveSendGridKey) {
                throw new Error('SENDGRID_API_KEY or TWILIO_SENDGRID_API_KEY is required for sendgrid/twilio provider');
            }

            const response = await fetch('https://api.sendgrid.com/v3/mail/send', {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${effectiveSendGridKey}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    personalizations: [{ to: [{ email: normalizedEmail }] }],
                    from: { email: this.PASSWORD_RESET_EMAIL_FROM, name: this.PASSWORD_RESET_EMAIL_FROM_NAME },
                    subject,
                    content: [
                        { type: 'text/plain', value: text },
                        { type: 'text/html', value: html },
                    ],
                }),
            });

            if (!response.ok) {
                const errorText = await this._readProviderErrorText(response);
                throw new Error(this._formatProviderError('SendGrid', response.status, errorText));
            }
            const messageId = response.headers.get('x-message-id') ?? null;
            return { provider: 'sendgrid', messageId };
        }

        if (this.PASSWORD_RESET_EMAIL_PROVIDER === 'resend') {
            if (!this.RESEND_API_KEY) throw new Error('RESEND_API_KEY is required for resend provider');

            const from = `${this.PASSWORD_RESET_EMAIL_FROM_NAME} <${this.PASSWORD_RESET_EMAIL_FROM}>`;
            const response = await fetch('https://api.resend.com/emails', {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${this.RESEND_API_KEY}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ from, to: [normalizedEmail], subject, text, html }),
            });

            if (!response.ok) {
                const errorText = await this._readProviderErrorText(response);
                throw new Error(this._formatProviderError('Resend', response.status, errorText));
            }
            const data = await response.json().catch(() => null);
            return { provider: 'resend', messageId: data?.id ?? null };
        }

        return { provider: 'console' };
    }

    async _readProviderErrorText(response) {
        if (!response || typeof response.text !== 'function') return '';
        try {
            return await response.text();
        } catch {
            return '';
        }
    }

    _formatProviderError(providerName, statusCode, rawBody) {
        const messages = [];
        const body = String(rawBody ?? '').trim();
        if (body) {
            try {
                const parsed = JSON.parse(body);
                if (Array.isArray(parsed?.errors)) {
                    for (const err of parsed.errors) {
                        if (typeof err === 'string') messages.push(err);
                        else if (err && typeof err.message === 'string') {
                            const parts = [err.message];
                            if (err.field) parts.push(`(field=${err.field})`);
                            if (err.help) parts.push(`(help=${err.help})`);
                            messages.push(parts.join(' '));
                        }
                    }
                } else if (parsed && typeof parsed.message === 'string') {
                    messages.push(parsed.message);
                } else if (parsed && typeof parsed.error === 'string') {
                    messages.push(parsed.error);
                } else {
                    messages.push(body);
                }
            } catch {
                messages.push(body.length > 300 ? `${body.slice(0, 300)}...` : body);
            }
        }
        const detail = messages.length > 0 ? messages.join(' | ') : 'Unknown provider error';
        const hints = [];
        if (String(providerName).toLowerCase() === 'sendgrid') {
            if (statusCode === 401) {
                if (/credits|quota|maximum|exceeded/i.test(detail)) {
                    hints.push('ACTION: SendGrid free-tier credits are exhausted. Upgrade your SendGrid plan at https://app.sendgrid.com/settings/billing or switch PASSWORD_RESET_EMAIL_PROVIDER to "resend" / "console".');
                } else {
                    hints.push('ACTION: Verify SENDGRID_API_KEY is valid, not revoked, and has Mail Send permission. Check https://app.sendgrid.com/settings/api_keys');
                }
            } else if (statusCode === 403) {
                hints.push('ACTION: SendGrid sender address is not verified. Go to https://app.sendgrid.com/settings/sender_auth and verify the from domain or use Single Sender Verification for PASSWORD_RESET_EMAIL_FROM.');
            } else if (statusCode === 429) {
                hints.push('ACTION: SendGrid rate limits hit. Retry after the backoff window, or raise the per-second quota in SendGrid.');
            } else if (statusCode >= 500) {
                hints.push('ACTION: SendGrid service issue. Check https://status.sendgrid.com and retry later.');
            }
        } else if (String(providerName).toLowerCase() === 'resend') {
            if (statusCode === 401) {
                hints.push('ACTION: Verify RESEND_API_KEY is valid and not expired. Check https://resend.com/api-keys');
            } else if (statusCode === 403) {
                hints.push('ACTION: Resend sending domain is not verified. Add and verify the domain at https://resend.com/domains.');
            }
        }
        if (hints.length === 0 && statusCode >= 400 && statusCode < 500) {
            hints.push('ACTION: Review provider credentials, sender verification, and account status in the provider dashboard.');
        }
        return hints.length > 0
            ? `${providerName} error (${statusCode}): ${detail} ${hints.join(' ')}`
            : `${providerName} error (${statusCode}): ${detail}`;
    }
}

module.exports = { AuthService, AuthServiceError };
