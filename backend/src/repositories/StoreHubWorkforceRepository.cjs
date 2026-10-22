'use strict';

class StoreHubWorkforceRepository {
    constructor({ db }) { this.db = db; }

    async withTransaction(work) {
        const client = await this.db.connect();
        try {
            await client.query('BEGIN');
            // Do not let a blocked workforce setup request occupy a connection
            // until the reverse proxy gives up with an HTML 504 response.
            await client.query('SET LOCAL lock_timeout = 5000');
            await client.query('SET LOCAL statement_timeout = 15000');
            const result = await work(client);
            await client.query('COMMIT');
            return result;
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally { client.release(); }
    }

    async lockEmail(email, client) {
        await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [email]);
    }

    async findManagerBusiness(userId, businessId, client) {
        const result = await client.query(
            `SELECT b.id, b.display_name, b.status AS business_status,
                    b.verification_status AS verification_status
               FROM businesses b
               JOIN business_memberships bm ON bm.business_id=b.id
              WHERE b.id=$1 AND bm.user_id=$2
                AND bm.authority_model='STORE_HUB' AND bm.business_role='MANAGER'
                AND bm.status='ACTIVE'
              FOR SHARE OF b, bm`, [businessId, userId]);
        return result.rows[0] ?? null;
    }

    async findUserByEmail(email, client) {
        const result = await client.query(
            `SELECT id, email, name, phone, role, deleted_at,
                    email_verification_status, auth_token_version
               FROM users WHERE LOWER(email)=LOWER($1) FOR UPDATE`, [email]);
        return result.rows[0] ?? null;
    }

    async hasStoreHubRelationship(userId, client) {
        const result = await client.query(
            `SELECT EXISTS (
                SELECT 1 FROM business_memberships WHERE user_id=$1 AND authority_model='STORE_HUB'
                UNION ALL SELECT 1 FROM delivery_worker_memberships WHERE user_id=$1
            ) AS exists`, [userId]);
        return result.rows[0]?.exists === true;
    }

    async hasLegacyBusinessMembership(userId,businessId,client) {
        const result=await client.query(
            `SELECT EXISTS(SELECT 1 FROM business_memberships
                WHERE user_id=$1 AND business_id=$2 AND authority_model='LEGACY') AS exists`,[userId,businessId]);
        return result.rows[0]?.exists===true;
    }

    async hasPendingInvitation(email, exceptBusinessId, client) {
        const result = await client.query(
            `SELECT id FROM store_hub_setup_invitations
              WHERE LOWER(email)=LOWER($1) AND status='PENDING' AND expires_at>NOW()
                AND ($2::uuid IS NULL OR business_id<>$2)
              LIMIT 1`, [email, exceptBusinessId ?? null]);
        return result.rowCount > 0;
    }

    async revokePendingForRecipient(businessId, email, client) {
        const result = await client.query(
            `UPDATE store_hub_setup_invitations
                SET status='REVOKED', revoked_at=NOW(), updated_at=NOW()
              WHERE business_id=$1 AND LOWER(email)=LOWER($2) AND status='PENDING'
              RETURNING id`, [businessId, email]);
        return result.rows;
    }

    async createInvitation({ id, businessId, accountType, employeeId, employeeName, email, contactPhone, tokenHash, invitedBy, expiresAt }, client) {
        const result = await client.query(
            `INSERT INTO store_hub_setup_invitations
                (id,business_id,account_type,employee_id,employee_name,email,contact_phone,token_hash,invited_by,expires_at)
             VALUES ($1,$2,$3,$4,$5,LOWER($6),$7,$8,$9,$10)
             RETURNING id,business_id,account_type,employee_id,employee_name,email,status,expires_at,created_at`,
            [id,businessId,accountType,employeeId,employeeName,email,contactPhone ?? null,tokenHash,invitedBy,expiresAt]);
        return result.rows[0] ?? null;
    }

    async allocateEmployeeId(client) {
        const result = await client.query(
            `SELECT 'SH-' || LPAD(nextval('store_hub_employee_id_seq')::TEXT, 9, '0') AS employee_id`
        );
        return result.rows[0]?.employee_id;
    }

