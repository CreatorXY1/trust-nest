'use strict';

/**
 * Persistence boundary for seller businesses, memberships, and invitations.
 *
 * Existing commerce and financial tables intentionally continue to use their
 * seller_id user foreign keys. A business therefore keeps a
 * seller_account_id/resource owner so employees can operate on the existing
 * rows without rewriting validated escrow or order ownership.
 */
class BusinessRepository {
    constructor({ db }) {
        this.db = db;
    }

    async withTransaction(work) {
        const client = await this.db.connect();
        try {
            await client.query('BEGIN');
            const result = await work(client);
            await client.query('COMMIT');
            return result;
        } catch (err) {
            await client.query('ROLLBACK');
            throw err;
        } finally {
            client.release();
        }
    }

    executor(client) {
        return client || this.db;
    }

    async findActiveMembershipsForUser(userId, client) {
        const q = this.executor(client);
        const result = await q.query(
            `SELECT
                bm.id AS membership_id,
                bm.user_id,
                bm.business_id,
                bm.status AS membership_status,
                bm.business_role AS membership_role,
                bm.company_email,
                bm.created_at AS membership_created_at,
                b.display_name AS business_display_name,
                b.legal_name AS business_legal_name,
                b.business_type,
                b.business_address,
                b.business_city,
                b.business_country,
                b.status AS business_status,
                b.verification_status AS stored_business_verification_status,
                b.migration_status,
                b.seller_account_id,
                owner.email AS seller_account_email,
                owner.role AS seller_account_role,
                owner.seller_type AS seller_account_type,
                owner.seller_can_sell,
                owner.seller_onboarding_step,
                owner.seller_onboarding_completed,
                owner.business_type AS seller_business_type,
                owner.store_name AS seller_store_name,
                owner.business_address AS seller_business_address,
                owner.business_city AS seller_business_city,
                owner.business_country AS seller_business_country,
                CASE WHEN owner.role = 'seller' THEN 'PHP' ELSE owner.preferred_currency END AS seller_preferred_currency,
                owner.verification_status AS seller_verification_status,
                owner.deleted_at AS seller_deleted_at
             FROM business_memberships bm
             JOIN businesses b ON b.id = bm.business_id
             JOIN users owner ON owner.id = b.seller_account_id
             JOIN users member ON member.id = bm.user_id
             WHERE bm.user_id = $1
               AND bm.status = 'ACTIVE'
               AND b.status = 'ACTIVE'
               AND COALESCE(b.verification_status, 'UNVERIFIED') <> 'SUSPENDED'
               AND (bm.business_role = 'OWNER' OR COALESCE(b.verification_status, 'UNVERIFIED') = 'VERIFIED')
               AND owner.role = 'seller'
               AND owner.deleted_at IS NULL
               AND COALESCE(owner.verification_status, 'UNVERIFIED') <> 'SUSPENDED'
               AND member.role = 'seller'
               AND member.deleted_at IS NULL
               AND LOWER(member.email) = LOWER(bm.company_email)
             ORDER BY b.display_name ASC, bm.created_at ASC`,
            [userId]
        );
        return result.rows;
    }

