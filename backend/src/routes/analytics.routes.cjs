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
    const { auth, requireRoles, requireAdminRoles } = deps;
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
    app.get('/api/admin/overview', auth, requireRoles('admin'), controller.getAdminOverview);

    // ── Finance ───────────────────────────────────────────
    app.get('/api/admin/payments-finance/summary', auth, requireRoles('admin'), controller.getPaymentsFinanceSummary);

    // ── Buyer Support ─────────────────────────────────────
    app.get('/api/admin/buyer-support/summary', auth, requireRoles('admin'), controller.getBuyerSupportSummary);

    // ── Product Category ──────────────────────────────────
    app.get('/api/admin/product-category/summary', auth, requireRoles('admin'), controller.getProductCategorySummary);
    app.get('/api/admin/product-category/products', auth, requireRoles('admin'), controller.getProductCategoryProducts);
    app.patch('/api/admin/product-category/products/:id/review', auth, requireRoles('admin'), controller.reviewProduct);

    // ── Team Code Generation ──────────────────────────────
    app.post(
        '/api/admin/team/generate-code',
        auth,
        requireRoles('admin'),
        requireAdminRoles('ACCESS_CONTROL_ADMIN'),
        controller.generateAccessCode
    );
    app.post('/api/admin/team/generate-code-it', itAccessCodeLimiter, controller.generateAccessCodeIT);

    // ── User Administration ───────────────────────────────
    app.get('/api/admin/users', auth, requireRoles('admin'), controller.listAdminUsers);
    app.patch(
        '/api/admin/sellers/:id/approval',
        auth,
        requireRoles('admin'),
        requireAdminRoles(
            'ACCESS_CONTROL_ADMIN',
            'SELLER_VERIFICATION_SPECIALIST',
            'TRUST_AND_SAFETY_ANALYST',
            'COMPLIANCE_AUDITOR'
        ),
        controller.updateSellerApproval
    );
    app.post(
        '/api/admin/sellers/:id/actions',
        auth,
        requireRoles('admin'),
        requireAdminRoles(
            'ACCESS_CONTROL_ADMIN',
            'SELLER_VERIFICATION_SPECIALIST',
            'TRUST_AND_SAFETY_ANALYST',
            'CUSTOMER_SUPPORT_SPECIALIST',
            'COMPLIANCE_AUDITOR'
        ),
        controller.recordSellerAction
    );
    app.patch(
        '/api/admin/users/:id/verify',
        auth,
        requireRoles('admin'),
        requireAdminRoles(
            'ACCESS_CONTROL_ADMIN',
            'SELLER_VERIFICATION_SPECIALIST',
            'TRUST_AND_SAFETY_ANALYST',
            'COMPLIANCE_AUDITOR'
        ),
        controller.updateUserVerification
    );

    // ── Team Invites & Members ────────────────────────────
    app.get('/api/admin/team/invites', auth, requireRoles('admin'), controller.listTeamInvites);
    app.post(
        '/api/admin/team/invites',
        auth,
        requireRoles('admin'),
        requireAdminRoles('ACCESS_CONTROL_ADMIN'),
        controller.createTeamInvite
    );
    app.patch(
        '/api/admin/team/invites/:id/revoke',
        auth,
        requireRoles('admin'),
        requireAdminRoles('ACCESS_CONTROL_ADMIN'),
        controller.revokeTeamInvite
    );
    app.get('/api/admin/team/members', auth, requireRoles('admin'), controller.listTeamMembers);
}

/**
 * Registers risk assessment and trust analytics routes.
 *
 * Insertion point: after verification reinstate routes, before registerNotificationRoutes.
 */
function registerAnalyticsRiskRoutes(app, deps) {
    const controller = createAnalyticsController(deps);
    const { auth, requireRoles, requireAdminRoles } = deps;

    // ── Risk Assessment ───────────────────────────────────
    app.get('/api/admin/risk/dashboard', auth, requireRoles('admin'), requireAdminRoles('TRUST_AND_SAFETY_ANALYST', 'ACCESS_CONTROL_ADMIN'), controller.getRiskDashboard);
    app.get('/api/admin/risk/flags', auth, requireRoles('admin'), requireAdminRoles('TRUST_AND_SAFETY_ANALYST', 'ACCESS_CONTROL_ADMIN'), controller.listRiskFlags);
    app.patch('/api/admin/risk/flags/:id', auth, requireRoles('admin'), requireAdminRoles('TRUST_AND_SAFETY_ANALYST', 'ACCESS_CONTROL_ADMIN'), controller.updateRiskFlag);

    // ── Trust Analytics ───────────────────────────────────
    app.get('/api/admin/trust/analytics', auth, requireRoles('admin'), requireAdminRoles('TRUST_AND_SAFETY_ANALYST', 'COMPLIANCE_AUDITOR', 'ACCESS_CONTROL_ADMIN'), controller.getTrustAnalytics);
}

module.exports = {
    createAnalyticsController,
    registerAnalyticsAdminRoutes,
    registerAnalyticsRiskRoutes,
};
