const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { db } = require('../db.cjs');
const utils = require('../utils.cjs');
const { createSecurityLogger } = require('../src/middleware/security.cjs');

const JWT_SECRET = process.env.JWT_SECRET ?? 'dev-secret-change-in-prod';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN ?? '7d';
const JWT_ISSUER = process.env.JWT_ISSUER ?? '';
const JWT_AUDIENCE = process.env.JWT_AUDIENCE ?? '';
const securityLogger = createSecurityLogger({ logger: console });
let revocationRedis = null;
const localRevocations = new Map();

function tokenRevocationKey(token) {
    return `auth:revoked:${crypto.createHash('sha256').update(String(token)).digest('hex')}`;
}

function configureTokenRevocation({ redis } = {}) {
    revocationRedis = redis ?? null;
}

async function isTokenRevoked(token) {
    const key = tokenRevocationKey(token);
    if (revocationRedis?.get) return Boolean(await revocationRedis.get(key));

    const expiresAt = localRevocations.get(key);
    if (!expiresAt) return false;
    if (expiresAt <= Date.now()) {
        localRevocations.delete(key);
        return false;
    }
    return true;
}

async function revokeToken(token, expiresAt) {
    if (!token) throw new Error('Authenticated token is missing');
    const nowSeconds = Math.floor(Date.now() / 1000);
    const ttlSeconds = Math.max(1, Math.ceil(Number(expiresAt ?? nowSeconds + 1) - nowSeconds));
    const key = tokenRevocationKey(token);
    if (revocationRedis?.setex) {
        await revocationRedis.setex(key, ttlSeconds, '1');
        return;
    }
    localRevocations.set(key, Date.now() + ttlSeconds * 1000);
}

async function auth(req, res, next) {
    const header = req.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) {
        securityLogger.warn('auth_missing_token', req);
        return res.status(401).json({ message: 'Authentication required' });
    }

    let decoded;
    try {
        decoded = jwt.verify(token, JWT_SECRET, {
            ...(JWT_ISSUER ? { issuer: JWT_ISSUER } : {}),
            ...(JWT_AUDIENCE ? { audience: JWT_AUDIENCE } : {}),
        });
    } catch {
        securityLogger.warn('auth_invalid_token', req);
        return res.status(401).json({ message: 'Invalid or expired token' });
    }

    try {
        if (await isTokenRevoked(token)) {
            securityLogger.warn('auth_revoked_token', req);
            return res.status(401).json({ message: 'Invalid or expired token' });
        }
    } catch (err) {
        securityLogger.error('auth_revocation_check_failed', req, { message: err?.message });
        return res.status(503).json({ message: 'Authentication service temporarily unavailable' });
    }

    try {
        const userRes = await db.query(
            `SELECT id, name, email, role, admin_role, admin_employee_id, admin_department, seller_type, seller_can_sell, deletion_scheduled_for, deleted_at
               FROM users
              WHERE id = $1`,
            [decoded.id]
        );
        const account = userRes.rows[0];
        if (!account) {
            securityLogger.warn('auth_account_not_found', req, { userId: decoded.id });
            return res.status(401).json({ message: 'Account not found' });
        }

        if (account.deleted_at) {
            securityLogger.warn('auth_deleted_account', req, { userId: account.id });
            return res.status(403).json({ message: 'This account has been permanently deleted.' });
        }

        if (utils.isDateDue(account.deletion_scheduled_for)) {
            await utils.finalizeAccountDeletion(account.id);
            securityLogger.warn('auth_deletion_due_account', req, { userId: account.id });
            return res.status(403).json({
                message: 'This account has been permanently deleted after the 30-day recovery window.',
            });
        }

        req.user = {
            id: account.id,
            name: account.name,
            email: account.email,
            role: account.role,
            admin_role: account.admin_role,
            admin_employee_id: account.admin_employee_id,
            admin_department: account.admin_department,
            seller_type: account.seller_type,
            seller_can_sell: Boolean(account.seller_can_sell),
            business_id: decoded.businessId ?? null,
            membership_id: decoded.membershipId ?? null,
            membership_role: decoded.membershipRole ?? null,
            seller_account_id: decoded.sellerAccountId ?? null,
        };
        req.authToken = token;
        req.authTokenPayload = decoded;
        return next();
    } catch (err) {
        securityLogger.error('auth_validation_error', req, { message: err?.message, code: err?.code });
        console.error('[AuthMiddleware]', utils.formatError(err));
        return res.status(500).json({ message: 'Failed to validate session' });
    }
}

