'use strict';

class AnalyticsController {
    constructor({ analyticsService, formatError, mapDbError, toInteger, toBoolean, sanitizeText, securityLogger }) {
        this.analyticsService = analyticsService;
        this.formatError = formatError;
        this.mapDbError = mapDbError;
        this.toInteger = toInteger;
        this.toBoolean = toBoolean;
        this.sanitizeText = sanitizeText;
        this.securityLogger = securityLogger;
    }

    // ── Dashboard ─────────────────────────────────────────────

    /**
     * GET /api/admin/overview
     */
    getAdminOverview = async (_req, res) => {
        try {
            const data = await this.analyticsService.getAdminOverview();
            return res.json(data);
        } catch (err) {
            console.error('[AdminOverview]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to load admin overview' });
        }
    };

    // ── Finance ───────────────────────────────────────────────

    /**
     * GET /api/admin/payments-finance/summary
     */
    getPaymentsFinanceSummary = async (_req, res) => {
        try {
            const data = await this.analyticsService.getPaymentsFinanceSummary();
            return res.json(data);
        } catch (err) {
            console.error('[AdminPaymentsFinanceSummary]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to load payments finance summary' });
        }
    };

    // ── Buyer Support ─────────────────────────────────────────

    /**
     * GET /api/admin/buyer-support/summary
     */
    getBuyerSupportSummary = async (_req, res) => {
        try {
            const data = await this.analyticsService.getBuyerSupportSummary();
            return res.json(data);
        } catch (err) {
            console.error('[AdminBuyerSupportSummary]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to load buyer support summary' });
        }
    };

    // ── Product Category ──────────────────────────────────────

    /**
     * GET /api/admin/product-category/summary
     */
    getProductCategorySummary = async (_req, res) => {
        try {
            const data = await this.analyticsService.getProductCategorySummary();
            return res.json(data);
        } catch (err) {
            console.error('[AdminProductCategorySummary]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to load product category summary' });
        }
    };

    /**
     * GET /api/admin/product-category/products
     */
    getProductCategoryProducts = async (req, res) => {
        const status = req.query?.status;
        const category = req.query?.category;
        const q = req.query?.q;
        const requestedLimit = this.toInteger(req.query?.limit, 150);
        const limit = Math.min(Math.max(requestedLimit, 1), 250);

        try {
            const data = await this.analyticsService.getProductCategoryProducts({ status, category, q, limit });
            return res.json(data);
        } catch (err) {
            console.error('[AdminProductCategoryProducts]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to load product review queue' });
        }
    };

    /**
     * PATCH /api/admin/product-category/products/:id/review
     */
    reviewProduct = async (req, res) => {
        const isActive = this.toBoolean(req.body?.isActive, true);

        try {
            const data = await this.analyticsService.reviewProduct(req.params.id, {
                isActive,
                reviewNote: req.body?.reviewNote,
                flags: req.body?.flags,
            });
            if (!data) {
                return res.status(404).json({ message: 'Product not found' });
            }
            return res.json(data);
        } catch (err) {
            console.error('[AdminProductCategoryProductReview]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to update product review status' });
        }
    };

    // ── Team Management ───────────────────────────────────────

    /**
     * POST /api/admin/team/generate-code
     */
    generateAccessCode = async (req, res) => {
        try {
            const result = await this.analyticsService.generateAccessCode({
                adminRole: req.body?.adminRole,
                department: req.body?.department,
                expiresHours: req.body?.expiresHours,
                generateEmployeeId: req.body?.generateEmployeeId,
                email: req.body?.email,
                intendedEmail: req.body?.intendedEmail,
                targetTeam: req.body?.targetTeam,
                targetFunctionalRole: req.body?.targetFunctionalRole,
                targetModules: req.body?.targetModules,
                targetPermissions: req.body?.targetPermissions,
            }, req.user, req.adminAssignment);
            if (result.error) {
                this.securityLogger?.warn('admin_access_code_generate_denied', req, { status: result.status, reason: result.error });
                return res.status(result.status).json({ message: result.error, error: result.error, code: result.code });
            }
            this.securityLogger?.warn('admin_access_code_generated', req, {
                adminRole: result.code?.adminRole,
                department: result.code?.department,
                expiresAt: result.code?.expiresAt,
                generatedBy: req.user?.id,
            });
            return res.status(201).json(result);
        } catch (err) {
            console.error('[AdminCodeGenerate]', this.formatError(err));
            const mapped = this.mapDbError(err, 'Failed to generate access code');
            return res.status(mapped.status).json({ message: mapped.message });
        }
    };

    /**
     * POST /api/admin/team/generate-code-it
     */
    generateAccessCodeIT = async (req, res) => {
        try {
            const result = await this.analyticsService.generateAccessCodeIT(req.body ?? {});
            if (result.error) {
                this.securityLogger?.warn('admin_it_access_code_generate_denied', req, { status: result.status, reason: result.error });
                return res.status(result.status).json({ message: result.error });
            }
            this.securityLogger?.warn('admin_it_access_code_generated', req, {
                adminRole: result.code?.adminRole,
                department: result.code?.department,
                expiresAt: result.code?.expiresAt,
            });
            return res.status(201).json(result);
        } catch (err) {
            console.error('[AdminCodeGenerateIT]', this.formatError(err));
            const mapped = this.mapDbError(err, 'Failed to generate access code');
            return res.status(mapped.status).json({ message: mapped.message });
        }
    };

    // ── User Administration ───────────────────────────────────

    /**
     * GET /api/admin/users
     */
    listAdminUsers = async (req, res) => {
        const role = String(req.query?.role ?? '').trim().toLowerCase();
        const sellerType = String(req.query?.sellerType ?? '').trim().toLowerCase();
        const q = String(req.query?.q ?? '').trim();
        const includeDeleted = this.toBoolean(req.query?.includeDeleted, false);
        const requestedLimit = this.toInteger(req.query?.limit, 100);
        const limit = Math.min(Math.max(requestedLimit, 1), 300);

        try {
            const data = await this.analyticsService.listAdminUsers({ role, sellerType, q, includeDeleted, limit });
            return res.json(data);
        } catch (err) {
            console.error('[AdminUsersList]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to load admin users' });
        }
    };

    /**
     * GET /api/admin/sellers
     */
    listAdminSellers = async (req, res) => {
        const sellerType = String(req.query?.sellerType ?? '').trim().toLowerCase();
        const q = String(req.query?.q ?? '').trim();
        const requestedLimit = this.toInteger(req.query?.limit, 100);
        const limit = Math.min(Math.max(requestedLimit, 1), 300);

        try {
            const data = await this.analyticsService.listAdminUsers({
                role: 'seller',
                sellerType,
                q,
                includeDeleted: false,
                limit,
            });
            return res.json(data);
        } catch (err) {
            console.error('[AdminSellersList]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to load sellers' });
        }
    };

    /**
     * PATCH /api/admin/sellers/:id/approval
     */
    updateSellerApproval = async (req, res) => {
        const isVerified = this.toBoolean(req.body?.isVerified, false);
        const canSell = this.toBoolean(req.body?.canSell, false);
        const note = this.sanitizeText(req.body?.note, 1000);

        try {
            const data = await this.analyticsService.updateSellerApproval(
                req.params.id,
                { isVerified, canSell, note },
                req.user.id
            );
            if (!data) {
                return res.status(404).json({ message: 'Seller not found' });
            }
            if (data.error) return res.status(data.status ?? 409).json({ message: data.error });
            this.securityLogger?.warn('admin_seller_approval_updated', req, { sellerId: req.params.id, isVerified, canSell });
            return res.json(data);
        } catch (err) {
            console.error('[AdminSellerApproval]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to update seller approval' });
        }
    };

    /**
     * POST /api/admin/sellers/:id/actions
     */
    recordSellerAction = async (req, res) => {
        const actionType = String(req.body?.actionType ?? '').trim().toUpperCase();
        const note = this.sanitizeText(req.body?.note, 1000);

        try {
            const result = await this.analyticsService.recordSellerAction(
                req.params.id,
                { actionType, note },
                req.user.id
            );
            if (result.error) {
                return res.status(result.status).json({ message: result.error });
            }
            this.securityLogger?.warn('admin_seller_action_recorded', req, { sellerId: req.params.id, actionType });
            return res.status(201).json(result);
        } catch (err) {
            console.error('[AdminSellerAction]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to record seller action' });
        }
    };

    /**
     * PATCH /api/admin/users/:id/verify
     */
    updateUserVerification = async (req, res) => {
        const isVerified = this.toBoolean(req.body?.isVerified, false);

        try {
            const data = await this.analyticsService.updateUserVerification(req.params.id, isVerified);
            if (!data) {
                return res.status(404).json({ message: 'User not found' });
            }
            this.securityLogger?.warn('admin_user_verification_updated', req, { targetUserId: req.params.id, isVerified });
            return res.json(data);
        } catch (err) {
            console.error('[AdminUserVerify]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to update verification status' });
        }
    };

    updateAdminAccountStatus = async (req, res) => {
        const status = String(req.body?.status ?? '').trim().toUpperCase();
        const reason = this.sanitizeText(req.body?.reason, 1000);
        if (!['ACTIVE', 'SUSPENDED'].includes(status)) {
            return res.status(400).json({ message: 'Status must be ACTIVE or SUSPENDED.' });
        }
        if (!reason || reason.trim().length < 3) {
            return res.status(400).json({ message: 'A reason of at least 3 characters is required.' });
        }
        try {
            const result = await this.analyticsService.updateAdminAccountStatus({
                userId: req.params.id,
                actorId: req.user.id,
                status,
                reason: reason.trim(),
                requestId: req.id ?? req.headers['x-request-id'] ?? null,
            });
            if (result.error) return res.status(result.statusCode).json({ message: result.error });
            this.securityLogger?.warn('admin_user_account_status_updated', req, {
                targetUserId: req.params.id,
                status,
                requestId: req.id ?? null,
            });
            return res.json(result);
        } catch (err) {
            console.error('[AdminUserAccountStatus]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to update account status' });
        }
    };

    /**
     * GET /api/admin/team/invites
     */
    listTeamInvites = async (req, res) => {
        const status = req.query?.status;
        const requestedLimit = this.toInteger(req.query?.limit, 100);
        const limit = Math.min(Math.max(requestedLimit, 1), 300);

        try {
            const data = await this.analyticsService.listTeamInvites({ status, limit }, req.adminAssignment);
            return res.json(data);
        } catch (err) {
            console.error('[AdminTeamInvitesList]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to load admin invites' });
        }
    };

    /**
     * POST /api/admin/team/invites
     */
    createTeamInvite = async (req, res) => {
        try {
            const result = await this.analyticsService.createTeamInvite(req.body ?? {}, req.user, req.adminAssignment);
            if (result.error) {
                this.securityLogger?.warn('admin_team_invite_create_denied', req, { status: result.status, reason: result.error });
                return res.status(result.status).json({ message: result.error, error: result.error, code: result.code });
            }
            this.securityLogger?.warn('admin_team_invite_created', req, {
                result: 'success',
                actorId: req.user?.id,
                actorTeam: req.adminAssignment?.team,
                actorFunctionalRole: req.adminAssignment?.functionalRole,
                email: result.invite?.email,
                adminRole: result.invite?.adminRole,
                targetTeam: result.invite?.targetTeam,
                targetFunctionalRole: result.invite?.targetFunctionalRole,
                expiresAt: result.invite?.expiresAt,
            });
            return res.status(201).json(result);
        } catch (err) {
            console.error('[AdminTeamInviteCreate]', this.formatError(err));
            const mapped = this.mapDbError(err, 'Failed to create admin invite');
            return res.status(mapped.status).json({ message: mapped.message });
        }
    };

    /**
     * PATCH /api/admin/team/invites/:id/revoke
     */
    revokeTeamInvite = async (req, res) => {
        try {
            const data = await this.analyticsService.revokeTeamInvite(req.params.id, req.user, req.adminAssignment);
            if (data && data.error) {
                return res.status(data.status).json({ message: data.error, error: data.error, code: data.code });
            }
            if (!data) {
                return res.status(404).json({ message: 'Active invite not found or already consumed' });
            }
            this.securityLogger?.warn('admin_team_invite_revoked', req, {
                result: 'success',
                actorId: req.user?.id,
                actorTeam: req.adminAssignment?.team,
                actorFunctionalRole: req.adminAssignment?.functionalRole,
                inviteId: req.params.id,
                targetEmail: data.invite?.email,
            });
            return res.json(data);
        } catch (err) {
            console.error('[AdminTeamInviteRevoke]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to revoke admin invite' });
        }
    };

    /**
     * GET /api/admin/team/members
     */
    listTeamMembers = async (req, res) => {
        try {
            const requestedTeam = req.query?.team ? String(req.query.team).trim() : undefined;
            const data = await this.analyticsService.listTeamMembers(req.adminAssignment, requestedTeam);
            if (data?.error) {
                return res.status(data.status || 403).json({ message: data.error, error: data.error, code: data.code });
            }
            return res.json(data);
        } catch (err) {
            console.error('[AdminTeamMembersList]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to load admin members' });
        }
    };

    // ── Risk & Trust ──────────────────────────────────────────

    /**
     * GET /api/admin/risk/dashboard
     */
    getRiskDashboard = async (_req, res) => {
        try {
            const data = await this.analyticsService.getRiskDashboard();
            return res.json(data);
        } catch (err) {
            console.error('[RiskDashboard]', err);
            return res.status(500).json({ message: 'Failed to retrieve risk dashboard details.' });
        }
    };

    /**
     * GET /api/admin/risk/flags
     */
    listRiskFlags = async (req, res) => {
        try {
            const data = await this.analyticsService.listRiskFlags(req.query.status);
            return res.json(data);
        } catch (err) {
            console.error('[GetRiskFlags]', err);
            return res.status(500).json({ message: 'Failed to fetch risk flags.' });
        }
    };

    /**
     * PATCH /api/admin/risk/flags/:id
     */
    updateRiskFlag = async (req, res) => {
        try {
            const result = await this.analyticsService.updateRiskFlag(
                req.params.id,
                { status: req.body.status, resolutionNote: req.body.resolutionNote },
                req.user.id
            );
            if (result.error) {
                return res.status(result.status).json({ message: result.error });
            }
            this.securityLogger?.warn('admin_risk_flag_updated', req, { flagId: req.params.id, status: result.status });
            return res.json(result);
        } catch (err) {
            console.error('[UpdateRiskFlag]', err);
            return res.status(500).json({ message: 'Failed to update risk flag status.' });
        }
    };

    /**
     * GET /api/admin/trust/analytics
     */
    getTrustAnalytics = async (_req, res) => {
        try {
            const data = await this.analyticsService.getTrustAnalytics();
            return res.json(data);
        } catch (err) {
            console.error('[TrustAnalytics]', err);
            return res.status(500).json({ message: 'Failed to load trust analytics.' });
        }
    };
}

module.exports = { AnalyticsController };
