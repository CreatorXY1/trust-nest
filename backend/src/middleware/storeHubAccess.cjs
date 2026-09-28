'use strict';

function createRequireStoreHubRole({ resolveStoreHubRelationship, getUserById, formatError = (error) => error?.message }) {
    return (...allowedRelationshipTypes) => {
        const allowed = new Set(allowedRelationshipTypes.map((role) => String(role).toUpperCase()));
        return async (req, res, next) => {
            try {
                if (!req.authTokenPayload?.storeHub) {
                    return res.status(403).json({ message: 'A Store Hub account is required.' });
                }
                const context = await resolveStoreHubRelationship(req.user.id, req.authTokenPayload);
                if (!allowed.has(context.relationshipType)) {
                    return res.status(403).json({ message: 'Your Store Hub role does not allow this action.' });
                }
                if (context.accessMode !== 'OPERATIONAL') {
                    return res.status(403).json({ message: 'This business is not verified for Store Hub operations.' });
                }
                const currentUser = await getUserById(req.user.id);
                if (!currentUser || currentUser.deleted_at) {
                    return res.status(403).json({ message: 'This account is not active.' });
                }
                req.currentUser = currentUser;
                req.storeHubContext = context;
                req.currentBusiness = {
                    business_id: context.businessId,
                    business_display_name: context.businessName,
                    business_status: context.businessStatus,
                    stored_business_verification_status: context.businessVerificationStatus,
                    membership_role: context.relationshipType,
                    seller_account_id: context.sellerAccountId,
                };
                if (context.sellerAccountId) req.sellerResourceOwnerId = context.sellerAccountId;
                return next();
            } catch (error) {
                if (error?.status) return res.status(error.status).json({ message: error.message });
                console.error('[RequireStoreHubRole]', formatError(error));
                return res.status(500).json({ message: 'Failed to validate Store Hub access.' });
            }
        };
    };
}

function createRequireLegacySellerOnly({ businessRepository, formatError = (error) => error?.message }) {
    return async function requireLegacySellerOnly(req, res, next) {
        if (req.authTokenPayload?.storeHub === true) {
            return res.status(403).json({ message: 'This legacy Seller feature is not available to Store Hub accounts.' });
        }

        try {
            if (req.user?.id && await businessRepository.hasStoreHubRelationshipForUser(req.user.id)) {
                return res.status(403).json({ message: 'This legacy Seller feature is not available to Store Hub accounts.' });
            }
        } catch (error) {
            // Before the additive Store Hub schema is deployed, legacy users
            // remain on the legacy path. Other lookup failures fail closed.
            if (!['42P01', '42703'].includes(error?.code)) {
                console.error('[RequireLegacySellerOnly]', formatError(error));
                return res.status(500).json({ message: 'Failed to validate legacy Seller access.' });
            }
        }

        return next();
    };
}

module.exports = { createRequireLegacySellerOnly, createRequireStoreHubRole };
