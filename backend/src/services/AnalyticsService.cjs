'use strict';

const crypto = require('crypto');
const {
    normalizeOverviewMetrics,
    normalizeRecentOrder,
    normalizeRecentDispute,
    normalizeFinanceMetrics,
    normalizeEscrowOrder,
    normalizePayoutSeller,
    normalizeRiskSignal,
    normalizeFinanceReporting,
    normalizeBuyerSupportMetrics,
    normalizeInquiry,
    normalizeReturn,
    normalizeFeedbackEntry,
    buildSupportCases,
    normalizeProductMetrics,
    normalizeCategoryCount,
    normalizeRecentProduct,
    normalizeFilteredProduct,
    normalizeAdminUser,
    normalizeTeamInvite,
    normalizeTeamMember,
} = require('../utils/analyticsHelpers.cjs');
const {
    CANONICAL_MODULES,
    computeEffectivePermissions,
    computeEffectiveModules,
} = require('../../middleware/auth.cjs');

class AnalyticsService {
    constructor({
        analyticsRepository,
        db,
        evaluateSellerQualification,
        normalizeSellerProduct,
        canGenerateAdminInvites,
        isAllowedAdminCompanyEmail,
        hashInviteCode,
        normalizeAdminRole,
        normalizeAdminDepartment,
        ensureAdminRole,
        normalizeEmail,
        sanitizeText,
        toInteger,
        toBoolean,
        uuid,
        adminInviteTtlHours,
        itMasterPassword,
        adminCompanyEmailDomain,
        mapDbError,
    }) {
        this.analyticsRepository = analyticsRepository;
        this.db = db;
        this.evaluateSellerQualification = evaluateSellerQualification;
        this.normalizeSellerProduct = normalizeSellerProduct;
        this.canGenerateAdminInvites = typeof canGenerateAdminInvites === 'function'
            ? canGenerateAdminInvites
            : (adminUser) => Boolean(adminUser && adminUser.role === 'admin');
        this.isAllowedAdminCompanyEmail = isAllowedAdminCompanyEmail;
        this.hashInviteCode = hashInviteCode;
        this.normalizeAdminRole = normalizeAdminRole;
        this.normalizeAdminDepartment = normalizeAdminDepartment;
        this.ensureAdminRole = ensureAdminRole;
        this.normalizeEmail = normalizeEmail;
        this.sanitizeText = sanitizeText;
        this.toInteger = toInteger;
        this.toBoolean = toBoolean;
        this.uuid = uuid;
        this.adminInviteTtlHours = adminInviteTtlHours;
        this.itMasterPassword = itMasterPassword;
        this.adminCompanyEmailDomain = adminCompanyEmailDomain;
        this.mapDbError = mapDbError;
    }

    // ── Dashboard ─────────────────────────────────────────────

    async getAdminOverview() {
        const [counts, recentOrders, recentDisputes] = await Promise.all([
            this.analyticsRepository.getOverviewCounts(),
            this.analyticsRepository.getRecentOrders(10),
            this.analyticsRepository.getRecentDisputes(10),
        ]);

        return {
            metrics: normalizeOverviewMetrics(counts),
            recentOrders: recentOrders.map(normalizeRecentOrder),
            recentDisputes: recentDisputes.map(normalizeRecentDispute),
        };
    }

    // ── Finance ───────────────────────────────────────────────

    async getPaymentsFinanceSummary() {
        const [metrics, escrowOrders, payoutRows, riskSignals, reporting] = await Promise.all([
            this.analyticsRepository.getFinanceMetrics(),
            this.analyticsRepository.getEscrowOrders(40),
            this.analyticsRepository.getPayoutReadiness(40),
            this.analyticsRepository.getRiskSignals(40),
            this.analyticsRepository.getFinanceReporting(),
        ]);

        return {
            metrics: normalizeFinanceMetrics(metrics),
            escrowOrders: escrowOrders.map(normalizeEscrowOrder),
            payoutReadiness: payoutRows.map(normalizePayoutSeller),
            riskSignals: riskSignals.map(normalizeRiskSignal),
            reporting: normalizeFinanceReporting(reporting),
        };
    }

