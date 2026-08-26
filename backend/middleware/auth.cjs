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

function requireAdminRoles(...allowedAdminRoles) {
    const normalized = allowedAdminRoles.map((role) => utils.normalizeAdminRole(role));
    return (req, res, next) => {
        if (!req.user || !hasPermission(req.user.role, PERMISSIONS.ACCESS_ADMIN)) {
            securityLogger.warn('admin_access_denied', req, { allowedAdminRoles });
            return res.status(403).json({ message: 'Admin access required' });
        }
        const role = utils.ensureAdminRole(req.user);
        if (!normalized.includes(role)) {
            securityLogger.warn('admin_role_denied', req, { allowedAdminRoles: normalized, adminRole: role });
            return res.status(403).json({ message: 'Your admin role does not allow this action' });
        }
        return next();
    };
}

const signToken = (user, sellerContext = null) =>
    jwt.sign(
        {
            id: user.id,
            email: user.email,
            role: user.role ?? 'buyer',
            adminRole: user.admin_role ?? null,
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

module.exports = {
    auth,
    configureTokenRevocation,
    isTokenRevoked,
    revokeToken,
    requireRoles,
    requireBuyerAccount,
    requireSellerAccount,
    requireAdminRoles,
    signToken,
    hasPermission,
    PERMISSIONS,
};