    async findActiveStoreHubRelationshipsForUser(userId, client) {
        const q = this.executor(client);
        const result = await q.query(
            `SELECT
                bm.id AS relationship_id,
                bm.business_id,
                bm.business_role AS relationship_type,
                'BUSINESS_MEMBERSHIP'::text AS relationship_source,
                b.display_name AS business_display_name,
                b.status AS business_status,
                b.verification_status AS business_verification_status,
                b.seller_account_id
             FROM business_memberships bm
             JOIN businesses b ON b.id = bm.business_id
             JOIN users u ON u.id = bm.user_id
             WHERE bm.user_id = $1
               AND bm.authority_model = 'STORE_HUB'
               AND bm.business_role IN ('MANAGER','SELLER')
               AND bm.status = 'ACTIVE'
               AND b.status = 'ACTIVE'
               AND u.deleted_at IS NULL
               AND LOWER(u.email) = LOWER(bm.company_email)

             UNION ALL

             SELECT
                dwm.id AS relationship_id,
                dwm.business_id,
                'DELIVERY_WORKER'::text AS relationship_type,
                'DELIVERY_WORKER_MEMBERSHIP'::text AS relationship_source,
                b.display_name AS business_display_name,
                b.status AS business_status,
                b.verification_status AS business_verification_status,
                b.seller_account_id
             FROM delivery_worker_memberships dwm
             JOIN businesses b ON b.id = dwm.business_id
             JOIN users u ON u.id = dwm.user_id
             WHERE dwm.user_id = $1
               AND dwm.status = 'ACTIVE'
               AND b.status = 'ACTIVE'
               AND u.deleted_at IS NULL
               AND LOWER(u.email) = LOWER(dwm.email)
             ORDER BY business_display_name, relationship_id`,
            [userId]
        );
        return result.rows;
    }

    async hasStoreHubRelationshipForUser(userId, client) {
        const q = this.executor(client);
        const result = await q.query(
            `SELECT EXISTS (
                SELECT 1 FROM business_memberships
                 WHERE user_id = $1 AND authority_model = 'STORE_HUB'
                UNION ALL
                SELECT 1 FROM delivery_worker_memberships WHERE user_id = $1
             ) AS has_store_hub_relationship`,
            [userId]
        );
        return result.rows[0]?.has_store_hub_relationship === true;
    }

    async findBusinessCandidatesForSeller(sellerAccountId, client, forUpdate = false) {
        if (!client) throw new TypeError('A caller transaction client is required.');
        const result = await client.query(
            `SELECT *
               FROM businesses
              WHERE seller_account_id = $1
              ORDER BY id
              ${forUpdate ? 'FOR UPDATE' : ''}`,
            [sellerAccountId]
        );
        return result.rows;
    }

    async findActiveMembershipForUserAndBusiness(userId, businessId, client) {
        const rows = await this.findActiveMembershipsForUser(userId, client);
        return rows.find((row) => String(row.business_id) === String(businessId)) ?? null;
    }

    async findSellerIdentityByEmail(email, client) {
        const q = this.executor(client);
        const membershipResult = await q.query(
            `SELECT
                bm.id AS membership_id,
                bm.user_id,
                bm.business_id,
                bm.status AS membership_status,
                bm.business_role AS membership_role,
                bm.company_email,
                b.display_name AS business_display_name,
                b.legal_name AS business_legal_name,
                b.status AS business_status,
                b.verification_status AS stored_business_verification_status,
                b.seller_account_id,
                owner.email AS seller_account_email,
                owner.seller_can_sell,
                owner.seller_onboarding_completed,
                owner.verification_status AS seller_verification_status,
                owner.deleted_at AS seller_deleted_at,
                member.id AS member_id,
                member.email AS member_email,
                member.name AS member_name,
                member.role AS member_role,
                member.google_id AS member_google_id
             FROM business_memberships bm
             JOIN businesses b ON b.id = bm.business_id
             JOIN users owner ON owner.id = b.seller_account_id
             JOIN users member ON member.id = bm.user_id
             WHERE LOWER(bm.company_email) = $1
               AND LOWER(member.email) = $1
               AND bm.status = 'ACTIVE'
               AND b.status = 'ACTIVE'
               AND COALESCE(b.verification_status, 'UNVERIFIED') <> 'SUSPENDED'
               AND (bm.business_role = 'OWNER' OR COALESCE(b.verification_status, 'UNVERIFIED') = 'VERIFIED')
               AND owner.role = 'seller'
               AND owner.deleted_at IS NULL
               AND COALESCE(owner.verification_status, 'UNVERIFIED') <> 'SUSPENDED'
               AND member.role = 'seller'
               AND member.deleted_at IS NULL
             ORDER BY b.display_name ASC`,
            [email]
        );

        const invitationResult = await q.query(
            `SELECT
                si.id AS invitation_id,
                si.business_id,
                si.email,
                si.business_role AS invitation_role,
                si.expires_at,
                b.display_name AS business_display_name,
                b.legal_name AS business_legal_name,
                b.status AS business_status,
                b.verification_status AS stored_business_verification_status,
                b.seller_account_id,
                owner.email AS seller_account_email,
                owner.seller_can_sell,
                owner.verification_status AS seller_verification_status,
                owner.deleted_at AS seller_deleted_at
             FROM seller_invitations si
             JOIN businesses b ON b.id = si.business_id
             JOIN users owner ON owner.id = b.seller_account_id
             WHERE LOWER(si.email) = $1
               AND si.status = 'PENDING'
               AND si.expires_at > NOW()
               AND b.status = 'ACTIVE'
               AND COALESCE(b.verification_status, 'UNVERIFIED') = 'VERIFIED'
               AND owner.role = 'seller'
               AND owner.deleted_at IS NULL
               AND COALESCE(owner.verification_status, 'UNVERIFIED') <> 'SUSPENDED'
             ORDER BY si.created_at DESC`,
            [email]
        );

        return {
            memberships: membershipResult.rows,
            invitations: invitationResult.rows,
        };
    }