    // ── Buyer Support ─────────────────────────────────────────

    async getBuyerSupportSummary() {
        const [metrics, inquiryRows, returnRows, feedbackRows] = await Promise.all([
            this.analyticsRepository.getBuyerSupportMetrics(),
            this.analyticsRepository.getOpenInquiries(25),
            this.analyticsRepository.getReturnRefundCases(25),
            this.analyticsRepository.getBuyerFeedback(25),
        ]);

        const inquiries = inquiryRows.map(normalizeInquiry);
        const returns = returnRows.map(normalizeReturn);
        const feedback = feedbackRows.map(normalizeFeedbackEntry);
        const cases = buildSupportCases(inquiries, returns, feedback);

        return {
            metrics: normalizeBuyerSupportMetrics(metrics),
            cases,
            inquiries,
            returns,
            feedback,
        };
    }

    // ── Product Category ──────────────────────────────────────

    async getProductCategorySummary() {
        const [metrics, categories, recentProducts] = await Promise.all([
            this.analyticsRepository.getProductCategoryMetrics(),
            this.analyticsRepository.getCategoryBreakdown(12),
            this.analyticsRepository.getRecentProducts(10),
        ]);

        return {
            metrics: normalizeProductMetrics(metrics),
            categories: categories.map(normalizeCategoryCount),
            recentProducts: recentProducts.map(normalizeRecentProduct),
        };
    }

    async getProductCategoryProducts({ status, category, q, limit }) {
        const where = ['p.purged_at IS NULL'];
        const params = [];
        let idx = 1;

        const normalizedStatus = String(status ?? 'active').trim().toLowerCase();
        if (normalizedStatus === 'active') {
            where.push('p.is_active = TRUE');
            where.push('p.archived_at IS NULL');
        } else if (normalizedStatus === 'hidden' || normalizedStatus === 'inactive') {
            where.push('(p.is_active = FALSE OR p.archived_at IS NOT NULL)');
        } else if (normalizedStatus === 'archived') {
            where.push('p.archived_at IS NOT NULL');
        }

        const normalizedCategory = String(category ?? '').trim();
        if (normalizedCategory && normalizedCategory.toUpperCase() !== 'ALL') {
            where.push(`p.category = $${idx}`);
            params.push(normalizedCategory);
            idx += 1;
        }

        const normalizedQ = String(q ?? '').trim();
        if (normalizedQ) {
            where.push(`(p.name ILIKE $${idx} OR p.description ILIKE $${idx} OR u.name ILIKE $${idx} OR u.email ILIKE $${idx})`);
            params.push(`%${normalizedQ}%`);
            idx += 1;
        }

        const rows = await this.analyticsRepository.getFilteredProducts({ where, params, limit });
        return { products: rows.map(normalizeFilteredProduct) };
    }

    async reviewProduct(productId, { isActive, reviewNote, flags }) {
        const row = await this.analyticsRepository.updateProductActiveStatus(productId, isActive);
        if (!row) return null;

        return {
            product: this.normalizeSellerProduct(row),
            review: {
                isActive,
                note: this.sanitizeText(reviewNote, 500),
                flags: Array.isArray(flags) ? flags.map(String) : [],
            },
        };
    }

    // ── User Administration ───────────────────────────────────

    async listAdminUsers({ role, sellerType, q, includeDeleted, limit }) {
        const where = [];
        const params = [];
        let idx = 1;

        if (!includeDeleted) {
            where.push('u.deleted_at IS NULL');
        }
        if (role) {
            where.push(`u.role = $${idx}`);
            params.push(role);
            idx += 1;
        }
        if (sellerType) {
            where.push(`u.seller_type = $${idx}`);
            params.push(sellerType);
            idx += 1;
        }
        if (q) {
            where.push(`(u.name ILIKE $${idx} OR u.email ILIKE $${idx})`);
            params.push(`%${q}%`);
            idx += 1;
        }

        const rows = await this.analyticsRepository.getFilteredUsers({ where, params, limit });
        return {
            users: rows.map((row) => normalizeAdminUser(row, this.evaluateSellerQualification)),
        };
    }