    async listWorkforce(businessId, client) {
        const result = await client.query(
            `SELECT bm.id AS relationship_id, bm.business_role AS account_type,
                    u.store_hub_employee_id AS employee_id, bm.user_id, u.name, u.email, u.phone, bm.status, bm.created_at,
                    NULL::timestamptz AS activated_at
               FROM business_memberships bm JOIN users u ON u.id=bm.user_id
              WHERE bm.business_id=$1 AND bm.authority_model='STORE_HUB'
                AND bm.business_role='SELLER' AND bm.status IN ('ACTIVE','SUSPENDED')
             UNION ALL
             SELECT dwm.id, 'DELIVERY_WORKER', u.store_hub_employee_id, dwm.user_id, u.name, u.email,
                    dwm.contact_phone, dwm.status, dwm.created_at, dwm.activated_at
               FROM delivery_worker_memberships dwm JOIN users u ON u.id=dwm.user_id
              WHERE dwm.business_id=$1 AND dwm.status IN ('ACTIVE','SUSPENDED')
             UNION ALL
             SELECT i.id, i.account_type, i.employee_id, NULL::uuid, i.employee_name, i.email,
                    i.contact_phone, i.status, i.created_at, NULL::timestamptz
               FROM store_hub_setup_invitations i
              WHERE i.business_id=$1 AND i.status='PENDING' AND i.expires_at>NOW()
             ORDER BY created_at DESC`, [businessId]);
        return result.rows;
    }

    async findInvitationByHash(tokenHash, client) {
        const result = await client.query(
            `SELECT i.*, b.display_name, b.status AS business_status,
                    b.verification_status AS business_verification_status
               FROM store_hub_setup_invitations i JOIN businesses b ON b.id=i.business_id
              WHERE i.token_hash=$1 FOR UPDATE OF i`, [tokenHash]);
        return result.rows[0] ?? null;
    }

    async findActiveManagerUserId(businessId, client) {
        const result = await client.query(
            `SELECT user_id FROM business_memberships
              WHERE business_id=$1 AND authority_model='STORE_HUB'
                AND business_role='MANAGER' AND status='ACTIVE'
              ORDER BY created_at ASC LIMIT 1`,
            [businessId]
        );
        return result.rows[0]?.user_id ?? null;
    }

    async createUser({ id, email, name, phone, passwordHash, employeeId }, client) {
        const result = await client.query(
            `INSERT INTO users (id,name,email,password_hash,phone,role,store_hub_employee_id,seller_type,
                    seller_onboarding_step,seller_onboarding_completed,seller_can_sell,
                    preferred_currency,email_verification_status,is_verified)
             VALUES ($1,$2,LOWER($3),$4,$5,'store_hub',$6,NULL,1,FALSE,FALSE,'PHP','PENDING',FALSE)
             RETURNING id,email,name,phone,role,store_hub_employee_id,seller_type`,
            [id,name,email,passwordHash,phone ?? null,employeeId]);
        return result.rows[0] ?? null;
    }

    async updateUserPhone(userId,phone,client) {
        if(phone) await client.query('UPDATE users SET phone=COALESCE(NULLIF(phone,\'\'),$2),updated_at=NOW() WHERE id=$1',[userId,phone]);
    }

    async createSellerRelationship({ id, businessId, userId, email, invitedBy }, client) {
        const result = await client.query(
            `INSERT INTO business_memberships
                (id,business_id,user_id,company_email,authority_model,business_role,status,invited_by,joined_at)
             VALUES ($1,$2,$3,LOWER($4),'STORE_HUB','SELLER','ACTIVE',$5,NOW())
             RETURNING id,business_id,user_id,business_role,status`,
            [id,businessId,userId,email,invitedBy]);
        return result.rows[0] ?? null;
    }

    async createManagerRelationship({ id,businessId,userId,email,invitedBy },client) {
        const result=await client.query(
            `INSERT INTO business_memberships
                (id,business_id,user_id,company_email,authority_model,business_role,status,invited_by,joined_at)
             VALUES ($1,$2,$3,LOWER($4),'STORE_HUB','MANAGER','ACTIVE',$5,NOW())
             RETURNING id,business_id,user_id,business_role,status`,
            [id,businessId,userId,email,invitedBy]);
        return result.rows[0]??null;
    }

