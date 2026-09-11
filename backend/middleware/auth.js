const jwt = require('jsonwebtoken');
const { db } = require('../db');
const utils = require('../utils');

const JWT_SECRET = process.env.JWT_SECRET ?? 'dev-secret-change-in-prod';

async function auth(req, res, next) {
    const header = req.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return res.status(401).json({ message: 'Authentication required' });

    let decoded;
    try {
        decoded = jwt.verify(token, JWT_SECRET);
    } catch {
        return res.status(401).json({ message: 'Invalid or expired token' });
    }

    try {
        const userRes = await db.query(
            `SELECT id, name, email, role, admin_role, admin_employee_id, admin_department, seller_type, seller_can_sell, deletion_scheduled_for, deleted_at
               FROM users
              WHERE id = $1`,
            [decoded.id]
        );
        const account = userRes.rows[0];
        if (!account) return res.status(401).json({ message: 'Account not found' });

        if (account.deleted_at) {
            return res.status(403).json({ message: 'This account has been permanently deleted.' });
        }

        if (utils.isDateDue(account.deletion_scheduled_for)) {
            await utils.finalizeAccountDeletion(account.id);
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
        return next();
    } catch (err) {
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
            return res.status(401).json({ message: 'Authentication required' });
        }
        if (!hasPermission(req.user.role, permission)) {
            return res.status(403).json({ message: 'You do not have access to this resource' });
        }
        return next();
    };
}

function requireRoles(...allowedRoles) {
    return (req, res, next) => {
        if (!req.user) return res.status(401).json({ message: 'Authentication required' });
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
        { expiresIn: '7d' }
    );

module.exports = {
    auth,
    requireRoles,
    requireBuyerAccount,
    requireSellerAccount,
    requireAdmin,
    requireAdminRoles,
    signToken,
};