    async updateSellerApproval(sellerId, { isVerified, canSell, note }, adminId) {
        const actionType = canSell && isVerified ? 'APPROVED_FOR_LISTING' : 'SENT_BACK_FOR_REVIEW';
        const client = await this.db.connect();
        try {
            await client.query('BEGIN');
            const onboardingResult = await client.query(
                'SELECT id FROM seller_onboarding_applications WHERE seller_id=$1 LIMIT 1 FOR UPDATE',
                [sellerId]
            );
            if (onboardingResult.rows[0]) {
                await client.query('ROLLBACK');
                return {
                    error: 'Five-step seller applications must be approved through verification and payout review.',
                    status: 409,
                };
            }
            const seller = await this.analyticsRepository.updateSellerApproval(sellerId, isVerified, canSell, client);
            if (!seller) {
                await client.query('ROLLBACK');
                return null;
            }
            await this.analyticsRepository.insertSellerAction({
                id: this.uuid(),
                sellerId,
                adminId,
                actionType,
                note: note || null,
            }, client);
            await client.query('COMMIT');
            return {
                seller: {
                    id: seller.id,
                    name: seller.name,
                    email: seller.email,
                    role: seller.role,
                    sellerType: seller.seller_type,
                    isVerified: Boolean(seller.is_verified),
                    sellerCanSell: Boolean(seller.seller_can_sell),
                    sellerOnboardingCompleted: Boolean(seller.seller_onboarding_completed),
                },
            };
        } catch (err) {
            await client.query('ROLLBACK').catch(() => { });
            throw err;
        } finally {
            client.release();
        }
    }

    async recordSellerAction(sellerId, { actionType, note }, adminId) {
        const allowed = new Set(['TRAINING_PROVIDED', 'SUPPORT_NOTE', 'WARNING_ISSUED', 'PENALTY_APPLIED']);
        if (!allowed.has(actionType)) {
            return { error: 'Invalid seller action type', status: 400 };
        }
        if (!note) {
            return { error: 'Action note is required', status: 400 };
        }

        const client = await this.db.connect();
        try {
            await client.query('BEGIN');
            const seller = await this.analyticsRepository.findSellerById(sellerId, client);
            if (!seller) {
                await client.query('ROLLBACK');
                return { error: 'Seller not found', status: 404 };
            }
            const action = await this.analyticsRepository.insertSellerAction({
                id: this.uuid(),
                sellerId,
                adminId,
                actionType,
                note,
            }, client);
            if (actionType === 'PENALTY_APPLIED') {
                await this.analyticsRepository.applySellPenalty(sellerId, client);
            }
            await client.query('COMMIT');
            return {
                action: {
                    id: action.id,
                    sellerId: action.seller_id,
                    actionType: action.action_type,
                    note: action.note,
                    createdAt: action.created_at,
                },
            };
        } catch (err) {
            await client.query('ROLLBACK').catch(() => { });
            throw err;
        } finally {
            client.release();
        }
    }

    async updateUserVerification(userId, isVerified) {
        const row = await this.analyticsRepository.updateUserVerification(userId, isVerified);
        if (!row) return null;
        return {
            user: {
                id: row.id,
                name: row.name,
                email: row.email,
                role: row.role,
                adminRole: row.admin_role,
                sellerType: row.seller_type,
                isVerified: Boolean(row.is_verified),
            },
        };
    }

    async updateAdminAccountStatus({ userId, actorId, status, reason, requestId }) {
        return this.analyticsRepository.updateAdminAccountStatus({ userId, actorId, status, reason, requestId });
    }

    // ── Team Management ───────────────────────────────────────

    _genNumeric(len) {
        let s = '';
        for (let i = 0; i < len; i++) s += String(crypto.randomInt(0, 10));
        return s;
    }