const PERMISSIONS = {
    ACCESS_BUYER: 'ACCESS_BUYER',
    ACCESS_SELLER: 'ACCESS_SELLER',
    ACCESS_ADMIN: 'ACCESS_ADMIN',
};

const ROLE_PERMISSIONS = {
    buyer: [PERMISSIONS.ACCESS_BUYER],
    seller: [PERMISSIONS.ACCESS_SELLER],
    admin: [PERMISSIONS.ACCESS_ADMIN, PERMISSIONS.ACCESS_SELLER, PERMISSIONS.ACCESS_BUYER],
};

function hasPermission(role, permission) {
    const permissions = ROLE_PERMISSIONS[String(role ?? '').toLowerCase()] || [];
    return permissions.includes(permission);
}

function requirePermission(permission) {
    return (req, res, next) => {
        if (!req.user) {
            securityLogger.warn('permission_missing_user', req, { permission });
            return res.status(401).json({ message: 'Authentication required' });
        }
        if (!hasPermission(req.user.role, permission)) {
            securityLogger.warn('permission_denied', req, { permission, role: req.user.role });
            return res.status(403).json({ message: 'You do not have access to this resource' });
        }
        return next();
    };
}

function requireRoles(...allowedRoles) {
    return (req, res, next) => {
        if (!req.user) {
            securityLogger.warn('role_missing_user', req, { allowedRoles });
            return res.status(401).json({ message: 'Authentication required' });
        }
        const userRole = String(req.user.role).toLowerCase();

        let allowed = false;
        for (const role of allowedRoles) {
            const roleLower = String(role).toLowerCase();
            if (roleLower === 'admin' && hasPermission(userRole, PERMISSIONS.ACCESS_ADMIN)) {
                allowed = true;
            } else if (roleLower === 'seller' && hasPermission(userRole, PERMISSIONS.ACCESS_SELLER)) {
                allowed = true;
            } else if (roleLower === 'buyer' && hasPermission(userRole, PERMISSIONS.ACCESS_BUYER)) {
                allowed = true;
            }
        }
        if (!allowed) {
            securityLogger.warn('role_denied', req, { allowedRoles, role: req.user.role });
            return res.status(403).json({ message: 'You do not have access to this resource' });
        }
        return next();
    };
}

function requireBuyerAccount(req, res, next) {
    return requirePermission(PERMISSIONS.ACCESS_BUYER)(req, res, next);
}

function requireSellerAccount(req, res, next) {
    return requirePermission(PERMISSIONS.ACCESS_SELLER)(req, res, next);
}

function requireAdmin(req, res, next) {
    if (!req.user) {
        return res.status(401).json({ message: 'Authentication required' });
    }
    if (req.user.role !== 'admin') {
        securityLogger.warn('admin_access_denied', req, { role: req.user.role });
        return res.status(403).json({ message: 'Admin access required' });
    }
    return next();
}

/**
 * @deprecated Model A: All administrative endpoints now use requireAdmin.
 * Retained temporarily for backward compatibility with external clients or legacy tests.
 */
function requireAdminRoles(...allowedAdminRoles) {
    return requireAdmin;
}

const signToken = (user, sellerContext = null) =>
    jwt.sign(
        {
            id: user.id,
            email: user.email,
            role: user.role ?? 'buyer',
            adminRole: user.role === 'admin' ? (user.admin_role ?? 'ADMIN') : null,
            sellerType: user.seller_type ?? null,
            sellerCanSell: Boolean(user.seller_can_sell),
            businessId: sellerContext?.businessId ?? null,
            membershipId: sellerContext?.membershipId ?? null,
            membershipRole: sellerContext?.membershipRole ?? null,
            sellerAccountId: sellerContext?.sellerAccountId ?? sellerContext?.resourceOwnerId ?? null,
        },
        JWT_SECRET,
        {
            expiresIn: JWT_EXPIRES_IN,
            ...(JWT_ISSUER ? { issuer: JWT_ISSUER } : {}),
            ...(JWT_AUDIENCE ? { audience: JWT_AUDIENCE } : {}),
        }
    );

// ── Governed Model A: Canonical Authorization Policies & Engine ──────────────

