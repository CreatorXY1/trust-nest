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

class AuthServiceError extends Error {
    constructor(message, status = 500) {
        super(message);
        this.status = status;
    }
}

class AuthService {
    constructor({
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
        ALPHA_EMAIL_MODE = 'disabled',
        ALPHA_EMAIL_ALLOWLIST = [],
        PROFILE_AVATAR_MAX_FILE_SIZE_BYTES,
        normalizeAdminRole,
    }) {
        this.userRepository = userRepository;
        this.bcrypt = bcrypt;
        this.crypto = crypto;
        this.uuid = uuid;
        this.redis = redis;
        this.signToken = signToken;
        this.normalizeEmail = normalizeEmail;
        this.hashResetToken = hashResetToken;
        this.resetTokenKey = resetTokenKey;
        this.resetUserKey = resetUserKey;
        this.resetUsedKey = resetUsedKey;
        this.sanitizeText = sanitizeText;
        this.USER_PUBLIC_SELECT = USER_PUBLIC_SELECT;
        this.formatError = formatError;
        this.mapDbError = mapDbError;
        this.isDateDue = isDateDue;
        this.finalizeAccountDeletion = finalizeAccountDeletion;
        this.accountDeletionInfo = accountDeletionInfo;
        this.getDeletionScheduleDate = getDeletionScheduleDate;
        this.uploadFile = uploadFile;
        this.SALT_ROUNDS = SALT_ROUNDS;
        this.CLIENT_ORIGIN = CLIENT_ORIGIN;
        this.SERVER_URL = SERVER_URL;
        this.GOOGLE_CLIENT_ID = GOOGLE_CLIENT_ID;
        this.GOOGLE_CLIENT_SECRET = GOOGLE_CLIENT_SECRET;
        this.ADMIN_BOOTSTRAP_KEY = ADMIN_BOOTSTRAP_KEY;
        this.ADMIN_COMPANY_EMAIL_DOMAIN = ADMIN_COMPANY_EMAIL_DOMAIN;
        this.ADMIN_DEPARTMENT_VALUES = ADMIN_DEPARTMENT_VALUES;
        this.ACCOUNT_DELETION_GRACE_DAYS = ACCOUNT_DELETION_GRACE_DAYS;
        this.PASSWORD_RESET_TTL_SECONDS = PASSWORD_RESET_TTL_SECONDS;
        this.PASSWORD_RESET_USED_TTL_SECONDS = PASSWORD_RESET_USED_TTL_SECONDS;
        this.PASSWORD_RESET_EMAIL_PROVIDER = PASSWORD_RESET_EMAIL_PROVIDER;
        this.PASSWORD_RESET_EMAIL_FROM = PASSWORD_RESET_EMAIL_FROM;
        this.PASSWORD_RESET_EMAIL_FROM_NAME = PASSWORD_RESET_EMAIL_FROM_NAME;
        this.SENDGRID_API_KEY = SENDGRID_API_KEY;
        this.TWILIO_SENDGRID_API_KEY = TWILIO_SENDGRID_API_KEY;
        this.RESEND_API_KEY = RESEND_API_KEY;
        this.ALPHA_EMAIL_MODE = String(ALPHA_EMAIL_MODE ?? 'disabled').trim().toLowerCase();
        this.ALPHA_EMAIL_ALLOWLIST = (Array.isArray(ALPHA_EMAIL_ALLOWLIST)
            ? ALPHA_EMAIL_ALLOWLIST
            : String(ALPHA_EMAIL_ALLOWLIST ?? '').split(','))
            .map((value) => String(value).trim().toLowerCase())
            .filter(Boolean);
        this.PROFILE_AVATAR_MAX_FILE_SIZE_BYTES = PROFILE_AVATAR_MAX_FILE_SIZE_BYTES;
        this.normalizeAdminRole = normalizeAdminRole;
    }