    async _generateUniqueAccessCode(client) {
        let accessCode = this._genNumeric(10);
        let accessCodeHash = this.hashInviteCode(accessCode);
        let attempts = 0;
        while (attempts < 12) {
            const exists = await this.analyticsRepository.checkAccessCodeExists(accessCodeHash, client);
            if (!exists) break;
            accessCode = this._genNumeric(10);
            accessCodeHash = this.hashInviteCode(accessCode);
            attempts++;
        }
        return { accessCode, accessCodeHash };
    }

    async _generateUniqueEmployeeId(client) {
        let eAttempts = 0;
        while (eAttempts < 24) {
            const candidate = this._genNumeric(6);
            const inUsers = await this.analyticsRepository.checkEmployeeIdInUsers(candidate, client);
            const inCodes = await this.analyticsRepository.checkEmployeeIdInCodes(candidate, client);
            if (!inUsers && !inCodes) return candidate;
            eAttempts++;
        }
        return null;
    }

    async generateAccessCode(
        { adminRole, department, expiresHours, generateEmployeeId, email, intendedEmail, targetTeam, targetFunctionalRole, targetModules, targetPermissions },
        adminUser,
        adminAssignment
    ) {
        if (!this.canGenerateAdminInvites(adminUser)) {
            return { error: 'Only administrators can generate access codes.', status: 403 };
        }

        const boundEmail = this.normalizeEmail(email || intendedEmail || '');
        if (!boundEmail || !boundEmail.includes('@')) {
            return { error: 'Valid intended employee email is required', code: 'MISSING_INTENDED_EMAIL', status: 400 };
        }

        const callerFunctionalRole = adminAssignment?.functionalRole;
        const callerTeam = adminAssignment?.team;

        let finalTeam = targetTeam;
        let finalRole = targetFunctionalRole || 'TEAM_MEMBER';

        if (callerFunctionalRole === 'TEAM_LEADER') {
            if (targetTeam && targetTeam !== callerTeam) {
                return { error: 'Team Leader may only generate codes for their own team', code: 'FORBIDDEN_TEAM_BOUNDARY', status: 403 };
            }
            if (targetFunctionalRole && targetFunctionalRole !== 'TEAM_MEMBER') {
                return { error: 'Team Leader cannot invite or designate Team Leaders or Platform Administrators', code: 'FORBIDDEN_DELEGATION', status: 403 };
            }
            finalTeam = callerTeam;
            finalRole = 'TEAM_MEMBER';
        } else if (callerFunctionalRole === 'PLATFORM_ADMINISTRATOR') {
            finalTeam = targetTeam || 'PLATFORM_GOVERNANCE';
            if (finalRole === 'PLATFORM_ADMINISTRATOR') {
                return { error: 'Platform Administrator designation must be performed via governance assignments API or CLI bootstrap', code: 'FORBIDDEN_DELEGATION', status: 403 };
            }
        } else {
            return { error: 'Team members are not permitted to generate invites or access codes', code: 'PERMISSION_DENIED', status: 403 };
        }

        if (!CANONICAL_MODULES[finalTeam]) {
            return { error: `Invalid targetTeam "${finalTeam}"`, code: 'INVALID_TEAM', status: 400 };
        }

        const effectiveModules = computeEffectiveModules(targetModules, finalTeam, finalRole);
        const effectivePermissions = computeEffectivePermissions(targetPermissions, finalTeam, finalRole);

        const normalizedRole = 'ADMIN';
        const normalizedDept = null;
        const ttl = Math.min(Math.max(this.toInteger(expiresHours, this.adminInviteTtlHours), 1), 720);
        const genEid = generateEmployeeId !== false;

        const client = await this.db.connect();
        try {
            await client.query('BEGIN');

            const { accessCode, accessCodeHash } = await this._generateUniqueAccessCode(client);
            const assignedEmployeeId = genEid ? await this._generateUniqueEmployeeId(client) : null;

            const row = await this.analyticsRepository.insertAccessCode({
                id: this.uuid(),
                adminRole: normalizedRole,
                department: normalizedDept,
                accessCodeHash,
                assignedEmployeeId,
                createdBy: adminUser.id,
                expiresHours: ttl,
                intendedEmail: boundEmail,
                targetTeam: finalTeam,
                targetFunctionalRole: finalRole,
                targetModules: effectiveModules,
                targetPermissions: effectivePermissions,
            }, client);

            await client.query('COMMIT');
            return {
                code: {
                    id: row.id,
                    adminRole: row.admin_role,
                    department: row.code_department,
                    assignedEmployeeId: row.assigned_employee_id,
                    createdAt: row.created_at,
                    expiresAt: row.expires_at,
                    intendedEmail: row.intended_email,
                    targetTeam: row.target_team,
                    targetFunctionalRole: row.target_functional_role,
                    targetModules: row.target_modules,
                    targetPermissions: row.target_permissions,
                },
                accessCode,
                assignedEmployeeId,
                message: 'Access code generated by administrator. Share securely.',
            };
        } catch (err) {
            await client.query('ROLLBACK');
            throw err;
        } finally {
            client.release();
        }
    }

