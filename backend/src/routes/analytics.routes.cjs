'use strict';

const { AnalyticsRepository } = require('../repositories/AnalyticsRepository.cjs');
const { AnalyticsService } = require('../services/AnalyticsService.cjs');
const { AnalyticsController } = require('../controllers/AnalyticsController.cjs');

function createAnalyticsController(deps) {
    const analyticsRepository = new AnalyticsRepository({ db: deps.db });
    const analyticsService = new AnalyticsService({
        analyticsRepository,
        db: deps.db,
        evaluateSellerQualification: deps.evaluateSellerQualification,
        normalizeSellerProduct: deps.normalizeSellerProduct,
        canGenerateAdminInvites: deps.canGenerateAdminInvites,
        isAllowedAdminCompanyEmail: deps.isAllowedAdminCompanyEmail,
        hashInviteCode: deps.hashInviteCode,
        normalizeAdminRole: deps.normalizeAdminRole,
        normalizeAdminDepartment: deps.normalizeAdminDepartment,
        ensureAdminRole: deps.ensureAdminRole,
        normalizeEmail: deps.normalizeEmail,
        sanitizeText: deps.sanitizeText,
        toInteger: deps.toInteger,
        toBoolean: deps.toBoolean,
        uuid: deps.uuid,
        adminInviteTtlHours: deps.adminInviteTtlHours,
        itMasterPassword: deps.itMasterPassword,
        adminCompanyEmailDomain: deps.adminCompanyEmailDomain,
        mapDbError: deps.mapDbError,
    });
    return new AnalyticsController({
        analyticsService,
        formatError: deps.formatError,
        mapDbError: deps.mapDbError,
        toInteger: deps.toInteger,
        toBoolean: deps.toBoolean,
        sanitizeText: deps.sanitizeText,
        securityLogger: deps.securityLogger,
    });
}

/**
 * Registers admin analytics, reporting, user administration, team management,
 * and product moderation routes.
 *
 * Insertion point: between ADMIN_ORDER_STATUSES constants block and registerProductRoutes.
 */
