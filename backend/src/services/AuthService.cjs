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
        EMAIL_VERIFICATION_TTL_SECONDS = 86400,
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
        businessRepository,
        sellerMembershipService,
        SELLER_CLIENT_ORIGIN,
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
        this.businessRepository = businessRepository;
        this.sellerMembershipService = sellerMembershipService;
    }

    getPortalClientOrigin(portal) {
        return portal === 'seller' ? this.SELLER_CLIENT_ORIGIN : this.CLIENT_ORIGIN;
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
        if (password.length < 8 || (isSellerRegistration && (!/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password)))) {
            throw new AuthServiceError('Password must be at least 8 characters and include upper-case, lower-case, and a number', 400);
        }
        if (data.confirmPassword !== undefined && password !== String(data.confirmPassword)) {
            throw new AuthServiceError('Password confirmation does not match', 400);
        }
        if (!isSellerRegistration || invitation) {
            return;
        }
    }

    // ── Registration ─────────────────────────────────────

    async register(data) {
        const {
            name, firstName, middleName, lastName, email, password, confirmPassword, phone,
            accountType, role, sellerType,
            businessType, storeName, businessAddress, businessCity, businessCountry,
            governmentIdNumber, businessRegistrationNumber, taxIdentificationNumber,
            payoutMethod, payoutAccount, preferredCurrency,
            portal, sellerInvitationToken,
        } = data;

        const normalizedAccountType = normalizeAccountType(accountType ?? role ?? sellerType);
        const accountRole = normalizedAccountType === 'buyer' ? 'buyer' : 'seller';
        const normalizedSellerType = normalizedAccountType === 'buyer' ? null : 'business';
        const invitationToken = String(sellerInvitationToken ?? '').trim();
        const isInvitationRegistration = accountRole === 'seller' && Boolean(invitationToken);

        if (accountRole === 'seller' && String(portal ?? '').trim().toLowerCase() !== 'seller') {
            throw new AuthServiceError('Seller registration is available through the Seller Portal.', 400);
        }
        if (accountRole === 'buyer' && String(portal ?? '').trim().toLowerCase() === 'seller') {
            throw new AuthServiceError('Buyer registration is available through the buyer portal.', 400);
        }
        this.validateRegistrationPayload(data, normalizedAccountType, { invitation: isInvitationRegistration });

        if (accountRole === 'seller' && preferredCurrency !== undefined
            && String(preferredCurrency).trim().toUpperCase() !== 'PHP') {
            throw new AuthServiceError('TrustNest seller registration is fixed to PHP.', 400);
        }

        if (accountRole === 'seller' && (!this.businessRepository || !this.sellerMembershipService)) {
            throw new AuthServiceError('Seller business membership is not configured.', 503);
        }

        const normalizedEmail = this.normalizeEmail(email);
        const hash = await this.bcrypt.hash(password, this.SALT_ROUNDS);
        const payload = {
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
            preferred_currency: accountRole === 'seller' ? 'PHP' : this.sanitizeText(preferredCurrency, 12)?.toUpperCase() ?? null,
        };
        const normalizedFirstName = this.sanitizeText(firstName, 80);
        const normalizedMiddleName = this.sanitizeText(middleName, 80);
        const normalizedLastName = this.sanitizeText(lastName, 80);
        const accountName = accountRole === 'seller'
            ? [normalizedFirstName, normalizedMiddleName, normalizedLastName].filter(Boolean).join(' ')
            : String(name).trim();

        const user = await this.userRepository.withTransaction(async (client) => {
            if (await this.userRepository.emailExistsInTransaction(normalizedEmail, client)) {
                throw new AuthServiceError('An account with this email already exists', 409);
            }

            let invitation = null;
            if (isInvitationRegistration) {
                const tokenHash = this.crypto.createHash('sha256').update(invitationToken).digest('hex');
                invitation = await this.businessRepository.findPendingInvitationByTokenHash(tokenHash, client);
                if (!invitation || this.normalizeEmail(invitation.email) !== normalizedEmail) {
                    throw new AuthServiceError('Invalid or expired seller invitation.', 400);
                }
            }

            const createdUser = await this.userRepository.createUser({
                id: this.uuid(),
                name: accountName,
                firstName: normalizedFirstName,
                middleName: normalizedMiddleName,
                lastName: normalizedLastName,
                email: normalizedEmail,
                passwordHash: hash,
                phone: this.sanitizeText(phone, 40),
                role: accountRole,
                sellerType: normalizedSellerType,
                sellerOnboardingStep: isInvitationRegistration ? 1 : (accountRole === 'seller' ? 2 : 1),
                sellerOnboardingCompleted: false,
                sellerCanSell: false,
                businessType: isInvitationRegistration ? null : null,
                storeName: null,
                businessAddress: null,
                businessCity: null,
                businessCountry: null,
                governmentIdNumber: null,
                businessRegistrationNumber: null,
                taxIdentificationNumber: null,
                payoutMethod: null,
                payoutAccount: null,
                preferredCurrency: accountRole === 'seller' ? 'PHP' : payload.preferred_currency,
                emailVerificationStatus: 'PENDING',
                phoneVerificationStatus: 'UNVERIFIED',
                verificationStatus: 'UNVERIFIED',
            }, this.USER_PUBLIC_SELECT, client);

            if (accountRole === 'seller') {
                if (isInvitationRegistration) {
                    const accepted = await this.businessRepository.acceptInvitation({
                        invitationId: invitation.invitation_id,
                        userId: createdUser.id,
                        email: normalizedEmail,
                    }, client);
                    if (!accepted) throw new AuthServiceError('Seller invitation is no longer available.', 409);
                }
            }

            return createdUser;
        });

        if (accountRole !== 'seller') {
            return { token: this.signToken(user), user, onboarding: null };
        }

        const emailVerification = await this.requestEmailVerification(user.id);
        const sellerState = isInvitationRegistration ? await this._getSellerState(user.id) : null;
        return {
            ...this._sellerSession(user, sellerState),
            accountCreated: true,
            emailVerificationRequired: true,
            emailVerification,
            onboarding: isInvitationRegistration ? this._sellerOnboarding(user, sellerState) : {
                canSell: false,
                step: 2,
                completed: false,
                status: 'ACCOUNT_CREATED',
            },
        };
    }

    // ── Login ────────────────────────────────────────────

    async login({ email, password, portal = 'buyer' }) {
        if (!email || !password) {
            throw new AuthServiceError('Email and password are required', 400);
        }

        const normalizedPortal = String(portal ?? 'buyer').trim().toLowerCase();
        if (!['buyer', 'seller'].includes(normalizedPortal)) {
            throw new AuthServiceError('Invalid portal specified.', 400);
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
        const role = String(safe.role ?? '').toLowerCase();
        if (normalizedPortal === 'seller' && role !== 'seller') {
            throw new AuthServiceError('This account belongs to the buyer portal. Please sign in there instead.', 403);
        }
        if (normalizedPortal === 'buyer' && role !== 'buyer' && role !== 'admin') {
            const correctPortal = role === 'seller' ? 'seller' : 'admin';
            throw new AuthServiceError(`This account belongs to the ${correctPortal} portal. Please sign in there instead.`, 403);
        }
        if (normalizedPortal === 'seller') {
            return this._sellerSession(safe, await this._getOptionalSellerState(safe.id));
        }

        return { token: this.signToken(safe), user: safe, onboarding: null };
    }

    // ── Get Me ───────────────────────────────────────────

    async getMe(userId, requestedBusinessId = null) {
        const user = await this.userRepository.findById(userId, this.USER_PUBLIC_SELECT);
        if (!user) {
            throw new AuthServiceError('User not found', 404);
        }
        if (String(user.role).toLowerCase() === 'seller') {
            const state = requestedBusinessId
                ? await this._getSellerState(userId, requestedBusinessId)
                : await this._getOptionalSellerState(userId);
            return { user, sellerContext: state?.publicContext ?? null, onboarding: this._sellerOnboarding(user, state) };
        }
        return { user, onboarding: null };
    }

    async selectSellerBusiness(userId, businessId) {
        if (!businessId || typeof businessId !== 'string') {
            throw new AuthServiceError('A business ID is required.', 400);
        }
        const user = await this.userRepository.findById(userId, this.USER_PUBLIC_SELECT);
        if (!user) throw new AuthServiceError('User not found', 404);
        if (String(user.role).toLowerCase() !== 'seller') {
            throw new AuthServiceError('Seller access required.', 403);
        }
        return this._sellerSession(user, await this._getSellerState(userId, businessId));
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

    async requestEmailVerification(userId) {
        const user = await this.userRepository.findById(userId, this.USER_PUBLIC_SELECT);
        if (!user) throw new AuthServiceError('User not found', 404);
        if (user.email_verified_at || String(user.email_verification_status ?? '').toUpperCase() === 'VERIFIED') {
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
        try {
            const result = await this._sendEmailVerificationEmail({
                email: user.email,
                verificationUrl,
                expiresSeconds: this.EMAIL_VERIFICATION_TTL_SECONDS,
            });
            sentByEmail = result.provider !== 'console';
            if (sentByEmail) console.log(`[Auth] Email verification sent via ${result.provider}${result.messageId ? ' with provider message id' : ''}`);
        } catch (emailError) {
            console.error('[EmailVerificationDelivery]', this.formatError(emailError));
        }

        const response = {
            verified: false,
            sent: sentByEmail,
            message: sentByEmail
                ? 'Verification instructions have been sent to your email address.'
                : 'Email verification is pending. Configure the approved email delivery provider and request a new link.',
        };
        if ((process.env.NODE_ENV ?? 'development') !== 'production' && !sentByEmail) {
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

    async forgotPassword({ email, portal = 'buyer' }) {
        if (!email?.trim()) {
            throw new AuthServiceError('Email is required', 400);
        }

        const normalizedPortal = String(portal ?? 'buyer').trim().toLowerCase();
        if (!['buyer', 'seller'].includes(normalizedPortal)) {
            throw new AuthServiceError('Invalid portal specified.', 400);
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

            const resetPath = normalizedPortal === 'seller' ? '/seller/reset-password' : '/reset-password';
            const resetUrl = `${this.getPortalClientOrigin(normalizedPortal)}${resetPath}?token=${encodeURIComponent(resetToken)}`;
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

            if (payload.role === 'seller' && this.businessRepository) {
                const memberships = await this.businessRepository.findActiveMembershipsForUser(userId, client);
                if (!memberships.length) {
                    const business = await this.businessRepository.createBusiness({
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

        let intendedEmail = null;
        if (portal === 'seller') {
            intendedEmail = this.normalizeEmail(reqContext?.companyEmail);
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(intendedEmail)) {
                const error = new Error('Enter your company email before continuing with Google sign-in.');
                const errorResponse = createGoogleOAuthErrorResponse(error, portal, 'oauth_init');
                return { type: 'error', status: 400, body: errorResponse };
            }
            const identity = await this.businessRepository?.findSellerIdentityByEmail(intendedEmail);
            if (!identity?.memberships?.length && !identity?.invitations?.length) {
                const error = new Error('That company email is not authorized for a TrustNest seller business.');
                const errorResponse = createGoogleOAuthErrorResponse(error, portal, 'oauth_init');
                return { type: 'error', status: 403, body: errorResponse };
            }
        }

        const state = this.crypto.randomBytes(32).toString('hex');
        const stateData = {
            portal,
            ...(intendedEmail ? { intendedEmail } : {}),
            timestamp: Date.now(),
            nonce: this.crypto.randomBytes(16).toString('hex'),
            userAgent: reqContext.userAgent,
            ip: reqContext.ip,
        };

        await this.redis.setex(`oauth_state:${state}`, 600, JSON.stringify(stateData));

        const googleAuthUrl = buildGoogleAuthUrl(state, {
            GOOGLE_CLIENT_ID: this.GOOGLE_CLIENT_ID,
            SERVER_URL: this.SERVER_URL,
            ...(intendedEmail ? { loginHint: intendedEmail } : {}),
        });

        console.log(`[GoogleAuth] OAuth initiated successfully for ${portal} portal from IP: ${reqContext.ip}`);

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
                    if (!oauthStateData?.intendedEmail) {
                        throw new Error('Seller Google sign-in session is missing its intended company email.');
                    }
                    if (googleProfile.emailVerified !== true) {
                        throw new Error('Google did not verify this company email. Please use a verified company Google account.');
                    }
                    if (this.normalizeEmail(googleProfile.email) !== this.normalizeEmail(oauthStateData.intendedEmail)) {
                        throw new Error('The Google account email must exactly match the company email entered on the Seller Portal.');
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
            let user, token, isNewUser;
            try {
                const result = await this._handleGoogleUser(googleProfile, portal, oauthStateData);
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
            const callbackPath = portal === 'seller' ? '/seller/auth/callback' : '/auth/callback';
            return { type: 'redirect', url: `${this.getPortalClientOrigin(portal)}${callbackPath}?${redirectParams.toString()}` };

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
            if (!stateData?.intendedEmail || normalizedEmail !== this.normalizeEmail(stateData.intendedEmail)) {
                throw new Error('The Google account email must exactly match the company email entered on the Seller Portal.');
            }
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

            if (portal === 'seller' && !sellerIdentity?.memberships?.length && !sellerIdentity?.invitations?.length) {
                throw new Error('That company email is not authorized for a TrustNest seller business.');
            }

            if (user) {
                if (user.deleted_at) throw new Error('This account has been permanently deleted and cannot be accessed.');
                if (this.isDateDue(user.deletion_scheduled_for)) {
                    await this.finalizeAccountDeletion(user.id);
                    throw new Error('This account has been permanently deleted after the 30-day recovery window.');
                }

                if (portal === 'buyer' && !isPortalMatchUser(portal, user)) {
                    const correctPortal = getCorrectPortal(user);
                    const roleDescription = getRoleDescription(user.role, user.seller_type);
                    throw new Error(`This ${roleDescription} account belongs to the ${correctPortal} portal. Please sign in at the ${correctPortal} portal instead.`);
                }
                if (portal === 'seller' && user.role !== 'seller' && !sellerIdentity.invitations.length) {
                    throw new Error('This account is not registered as a seller or authorized by a seller invitation.');
                }

                if (user.google_id && user.google_id !== googleId) {
                    throw new Error('This email is already linked to a different Google account. Please use the correct Google account or contact support.');
                }

                if (portal === 'seller' && user.role === 'buyer') {
                    user = await this.userRepository.promoteToSeller(user.id, this.USER_PUBLIC_SELECT, client);
                } else if (portal === 'seller' && user.role !== 'seller') {
                    throw new Error('This account cannot be added to a seller business.');
                }

                if (!user.google_id) {
                    await this.userRepository.linkGoogleId(user.id, googleId, client);
                    user.google_id = googleId;
                }

                if (portal === 'seller' && !sellerIdentity.memberships.length) {
                    const invitation = sellerIdentity.invitations[0];
                    const accepted = await this.businessRepository.acceptInvitation({
                        invitationId: invitation.invitation_id,
                        userId: user.id,
                        email: normalizedEmail,
                    }, client);
                    if (!accepted) throw new Error('Seller invitation is no longer available.');
                }

                const updatedAvatarUrl = await this._handleProfilePictureUpdate(client, user.id, user.avatar_url, picture, false);
                user.avatar_url = updatedAvatarUrl;
                const publicUser = portal === 'seller'
                    ? await this.userRepository.findById(user.id, this.USER_PUBLIC_SELECT, client)
                    : user;

                if (portal === 'seller') {
                    const state = await this._getSellerState(user.id, null, client);
                    return {
                        user: publicUser,
                        token: this.signToken(publicUser, this._sellerContextClaims(state.context)),
                        isNewUser: false,
                    };
                }

                return { user, token: this.signToken(user), isNewUser: false };
            }

            const role = getPortalRole(portal);
            const sellerType = getSellerTypeForPortal(portal);
            if (portal === 'seller' && !sellerIdentity.invitations.length) {
                throw new Error('A seller account can only be created from an authorized seller invitation.');
            }

            const userId = this.uuid();
            user = await this.userRepository.createGoogleUser({
                id: userId,
                name: name.trim().slice(0, 100),
                email: normalizedEmail,
                role,
                sellerType,
                googleId,
            }, client);

            if (portal === 'seller') {
                const invitation = sellerIdentity.invitations[0];
                const accepted = await this.businessRepository.acceptInvitation({
                    invitationId: invitation.invitation_id,
                    userId,
                    email: normalizedEmail,
                }, client);
                if (!accepted) throw new Error('Seller invitation is no longer available.');
            }

            const updatedAvatarUrl = await this._handleProfilePictureUpdate(client, user.id, null, picture, true);
            user.avatar_url = updatedAvatarUrl;

            if (!user.avatar_url) {
                user.avatar_url = getDefaultProfilePictureUrl(user);
                await this.userRepository.updateProfilePicture(user.id, user.avatar_url, client);
            }

            if (portal === 'seller') {
                const publicUser = await this.userRepository.findById(user.id, this.USER_PUBLIC_SELECT, client);
                const state = await this._getSellerState(user.id, null, client);
                const session = this._sellerSession(publicUser, state);
                console.log(`[GoogleAuth] Created invited seller account for ${normalizedEmail} via Google OAuth`);
                return { user: publicUser, token: session.token, isNewUser: true };
            }

            const token = this.signToken(user);
            console.log(`[GoogleAuth] Created new ${role} account for ${normalizedEmail} via Google OAuth`);
            return { user, token, isNewUser: true };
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

    async _sendEmailVerificationEmail({ email, verificationUrl, expiresSeconds }) {
        const normalizedEmail = String(email ?? '').trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) throw new Error('Email verification recipient is invalid');
        if (this.ALPHA_EMAIL_MODE === 'console') return { provider: 'console' };
        if (this.ALPHA_EMAIL_MODE !== 'allowlist') throw new Error('Alpha email delivery is disabled until a safe mode is configured');
        if (this.ALPHA_EMAIL_ALLOWLIST.length === 0 || !this.ALPHA_EMAIL_ALLOWLIST.includes(normalizedEmail)) {
            throw new Error('Email verification recipient is not allowlisted for Alpha email delivery');
        }
        if (typeof fetch !== 'function') throw new Error('Global fetch is not available in this Node runtime');

        const expiresHours = Math.max(1, Math.ceil(expiresSeconds / 3600));
        const subject = 'Verify your TrustNest email address';
        const text = `Verify your TrustNest email address using this link: ${verificationUrl}\n\nThis link expires in ${expiresHours} hour(s). If you did not create this account, you can ignore this message.`;
        const html = `<p>Verify your TrustNest email address to continue seller onboarding.</p><p><a href="${verificationUrl}">Verify email address</a></p><p>This link expires in ${expiresHours} hour(s). If you did not create this account, you can ignore this message.</p>`;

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
            if (!response.ok) throw new Error(`SendGrid error (${response.status})`);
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
            if (!response.ok) throw new Error(`Resend error (${response.status})`);
            const data = await response.json().catch(() => null);
            return { provider: 'resend', messageId: data?.id ?? null };
        }
        return { provider: 'console' };
    }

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
