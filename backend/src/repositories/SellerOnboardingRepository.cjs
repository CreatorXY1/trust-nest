'use strict';

class SellerOnboardingRepository {
    constructor({ db, uuid }) {
        this.db = db;
        this.uuid = uuid;
    }

    executor(client) {
        return client || this.db;
    }

    async withTransaction(work) {
        const client = await this.db.connect();
        try {
            await client.query('BEGIN');
            const result = await work(client);
            await client.query('COMMIT');
            return result;
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }
    }

    async findUser(userId, client) {
        const result = await this.executor(client).query(
            `SELECT id, name, first_name, middle_name, last_name, email, phone, role,
                    seller_type, seller_can_sell, verification_status,
                    email_verification_status, email_verified_at,
                    phone_verification_status, deleted_at
               FROM users
              WHERE id = $1`,
            [userId]
        );
        return result.rows[0] ?? null;
    }

    async findApplicationBySellerId(sellerId, client, forUpdate = false) {
        const result = await this.executor(client).query(
            `SELECT * FROM seller_onboarding_applications
              WHERE seller_id = $1
              ${forUpdate ? 'FOR UPDATE' : ''}`,
            [sellerId]
        );
        return result.rows[0] ?? null;
    }

    async findBusinessBySellerId(sellerId, client, forUpdate = false) {
        const result = await this.executor(client).query(
            `SELECT b.*
               FROM businesses b
              WHERE b.seller_account_id = $1
              ORDER BY b.id
              ${forUpdate ? 'FOR UPDATE' : ''}`,
            [sellerId]
        );
        if (result.rows.length > 1) {
            const error = new Error('Seller business identity is ambiguous and requires governed resolution.');
            error.status = 409;
            throw error;
        }
        return result.rows[0] ?? null;
    }

    async findOwnerMembership(sellerId, businessId, client) {
        return this.findMembership(sellerId, businessId, client, 'OWNER');
    }

    async findMembership(sellerId, businessId, client, businessRole = null) {
        const result = await this.executor(client).query(
            `SELECT bm.*
               FROM business_memberships bm
              WHERE bm.user_id = $1
                AND bm.business_id = $2
                AND ($3::text IS NULL OR bm.business_role = $3)
                AND bm.status = 'ACTIVE'
              LIMIT 1`,
            [sellerId, businessId, businessRole]
        );
        return result.rows[0] ?? null;
    }

    async createApplication({ id, sellerId, businessId = null }, client) {
        const result = await this.executor(client).query(
            `INSERT INTO seller_onboarding_applications
                (id, seller_id, business_id, current_step, account_status,
                 business_status, ownership_status, compliance_status, payout_status, overall_status)
             VALUES ($1, $2, $3, 2, 'ACCOUNT_CREATED', 'NOT_STARTED', 'NOT_STARTED',
                     'NOT_STARTED', 'NOT_STARTED', 'ACCOUNT_CREATED')
             ON CONFLICT (seller_id) DO UPDATE SET
                 business_id = COALESCE(EXCLUDED.business_id, seller_onboarding_applications.business_id),
                 updated_at = NOW()
             RETURNING *`,
            [id, sellerId, businessId]
        );
        return result.rows[0];
    }