    async createDeliveryRelationship({ id, businessId, userId, email, contactPhone, invitedBy }, client) {
        const result = await client.query(
            `INSERT INTO delivery_worker_memberships
                (id,business_id,user_id,email,contact_phone,status,created_by,activated_at)
             VALUES ($1,$2,$3,LOWER($4),$5,'ACTIVE',$6,NOW())
             RETURNING id,business_id,user_id,status,activated_at`,
            [id,businessId,userId,email,contactPhone,invitedBy]);
        return result.rows[0] ?? null;
    }

    async redeemInvitation(invitationId, userId, client) {
        const result = await client.query(
            `UPDATE store_hub_setup_invitations
                SET status='REDEEMED',redeemed_by=$2,redeemed_at=NOW(),updated_at=NOW()
              WHERE id=$1 AND status='PENDING' AND expires_at>NOW()
              RETURNING id,business_id,account_type,email,contact_phone,invited_by`,
            [invitationId,userId]);
        return result.rows[0] ?? null;
    }

    async revokeInvitation(businessId, invitationId, client) {
        const result = await client.query(
            `UPDATE store_hub_setup_invitations SET status='REVOKED',revoked_at=NOW(),updated_at=NOW()
              WHERE business_id=$1 AND id=$2 AND status='PENDING' RETURNING id,email,account_type`,
            [businessId,invitationId]);
        return result.rows[0] ?? null;
    }

    async revokeRelationship(businessId, relationshipId, client) {
        const seller = await client.query(
            `UPDATE business_memberships SET status='REVOKED'
              WHERE id=$1 AND business_id=$2 AND authority_model='STORE_HUB'
                AND business_role='SELLER' AND status IN ('ACTIVE','SUSPENDED')
              RETURNING user_id,business_role`, [relationshipId,businessId]);
        if (seller.rowCount) return seller.rows[0];
        const worker = await client.query(
            `UPDATE delivery_worker_memberships SET status='REVOKED',revoked_at=NOW(),updated_at=NOW()
              WHERE id=$1 AND business_id=$2 AND status IN ('ACTIVE','SUSPENDED')
              RETURNING user_id,'DELIVERY_WORKER'::text AS business_role`, [relationshipId,businessId]);
        return worker.rows[0] ?? null;
    }

    async revokeUserSessions(userId, client) {
        await client.query('UPDATE users SET auth_token_version=auth_token_version+1, updated_at=NOW() WHERE id=$1',[userId]);
    }

    async setWorkforceStatus(businessId, relationshipId, status, client) {
        const seller = await client.query(
            `UPDATE business_memberships bm
                SET status=$3,updated_at=NOW()
               FROM users u
              WHERE bm.user_id=u.id AND bm.id=$1 AND bm.business_id=$2
                AND bm.authority_model='STORE_HUB' AND bm.business_role='SELLER'
                AND bm.status IN ('ACTIVE','SUSPENDED')
             RETURNING bm.user_id,bm.business_role,u.store_hub_employee_id`,
            [relationshipId,businessId,status]);
        if (seller.rowCount) return seller.rows[0];
        const worker = await client.query(
            `UPDATE delivery_worker_memberships dwm
                SET status=$3,updated_at=NOW(),
                    activated_at=CASE WHEN $3='ACTIVE' THEN COALESCE(activated_at,NOW()) ELSE activated_at END
               FROM users u
              WHERE dwm.user_id=u.id AND dwm.id=$1 AND dwm.business_id=$2
                AND dwm.status IN ('ACTIVE','SUSPENDED')
             RETURNING dwm.user_id,'DELIVERY_WORKER'::TEXT AS business_role,u.store_hub_employee_id`,
            [relationshipId,businessId,status]);
        return worker.rows[0] ?? null;
    }

    async writeAudit({ businessId, actorId, action, targetType, targetId, requestId, metadata }, client) {
        await client.query(
            `INSERT INTO store_hub_audit_events
                (business_id,actor_user_id,action,target_type,target_id,request_id,metadata)
             VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb)`,
            [businessId,actorId,action,targetType,targetId,requestId ?? null,JSON.stringify(metadata ?? {})]);
    }
}

module.exports = { StoreHubWorkforceRepository };