const CANONICAL_MODULES = {
    FULFILLMENT_AND_LOGISTICS: ['orders', 'logistics', 'dashboard'],
    TRUST_SAFETY_AND_RESOLUTION: ['disputes', 'buyer_support', 'dashboard'],
    MERCHANT_AND_CATALOG: ['sellers', 'products', 'dashboard'],
    FINANCE_AND_ESCROW: ['payments', 'dashboard'],
    PLATFORM_GOVERNANCE: [
        'users',
        'admin_team',
        'dashboard',
        'platform_governance',
        'orders',
        'logistics',
        'disputes',
        'buyer_support',
        'sellers',
        'products',
        'payments',
        'risk_review',
    ],
};

const CANONICAL_POLICY = {
    FULFILLMENT_AND_LOGISTICS: {
        TEAM_MEMBER: [
            'dashboard.view',
            'orders.view',
            'orders.update_status',
            'logistics.view',
            'logistics.update',
        ],
        TEAM_LEADER: [
            'dashboard.view',
            'orders.view',
            'orders.update_status',
            'logistics.view',
            'logistics.update',
            'admin_team.view',
            'admin.invite.generate',
            'admin.invite.revoke',
        ],
    },
    TRUST_SAFETY_AND_RESOLUTION: {
        TEAM_MEMBER: [
            'dashboard.view',
            'disputes.view',
            'disputes.update_status',
            'buyer_support.view',
        ],
        TEAM_LEADER: [
            'dashboard.view',
            'disputes.view',
            'disputes.update_status',
            'buyer_support.view',
            'disputes.resolve',
            'disputes.resolve_appeal',
            'admin_team.view',
            'admin.invite.generate',
            'admin.invite.revoke',
        ],
    },
    MERCHANT_AND_CATALOG: {
        TEAM_MEMBER: [
            'dashboard.view',
            'sellers.view',
            'sellers.review_verification',
            'sellers.record_action',
            'products.view',
            'products.review',
        ],
        TEAM_LEADER: [
            'dashboard.view',
            'sellers.view',
            'sellers.review_verification',
            'sellers.record_action',
            'products.view',
            'products.review',
            'sellers.suspend_verification',
            'sellers.reinstate_verification',
            'sellers.update_approval',
            'admin_team.view',
            'admin.invite.generate',
            'admin.invite.revoke',
        ],
    },
    FINANCE_AND_ESCROW: {
        TEAM_MEMBER: [
            'dashboard.view',
            'payments.view',
            'escrow.freeze',
        ],
        TEAM_LEADER: [
            'dashboard.view',
            'payments.view',
            'escrow.freeze',
            'escrow.release',
            'escrow.refund',
            'escrow.partial_refund',
            'escrow.adjustment',
            'admin_team.view',
            'admin.invite.generate',
            'admin.invite.revoke',
        ],
    },
    PLATFORM_GOVERNANCE: {
        TEAM_MEMBER: [
            'dashboard.view',
            'users.view',
            'users.verify',
        ],
        TEAM_LEADER: [
            'dashboard.view',
            'users.view',
            'users.verify',
            'admin_team.view',
            'admin.invite.generate',
            'admin.invite.revoke',
        ],
        PLATFORM_ADMINISTRATOR: [
            'dashboard.view',
            'users.view',
            'users.verify',
            'admin_team.view',
            'admin.invite.generate',
            'admin.invite.revoke',
            'admin.assignment.manage',
        ],
    },
};

function computeEffectivePermissions(grantedPermissions = [], team, functionalRole) {
    const policy = CANONICAL_POLICY[team]?.[functionalRole] || [];
    let granted = grantedPermissions;
    if (typeof granted === 'string') {
        try {
            granted = JSON.parse(granted);
        } catch {
            granted = [];
        }
    }
    if (!Array.isArray(granted)) {
        granted = [];
    }
    const grantedSet = new Set(granted);
    return policy.filter(p => grantedSet.has(p));
}

function computeEffectiveModules(assignedModules = [], team, functionalRole) {
    const canonical = CANONICAL_MODULES[team] || [];
    const canonicalSet = new Set(canonical);
    const assigned = Array.isArray(assignedModules) ? assignedModules : [];
    return assigned.filter(m => canonicalSet.has(m));
}

