'use strict';

class StoreHubRegistrationRepository {
    constructor({ db, uuid }) {
        this.db = db;
        this.uuid = uuid;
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

    async lockRegistrantsIdentity(userId, client) {
        const result = await client.query(
            `SELECT id, email, email_verified_at, email_verification_status, deleted_at
               FROM users
              WHERE id = $1
              FOR UPDATE`,
            [userId]
        );
        return result.rows[0] ?? null;
    }

    async findByIdempotency(userId, idempotencyKey, client) {
        const result = await client.query(
            `SELECT r.id, r.business_id, r.registrant_id, r.request_hash, r.status,
                    b.display_name, b.verification_status, bm.id AS manager_relationship_id
               FROM store_hub_business_registrations r
               JOIN businesses b ON b.id = r.business_id
               LEFT JOIN business_memberships bm ON bm.business_id = b.id
                    AND bm.user_id = r.registrant_id
                    AND bm.authority_model = 'STORE_HUB'
                    AND bm.business_role = 'MANAGER'
              WHERE r.registrant_id = $1 AND r.idempotency_key = $2`,
            [userId, idempotencyKey]
        );
        return result.rows[0] ?? null;
    }

    async hasActiveRelationship(userId, client) {
        const result = await client.query(
            `SELECT EXISTS (
                SELECT 1 FROM business_memberships
                 WHERE user_id = $1 AND authority_model = 'STORE_HUB' AND status = 'ACTIVE'
                UNION ALL
                SELECT 1 FROM delivery_worker_memberships
                 WHERE user_id = $1 AND status = 'ACTIVE'
             ) AS exists`,
            [userId]
        );
        return result.rows[0]?.exists === true;
    }

    async createPendingBusiness({ businessId, displayName, legalName, businessType,
        address, barangay, city, region, postalCode, country, contactNumber, businessEmail, website }, client) {
        const result = await client.query(
            `INSERT INTO businesses (
                id, seller_account_id, display_name, legal_name, business_type,
                business_address, barangay, business_city, business_region,
                postal_code, business_country, business_contact_number,
                business_email, website_social, verification_status, status, migration_status
             ) VALUES ($1, NULL, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13,
                       'PENDING', 'ACTIVE', 'READY')
             RETURNING id, display_name, verification_status, status`,
            [businessId, displayName, legalName, businessType, address, barangay, city,
                region, postalCode, country, contactNumber, businessEmail, website]
        );
        return result.rows[0] ?? null;
    }

    async createInitialManager({ relationshipId, businessId, userId, email }, client) {
        const result = await client.query(
            `INSERT INTO business_memberships (
                id, business_id, user_id, company_email, authority_model, business_role,
                status, joined_at
             ) VALUES ($1, $2, $3, LOWER($4), 'STORE_HUB', 'MANAGER', 'ACTIVE', NOW())
             RETURNING id, business_id, user_id, business_role, status`,
            [relationshipId, businessId, userId, email]
        );
        return result.rows[0] ?? null;
    }

    async createRegistration({ registrationId, businessId, registrantId, idempotencyKey, requestHash }, client) {
        const result = await client.query(
            `INSERT INTO store_hub_business_registrations (
                id, business_id, registrant_id, idempotency_key, request_hash, status
             ) VALUES ($1, $2, $3, $4, $5, 'PENDING')
             RETURNING id, business_id, registrant_id, status`,
            [registrationId, businessId, registrantId, idempotencyKey, requestHash]
        );
        return result.rows[0] ?? null;
    }

    async writeAudit({ businessId, actorId, action, targetType, targetId, reason, requestId, metadata }, client) {
        await client.query(
            `INSERT INTO store_hub_audit_events (
                business_id, actor_user_id, action, target_type, target_id, reason, request_id, metadata
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
            [businessId, actorId, action, targetType, targetId, reason, requestId ?? null, JSON.stringify(metadata ?? {})]
        );
    }

    async findManagerRegistration(businessId, userId, client, forUpdate = false) {
        const result = await client.query(
            `SELECT r.*, b.display_name, b.verification_status AS business_verification_status,
                    b.status AS business_status, bm.id AS manager_relationship_id
               FROM store_hub_business_registrations r
               JOIN businesses b ON b.id = r.business_id
               JOIN business_memberships bm ON bm.business_id = b.id
                    AND bm.user_id = $2 AND bm.authority_model = 'STORE_HUB'
                    AND bm.business_role = 'MANAGER' AND bm.status = 'ACTIVE'
              WHERE r.business_id = $1
              ${forUpdate ? 'FOR UPDATE OF r,b,bm' : ''}`,
            [businessId, userId]
        );
        return result.rows[0] ?? null;
    }

    async updateLegalDetails(businessId, fields, client) {
        const result = await client.query(
            `UPDATE store_hub_business_registrations
                SET legal_owner_name=$2, legal_owner_email=LOWER($3), legal_owner_phone=$4,
                    government_id_type=$5, government_id_number_encrypted=$6,
                    registration_type=$7, registration_number_encrypted=$8,
                    tax_identification_number_encrypted=$9, tax_not_applicable=$10,
                    proof_of_address_type=$11,
                    legal_owner_email_verified_at=CASE
                      WHEN LOWER(COALESCE(legal_owner_email,''))=LOWER($3) THEN legal_owner_email_verified_at
                      ELSE NULL END,
                    status=CASE WHEN status='NEEDS_RESUBMISSION' THEN 'PENDING' ELSE status END,
                    reviewed_by=NULL, reviewed_at=NULL, review_reason=NULL, updated_at=NOW()
              WHERE business_id=$1 AND status IN ('PENDING','NEEDS_RESUBMISSION')
              RETURNING *`,
            [businessId, fields.legalOwnerName, fields.legalOwnerEmail, fields.legalOwnerPhone,
                fields.governmentIdType, fields.governmentIdNumberEncrypted, fields.registrationType,
                fields.registrationNumberEncrypted, fields.taxIdentificationNumberEncrypted,
                fields.taxNotApplicable, fields.proofOfAddressType]
        );
        return result.rows[0] ?? null;
    }

    async revokeOwnerVerificationTokens(businessId, client) {
        await client.query(
            `UPDATE store_hub_owner_email_verification_tokens
                SET revoked_at=NOW()
              WHERE business_id=$1 AND consumed_at IS NULL AND revoked_at IS NULL`,
            [businessId]
        );
    }

    async insertOwnerVerificationToken({ id, businessId, email, tokenHash, createdBy, expiresAt }, client) {
        const result = await client.query(
            `INSERT INTO store_hub_owner_email_verification_tokens
                (id,business_id,email,token_hash,created_by,expires_at)
             VALUES ($1,$2,LOWER($3),$4,$5,$6)
             RETURNING id, business_id, email, expires_at`,
            [id, businessId, email, tokenHash, createdBy, expiresAt]
        );
        return result.rows[0] ?? null;
    }

    async findOwnerVerificationToken(tokenHash, client) {
        const result = await client.query(
            `SELECT t.*, r.legal_owner_email
               FROM store_hub_owner_email_verification_tokens t
               JOIN store_hub_business_registrations r ON r.business_id=t.business_id
              WHERE t.token_hash=$1 AND t.consumed_at IS NULL AND t.revoked_at IS NULL
                AND t.expires_at > NOW()
              FOR UPDATE OF t,r`,
            [tokenHash]
        );
        return result.rows[0] ?? null;
    }

    async consumeOwnerVerificationToken(tokenId, businessId, client) {
        const result = await client.query(
            `UPDATE store_hub_owner_email_verification_tokens
                SET consumed_at=NOW()
              WHERE id=$1 AND business_id=$2 AND consumed_at IS NULL
                AND revoked_at IS NULL AND expires_at > NOW()
              RETURNING id`,
            [tokenId, businessId]
        );
        return result.rowCount === 1;
    }

    async setOwnerEmailVerified(businessId, email, client) {
        const result = await client.query(
            `UPDATE store_hub_business_registrations
                SET legal_owner_email_verified_at=NOW(), updated_at=NOW()
              WHERE business_id=$1 AND LOWER(legal_owner_email)=LOWER($2)
              RETURNING id, business_id`,
            [businessId, email]
        );
        return result.rows[0] ?? null;
    }

    async getManagerRegistration(businessId, userId) {
        return this.findManagerRegistration(businessId, userId, this.db, false);
    }

    async markDocumentsForReview(businessId, client) {
        await client.query(
            `UPDATE store_hub_business_verification_documents SET status='UNDER_REVIEW'
              WHERE business_id=$1 AND status IN ('SUBMITTED','NEEDS_RESUBMISSION')`, [businessId]
        );
    }

    async findDocumentRequirements(businessId, client) {
        const result = await client.query(
            `SELECT document_type, BOOL_OR(status IN ('SUBMITTED','UNDER_REVIEW','VERIFIED')) AS available
               FROM store_hub_business_verification_documents
              WHERE business_id=$1 GROUP BY document_type`, [businessId]
        );
        return new Map(result.rows.map((row) => [row.document_type, row.available]));
    }

    async findBusinessAndManagerForUpdate(businessId, managerUserId, client) {
        const result = await client.query(
            `SELECT b.id AS business_id,b.display_name,b.business_type,b.status AS business_status,
                    b.verification_status,r.id AS registration_id,r.status AS registration_status,
                    r.legal_owner_name,r.legal_owner_email,r.legal_owner_phone,r.legal_owner_email_verified_at,
                    r.government_id_number_encrypted,r.registration_type,r.registration_number_encrypted,
                    r.tax_identification_number_encrypted,r.tax_not_applicable,r.proof_of_address_type,
                    bm.id AS manager_relationship_id,bm.user_id AS manager_user_id
               FROM businesses b
               JOIN store_hub_business_registrations r ON r.business_id=b.id
               JOIN business_memberships bm ON bm.business_id=b.id AND bm.user_id=$2
                    AND bm.authority_model='STORE_HUB' AND bm.business_role='MANAGER' AND bm.status='ACTIVE'
              WHERE b.id=$1 FOR UPDATE OF b,r,bm`, [businessId, managerUserId]
        );
        return result.rows[0] ?? null;
    }

    async createRecoveryCredential({ id, businessId, codeHash, codeVersion, expiresAt }, client) {
        const result = await client.query(
            `INSERT INTO business_manager_recovery_credentials
                (id,business_id,code_hash,code_version,expires_at)
             VALUES ($1,$2,$3,$4,$5)
             RETURNING id,business_id,code_version,expires_at`,
            [id,businessId,codeHash,codeVersion,expiresAt]
        );
        return result.rows[0] ?? null;
    }

    async revokeRecoveryCredentials(businessId, client) {
        await client.query(
            `UPDATE business_manager_recovery_credentials SET revoked_at=NOW()
              WHERE business_id=$1 AND consumed_at IS NULL AND revoked_at IS NULL`, [businessId]
        );
    }

    async findRecoveryCredentialForUpdate(businessId, codeHash, client) {
        const result = await client.query(
            `SELECT id,business_id,code_version FROM business_manager_recovery_credentials
              WHERE business_id=$1 AND code_hash=$2 AND consumed_at IS NULL AND revoked_at IS NULL
                AND expires_at > NOW() AND failed_attempt_count < 8
              FOR UPDATE`, [businessId,codeHash]
        );
        return result.rows[0] ?? null;
    }

    async recordRecoveryCodeFailure(businessId, client) {
        await client.query(
            `UPDATE business_manager_recovery_credentials
                SET failed_attempt_count=LEAST(failed_attempt_count+1,8),
                    revoked_at=CASE WHEN failed_attempt_count+1 >= 8 THEN NOW() ELSE revoked_at END
              WHERE business_id=$1 AND consumed_at IS NULL AND revoked_at IS NULL`,
            [businessId]
        );
    }

    async consumeRecoveryCredential(id, client) {
        const result = await client.query(
            `UPDATE business_manager_recovery_credentials SET consumed_at=NOW()
              WHERE id=$1 AND consumed_at IS NULL AND revoked_at IS NULL AND expires_at>NOW()
              RETURNING id`, [id]
        );
        return result.rowCount === 1;
    }

    async findEligibleReplacementManager(userId, businessId, client) {
        const result = await client.query(
            `SELECT u.id,u.email,u.email_verified_at,u.email_verification_status,u.deleted_at
               FROM users u WHERE u.id=$1 AND u.deleted_at IS NULL
                 AND (u.email_verified_at IS NOT NULL OR u.email_verification_status='VERIFIED')
                 AND NOT EXISTS (
                   SELECT 1 FROM business_memberships bm WHERE bm.user_id=u.id
                     AND bm.authority_model='STORE_HUB' AND bm.status='ACTIVE'
                 )
                 AND NOT EXISTS (
                   SELECT 1 FROM delivery_worker_memberships dw WHERE dw.user_id=u.id AND dw.status='ACTIVE'
                 )
              FOR UPDATE OF u`, [userId]
        );
        return result.rows[0] ?? null;
    }

    async findEligibleReplacementManagerByEmail(email,client) {
        const result=await client.query(
            `SELECT u.id,u.email,u.email_verified_at,u.email_verification_status,u.deleted_at
               FROM users u WHERE LOWER(u.email)=LOWER($1) AND u.deleted_at IS NULL
                 AND (u.email_verified_at IS NOT NULL OR u.email_verification_status='VERIFIED')
                 AND NOT EXISTS (SELECT 1 FROM business_memberships bm WHERE bm.user_id=u.id
                   AND bm.authority_model='STORE_HUB' AND bm.status='ACTIVE')
                 AND NOT EXISTS (SELECT 1 FROM delivery_worker_memberships dw WHERE dw.user_id=u.id AND dw.status='ACTIVE')
              FOR UPDATE OF u`,[email]
        );
        return result.rows[0]??null;
    }

    async insertRecoveryCase({ id,businessId,requestedManagerUserId,authorizationPath,credentialId,proofReference,openedBy }, client) {
        const result = await client.query(
            `INSERT INTO store_hub_manager_recovery_cases
                (id,business_id,requested_manager_user_id,authorization_path,recovery_credential_id,proof_reference,opened_by_user_id)
             VALUES ($1,$2,$3,$4,$5,$6,$7)
             RETURNING id,business_id,requested_manager_user_id,authorization_path,status,created_at`,
            [id,businessId,requestedManagerUserId,authorizationPath,credentialId ?? null,proofReference ?? null,openedBy ?? null]
        );
        return result.rows[0] ?? null;
    }

    async findRecoveryCaseForUpdate(caseId, client) {
        const result = await client.query(
            `SELECT c.*,b.verification_status,b.status AS business_status,r.status AS registration_status
               FROM store_hub_manager_recovery_cases c
               JOIN businesses b ON b.id=c.business_id
               JOIN store_hub_business_registrations r ON r.business_id=b.id
              WHERE c.id=$1 FOR UPDATE OF c,b,r`, [caseId]
        );
        return result.rows[0] ?? null;
    }

    async listRecoveryCases(status='OPEN') {
        const result=await this.db.query(
            `SELECT c.id,c.business_id,b.display_name,c.requested_manager_user_id,
                    target.email AS requested_manager_email,c.authorization_path,c.status,
                    c.proof_reference,c.opened_by_user_id,c.created_at,c.decided_by,c.decision_reason,c.decided_at
               FROM store_hub_manager_recovery_cases c
               JOIN businesses b ON b.id=c.business_id
               JOIN users target ON target.id=c.requested_manager_user_id
              WHERE ($1::text IS NULL OR c.status=$1)
              ORDER BY c.created_at DESC`,[status??null]
        );
        return result.rows;
    }

    async transferManager({ businessId,oldUserId,newUserId,caseId,adminId,reason }, client) {
        await client.query(
            `UPDATE business_memberships SET status='REVOKED'
              WHERE business_id=$1 AND user_id=$2 AND authority_model='STORE_HUB'
                AND business_role='MANAGER' AND status='ACTIVE'`, [businessId,oldUserId]
        );
        const membership = await client.query(
            `INSERT INTO business_memberships
                (business_id,user_id,company_email,authority_model,business_role,status,joined_at)
             SELECT $1,u.id,LOWER(u.email),'STORE_HUB','MANAGER','ACTIVE',NOW()
               FROM users u WHERE u.id=$2
             ON CONFLICT (business_id,user_id) DO UPDATE
               SET company_email=EXCLUDED.company_email,authority_model='STORE_HUB',business_role='MANAGER',
                   status='ACTIVE',joined_at=NOW(),updated_at=NOW()
             RETURNING id`, [businessId,newUserId]
        );
        if (membership.rowCount !== 1) throw new Error('Replacement Manager account is unavailable');
        await client.query('UPDATE users SET auth_token_version=auth_token_version+1 WHERE id=$1',[oldUserId]);
        await client.query('UPDATE users SET auth_token_version=auth_token_version+1 WHERE id=$1',[newUserId]);
        await client.query(
            `UPDATE store_hub_manager_recovery_cases
                SET status='APPROVED',decided_by=$2,decision_reason=$3,decided_at=NOW()
              WHERE id=$1`, [caseId,adminId,reason]
        );
        return membership.rows[0];
    }

    async insertVerificationDocument(data, client) {
        const result = await client.query(
            `INSERT INTO store_hub_business_verification_documents
                (id,business_id,uploaded_by,document_type,storage_key,file_name,file_size,mime_type)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
             RETURNING id,business_id,document_type,file_name,file_size,mime_type,status,created_at`,
            [data.id, data.businessId, data.uploadedBy, data.documentType, data.storageKey,
                data.fileName, data.fileSize, data.mimeType]
        );
        return result.rows[0] ?? null;
    }

    async listVerificationDocuments(businessId, client = this.db) {
        const result = await client.query(
            `SELECT id,business_id,document_type,file_name,file_size,mime_type,status,
                    rejection_note,created_at
               FROM store_hub_business_verification_documents
              WHERE business_id=$1 ORDER BY created_at,id`,
            [businessId]
        );
        return result.rows;
    }

    async getRegistrationForAdmin(businessId, client = this.db, forUpdate = false) {
        const result = await client.query(
            `SELECT r.*, b.display_name, b.legal_name, b.business_type, b.business_address,
                    b.barangay, b.business_city, b.business_region, b.postal_code,
                    b.business_country, b.business_contact_number, b.business_email,
                    b.verification_status AS business_verification_status,
                    u.name AS registrant_name, u.email AS registrant_email
               FROM store_hub_business_registrations r
               JOIN businesses b ON b.id=r.business_id
               JOIN users u ON u.id=r.registrant_id
              WHERE r.business_id=$1
              ${forUpdate ? 'FOR UPDATE OF r,b' : ''}`,
            [businessId]
        );
        return result.rows[0] ?? null;
    }

    async listRegistrationsForAdmin(status, client = this.db) {
        const result = await client.query(
            `SELECT r.id,r.business_id,r.registrant_id,r.status,r.created_at,r.updated_at,
                    r.reviewed_at,r.review_reason,b.display_name,b.legal_name,
                    b.business_type,b.business_city,b.verification_status AS business_verification_status,
                    u.name AS registrant_name,u.email AS registrant_email
               FROM store_hub_business_registrations r
               JOIN businesses b ON b.id=r.business_id
               JOIN users u ON u.id=r.registrant_id
              WHERE ($1::text IS NULL OR r.status=$1)
              ORDER BY r.created_at DESC`,
            [status ?? null]
        );
        return result.rows;
    }

    async findAdminDocument(businessId, documentId, client = this.db) {
        const result = await client.query(
            `SELECT id,business_id,document_type,storage_key,file_name,file_size,mime_type,status
               FROM store_hub_business_verification_documents
              WHERE business_id=$1 AND id=$2`,
            [businessId, documentId]
        );
        return result.rows[0] ?? null;
    }

    async markRegistrationSubmitted(businessId, client) {
        const result = await client.query(
            `UPDATE store_hub_business_registrations
                SET status='SUBMITTED', updated_at=NOW()
              WHERE business_id=$1 AND status IN ('PENDING','NEEDS_RESUBMISSION')
              RETURNING id,business_id,status`,
            [businessId]
        );
        return result.rows[0] ?? null;
    }

    async reviewRegistration({ businessId, status, adminId, reason }, client) {
        const result = await client.query(
            `UPDATE store_hub_business_registrations
                SET status=$2, reviewed_by=$3, reviewed_at=NOW(), review_reason=$4, updated_at=NOW()
              WHERE business_id=$1 AND status IN ('SUBMITTED','UNDER_REVIEW')
              RETURNING id,business_id,status,legal_owner_name,legal_owner_email,
                        legal_owner_email_verified_at`,
            [businessId, status, adminId, reason ?? null]
        );
        if (!result.rows[0]) return null;
        const businessStatus = status === 'VERIFIED' ? 'VERIFIED'
            : status === 'REJECTED' ? 'REJECTED'
                : status === 'SUSPENDED' ? 'SUSPENDED' : 'PENDING';
        await client.query(
            `UPDATE businesses SET verification_status=$2,updated_at=NOW() WHERE id=$1`,
            [businessId, businessStatus]
        );
        await client.query(
            `UPDATE store_hub_business_verification_documents
                SET status=$2,rejection_note=$3
              WHERE business_id=$1`,
            [businessId, status, reason ?? null]
        );
        return result.rows[0];
    }
}

module.exports = { StoreHubRegistrationRepository };
