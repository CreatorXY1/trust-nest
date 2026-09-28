'use strict';

function createRequireBuyerAccount({ businessRepository, requireBuyerAccountBase, formatError = (error) => error?.message }) {
    return async function requireBuyerAccount(req, res, next) {
        try {
            if (req.authTokenPayload?.storeHub === true
                || await businessRepository.hasStoreHubRelationshipForUser(req.user.id)) {
                return res.status(403).json({ message: 'Store Hub accounts cannot use Buyer Portal features.' });
            }
        } catch (error) {
            if (!['42P01', '42703'].includes(error?.code)) {
                console.error('[RequireBuyerAccount]', formatError(error));
                return res.status(500).json({ message: 'Failed to validate account access.' });
            }
            // Legacy deployments may run before the additive relationship schema.
        }
        return requireBuyerAccountBase(req, res, next);
    };
}

function createRequireSellerType({
    isAdminRole,
    getUserById,
    hasPermission,
    sellerPermission,
    businessRepository,
    requireStoreHubRole,
    formatError = (error) => error?.message,
}) {
    return (...allowedTypes) => {
        const allowed = allowedTypes.map((type) => String(type).toLowerCase());
        return async (req, res, next) => {
            try {
                if (isAdminRole(req.user)) return next();

                if (req.authTokenPayload?.storeHub === true) {
                    return requireStoreHubRole('SELLER')(req, res, next);
                }

                const user = await getUserById(req.user.id);
                if (!user) return res.status(404).json({ message: 'User not found' });
                if (!hasPermission(user.role, sellerPermission)) {
                    return res.status(403).json({ message: 'Seller access required' });
                }

                const type = String(user.seller_type ?? '').toLowerCase();
                if (!allowed.includes(type)) {
                    return res.status(403).json({ message: 'You do not have access to this seller portal' });
                }

                req.currentUser = user;
                try {
                    if (await businessRepository.hasStoreHubRelationshipForUser(user.id)) {
                        return res.status(403).json({ message: 'This account must use Store Hub sign in.' });
                    }
                } catch (error) {
                    if (!['42P01', '42703'].includes(error?.code)) throw error;
                }
                const memberships = await businessRepository.findActiveMembershipsForUser(user.id);
                if (!memberships.length) {
                    return res.status(403).json({
                        message: 'Your account is not associated with an active TrustNest business seller.',
                    });
                }
                if (memberships.length !== 1) {
                    return res.status(409).json({
                        message: 'This account has multiple legacy business relationships and requires account resolution.',
                    });
                }

                const selectedBusiness = memberships[0];
                const requestedBusinessId = req.authTokenPayload?.businessId ?? null;
                if (requestedBusinessId && String(selectedBusiness.business_id) !== String(requestedBusinessId)) {
                    return res.status(403).json({ message: 'The account business relationship changed. Sign in again.' });
                }
                req.currentBusiness = selectedBusiness;
                req.sellerResourceOwnerId = selectedBusiness.seller_account_id;
                return next();
            } catch (error) {
                console.error('[RequireSellerType]', formatError(error));
                return res.status(500).json({ message: 'Failed to validate seller access' });
            }
        };
    };
}

module.exports = { createRequireBuyerAccount, createRequireSellerType };