    async generateAccessCodeIT({ itPassword, department, adminRole, expiresHours, generateEmployeeId }) {
        if (!this.itMasterPassword) {
            return { error: 'IT master password is not configured.', status: 503 };
        }
        if (!itPassword || itPassword !== this.itMasterPassword) {
            return { error: 'Invalid IT master password.', status: 401 };
        }

        const normalizedDept = null;
        const normalizedRole = 'ADMIN';
        const ttl = Math.min(Math.max(this.toInteger(expiresHours, this.adminInviteTtlHours), 1), 720);
        const genEid = generateEmployeeId !== false;

        const client = await this.db.connect();
        try {
            await client.query('BEGIN');

            const { accessCode, accessCodeHash } = await this._generateUniqueAccessCode(client);
            const assignedEmployeeId = genEid ? await this._generateUniqueEmployeeId(client) : null;

            const row = await this.analyticsRepository.insertAccessCode({
                id: this.uuid(),
                adminRole: normalizedRole,
                department: normalizedDept,
                accessCodeHash,
                assignedEmployeeId,
                createdBy: null,
                expiresHours: ttl,
            }, client);

            await client.query('COMMIT');
            return {
                code: {
                    id: row.id,
                    adminRole: row.admin_role,
                    department: row.code_department,
                    assignedEmployeeId: row.assigned_employee_id,
                    createdAt: row.created_at,
                    expiresAt: row.expires_at,
                },
                accessCode,
                assignedEmployeeId,
                message: 'Access code generated by IT and persisted to server.',
            };
        } catch (err) {
            await client.query('ROLLBACK');
            throw err;
        } finally {
            client.release();
        }
    }

    async listTeamInvites({ status, limit }, adminAssignment) {
        const where = [];
        const params = [];
        const normalizedStatus = String(status ?? 'active').trim().toLowerCase();

        if (normalizedStatus === 'active') {
            where.push('i.used_at IS NULL');
            where.push('i.revoked_at IS NULL');
            where.push('i.expires_at > NOW()');
        } else if (normalizedStatus === 'used') {
            where.push('i.used_at IS NOT NULL');
        } else if (normalizedStatus === 'expired') {
            where.push('i.used_at IS NULL');
            where.push('i.revoked_at IS NULL');
            where.push('i.expires_at <= NOW()');
        } else if (normalizedStatus === 'revoked') {
            where.push('i.revoked_at IS NOT NULL');
        }

        if (adminAssignment?.functionalRole === 'TEAM_LEADER') {
            params.push(adminAssignment.team);
            where.push(`i.target_team = $${params.length}`);
        }

        const rows = await this.analyticsRepository.getFilteredInvites({ where, params, limit });
        return { invites: rows.map(normalizeTeamInvite) };
    }