    async createBusiness(data, client) {
        if (!client) {
            throw new TypeError('createBusiness requires the caller transaction client.');
        }
        const executor = this.executor(client);
        await executor.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [data.sellerId]);
        const result = await executor.query(
            `INSERT INTO businesses (
                id, seller_account_id, display_name, legal_name, business_type,
                business_address, barangay, business_city, business_region,
                postal_code, business_country, latitude, longitude, business_contact_number,
                business_email, website_social, verification_status, status, migration_status
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,'UNVERIFIED','ACTIVE','READY')
             RETURNING *`,
            [
                data.id, data.sellerId, data.storeBrandName, data.legalBusinessName,
                data.businessType, data.businessAddress, data.barangay, data.city,
                data.region, data.postalCode, data.country, data.latitude, data.longitude, data.businessContactNumber,
                data.businessEmail, data.websiteSocial,
            ]
        );
        return result.rows[0] ?? null;
    }

    async updateBusiness(businessId, data, client) {
        const result = await this.executor(client).query(
            `UPDATE businesses
                SET display_name=$2, legal_name=$3, business_type=$4,
                    business_address=$5, barangay=$6, business_city=$7,
                    business_region=$8, postal_code=$9, business_country=$10,
                    latitude=$11, longitude=$12, business_contact_number=$13, business_email=$14,
                    website_social=$15, updated_at=NOW()
              WHERE id=$1
              RETURNING *`,
            [
                businessId, data.storeBrandName, data.legalBusinessName, data.businessType,
                data.businessAddress, data.barangay, data.city, data.region,
                data.postalCode, data.country, data.latitude, data.longitude, data.businessContactNumber,
                data.businessEmail, data.websiteSocial,
            ]
        );
        return result.rows[0] ?? null;
    }

    async updateBusinessLocation(businessId, sellerId, latitude, longitude, client) {
        const result = await this.executor(client).query(
            `UPDATE businesses
                SET latitude=$3, longitude=$4, updated_at=NOW()
              WHERE id=$1 AND seller_account_id=$2
              RETURNING *`,
            [businessId, sellerId, latitude, longitude]
        );
        return result.rows[0] ?? null;
    }

    async updateLegacySellerProfile(sellerId, data, client) {
        const result = await this.executor(client).query(
            `UPDATE users
                SET business_type=$2, store_name=$3, business_address=$4,
                    business_city=$5, business_country=$6, updated_at=NOW()
              WHERE id=$1
              RETURNING id`,
            [sellerId, data.businessType, data.storeBrandName, data.businessAddress, data.city, data.country]
        );
        return result.rows[0] ?? null;
    }

    async updateLegacyVerificationStatus(sellerId, status, canSell, client) {
        const result = await this.executor(client).query(
            `UPDATE users
                SET verification_status=$2, seller_can_sell=$3, updated_at=NOW()
              WHERE id=$1
              RETURNING id, verification_status, seller_can_sell`,
            [sellerId, status, Boolean(canSell)]
        );
        return result.rows[0] ?? null;
    }

    async updateApplication(applicationId, fields, client) {
        const entries = Object.entries(fields).filter(([, value]) => value !== undefined);
        if (!entries.length) return this.findApplicationById(applicationId, client);
        const columns = entries.map(([column], index) => `${column}=$${index + 2}`);
        const values = entries.map(([, value]) => value);
        const result = await this.executor(client).query(
            `UPDATE seller_onboarding_applications
                SET ${columns.join(', ')}, version=version+1, updated_at=NOW()
              WHERE id=$1
              RETURNING *`,
            [applicationId, ...values]
        );
        return result.rows[0] ?? null;
    }

    async findApplicationById(applicationId, client) {
        const result = await this.executor(client).query(
            'SELECT * FROM seller_onboarding_applications WHERE id=$1',
            [applicationId]
        );
        return result.rows[0] ?? null;
    }

    async createMembership({ id, businessId, sellerId, email, businessRole = 'STAFF' }, client) {
        const result = await this.executor(client).query(
            `INSERT INTO business_memberships
                (id, business_id, user_id, company_email, business_role, status, joined_at)
             VALUES ($1,$2,$3,LOWER($4),$5,'ACTIVE',NOW())
             ON CONFLICT (business_id, user_id) DO UPDATE SET
                 company_email=EXCLUDED.company_email, business_role=EXCLUDED.business_role, status='ACTIVE', joined_at=COALESCE(business_memberships.joined_at, NOW())
             RETURNING *`,
            [id, businessId, sellerId, email, businessRole]
        );
        return result.rows[0] ?? null;
    }

    async updateMembershipRole(sellerId, businessId, businessRole, client) {
        const result = await this.executor(client).query(
            `UPDATE business_memberships
                SET business_role=$3, status='ACTIVE', joined_at=COALESCE(joined_at, NOW())
              WHERE user_id=$1 AND business_id=$2
              RETURNING *`,
            [sellerId, businessId, businessRole]
        );
        return result.rows[0] ?? null;
    }

    async findOwnership(businessId, client) {
        const result = await this.executor(client).query(
            'SELECT * FROM business_ownership WHERE business_id=$1 LIMIT 1',
            [businessId]
        );
        return result.rows[0] ?? null;
    }

    async upsertOwnership(data, client) {
        const result = await this.executor(client).query(
            `INSERT INTO business_ownership
                (id, business_id, registrant_id, is_owner, registrant_role,
                 owner_representative_name, owner_id_number_encrypted, contact_number,
                 authorization_type, authorization_document_id, status)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
             ON CONFLICT (business_id) DO UPDATE SET
                 registrant_id=EXCLUDED.registrant_id, is_owner=EXCLUDED.is_owner,
                 registrant_role=EXCLUDED.registrant_role,
                 owner_representative_name=EXCLUDED.owner_representative_name,
                 owner_id_number_encrypted=EXCLUDED.owner_id_number_encrypted,
                 contact_number=EXCLUDED.contact_number, authorization_type=EXCLUDED.authorization_type,
                 authorization_document_id=EXCLUDED.authorization_document_id, status=EXCLUDED.status,
                 updated_at=NOW()
             RETURNING *`,
            [
                data.id, data.businessId, data.sellerId, data.isOwner, data.role,
                data.ownerRepresentativeName, data.ownerIdNumberEncrypted,
                data.contactNumber, data.authorizationType, data.authorizationDocumentId,
                data.status,
            ]
        );
        return result.rows[0] ?? null;
    }

    async replaceBeneficialOwners(businessId, owners, client) {
        const q = this.executor(client);
        await q.query('DELETE FROM beneficial_owners WHERE business_id=$1', [businessId]);
        for (const owner of owners) {
            await q.query(
                `INSERT INTO beneficial_owners (id, business_id, full_name, ownership_percentage, status)
                 VALUES ($1,$2,$3,$4,'SUBMITTED')`,
                [owner.id, businessId, owner.fullName, owner.ownershipPercentage]
            );
        }
    }

    async findBeneficialOwners(businessId, client) {
        const result = await this.executor(client).query(
            'SELECT id, business_id, full_name, ownership_percentage, status FROM beneficial_owners WHERE business_id=$1 ORDER BY created_at ASC',
            [businessId]
        );
        return result.rows;
    }

    async findVerificationBySellerId(sellerId, client, forUpdate = false) {
        const result = await this.executor(client).query(
            `SELECT * FROM seller_verifications
              WHERE seller_id=$1
              ORDER BY submission_date DESC
              LIMIT 1
              ${forUpdate ? 'FOR UPDATE' : ''}`,
            [sellerId]
        );
        return result.rows[0] ?? null;
    }

    async createVerification(data, client) {
        const result = await this.executor(client).query(
            `INSERT INTO seller_verifications (id, seller_id, status, government_id_type,
                    store_name, contact_phone, contact_email)
             VALUES ($1,$2,'INCOMPLETE',$3,$4,$5,$6)
             RETURNING *`,
            [data.id, data.sellerId, data.governmentIdType, data.storeName, data.contactPhone, data.contactEmail]
        );
        return result.rows[0] ?? null;
    }

    async findDocumentByIdForSeller(documentId, sellerId, client) {
        const result = await this.executor(client).query(
            `SELECT vd.*
               FROM verification_documents vd
               JOIN seller_verifications sv ON sv.id=vd.verification_id
              WHERE vd.id=$1 AND sv.seller_id=$2`,
            [documentId, sellerId]
        );
        return result.rows[0] ?? null;
    }

    async findDocumentByIdForAdmin(documentId, verificationId, client) {
        const result = await this.executor(client).query(
            `SELECT vd.id, vd.verification_id, vd.document_type, vd.storage_key, vd.s3_key,
                    vd.file_name, vd.file_size, vd.mime_type, vd.status, sv.seller_id,
                    b.id AS business_id
               FROM verification_documents vd
               JOIN seller_verifications sv ON sv.id=vd.verification_id
               LEFT JOIN seller_onboarding_applications a ON a.seller_id=sv.seller_id
               LEFT JOIN businesses b ON b.id=a.business_id
              WHERE vd.id=$1 AND vd.verification_id=$2`,
            [documentId, verificationId]
        );
        return result.rows[0] ?? null;
    }

    async insertDocument(data, client) {
        const result = await this.executor(client).query(
            `INSERT INTO verification_documents
                (id, verification_id, document_type, file_url, s3_key, storage_key,
                 file_name, file_size, mime_type, status)
             VALUES ($1,$2,$3,'private://seller-onboarding',$4,$5,$6,$7,$8,'SUBMITTED')
             RETURNING id, verification_id, document_type, file_name, file_size, mime_type, status, created_at`,
            [data.id, data.verificationId, data.documentType, data.storageKey, data.storageKey, data.fileName, data.fileSize, data.mimeType]
        );
        return result.rows[0] ?? null;
    }

    async findDocuments(sellerId, client) {
        const result = await this.executor(client).query(
            `SELECT vd.id, vd.verification_id, vd.document_type, vd.file_name,
                    vd.file_size, vd.mime_type, vd.status, vd.rejection_note, vd.created_at
               FROM verification_documents vd
               JOIN seller_verifications sv ON sv.id=vd.verification_id
              WHERE sv.seller_id=$1
              ORDER BY vd.created_at ASC`,
            [sellerId]
        );
        return result.rows;
    }

    async updateVerification(verificationId, fields, client) {
        const entries = Object.entries(fields).filter(([, value]) => value !== undefined);
        const columns = entries.map(([column], index) => `${column}=$${index + 2}`);
        const values = entries.map(([, value]) => value);
        const result = await this.executor(client).query(
            `UPDATE seller_verifications SET ${columns.join(', ')}, updated_at=NOW() WHERE id=$1 RETURNING *`,
            [verificationId, ...values]
        );
        return result.rows[0] ?? null;
    }

    async findPayoutBySellerId(sellerId, client, forUpdate = false) {
        const result = await this.executor(client).query(
            `SELECT id, seller_id, business_id, method, account_holder_name, provider,
                    account_identifier_encrypted, account_identifier_last4, currency, verification_status,
                    verification_reason, verified_at, created_at, updated_at
               FROM seller_payout_accounts
              WHERE seller_id=$1 AND is_active=TRUE
              ORDER BY created_at DESC
              LIMIT 1
              ${forUpdate ? 'FOR UPDATE' : ''}`,
            [sellerId]
        );
        return result.rows[0] ?? null;
    }

    async upsertPayout(data, client) {
        const result = await this.executor(client).query(
            `INSERT INTO seller_payout_accounts
                (id, seller_id, business_id, method, account_holder_name, provider,
                 account_identifier_encrypted, account_identifier_last4, currency,
                 verification_status, is_active)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'PHP','SUBMITTED',TRUE)
             ON CONFLICT (seller_id) WHERE is_active=TRUE DO UPDATE SET
                 business_id=EXCLUDED.business_id, method=EXCLUDED.method,
                 account_holder_name=EXCLUDED.account_holder_name, provider=EXCLUDED.provider,
                 account_identifier_encrypted=EXCLUDED.account_identifier_encrypted,
                 account_identifier_last4=EXCLUDED.account_identifier_last4, currency='PHP',
                 verification_status='SUBMITTED', verification_reason=NULL, verified_at=NULL, updated_at=NOW()
             RETURNING id, seller_id, business_id, method, account_holder_name, provider,
                       account_identifier_last4, currency, verification_status, verification_reason, verified_at, created_at, updated_at`,
            [data.id, data.sellerId, data.businessId, data.method, data.accountHolderName, data.provider, data.accountIdentifierEncrypted, data.accountIdentifierLast4]
        );
        return result.rows[0] ?? null;
    }

    async updatePayoutVerification(payoutId, status, reason, adminId, client) {
        const result = await this.executor(client).query(
            `UPDATE seller_payout_accounts
                SET verification_status=$2, verification_reason=$3,
                    verified_by=$4, verified_at=CASE WHEN $2='VERIFIED' THEN NOW() ELSE NULL END,
                    updated_at=NOW()
              WHERE id=$1
              RETURNING id, seller_id, business_id, method, account_holder_name, provider,
                        account_identifier_last4, currency, verification_status, verification_reason, verified_at, created_at, updated_at`,
            [payoutId, status, reason, adminId]
        );
        return result.rows[0] ?? null;
    }

    async syncComplianceReview(sellerId, status, reason, client) {
        const normalized = String(status ?? '').toUpperCase();
        const mapped = normalized === 'VERIFIED'
            ? 'VERIFIED'
            : normalized === 'REJECTED'
                ? 'REJECTED'
                : normalized === 'NEEDS_RESUBMISSION'
                    ? 'NEEDS_RESUBMISSION'
                    : normalized === 'SUSPENDED'
                        ? 'SUSPENDED'
                        : 'UNDER_REVIEW';
        const result = await this.executor(client).query(
            `UPDATE seller_onboarding_applications a
                SET compliance_status=$2,
                    ownership_status=CASE WHEN $2 IN ('VERIFIED','REJECTED','NEEDS_RESUBMISSION','SUSPENDED') THEN $2 ELSE ownership_status END,
                    business_status=CASE WHEN $2 IN ('VERIFIED','REJECTED','NEEDS_RESUBMISSION','SUSPENDED') THEN $2 ELSE business_status END,
                    overall_status=CASE WHEN $2='VERIFIED' THEN 'COMPLIANCE_APPROVED' WHEN $2 IN ('REJECTED','NEEDS_RESUBMISSION') THEN $2 ELSE 'UNDER_REVIEW' END,
                    rejection_reason=$3, version=version+1, updated_at=NOW()
              WHERE a.seller_id=$1
              RETURNING *`,
            [sellerId, mapped, reason ?? null]
        );
        await this.executor(client).query(
            `UPDATE business_ownership
                SET status=$2, updated_at=NOW()
              WHERE business_id=(SELECT business_id FROM seller_onboarding_applications WHERE seller_id=$1)`,
            [sellerId, mapped]
        );
        await this.executor(client).query(
            `UPDATE beneficial_owners
                SET status=$2, updated_at=NOW()
              WHERE business_id=(SELECT business_id FROM seller_onboarding_applications WHERE seller_id=$1)`,
            [sellerId, mapped]
        );
        return result.rows[0] ?? null;
    }

    async findPayoutById(payoutId, client) {
        const result = await this.executor(client).query(
            'SELECT * FROM seller_payout_accounts WHERE id=$1',
            [payoutId]
        );
        return result.rows[0] ?? null;
    }

    async writeAudit({ actorId, action, businessId, sellerId, status, metadata = {}, ipAddress = null, userAgent = null }, client) {
        await this.executor(client).query(
            `INSERT INTO audit_trail (id, user_id, action, ip_address, user_agent, metadata)
             VALUES ($1,$2,$3,$4,$5,$6::jsonb)`,
            [this.uuid?.() ?? require('crypto').randomUUID(), actorId, action, ipAddress, userAgent, JSON.stringify({
                sellerId, businessId, status, ...metadata,
            })]
        );
    }

    async syncSellerActivation(sellerId, client) {
        const result = await this.executor(client).query(
            `SELECT a.*, p.verification_status AS payout_verification_status,
                    b.verification_status AS business_verification_status,
                    bo.status AS ownership_verification_status,
                    u.email_verified_at, u.email_verification_status
               FROM seller_onboarding_applications a
               JOIN businesses b ON b.id=a.business_id
               JOIN users u ON u.id=a.seller_id
               LEFT JOIN business_ownership bo ON bo.business_id=b.id
               LEFT JOIN seller_payout_accounts p ON p.seller_id=a.seller_id AND p.is_active=TRUE
              WHERE a.seller_id=$1
              FOR UPDATE OF a`,
            [sellerId]
        );
        const state = result.rows[0] ?? null;
        if (!state) return null;
        const previouslyActivated = Boolean(state.seller_activated);
        const emailVerified = Boolean(state.email_verified_at)
            || state.email_verification_status === 'VERIFIED';
        const eligible = emailVerified
            && state.business_verification_status === 'VERIFIED'
            && state.ownership_verification_status === 'VERIFIED'
            && state.compliance_status === 'VERIFIED'
            && state.payout_verification_status === 'VERIFIED';
        await this.executor(client).query(
            `UPDATE seller_onboarding_applications
                SET overall_status=$2, current_step=5, seller_activated=$3, updated_at=NOW()
              WHERE id=$1`,
            [state.id, eligible ? 'SELLER_ACTIVATED' : state.overall_status, eligible]
        );
        await this.executor(client).query(
            `UPDATE users SET seller_can_sell=$2, seller_onboarding_completed=$3, seller_onboarding_step=5, updated_at=NOW() WHERE id=$1`,
            [sellerId, eligible, eligible]
        );
        return {
            ...state,
            previous_seller_activated: previouslyActivated,
            seller_activated: eligible,
            can_sell: eligible,
        };
    }
}

module.exports = { SellerOnboardingRepository };
