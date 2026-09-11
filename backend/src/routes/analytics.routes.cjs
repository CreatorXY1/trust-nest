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
    const { auth, requireRoles, requireAdmin } = deps;
    const adminGuard = requireAdmin || requireRoles('admin');
    const pass = (_req, _res, next) => next();
    const itAccessCodeLimiter = deps.createRateLimiter
        ? deps.createRateLimiter({
            redis: deps.redis,
            logger: deps.securityLogger,
            namespace: 'admin_it_access_code',
            windowMs: 15 * 60 * 1000,
            max: 5,
            keyGenerator: (req) => deps.createRateLimitKey(req, ['department', 'adminRole']),
            message: 'Too many IT access-code attempts. Please wait before trying again.',
        })
        : pass;

    // ── Dashboard ─────────────────────────────────────────
    app.get('/api/admin/overview', auth, adminGuard, controller.getAdminOverview);

    // ── Finance ───────────────────────────────────────────
    app.get('/api/admin/payments-finance/summary', auth, adminGuard, controller.getPaymentsFinanceSummary);

    // ── Buyer Support ─────────────────────────────────────
    app.get('/api/admin/buyer-support/summary', auth, adminGuard, controller.getBuyerSupportSummary);

    // ── Product Category ──────────────────────────────────
    app.get('/api/admin/product-category/summary', auth, adminGuard, controller.getProductCategorySummary);
    app.get('/api/admin/product-category/products', auth, adminGuard, controller.getProductCategoryProducts);
    app.patch('/api/admin/product-category/products/:id/review', auth, adminGuard, controller.reviewProduct);

    // ── Team Code Generation ──────────────────────────────
    app.post(
        '/api/admin/team/generate-code',
        auth,
        adminGuard,
        controller.generateAccessCode
    );
    app.post('/api/admin/team/generate-code-it', itAccessCodeLimiter, controller.generateAccessCodeIT);

    // ── User Administration ───────────────────────────────
    app.get('/api/admin/users', auth, adminGuard, controller.listAdminUsers);
    app.patch(
        '/api/admin/sellers/:id/approval',
        auth,
        adminGuard,
        controller.updateSellerApproval
    );
    app.post(
        '/api/admin/sellers/:id/actions',
        auth,
        adminGuard,
        controller.recordSellerAction
    );
    app.patch(
        '/api/admin/users/:id/verify',
        auth,
        adminGuard,
        controller.updateUserVerification
    );

    // ── Team Invites & Members ────────────────────────────
    app.get('/api/admin/team/invites', auth, adminGuard, controller.listTeamInvites);
    app.post(
        '/api/admin/team/invites',
        auth,
        adminGuard,
        controller.createTeamInvite
    );
    app.patch(
        '/api/admin/team/invites/:id/revoke',
        auth,
        adminGuard,
        controller.revokeTeamInvite
    );
    app.get('/api/admin/team/members', auth, adminGuard, controller.listTeamMembers);
}

/**
 * Registers risk assessment and trust analytics routes.
 *
 * Insertion point: after verification reinstate routes, before registerNotificationRoutes.
 */
function registerAnalyticsRiskRoutes(app, deps) {
    const controller = createAnalyticsController(deps);
    const { auth, requireRoles, requireAdmin } = deps;
    const adminGuard = requireAdmin || requireRoles('admin');

    // ── Risk Assessment ───────────────────────────────────
    app.get('/api/admin/risk/dashboard', auth, adminGuard, controller.getRiskDashboard);
    app.get('/api/admin/risk/flags', auth, adminGuard, controller.listRiskFlags);
    app.patch('/api/admin/risk/flags/:id', auth, adminGuard, controller.updateRiskFlag);

    // ── Trust Analytics ───────────────────────────────────
    app.get('/api/admin/trust/analytics', auth, adminGuard, controller.getTrustAnalytics);
}

module.exports = {
    createAnalyticsController,
    registerAnalyticsAdminRoutes,
    registerAnalyticsRiskRoutes,
};