    async createTeamInvite(
        { email: rawEmail, department, adminRole, expiresHours, generateEmployeeId, targetTeam, targetFunctionalRole, targetModules, targetPermissions },
        adminUser,
        adminAssignment
    ) {
        if (!this.canGenerateAdminInvites(adminUser)) {
            return { error: 'Only administrators can generate admin invite codes.', status: 403 };
        }

        const email = this.normalizeEmail(rawEmail ?? '');
        if (!email || !email.includes('@')) return { error: 'Valid employee email is required', code: 'MISSING_INTENDED_EMAIL', status: 400 };

        const callerFunctionalRole = adminAssignment?.functionalRole;
        const callerTeam = adminAssignment?.team;

        let finalTeam = targetTeam;
        let finalRole = targetFunctionalRole || 'TEAM_MEMBER';

        if (callerFunctionalRole === 'TEAM_LEADER') {
            if (targetTeam && targetTeam !== callerTeam) {
                return { error: 'Team Leader may only generate invites for their own team', code: 'FORBIDDEN_TEAM_BOUNDARY', status: 403 };
            }
            if (targetFunctionalRole && targetFunctionalRole !== 'TEAM_MEMBER') {
                return { error: 'Team Leader cannot invite or designate Team Leaders or Platform Administrators', code: 'FORBIDDEN_DELEGATION', status: 403 };
            }
            finalTeam = callerTeam;
            finalRole = 'TEAM_MEMBER';
        } else if (callerFunctionalRole === 'PLATFORM_ADMINISTRATOR') {
            finalTeam = targetTeam || 'PLATFORM_GOVERNANCE';
            if (finalRole === 'PLATFORM_ADMINISTRATOR') {
                return { error: 'Platform Administrator designation must be performed via governance assignments API or CLI bootstrap', code: 'FORBIDDEN_DELEGATION', status: 403 };
            }
        } else {
            return { error: 'Team members are not permitted to generate invites or access codes', code: 'PERMISSION_DENIED', status: 403 };
        }

        if (!CANONICAL_MODULES[finalTeam]) {
            return { error: `Invalid targetTeam "${finalTeam}"`, code: 'INVALID_TEAM', status: 400 };
        }

        const effectiveModules = computeEffectiveModules(targetModules, finalTeam, finalRole);
        const effectivePermissions = computeEffectivePermissions(targetPermissions, finalTeam, finalRole);

        const normalizedDept = null;
        const normalizedRole = 'ADMIN';
        const ttl = Math.min(Math.max(this.toInteger(expiresHours, this.adminInviteTtlHours), 1), 720);

        if (!this.isAllowedAdminCompanyEmail(email)) {
            return {
                error: this.adminCompanyEmailDomain
                    ? `Admin invite requires a @${this.adminCompanyEmailDomain} company email.`
                    : 'Admin invite requires an approved company email.',
                status: 400,
            };
        }

        const client = await this.db.connect();
        try {
            await client.query('BEGIN');

            const existingAdmin = await this.analyticsRepository.checkExistingAdmin(email, client);
            if (existingAdmin) {
                await client.query('ROLLBACK');
                return { error: 'This email already belongs to an active admin account', status: 409 };
            }

            // Generate unique invite code
            let accessCode = this._genNumeric(10);
            let accessCodeHash = this.hashInviteCode(accessCode);
            let attempts = 0;
            while (attempts < 8) {
                const exists = await this.analyticsRepository.checkInviteCodeExists(accessCodeHash, client);
                if (!exists) break;
                accessCode = this._genNumeric(10);
                accessCodeHash = this.hashInviteCode(accessCode);
                attempts++;
            }

            // Optionally generate employee ID
            let assignedEmployeeId = null;
            if (generateEmployeeId !== false) {
                let eAttempts = 0;
                while (eAttempts < 12) {
                    const candidate = this._genNumeric(6);
                    const exists = await this.analyticsRepository.checkEmployeeIdInUsersOnly(candidate, client);
                    if (!exists) { assignedEmployeeId = candidate; break; }
                    eAttempts++;
                }
            }

            // Revoke existing active invites for email
            await this.analyticsRepository.revokeActiveInvitesForEmail(email, adminUser.id, client);

            const invite = await this.analyticsRepository.insertInvite({
                id: this.uuid(),
                email,
                adminRole: normalizedRole,
                department: normalizedDept,
                accessCodeHash,
                assignedEmployeeId,
                createdBy: adminUser.id,
                expiresHours: ttl,
                targetTeam: finalTeam,
                targetFunctionalRole: finalRole,
                targetModules: effectiveModules,
                targetPermissions: effectivePermissions,
            }, client);

            await client.query('COMMIT');
            return {
                invite: {
                    id: invite.id,
                    email: invite.email,
                    adminRole: invite.admin_role,
                    department: invite.invite_department,
                    assignedEmployeeId: invite.assigned_employee_id,
                    createdAt: invite.created_at,
                    expiresAt: invite.expires_at,
                    targetTeam: invite.target_team,
                    targetFunctionalRole: invite.target_functional_role,
                    targetModules: invite.target_modules,
                    targetPermissions: invite.target_permissions,
                },
                inviteCode: accessCode,
                accessCode: accessCode,
                assignedEmployeeId,
                message: 'Admin access code created. Share the code and assigned employee ID securely with the employee.',
            };
        } catch (err) {
            await client.query('ROLLBACK');
            throw err;
        } finally {
            client.release();
        }
    }