    async findPendingInvitationByTokenHash(tokenHash, client) {
        const q = this.executor(client);
        const result = await q.query(
            `SELECT
                si.id AS invitation_id,
                si.business_id,
                si.email,
                si.business_role AS invitation_role,
                si.expires_at,
                b.display_name AS business_display_name,
                b.status AS business_status,
                b.verification_status AS stored_business_verification_status,
                b.seller_account_id,
                owner.verification_status AS seller_verification_status,
                owner.deleted_at AS seller_deleted_at
             FROM seller_invitations si
             JOIN businesses b ON b.id = si.business_id
             JOIN users owner ON owner.id = b.seller_account_id
             WHERE si.token_hash = $1
               AND si.status = 'PENDING'
               AND si.expires_at > NOW()
               AND b.status = 'ACTIVE'
               AND COALESCE(b.verification_status, 'UNVERIFIED') = 'VERIFIED'
               AND owner.role = 'seller'
               AND owner.deleted_at IS NULL
               AND COALESCE(owner.verification_status, 'UNVERIFIED') <> 'SUSPENDED'
             FOR UPDATE OF si`,
            [tokenHash]
        );
        return result.rows[0] ?? null;
    }

    async createBusiness({
        id,
        sellerAccountId,
        legacySourceUserId = null,
        displayName,
        legalName = null,
        businessType = null,
        businessAddress = null,
        businessCity = null,
        businessCountry = null,
        verificationStatus = 'UNVERIFIED',
        status = 'ACTIVE',
        migrationStatus = 'READY',
    }, client) {
        if (!client) {
            throw new TypeError('createBusiness requires the caller transaction client.');
        }
        const q = this.executor(client);
        await q.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [sellerAccountId]);
        const result = await q.query(
            `INSERT INTO businesses (
                id,
                seller_account_id,
                legacy_source_user_id,
                display_name,
                legal_name,
                business_type,
                business_address,
                business_city,
                business_country,
                verification_status,
                status,
                migration_status
             )
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
             RETURNING *`,
            [
                id,
                sellerAccountId,
                legacySourceUserId,
                displayName,
                legalName,
                businessType,
                businessAddress,
                businessCity,
                businessCountry,
                verificationStatus,
                status,
                migrationStatus,
            ]
        );
        return result.rows[0] ?? null;
    }

    async createMembership({
        id,
        businessId,
        userId,
        companyEmail,
        businessRole = 'OWNER',
        status = 'ACTIVE',
        invitedBy = null,
    }, client) {
        const q = this.executor(client);
        const result = await q.query(
            `INSERT INTO business_memberships (
                id, business_id, user_id, company_email, business_role, status, invited_by, joined_at
             )
             VALUES ($1,$2,$3,LOWER($4),$5,$6,$7,NOW())
             ON CONFLICT (business_id, user_id)
             DO UPDATE SET
                company_email = EXCLUDED.company_email,
                business_role = EXCLUDED.business_role,
                status = EXCLUDED.status,
                invited_by = COALESCE(EXCLUDED.invited_by, business_memberships.invited_by),
                joined_at = COALESCE(business_memberships.joined_at, NOW())
             RETURNING *`,
            [id, businessId, userId, companyEmail, businessRole, status, invitedBy]
        );
        return result.rows[0] ?? null;
    }

    async findMembershipByBusinessAndEmail(businessId, email, client) {
        const q = this.executor(client);
        const result = await q.query(
            `SELECT id, business_id, user_id, company_email, business_role, status
               FROM business_memberships
              WHERE business_id = $1
                AND LOWER(company_email) = LOWER($2)
                AND status IN ('INVITED', 'ACTIVE', 'SUSPENDED')
              LIMIT 1`,
            [businessId, email]
        );
        return result.rows[0] ?? null;
    }

    async createInvitation({ id, businessId, email, tokenHash, businessRole = 'STAFF', invitedBy, expiresAt }, client) {
        const q = this.executor(client);
        await q.query(
            `UPDATE seller_invitations
                SET status = 'REVOKED', revoked_at = NOW()
              WHERE business_id = $1
                AND LOWER(email) = LOWER($2)
                AND status = 'PENDING'`,
            [businessId, email]
        );

        const result = await q.query(
            `INSERT INTO seller_invitations (
                id, business_id, email, token_hash, business_role, invited_by, expires_at
             )
             VALUES ($1,$2,LOWER($3),$4,$5,$6,$7)
             RETURNING id, business_id, email, business_role, expires_at, created_at`,
            [id, businessId, email, tokenHash, businessRole, invitedBy, expiresAt]
        );
        return result.rows[0] ?? null;
    }

    async acceptInvitation({ invitationId, userId, email }, client) {
        const q = this.executor(client);
        const invitationResult = await q.query(
            `UPDATE seller_invitations
                SET status = 'ACCEPTED', accepted_at = NOW(), accepted_by = $2
              WHERE id = $1
                AND LOWER(email) = LOWER($3)
                AND status = 'PENDING'
                AND expires_at > NOW()
              RETURNING id, business_id, email, business_role`,
            [invitationId, userId, email]
        );
        const invitation = invitationResult.rows[0] ?? null;
        if (!invitation) return null;

        await this.createMembership({
            id: require('crypto').randomUUID(),
            businessId: invitation.business_id,
            userId,
            companyEmail: invitation.email,
            businessRole: invitation.business_role,
            status: 'ACTIVE',
            invitedBy: null,
        }, client);

        return invitation;
    }

    async syncBusinessFromSellerUser(userId, data, client) {
        const q = this.executor(client);
        await q.query(
            `UPDATE businesses
                SET display_name = COALESCE(NULLIF($2, ''), display_name),
                    legal_name = COALESCE(NULLIF($2, ''), legal_name),
                    business_type = $3,
                    business_address = $4,
                    business_city = $5,
                    business_country = $6,
                    verification_status = COALESCE($7, verification_status),
                    updated_at = NOW()
              WHERE seller_account_id = $1`,
            [
                userId,
                String(data.storeName ?? '').trim(),
                data.businessType ?? null,
                data.businessAddress ?? null,
                data.businessCity ?? null,
                data.businessCountry ?? null,
                data.verificationStatus ?? null,
            ]
        );
    }

    async syncBusinessVerificationStatus(sellerAccountId, verificationStatus, client) {
        const q = this.executor(client);
        await q.query(
            `UPDATE businesses
                SET verification_status = $2,
                    status = CASE
                        WHEN $2 = 'SUSPENDED' THEN 'SUSPENDED'
                        WHEN status = 'SUSPENDED' THEN 'ACTIVE'
                        ELSE status
                    END,
                    updated_at = NOW()
              WHERE seller_account_id = $1`,
            [sellerAccountId, verificationStatus]
        );
    }
}

module.exports = { BusinessRepository };