    validateRegistrationPayload(data = {}, normalizedAccountType) {
        const name = String(data.name ?? '').trim();
        const email = String(data.email ?? '').trim();
        const password = String(data.password ?? '');
        const isSellerRegistration = normalizedAccountType !== 'buyer';

        if (!name || !email || !password) {
            throw new AuthServiceError('Name, email, and password are required', 400);
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            throw new AuthServiceError('Please enter a valid email address', 400);
        }
        if (password.length < 8) {
            throw new AuthServiceError('Password must be at least 8 characters', 400);
        }
        if (!isSellerRegistration) {
            return;
        }

        if (!String(data.storeName ?? '').trim()) {
            throw new AuthServiceError('Store or brand name is required for seller registration', 400);
        }
        if (!String(data.businessType ?? '').trim()) {
            throw new AuthServiceError('Business type is required for seller registration', 400);
        }
        if (!String(data.businessAddress ?? '').trim()) {
            throw new AuthServiceError('Business address is required for seller registration', 400);
        }
        if (!String(data.businessCity ?? '').trim()) {
            throw new AuthServiceError('Business city is required for seller registration', 400);
        }
        if (!String(data.businessCountry ?? '').trim()) {
            throw new AuthServiceError('Business country is required for seller registration', 400);
        }

        const hasVerificationDocument = [
            data.governmentIdNumber,
            data.businessRegistrationNumber,
            data.taxIdentificationNumber,
        ].some((value) => String(value ?? '').trim());

        if (!hasVerificationDocument) {
            throw new AuthServiceError('Provide at least one verification number for seller registration', 400);
        }
        if (!String(data.payoutMethod ?? '').trim()) {
            throw new AuthServiceError('Payout method is required for seller registration', 400);
        }
        if (!String(data.payoutAccount ?? '').trim()) {
            throw new AuthServiceError('Payout account details are required for seller registration', 400);
        }
        if (!String(data.preferredCurrency ?? '').trim()) {
            throw new AuthServiceError('Preferred currency is required for seller registration', 400);
        }
    }

    // ── Registration ─────────────────────────────────────

    async register(data) {
        const {
            name, email, password, phone,
            accountType, role, sellerType,
            businessType, storeName, businessAddress, businessCity, businessCountry,
            governmentIdNumber, businessRegistrationNumber, taxIdentificationNumber,
            payoutMethod, payoutAccount, preferredCurrency,
        } = data;

        const normalizedAccountType = normalizeAccountType(accountType ?? role ?? sellerType);
        const accountRole = normalizedAccountType === 'buyer' ? 'buyer' : 'seller';
        const normalizedSellerType = normalizedAccountType === 'buyer' ? null : 'business';
        this.validateRegistrationPayload(data, normalizedAccountType);

        const normalizedEmail = this.normalizeEmail(email);
        const exists = await this.userRepository.emailExists(normalizedEmail);
        if (exists) {
            throw new AuthServiceError('An account with this email already exists', 409);
        }

        const hash = await this.bcrypt.hash(password, this.SALT_ROUNDS);
        const payload = {
            role: accountRole,
            seller_type: normalizedSellerType,
            business_type: this.sanitizeText(businessType, 80),
            store_name: this.sanitizeText(storeName, 120),
            business_address: this.sanitizeText(businessAddress, 240),
            business_city: this.sanitizeText(businessCity, 120),
            business_country: this.sanitizeText(businessCountry, 120),
            government_id_number: this.sanitizeText(governmentIdNumber, 120),
            business_registration_number: this.sanitizeText(businessRegistrationNumber, 120),
            tax_identification_number: this.sanitizeText(taxIdentificationNumber, 120),
            payout_method: this.sanitizeText(payoutMethod, 80),
            payout_account: this.sanitizeText(payoutAccount, 160),
            preferred_currency: this.sanitizeText(preferredCurrency, 12)?.toUpperCase() ?? null,
        };

        const qualification = evaluateSellerQualification(payload, this.sanitizeText);
        const sellerOnboardingStep = accountRole === 'seller' ? qualification.step : 1;
        const sellerOnboardingCompleted = accountRole === 'seller' ? qualification.completed : false;
        const sellerCanSell = accountRole === 'seller' ? qualification.canSell : false;

        const user = await this.userRepository.createUser({
            id: this.uuid(),
            name: String(name).trim(),
            email: normalizedEmail,
            passwordHash: hash,
            phone: this.sanitizeText(phone, 40),
            role: accountRole,
            sellerType: normalizedSellerType,
            sellerOnboardingStep,
            sellerOnboardingCompleted,
            sellerCanSell,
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
            verificationStatus: 'UNVERIFIED',
        }, this.USER_PUBLIC_SELECT);

        return {
            token: this.signToken(user),
            user,
            onboarding: accountRole === 'seller' ? evaluateSellerQualification(user, this.sanitizeText) : null,
        };
    }