    async revokeTeamInvite(inviteId, adminUser, adminAssignment) {
        if (!this.canGenerateAdminInvites(adminUser)) {
            return { error: 'Only administrators can revoke admin invite codes.', status: 403 };
        }
        if (adminAssignment?.functionalRole === 'TEAM_LEADER') {
            const existing = await this.analyticsRepository.findInviteById(inviteId);
            if (existing && existing.target_team !== adminAssignment.team) {
                return { error: 'Cannot revoke invite from another team', code: 'FORBIDDEN_TEAM_BOUNDARY', status: 403 };
            }
        }
        const row = await this.analyticsRepository.revokeInvite(inviteId, adminUser.id);
        if (!row) return null;
        return {
            invite: {
                id: row.id,
                email: row.email,
                adminRole: row.admin_role,
                createdAt: row.created_at,
                expiresAt: row.expires_at,
                revokedAt: row.revoked_at,
            },
        };
    }

    async listTeamMembers(adminAssignment, requestedTeam) {
        const normalizedRequestedTeam = requestedTeam ? String(requestedTeam).trim() : null;
        if (
            adminAssignment?.functionalRole === 'TEAM_LEADER' &&
            normalizedRequestedTeam &&
            normalizedRequestedTeam !== adminAssignment.team
        ) {
            return {
                error: 'Team Leader may only view workforce members in their assigned team',
                code: 'FORBIDDEN_TEAM_BOUNDARY',
                status: 403,
            };
        }

        const teamFilter = adminAssignment?.functionalRole === 'TEAM_LEADER'
            ? adminAssignment.team
            : normalizedRequestedTeam;
        const rows = await this.analyticsRepository.getTeamMembers({ team: teamFilter });
        return {
            // Never expose stored raw modules/permissions. Recompute the
            // canonical intersection at serialization time as a second
            // defense against forged or stale assignment values.
            members: rows.map((row) => normalizeTeamMember({
                ...row,
                modules: computeEffectiveModules(row.modules, row.team, row.functional_role),
                permissions: computeEffectivePermissions(row.permissions, row.team, row.functional_role),
            }, this.ensureAdminRole)),
        };
    }

    // ── Risk & Trust ──────────────────────────────────────────

    async getRiskDashboard() {
        return this.analyticsRepository.getRiskDashboardOverview();
    }

    async listRiskFlags(status) {
        const flags = await this.analyticsRepository.getRiskFlags(status);
        return { flags };
    }

    async updateRiskFlag(flagId, { status, resolutionNote }, adminId) {
        if (!['OPEN', 'INVESTIGATING', 'RESOLVED', 'DISMISSED'].includes(status)) {
            return { error: 'Invalid status update.', status: 400 };
        }
        await this.analyticsRepository.updateRiskFlagStatus(flagId, status, resolutionNote, adminId);
        return { success: true, status };
    }

    async getTrustAnalytics() {
        return this.analyticsRepository.getTrustAnalyticsStats();
    }
}

module.exports = { AnalyticsService };