function registerAnalyticsAdminRoutes(app, deps) {
    const controller = createAnalyticsController(deps);
    const { auth } = deps;
    const requireModuleAccess = deps.requireModuleAccess || require('../../middleware/auth.cjs').requireModuleAccess;
    const requirePermissionCheck = deps.requirePermissionCheck || require('../../middleware/auth.cjs').requirePermissionCheck;

    // ── Dashboard ─────────────────────────────────────────
    app.get(
        '/api/admin/overview',
        auth,
        requireModuleAccess('dashboard'),
        requirePermissionCheck('dashboard.view'),
        controller.getAdminOverview
    );

    // ── Finance ───────────────────────────────────────────
    app.get(
        '/api/admin/payments-finance/summary',
        auth,
        requireModuleAccess('payments'),
        requirePermissionCheck('payments.view', 'FINANCE_AND_ESCROW'),
        controller.getPaymentsFinanceSummary
    );

    // ── Buyer Support ─────────────────────────────────────
    app.get(
        '/api/admin/buyer-support/summary',
        auth,
        requireModuleAccess('buyer_support'),
        requirePermissionCheck('buyer_support.view', 'TRUST_SAFETY_AND_RESOLUTION'),
        controller.getBuyerSupportSummary
    );

    // ── Product Category ──────────────────────────────────
    app.get(
        '/api/admin/product-category/summary',
        auth,
        requireModuleAccess('products'),
        requirePermissionCheck('products.view', 'MARKETPLACE_AND_CATALOG'),
        controller.getProductCategorySummary
    );
    app.get(
        '/api/admin/product-category/products',
        auth,
        requireModuleAccess('products'),
        requirePermissionCheck('products.view', 'MARKETPLACE_AND_CATALOG'),
        controller.getProductCategoryProducts
    );
    app.patch(
        '/api/admin/product-category/products/:id/review',
        auth,
        requireModuleAccess('products'),
        requirePermissionCheck('products.review', 'MARKETPLACE_AND_CATALOG'),
        controller.reviewProduct
    );

    // ── Team Code Generation (Decommissioned under Job 2.6.2 Gate 9) ──
    app.post('/api/admin/team/generate-code', (_req, res) => {
        return res.status(410).json({
            error: 'Legacy access code generation is decommissioned under Job 2.6.2 Gate 9',
            code: 'ENDPOINT_DECOMMISSIONED',
        });
    });
    app.post('/api/admin/team/generate-code-it', (_req, res) => {
        return res.status(410).json({
            error: 'This endpoint is deprecated and disabled under Governed Model A',
            code: 'DEPRECATED_ENDPOINT',
        });
    });

    // ── User Administration ───────────────────────────────
    app.get(
        '/api/admin/users',
        auth,
        requireModuleAccess('users'),
        requirePermissionCheck('users.view', 'STORE_HUB_AND_ACCOUNT_OPERATIONS'),
        controller.listAdminUsers
    );
    app.get(
        '/api/admin/sellers',
        auth,
        requireModuleAccess('sellers'),
        requirePermissionCheck('sellers.view', 'MARKETPLACE_AND_CATALOG'),
        controller.listAdminSellers
    );
    app.patch(
        '/api/admin/sellers/:id/approval',
        auth,
        requireModuleAccess('sellers'),
        requirePermissionCheck('sellers.update_approval', 'MARKETPLACE_AND_CATALOG'),
        controller.updateSellerApproval
    );
    app.post(
        '/api/admin/sellers/:id/actions',
        auth,
        requireModuleAccess('sellers'),
        requirePermissionCheck('sellers.record_action', 'MARKETPLACE_AND_CATALOG'),
        controller.recordSellerAction
    );
    app.patch(
        '/api/admin/users/:id/verify',
        auth,
        requireModuleAccess('users'),
        requirePermissionCheck('users.verify', 'STORE_HUB_AND_ACCOUNT_OPERATIONS'),
        controller.updateUserVerification
    );
    app.patch(
        '/api/admin/users/:id/account-status',
        auth,
        requireModuleAccess('users'),
        requirePermissionCheck('users.manage_accounts', 'STORE_HUB_AND_ACCOUNT_OPERATIONS'),
        controller.updateAdminAccountStatus
    );

    // ── Team Invites (Decommissioned under Job 2.6.2 Gate 9) ──
    app.get('/api/admin/team/invites', (_req, res) => {
        return res.status(410).json({
            error: 'Legacy team invite listing is decommissioned under Job 2.6.2 Gate 9',
            code: 'ENDPOINT_DECOMMISSIONED',
        });
    });
    app.post('/api/admin/team/invites', (_req, res) => {
        return res.status(410).json({
            error: 'Legacy team invite generation is decommissioned under Job 2.6.2 Gate 9',
            code: 'ENDPOINT_DECOMMISSIONED',
        });
    });
    app.patch('/api/admin/team/invites/:id/revoke', (_req, res) => {
        return res.status(410).json({
            error: 'Legacy team invite revocation is decommissioned under Job 2.6.2 Gate 9',
            code: 'ENDPOINT_DECOMMISSIONED',
        });
    });
    app.get(
        '/api/admin/team/members',
        auth,
        requireModuleAccess('admin_team'),
        requirePermissionCheck('admin_team.view'),
        controller.listTeamMembers
    );
}

/**
 * Registers risk assessment and trust analytics routes.
 *
 * Insertion point: after verification reinstate routes, before registerNotificationRoutes.
 */
function registerAnalyticsRiskRoutes(app, deps) {
    const controller = createAnalyticsController(deps);
    const { auth } = deps;
    const requireModuleAccess = deps.requireModuleAccess || require('../../middleware/auth.cjs').requireModuleAccess;
    const requirePermissionCheck = deps.requirePermissionCheck || require('../../middleware/auth.cjs').requirePermissionCheck;

    const disputesModuleGuard = requireModuleAccess('disputes');
    const disputesViewGuard = requirePermissionCheck('disputes.view', 'TRUST_SAFETY_AND_RESOLUTION');

    // ── Risk Assessment ───────────────────────────────────
    app.get('/api/admin/risk/dashboard', auth, disputesModuleGuard, disputesViewGuard, controller.getRiskDashboard);
    app.get('/api/admin/risk/flags', auth, disputesModuleGuard, disputesViewGuard, controller.listRiskFlags);
    app.patch(
        '/api/admin/risk/flags/:id',
        auth,
        disputesModuleGuard,
        requirePermissionCheck('disputes.update_status', 'TRUST_SAFETY_AND_RESOLUTION'),
        controller.updateRiskFlag
    );

    // ── Trust Analytics ───────────────────────────────────
    app.get('/api/admin/trust/analytics', auth, disputesModuleGuard, disputesViewGuard, controller.getTrustAnalytics);
}

module.exports = {
    createAnalyticsController,
    registerAnalyticsAdminRoutes,
    registerAnalyticsRiskRoutes,
};
