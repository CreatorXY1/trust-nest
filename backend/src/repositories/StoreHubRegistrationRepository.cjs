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
            await client.query('SET LOCAL lock_timeout = 5000');
            await client.query('SET LOCAL statement_timeout = 15000');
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
            `SELECT id, email, role, store_hub_employee_id, email_verified_at, email_verification_status, deleted_at
               FROM users
              WHERE id = $1
              FOR UPDATE`,
            [userId]
        );
        return result.rows[0] ?? null;
    }

    async findByIdempotency(idempotencyKey, client) {
        const result = await client.query(
            `SELECT r.id, r.business_id, r.registrant_id, r.request_hash, r.status,
                    r.designated_manager_name,r.designated_manager_email,r.designated_manager_phone,
                    r.legal_owner_email,
                    b.display_name, b.verification_status
               FROM store_hub_business_registrations r
               JOIN businesses b ON b.id = r.business_id
              WHERE r.idempotency_key = $1`,
            [idempotencyKey]
        );
        return result.rows[0] ?? null;
    }

    async allocateStoreHubEmployeeId(client) {
        const result=await client.query(`SELECT 'SH-' || LPAD(nextval('store_hub_employee_id_seq')::TEXT,9,'0') AS employee_id`);
        return result.rows[0]?.employee_id??null;
    }

    async findAccountByEmailForUpdate(email,client) {
        const result=await client.query(`SELECT id,role,deleted_at FROM users WHERE LOWER(email)=LOWER($1) FOR UPDATE`,[email]);
        return result.rows[0]??null;
    }

    async findPendingManagerInvitation(businessId,email,client) {
        await client.query(`UPDATE store_hub_setup_invitations SET status='EXPIRED',updated_at=NOW()
            WHERE business_id=$1 AND account_type='MANAGER' AND status='PENDING' AND expires_at<=NOW()`,[businessId]);
        const result=await client.query(`SELECT id,employee_id,status FROM store_hub_setup_invitations
            WHERE business_id=$1 AND account_type='MANAGER' AND LOWER(email)=LOWER($2)
              AND status='PENDING' AND expires_at>NOW() FOR UPDATE`,[businessId,email]);
        return result.rows[0]??null;
    }

    async hasActiveManager(businessId,client) {
        const result=await client.query(`SELECT EXISTS(SELECT 1 FROM business_memberships
            WHERE business_id=$1 AND authority_model='STORE_HUB' AND business_role='MANAGER' AND status='ACTIVE') AS exists`,[businessId]);
        return result.rows[0]?.exists===true;
    }

    async revokeManagerInvitation(invitationId,client) {
        await client.query(`UPDATE store_hub_setup_invitations SET status='REVOKED',revoked_at=NOW(),updated_at=NOW()
            WHERE id=$1 AND account_type='MANAGER' AND status='PENDING'`,[invitationId]);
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

    async ensureStoreHubEmployeeId(userId, client) {
        const result = await client.query(
            `UPDATE users
                SET store_hub_employee_id = COALESCE(
                    store_hub_employee_id,
                    'SH-' || LPAD(nextval('store_hub_employee_id_seq')::TEXT, 9, '0')
                )
              WHERE id = $1 AND role = 'store_hub' AND deleted_at IS NULL
             RETURNING store_hub_employee_id`,
            [userId]
        );
        return result.rows[0]?.store_hub_employee_id ?? null;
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

    async createRegistration({ registrationId, businessId, registrantId=null, designatedManagerName,
        designatedManagerEmail, designatedManagerPhone, idempotencyKey, requestHash,
        legalOwnerName, legalOwnerEmail, legalOwnerPhone, legalOwnerEmailVerifiedAt=null,
        governmentIdType, governmentIdNumberEncrypted, registrationType, registrationNumberEncrypted,
        taxIdentificationNumberEncrypted, taxNotApplicable, proofOfAddressType }, client) {
        const result = await client.query(
            `INSERT INTO store_hub_business_registrations (
                id,business_id,registrant_id,designated_manager_name,designated_manager_email,designated_manager_phone,
                idempotency_key,request_hash,status,legal_owner_name,legal_owner_email,legal_owner_phone,
                legal_owner_email_verified_at,government_id_type,government_id_number_encrypted,
                registration_type,registration_number_encrypted,tax_identification_number_encrypted,
                tax_not_applicable,proof_of_address_type
             ) VALUES ($1,$2,$3,$4,LOWER($5),$6,$7,$8,'SUBMITTED',$9,LOWER($10),$11,$12,$13,$14,$15,$16,$17,$18,$19)
             RETURNING id,business_id,registrant_id,status,designated_manager_name,designated_manager_email`,
            [registrationId,businessId,registrantId,designatedManagerName,designatedManagerEmail,
                designatedManagerPhone,idempotencyKey,requestHash,legalOwnerName,legalOwnerEmail,
                legalOwnerPhone,legalOwnerEmailVerifiedAt,governmentIdType,governmentIdNumberEncrypted,
                registrationType,registrationNumberEncrypted,taxIdentificationNumberEncrypted,
                taxNotApplicable,proofOfAddressType]
        );
        return result.rows[0] ?? null;
    }

    async createManagerSetupInvitation({id,businessId,employeeId,employeeName,email,contactPhone,tokenHash,invitedBy,expiresAt},client) {
        const result=await client.query(
            `INSERT INTO store_hub_setup_invitations
                (id,business_id,account_type,employee_id,employee_name,email,contact_phone,token_hash,status,invited_by,expires_at)
             VALUES ($1,$2,'MANAGER',$3,$4,LOWER($5),$6,$7,'PENDING',$8,$9)
             RETURNING id,business_id,account_type,employee_id,employee_name,email,expires_at`,
            [id,businessId,employeeId,employeeName,email,contactPhone,tokenHash,invitedBy,expiresAt]);
        return result.rows[0]??null;
    }

    async writeAudit({ businessId, actorId, action, targetType, targetId, reason, requestId, metadata }, client = this.db) {
        await (client || this.db).query(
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

    async findActiveManagerUserId(businessId, client = this.db) {
        const result = await client.query(
            `SELECT user_id FROM business_memberships
              WHERE business_id=$1 AND authority_model='STORE_HUB'
                AND business_role='MANAGER' AND status='ACTIVE'
              ORDER BY created_at ASC LIMIT 1`,
            [businessId]
        );
        return result.rows[0]?.user_id ?? null;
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

    async findOwnerVerificationTarget(businessId,client) {
        const result=await client.query(
            `SELECT r.legal_owner_email,b.display_name,r.status
               FROM store_hub_business_registrations r JOIN businesses b ON b.id=r.business_id
              WHERE r.business_id=$1 FOR UPDATE OF r,b`,[businessId]);
        return result.rows[0]??null;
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
            `SELECT c.*,b.verification_status,b.status AS business_status,
                    r.status AS registration_status,r.reviewed_by AS registration_reviewed_by
               FROM store_hub_manager_recovery_cases c
               JOIN businesses b ON b.id=c.business_id
               JOIN store_hub_business_registrations r ON r.business_id=b.id
              WHERE c.id=$1 FOR UPDATE OF c,b,r`, [caseId]
        );
        return result.rows[0] ?? null;
    }

    async listRecoveryCases(status='OPEN', client=this.db) {
        const result=await client.query(
            `SELECT c.id,c.business_id,b.display_name,c.requested_manager_user_id,
                    target.email AS requested_manager_email,target.name AS requested_manager_name,
                    c.authorization_path,c.status,c.previous_manager_user_id,
                    prev.email AS previous_manager_email,prev.name AS previous_manager_name,
                    c.proof_reference,c.opened_by_user_id,opener.name AS opened_by_name,opener.email AS opened_by_email,
                    c.created_at,c.decided_by,decider.name AS decided_by_name,decider.email AS decided_by_email,
                    c.decision_reason,c.decided_at,
                    active_mgr.user_id AS current_manager_user_id,
                    active_mgr.name AS current_manager_name,
                    active_mgr.email AS current_manager_email
               FROM store_hub_manager_recovery_cases c
               JOIN businesses b ON b.id=c.business_id
               JOIN users target ON target.id=c.requested_manager_user_id
               LEFT JOIN users prev ON prev.id=c.previous_manager_user_id
               LEFT JOIN users opener ON opener.id=c.opened_by_user_id
               LEFT JOIN users decider ON decider.id=c.decided_by
               LEFT JOIN LATERAL (
                    SELECT bm.user_id,u.name,u.email FROM business_memberships bm
                    JOIN users u ON u.id=bm.user_id
                    WHERE bm.business_id=c.business_id AND bm.authority_model='STORE_HUB'
                      AND bm.business_role='MANAGER' AND bm.status='ACTIVE'
                    ORDER BY bm.joined_at DESC LIMIT 1
               ) active_mgr ON TRUE
              WHERE ($1::text IS NULL OR c.status=$1)
              ORDER BY c.created_at DESC`,[status??null]
        );
        return result.rows;
    }

    async getRecoveryCase(caseId, client = this.db) {
        const result = await client.query(
            `SELECT c.id, c.business_id, c.requested_manager_user_id, c.authorization_path,
                    c.recovery_credential_id, c.status, c.proof_reference, c.opened_by_user_id,
                    c.decided_by, c.decision_reason, c.decided_at, c.created_at, c.updated_at,
                    c.previous_manager_user_id,
                    b.display_name, b.legal_name, b.business_type, b.business_address,
                    b.barangay, b.business_city, b.business_region, b.business_country,
                    b.verification_status AS business_verification_status, b.status AS business_status,
                    r.id AS registration_id, r.status AS registration_status,
                    r.legal_owner_name, r.legal_owner_email, r.legal_owner_phone,
                    r.legal_owner_email_verified_at, r.reviewed_by AS registration_reviewed_by,
                    r.reviewed_at AS registration_reviewed_at,
                    target.name AS requested_manager_name, target.email AS requested_manager_email,
                    target.store_hub_employee_id AS requested_manager_employee_id,
                    target.role AS requested_manager_role,
                    opener.name AS opened_by_name, opener.email AS opened_by_email,
                    decider.name AS decided_by_name, decider.email AS decided_by_email,
                    prev.name AS previous_manager_name, prev.email AS previous_manager_email,
                    prev.store_hub_employee_id AS previous_manager_employee_id,
                    active_mgr.user_id AS current_manager_user_id,
                    active_mgr.name AS current_manager_name,
                    active_mgr.email AS current_manager_email,
                    active_mgr.store_hub_employee_id AS current_manager_employee_id
               FROM store_hub_manager_recovery_cases c
               JOIN businesses b ON b.id = c.business_id
               JOIN store_hub_business_registrations r ON r.business_id = b.id
               JOIN users target ON target.id = c.requested_manager_user_id
               LEFT JOIN users opener ON opener.id = c.opened_by_user_id
               LEFT JOIN users decider ON decider.id = c.decided_by
               LEFT JOIN users prev ON prev.id = c.previous_manager_user_id
               LEFT JOIN LATERAL (
                    SELECT bm.user_id, u.name, u.email, u.store_hub_employee_id
                      FROM business_memberships bm
                      JOIN users u ON u.id = bm.user_id
                     WHERE bm.business_id = c.business_id AND bm.authority_model = 'STORE_HUB'
                       AND bm.business_role = 'MANAGER' AND bm.status = 'ACTIVE'
                     ORDER BY bm.joined_at DESC LIMIT 1
               ) active_mgr ON TRUE
              WHERE c.id = $1`,
            [caseId]
        );
        if (!result.rows[0]) return null;
        const caseRow = result.rows[0];
        const events = await client.query(
            `SELECT id, action, actor_user_id, reason, metadata, created_at
               FROM store_hub_audit_events
              WHERE business_id = $1
                AND ((target_type = 'MANAGER_RECOVERY_CASE' AND target_id = $2::text)
                     OR (target_type = 'MANAGER_RECOVERY_CREDENTIAL' AND $3::text IS NOT NULL AND target_id = $3::text))
              ORDER BY created_at ASC`,
            [caseRow.business_id, String(caseRow.id), caseRow.recovery_credential_id ? String(caseRow.recovery_credential_id) : null]
        );
        return { ...caseRow, events: events.rows };
    }

    async transferManager({ businessId,oldUserId,newUserId,caseId,adminId,reason }, client) {
        if (oldUserId) {
            await client.query(
                `UPDATE business_memberships SET status='REVOKED'
                  WHERE business_id=$1 AND user_id=$2 AND authority_model='STORE_HUB'
                    AND business_role='MANAGER' AND status='ACTIVE'`, [businessId,oldUserId]
            );
            await client.query('UPDATE users SET auth_token_version=auth_token_version+1 WHERE id=$1',[oldUserId]);
        }
        await client.query(
            `UPDATE store_hub_setup_invitations
                SET status='REVOKED',revoked_at=NOW(),updated_at=NOW()
              WHERE business_id=$1 AND account_type='MANAGER' AND status='PENDING'`,
            [businessId]
        );
        await client.query(
            `UPDATE business_manager_recovery_credentials
                SET revoked_at=NOW()
              WHERE business_id=$1 AND consumed_at IS NULL AND revoked_at IS NULL`,
            [businessId]
        );
        await client.query(
            `UPDATE users
                SET role='store_hub',
                    store_hub_employee_id=COALESCE(
                        store_hub_employee_id,
                        'SH-' || LPAD(nextval('store_hub_employee_id_seq')::TEXT, 9, '0')
                    ),
                    auth_token_version=auth_token_version+1,
                    updated_at=NOW()
              WHERE id=$1`,
            [newUserId]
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
        await client.query(
            `UPDATE store_hub_manager_recovery_cases
                SET status='APPROVED',decided_by=$2,decision_reason=$3,decided_at=NOW(),
                    previous_manager_user_id=$4
              WHERE id=$1`, [caseId,adminId,reason,oldUserId ?? null]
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

    async listVerificationDocuments(businessId, client = this.db, includeDeleted = false) {
        const result = await client.query(
            `SELECT id,business_id,document_type,file_name,file_size,mime_type,status,
                    rejection_note,reviewed_by,reviewed_at,superseded_by,created_at,deleted_at,
                    deleted_by,deletion_reason,purge_status,purge_requested_at,purged_at,purge_error_code
               FROM store_hub_business_verification_documents
              WHERE business_id=$1 ${includeDeleted ? '' : 'AND deleted_at IS NULL'}
              ORDER BY created_at ASC, id ASC`,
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
                    u.name AS registrant_name, u.email AS registrant_email,
                    u.store_hub_employee_id AS registrant_employee_id,
                    COALESCE(active_manager.store_hub_employee_id,mi.employee_id) AS manager_employee_id,
                    CASE WHEN active_manager.user_id IS NOT NULL THEN 'ACTIVE'
                         WHEN mi.status='PENDING' AND mi.expires_at<=NOW() THEN 'EXPIRED'
                         ELSE mi.status END AS manager_invitation_status
               FROM store_hub_business_registrations r
               JOIN businesses b ON b.id=r.business_id
               LEFT JOIN users u ON u.id=r.registrant_id
               LEFT JOIN LATERAL (
                    SELECT employee_id,status,expires_at FROM store_hub_setup_invitations
                     WHERE business_id=r.business_id AND account_type='MANAGER'
                     ORDER BY created_at DESC,id DESC LIMIT 1
               ) mi ON TRUE
               LEFT JOIN LATERAL (
                    SELECT u.id AS user_id,u.store_hub_employee_id FROM business_memberships bm
                    JOIN users u ON u.id=bm.user_id
                    WHERE bm.business_id=r.business_id AND bm.authority_model='STORE_HUB'
                      AND bm.business_role='MANAGER' AND bm.status='ACTIVE'
                    ORDER BY bm.joined_at DESC NULLS LAST,bm.id LIMIT 1
               ) active_manager ON TRUE
              WHERE r.business_id=$1
              ${forUpdate ? 'FOR UPDATE OF r,b' : ''}`,
            [businessId]
        );
        return result.rows[0] ?? null;
    }

    async listRegistrationsForAdmin(status, client = this.db) {
        const result = await client.query(
            `SELECT r.id,r.business_id,r.registrant_id,r.status,r.created_at,r.updated_at,
                    r.reviewed_at,r.review_reason,r.legal_owner_name,r.legal_owner_email,
                    r.designated_manager_name,r.designated_manager_email,r.designated_manager_phone,
                    r.legal_owner_email_verified_at,b.display_name,b.legal_name,
                    b.business_type,b.business_city,b.verification_status AS business_verification_status,
                    u.name AS registrant_name,u.email AS registrant_email,
                    u.store_hub_employee_id AS registrant_employee_id,
                    COALESCE(active_manager.store_hub_employee_id,mi.employee_id) AS manager_employee_id,
                    CASE WHEN active_manager.user_id IS NOT NULL THEN 'ACTIVE'
                         WHEN mi.status='PENDING' AND mi.expires_at<=NOW() THEN 'EXPIRED'
                         ELSE mi.status END AS manager_invitation_status
               FROM store_hub_business_registrations r
               JOIN businesses b ON b.id=r.business_id
               LEFT JOIN users u ON u.id=r.registrant_id
               LEFT JOIN LATERAL (
                    SELECT employee_id,status,expires_at FROM store_hub_setup_invitations
                     WHERE business_id=r.business_id AND account_type='MANAGER'
                     ORDER BY created_at DESC,id DESC LIMIT 1
               ) mi ON TRUE
               LEFT JOIN LATERAL (
                    SELECT u.id AS user_id,u.store_hub_employee_id FROM business_memberships bm
                    JOIN users u ON u.id=bm.user_id
                    WHERE bm.business_id=r.business_id AND bm.authority_model='STORE_HUB'
                      AND bm.business_role='MANAGER' AND bm.status='ACTIVE'
                    ORDER BY bm.joined_at DESC NULLS LAST,bm.id LIMIT 1
               ) active_manager ON TRUE
              WHERE ($1::text IS NULL OR r.status=$1)
              ORDER BY r.created_at DESC`,
            [status ?? null]
        );
        return result.rows;
    }

    async findAdminDocument(businessId, documentId, client = this.db) {
        const result = await client.query(
            `SELECT id,business_id,document_type,storage_key,file_name,file_size,mime_type,status,
                    rejection_note,reviewed_by,reviewed_at,deleted_at,purge_status,purge_requested_at,
                    purge_reason,purged_at,purge_error_code
               FROM store_hub_business_verification_documents
              WHERE business_id=$1 AND id=$2 AND deleted_at IS NULL`,
            [businessId, documentId]
        );
        return result.rows[0] ?? null;
    }

    async findAdminDocumentForPurge(businessId, documentId, client = this.db) {
        const result = await client.query(
            `SELECT id,business_id,document_type,file_name,storage_key,status,deleted_at,purge_status,
                    purge_requested_at,purged_at,purge_error_code
               FROM store_hub_business_verification_documents
              WHERE business_id=$1 AND id=$2
              FOR UPDATE`,
            [businessId, documentId]
        );
        return result.rows[0] ?? null;
    }

    async markDocumentPurgePending({ businessId, documentId, adminId, reason }, client) {
        const result = await client.query(
            `UPDATE store_hub_business_verification_documents
                SET purge_status='PENDING', purge_requested_at=COALESCE(purge_requested_at,NOW()),
                    purge_requested_by=COALESCE(purge_requested_by,$3), purge_reason=$4,
                    purge_error_code=NULL
              WHERE business_id=$1 AND id=$2 AND deleted_at IS NOT NULL AND status='DELETED'
                AND purge_status <> 'PURGED'
              RETURNING id,business_id,document_type,file_name,status,purge_status,
                        purge_requested_at,purged_at,purge_error_code`,
            [businessId, documentId, adminId, reason]
        );
        return result.rows[0] ?? null;
    }

    async markDocumentPurgeFailed({ businessId, documentId, errorCode }, client = this.db) {
        const result = await client.query(
            `UPDATE store_hub_business_verification_documents
                SET purge_status='FAILED',purge_error_code=$3
              WHERE business_id=$1 AND id=$2 AND purge_status='PENDING'
              RETURNING id,business_id,document_type,file_name,status,purge_status,
                        purge_requested_at,purged_at,purge_error_code`,
            [businessId, documentId, errorCode]
        );
        return result.rows[0] ?? null;
    }

    async markDocumentPurged({ businessId, documentId, adminId }, client = this.db) {
        const result = await client.query(
            `UPDATE store_hub_business_verification_documents
                SET purge_status='PURGED',purged_at=NOW(),purged_by=$3,purge_error_code=NULL,
                    storage_key='purged:' || id::text
              WHERE business_id=$1 AND id=$2 AND purge_status='PENDING' AND status='DELETED'
                AND deleted_at IS NOT NULL
              RETURNING id,business_id,document_type,file_name,status,purge_status,
                        purge_requested_at,purged_at,purge_error_code`,
            [businessId, documentId, adminId]
        );
        return result.rows[0] ?? null;
    }

    async reviewVerificationDocument({ businessId, documentId, adminId, status, rejectionNote }, client = this.db) {
        const result = await client.query(
            `UPDATE store_hub_business_verification_documents
                SET status=$3, reviewed_by=$4, reviewed_at=NOW(), rejection_note=$5
              WHERE business_id=$1 AND id=$2 AND deleted_at IS NULL
              RETURNING id, business_id, document_type, file_name, file_size, mime_type, status,
                        rejection_note, reviewed_by, reviewed_at, created_at`,
            [businessId, documentId, status, adminId, rejectionNote ?? null]
        );
        return result.rows[0] ?? null;
    }

    async replaceVerificationDocument({ businessId, oldDocumentId, newDoc }, client) {
        await client.query(
            `UPDATE store_hub_business_verification_documents
                SET status='SUPERSEDED', superseded_by=$3
              WHERE business_id=$1 AND id=$2 AND deleted_at IS NULL`,
            [businessId, oldDocumentId, newDoc.id]
        );
        const result = await client.query(
            `INSERT INTO store_hub_business_verification_documents
                (id,business_id,uploaded_by,document_type,storage_key,file_name,file_size,mime_type,status)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'SUBMITTED')
             RETURNING id,business_id,document_type,file_name,file_size,mime_type,status,created_at`,
            [newDoc.id, businessId, newDoc.uploadedBy, newDoc.documentType, newDoc.storageKey,
             newDoc.fileName, newDoc.fileSize, newDoc.mimeType]
        );
        return result.rows[0] ?? null;
    }

    async softDeleteVerificationDocument({ businessId, documentId, deletedBy, reason }, client = this.db) {
        const result = await client.query(
            `UPDATE store_hub_business_verification_documents
                SET status='DELETED', deleted_at=NOW(), deleted_by=$3, deletion_reason=$4
              WHERE business_id=$1 AND id=$2 AND deleted_at IS NULL
              RETURNING id, business_id, document_type, file_name, status, deleted_at, deleted_by, deletion_reason`,
            [businessId, documentId, deletedBy ?? null, reason ?? null]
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