    // ── Login ────────────────────────────────────────────

    async login({ email, password }) {
        if (!email || !password) {
            throw new AuthServiceError('Email and password are required', 400);
        }

        const normalizedEmail = this.normalizeEmail(email);
        const user = await this.userRepository.findByEmailWithPassword(normalizedEmail, this.USER_PUBLIC_SELECT);
        if (!user) {
            throw new AuthServiceError('Invalid email or password', 401);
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
            throw new AuthServiceError('Invalid email or password', 401);
        }

        const { password_hash: _, ...safe } = user;
        return {
            token: this.signToken(safe),
            user: safe,
            onboarding: String(safe.role).toLowerCase() === 'seller' ? evaluateSellerQualification(safe, this.sanitizeText) : null,
        };
    }

    // ── Get Me ───────────────────────────────────────────

    async getMe(userId) {
        const user = await this.userRepository.findById(userId, this.USER_PUBLIC_SELECT);
        if (!user) {
            throw new AuthServiceError('User not found', 404);
        }
        return {
            user,
            onboarding: String(user.role).toLowerCase() === 'seller' ? evaluateSellerQualification(user, this.sanitizeText) : null,
        };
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
            const normalizedDepartment = normalizeAdminDepartment(department, 'TECHNOLOGY_AND_DEVELOPMENT', this.ADMIN_DEPARTMENT_VALUES);

            const user = await this.userRepository.createBootstrapAdmin({
                id: this.uuid(),
                name: String(name).trim(),
                email: normalizedEmail,
                passwordHash,
                employeeId: this.sanitizeText(employeeId, 80),
                department: this.sanitizeText(normalizedDepartment, 120),
            }, this.USER_PUBLIC_SELECT, client);

            return {
                token: this.signToken(user),
                user,
                message: 'Bootstrap admin created successfully.',
            };
        });
    }

    // ── Admin Registration (Invite Code) ─────────────────

    async registerAdmin({ name, email, password, inviteCode, employeeId, department, birthdate, age, sex, fullAddress }) {
        if (!name || !email || !password || !inviteCode || !department || !birthdate || !age || !sex || !fullAddress) {
            throw new AuthServiceError('Name, company email, password, department, birthdate, age, sex, full address, and invite code are required', 400);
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
        const normalizedDepartment = normalizeAdminDepartment(department, '', this.ADMIN_DEPARTMENT_VALUES);
        if (!normalizedDepartment) {
            throw new AuthServiceError('Please select a valid department', 400);
        }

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

            const inviteRole = this.normalizeAdminRole(invite.admin_role, 'AUDIT_VIEWER');
            const inviteDepartment = normalizeAdminDepartment(invite.invite_department, 'TECHNOLOGY_AND_DEVELOPMENT', this.ADMIN_DEPARTMENT_VALUES);
            if (inviteDepartment !== normalizedDepartment) {
                throw new AuthServiceError(`Access code is for ${inviteDepartment} department. Select the matching department.`, 400);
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
                adminRole: inviteRole,
                employeeId: this.sanitizeText(employeeId, 80),
                department: this.sanitizeText(inviteDepartment, 120),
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

    async forgotPassword({ email }) {
        if (!email?.trim()) {
            throw new AuthServiceError('Email is required', 400);
        }

        const normalizedEmail = this.normalizeEmail(email);
        const user = await this.userRepository.findByEmailWithPassword(normalizedEmail, 'id, email');

        const response = {
            message: 'If an account exists, password reset instructions have been sent.',
        };
        const isDevelopment = (process.env.NODE_ENV ?? 'development') !== 'production';

        if (user) {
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

            const resetUrl = `${this.CLIENT_ORIGIN}/reset-password?token=${encodeURIComponent(resetToken)}`;
            let sentByEmail = false;

            try {
                const result = await this._sendPasswordResetEmail({
                    email: user.email,
                    resetUrl,
                    expiresSeconds: this.PASSWORD_RESET_TTL_SECONDS,
                });
                sentByEmail = result.provider !== 'console';
                if (sentByEmail) {
                    console.log(`[Auth] Password reset email sent via ${result.provider}${result.messageId ? ' with provider message id' : ''}`);
                }
            } catch (emailErr) {
                const details = this.formatError(emailErr);
                console.error('[ForgotPasswordEmail]', details);
            }

            if (!sentByEmail) {
                console.log('[Auth] Password reset prepared without external delivery.');
                if (isDevelopment) {
                    response.resetToken = resetToken;
                    response.resetUrl = resetUrl;
                    response.expiresInSeconds = this.PASSWORD_RESET_TTL_SECONDS;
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
        if (newPassword.length < 8) {
            throw new AuthServiceError('Password must be at least 8 characters', 400);
        }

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

        return { success: true, message: 'Password has been reset successfully' };
    }

    // ── Change Password ──────────────────────────────────

    async changePassword(userId, { currentPassword, newPassword }) {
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
        return { success: true };
    }

    // ── Profile Update ───────────────────────────────────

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
        const nextPreferredCurrency = nextPreferredCurrencyRaw !== undefined
            ? (this.sanitizeText(nextPreferredCurrencyRaw, 12)?.toUpperCase() ?? null)
            : existing.preferred_currency;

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
            onboarding: String(user.role).toLowerCase() === 'seller' ? evaluateSellerQualification(user, this.sanitizeText) : null,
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
            onboarding: String(user.role).toLowerCase() === 'seller' ? evaluateSellerQualification(user, this.sanitizeText) : null,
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
            onboarding: String(user.role).toLowerCase() === 'seller' ? evaluateSellerQualification(user, this.sanitizeText) : null,
        };
    }

    // ── Seller Onboarding ────────────────────────────────

    async getSellerOnboarding(userId) {
        const user = await this.userRepository.findById(userId, this.USER_PUBLIC_SELECT);
        if (!user) {
            throw new AuthServiceError('User not found', 404);
        }
        const onboarding = evaluateSellerQualification(user, this.sanitizeText);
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
                : existing.preferred_currency,
        };

        const onboarding = evaluateSellerQualification(payload, this.sanitizeText);

        const user = await this.userRepository.updateSellerOnboarding(userId, {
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
        }, this.USER_PUBLIC_SELECT);

        return {
            token: this.signToken(user),
            user,
            onboarding: evaluateSellerQualification(user, this.sanitizeText),
        };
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

        const state = this.crypto.randomBytes(32).toString('hex');
        const stateData = {
            portal,
            timestamp: Date.now(),
            nonce: this.crypto.randomBytes(16).toString('hex'),
            userAgent: reqContext.userAgent,
            ip: reqContext.ip,
        };

        await this.redis.setex(`oauth_state:${state}`, 600, JSON.stringify(stateData));

        const googleAuthUrl = buildGoogleAuthUrl(state, {
            GOOGLE_CLIENT_ID: this.GOOGLE_CLIENT_ID,
            SERVER_URL: this.SERVER_URL,
        });

        console.log(`[GoogleAuth] OAuth initiated successfully for ${portal} portal from IP: ${reqContext.ip}`);

        return { type: 'redirect', url: googleAuthUrl };
    }

    async handleGoogleCallback(code, state, error, reqContext) {
        let portal = 'buyer';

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
            let stateData;
            try {
                stateData = await this._validateOAuthState(state);
                portal = stateData.portal || 'buyer';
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
            let user, token, isNewUser;
            try {
                const result = await this._handleGoogleUser(googleProfile, portal);
                user = result.user;
                token = result.token;
                isNewUser = result.isNewUser;
            } catch (userError) {
                logGoogleOAuthError('OAuth Callback - User Account Handling', userError, reqContext);
                throw userError;
            }

            const actionType = isNewUser ? 'created' : 'linked';
            console.log(`[GoogleAuth] Successfully ${actionType} ${user.role} account for ${user.email} via Google OAuth (Portal: ${portal}, IP: ${reqContext.ip})`);

            verifyDataMinimizationCompliance(user);
            await this._ensureOAuthDataCleanup(state, null);

            const redirectParams = new URLSearchParams({
                token: token,
                portal: portal,
            });
            return { type: 'redirect', url: `${this.CLIENT_ORIGIN}/auth/callback?${redirectParams.toString()}` };

        } catch (err) {
            const errorResponse = createGoogleOAuthErrorResponse(err, portal, 'oauth_callback');
            logGoogleOAuthError('OAuth Callback - Final Error Handler', err, reqContext);

            if (state) {
                try {
                    const stateData = await this.redis.get(`oauth_state:${state}`);
                    if (stateData) {
                        const parsed = JSON.parse(stateData);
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

            return { type: 'redirect', url: `${this.CLIENT_ORIGIN}/login?${errorParams.toString()}` };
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

            console.log('[GoogleAuth] Profile data minimized - only storing essential fields (id, email, name, picture)');
            return { id: profileData.id, email: profileData.email, name: profileData.name, picture: profileData.picture || null };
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

    async _handleGoogleUser(googleProfile, portal) {
        const { id: googleId, email, name, picture } = googleProfile;
        const normalizedEmail = this.normalizeEmail(email);

        if (!googleId || !email || !name) throw new Error('Incomplete Google profile information received');
        if (!email.includes('@') || email.length > 254) throw new Error('Invalid email address format received from Google');
        if (name.length > 100 || name.trim().length === 0) throw new Error('Invalid name field received from Google profile');

        return await this.userRepository.withTransaction(async (client) => {
            let user = await this.userRepository.findByEmailForOAuth(normalizedEmail, client);

            if (user) {
                if (user.deleted_at) throw new Error('This account has been permanently deleted and cannot be accessed.');
                if (this.isDateDue(user.deletion_scheduled_for)) {
                    await this.finalizeAccountDeletion(user.id);
                    throw new Error('This account has been permanently deleted after the 30-day recovery window.');
                }

                if (!isPortalMatchUser(portal, user)) {
                    const correctPortal = getCorrectPortal(user);
                    const roleDescription = getRoleDescription(user.role, user.seller_type);
                    throw new Error(`This ${roleDescription} account belongs to the ${correctPortal} portal. Please sign in at the ${correctPortal} portal instead.`);
                }

                if (user.google_id && user.google_id !== googleId) {
                    throw new Error('This email is already linked to a different Google account. Please use the correct Google account or contact support.');
                }

                if (!user.google_id) {
                    await this.userRepository.linkGoogleId(user.id, googleId, client);
                    user.google_id = googleId;
                }

                const updatedAvatarUrl = await this._handleProfilePictureUpdate(client, user.id, user.avatar_url, picture, false);
                user.avatar_url = updatedAvatarUrl;

                const token = this.signToken(user);
                return { user, token, isNewUser: false };

            } else {
                const role = getPortalRole(portal);
                const sellerType = getSellerTypeForPortal(portal);
                const userId = this.uuid();

                user = await this.userRepository.createGoogleUser({
                    id: userId,
                    name: name.trim().slice(0, 100),
                    email: normalizedEmail,
                    role,
                    sellerType,
                    googleId,
                }, client);

                const updatedAvatarUrl = await this._handleProfilePictureUpdate(client, user.id, null, picture, true);
                user.avatar_url = updatedAvatarUrl;

                if (!user.avatar_url) {
                    user.avatar_url = getDefaultProfilePictureUrl(user);
                    await this.userRepository.updateProfilePicture(user.id, user.avatar_url, client);
                }

                const token = this.signToken(user);
                console.log(`[GoogleAuth] Created new ${role} account for ${normalizedEmail} via Google OAuth`);
                return { user, token, isNewUser: true };
            }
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

    async _sendPasswordResetEmail({ email, resetUrl, expiresSeconds }) {
        const normalizedEmail = String(email ?? '').trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
            throw new Error('Password reset email recipient is invalid');
        }

        if (this.ALPHA_EMAIL_MODE === 'console') {
            return { provider: 'console' };
        }

        if (this.ALPHA_EMAIL_MODE !== 'allowlist') {
            throw new Error('Alpha email delivery is disabled until a safe mode is configured');
        }

        if (this.ALPHA_EMAIL_ALLOWLIST.length === 0) {
            throw new Error('Alpha email allowlist is required for external delivery');
        }

        if (!this.ALPHA_EMAIL_ALLOWLIST.includes(normalizedEmail)) {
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
                const errorText = await response.text().catch(() => '');
                throw new Error(`SendGrid error (${response.status}): ${errorText || 'Unknown error'}`);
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
                const errorText = await response.text().catch(() => '');
                throw new Error(`Resend error (${response.status}): ${errorText || 'Unknown error'}`);
            }
            const data = await response.json().catch(() => null);
            return { provider: 'resend', messageId: data?.id ?? null };
        }

        return { provider: 'console' };
    }
}

module.exports = { AuthService, AuthServiceError };