async function getActiveAdminAssignment(userId) {
    const res = await db.query(
        `SELECT id, user_id, team, functional_role, modules, permissions, status,
                assigned_by, invite_id, code_id, assigned_at
           FROM admin_assignments
          WHERE user_id = $1
       ORDER BY CASE WHEN status = 'ACTIVE' THEN 1 WHEN status = 'SUSPENDED' THEN 2 ELSE 3 END,
                assigned_at DESC
          LIMIT 1`,
        [userId]
    );

    if (res.rows.length === 0) {
        return null;
    }

    const row = res.rows[0];
    const effectivePermissions = computeEffectivePermissions(row.permissions, row.team, row.functional_role);
    const effectiveModules = computeEffectiveModules(row.modules, row.team, row.functional_role);

    return {
        id: row.id,
        userId: row.user_id,
        team: row.team,
        functionalRole: row.functional_role,
        modules: effectiveModules,
        rawModules: row.modules,
        permissions: effectivePermissions,
        rawPermissions: row.permissions,
        effectivePermissions,
        effectiveModules,
        status: row.status,
        assignedBy: row.assigned_by,
        inviteId: row.invite_id,
        codeId: row.code_id,
        assignedAt: row.assigned_at,
    };
}

async function requireActiveAssignment(req, res, next) {
    if (!req.user) {
        return res.status(401).json({ message: 'Authentication required' });
    }
    if (req.user.role !== 'admin') {
        securityLogger.warn('admin_access_denied', req, { role: req.user.role });
        return res.status(403).json({ message: 'Admin access required' });
    }

    try {
        const assignment = await getActiveAdminAssignment(req.user.id);
        if (!assignment || assignment.status !== 'ACTIVE') {
            const status = assignment?.status || 'UNASSIGNED';
            const code = status === 'SUSPENDED'
                ? 'ASSIGNMENT_SUSPENDED'
                : status === 'REVOKED'
                ? 'ASSIGNMENT_REVOKED'
                : 'ASSIGNMENT_REQUIRED';
            const message = status === 'SUSPENDED'
                ? 'Admin assignment is suspended'
                : status === 'REVOKED'
                ? 'Admin assignment has been revoked'
                : 'Admin account requires assignment';

            return res.status(403).json({
                error: message,
                code,
                status,
            });
        }

        req.adminAssignment = assignment;
        req.effectivePermissions = new Set(assignment.effectivePermissions);
        req.effectiveModules = new Set(assignment.effectiveModules);
        return next();
    } catch (err) {
        console.error('[requireActiveAssignment]', utils.formatError(err));
        return res.status(500).json({ message: 'Failed to resolve admin assignment' });
    }
}

function requireModuleAccess(moduleId) {
    return async (req, res, next) => {
        await requireActiveAssignment(req, res, () => {
            if (!req.effectiveModules.has(moduleId)) {
                return res.status(403).json({
                    error: `Access to module "${moduleId}" is not permitted for your team assignment`,
                    code: 'MODULE_ACCESS_DENIED',
                    module: moduleId,
                    team: req.adminAssignment.team,
                });
            }
            return next();
        });
    };
}

function requirePermissionCheck(permission, serverRequiredTeam = null) {
    return async (req, res, next) => {
        await requireActiveAssignment(req, res, () => {
            if (serverRequiredTeam && req.adminAssignment.team !== serverRequiredTeam) {
                return res.status(403).json({
                    error: `Operation requires team "${serverRequiredTeam}"`,
                    code: 'FORBIDDEN_TEAM_BOUNDARY',
                    requiredTeam: serverRequiredTeam,
                    userTeam: req.adminAssignment.team,
                });
            }

            if (!req.effectivePermissions.has(permission)) {
                return res.status(403).json({
                    error: `Permission "${permission}" is required`,
                    code: 'PERMISSION_DENIED',
                    requiredPermission: permission,
                });
            }
            return next();
        });
    };
}

module.exports = {
    auth,
    configureTokenRevocation,
    isTokenRevoked,
    revokeToken,
    requireRoles,
    requireBuyerAccount,
    requireSellerAccount,
    requireAdmin,
    requireAdminRoles,
    signToken,
    hasPermission,
    PERMISSIONS,
    CANONICAL_MODULES,
    CANONICAL_POLICY,
    computeEffectivePermissions,
    computeEffectiveModules,
    getActiveAdminAssignment,
    requireActiveAssignment,
    requireModuleAccess,
    requirePermissionCheck,
};
