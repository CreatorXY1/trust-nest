'use strict';

class SellerMembershipError extends Error {
    constructor(message, status = 403) {
        super(message);
        this.status = status;
    }
}

function publicMembership(row) {
    return {
        id: row.membership_id,
        businessId: row.business_id,
        role: row.membership_role,
        status: row.membership_status,
        companyEmail: row.company_email,
        business: {
            id: row.business_id,
            displayName: row.business_display_name,
            legalName: row.business_legal_name ?? null,
            status: row.business_status,
            verificationStatus: row.seller_verification_status
                ?? row.stored_business_verification_status
                ?? 'UNVERIFIED',
            migrationStatus: row.migration_status ?? 'READY',
        },
    };
}

function publicContext(row) {
    const membership = publicMembership(row);
    return {
        membershipId: membership.id,
        businessId: membership.businessId,
        membershipRole: membership.role,
        business: membership.business,
    };
}

class SellerMembershipService {
    constructor({ businessRepository }) {
        this.businessRepository = businessRepository;
    }

    async getState(userId, requestedBusinessId = null, client) {
        if (!this.businessRepository) {
            throw new SellerMembershipError('Seller business membership is not configured.', 503);
        }

        const rows = await this.businessRepository.findActiveMembershipsForUser(userId, client);
        if (!rows.length) {
            throw new SellerMembershipError(
                'Your account is not associated with an active TrustNest business seller.',
                403
            );
        }

        if (rows.length > 1) {
            throw new SellerMembershipError(
                'This account has multiple legacy business relationships and requires account resolution.',
                409
            );
        }

        let selected = null;
        if (requestedBusinessId) {
            selected = rows.find((row) => String(row.business_id) === String(requestedBusinessId)) ?? null;
            if (!selected) {
                throw new SellerMembershipError('The requested business is not authorized for this account.', 403);
            }
        } else if (rows.length === 1) {
            selected = rows[0];
        }

        return {
            rows,
            context: selected,
            memberships: rows.map(publicMembership),
            publicContext: publicContext(selected),
        };
    }

    publicMembership(row) {
        return publicMembership(row);
    }

    publicContext(row) {
        return publicContext(row);
    }
}

module.exports = {
    SellerMembershipError,
    SellerMembershipService,
    publicMembership,
    publicContext,
};
