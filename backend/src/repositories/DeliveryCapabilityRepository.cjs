'use strict';

class DeliveryCapabilityRepository {
    async gateState(queryable, gateId = 'CAPABILITY_MANAGEMENT') {
        const result = await queryable.query('SELECT state FROM delivery_runtime_gates WHERE gate_id = $1', [gateId]);
        return result.rows[0]?.state ?? null;
    }

    async findOwnerMembership(queryable, businessId, userId) {
        const result = await queryable.query(
            `SELECT bm.business_role, bm.status AS membership_status, b.status AS business_status
               FROM business_memberships bm JOIN businesses b ON b.id = bm.business_id
               JOIN users u ON u.id = bm.user_id
              WHERE bm.business_id = $1 AND bm.user_id = $2
                AND bm.status = 'ACTIVE' AND b.status = 'ACTIVE'
                AND u.role = 'seller' AND u.deleted_at IS NULL
                AND LOWER(u.email) = LOWER(bm.company_email)
              FOR SHARE OF bm, b, u`,
            [businessId, userId]
        );
        return result.rows[0] ?? null;
    }

    async findActiveTargetMembership(tx, businessId, userId) {
        const result = await tx.query(
            `SELECT bm.user_id FROM business_memberships bm
               JOIN businesses b ON b.id = bm.business_id JOIN users u ON u.id = bm.user_id
              WHERE bm.business_id = $1 AND bm.user_id = $2 AND bm.status = 'ACTIVE'
                AND b.status = 'ACTIVE' AND u.role = 'seller' AND u.deleted_at IS NULL
                AND LOWER(u.email) = LOWER(bm.company_email)
              FOR SHARE OF bm, b, u`,
            [businessId, userId]
        );
        return result.rows[0] ?? null;
    }

    async findCurrent(tx, businessId, userId, { forUpdate = false } = {}) {
        const result = await tx.query(
            `SELECT id, business_id, user_id, status, status_reason, version
               FROM delivery_capabilities
              WHERE business_id = $1 AND user_id = $2 AND status <> 'REVOKED'
              ORDER BY effective_at DESC, id LIMIT 1 ${forUpdate ? 'FOR UPDATE' : ''}`,
            [businessId, userId]
        );
        return result.rows[0] ?? null;
    }

    async listByBusiness(queryable, businessId) {
        const result = await queryable.query(
            `SELECT id, user_id, status, status_reason, version, effective_at, revoked_at, created_at, updated_at
               FROM delivery_capabilities WHERE business_id = $1
              ORDER BY created_at DESC, id`,
            [businessId]
        );
        return result.rows;
    }

    async create(tx, { businessId, userId, actorUserId, reason }) {
        const result = await tx.query(
            `INSERT INTO delivery_capabilities (business_id, user_id, status, created_by, status_reason)
             VALUES ($1, $2, 'ACTIVE', $3, $4)
             RETURNING id, business_id, user_id, status, status_reason, version`,
            [businessId, userId, actorUserId, reason]
        );
        return result.rows[0];
    }

    async transition(tx, capability, nextStatus, actorUserId, reason) {
        const result = await tx.query(
            `UPDATE delivery_capabilities
                SET status = $4, status_reason = $5, version = version + 1,
                    revoked_at = CASE WHEN $4 = 'REVOKED' THEN NOW() ELSE NULL END,
                    updated_at = NOW()
              WHERE id = $1 AND business_id = $2 AND version = $3
                AND status = $6
              RETURNING id, business_id, user_id, status, status_reason, version`,
            [capability.id, capability.business_id, capability.version, nextStatus, reason, capability.status]
        );
        return result.rows[0] ?? null;
    }
}

module.exports = { DeliveryCapabilityRepository };
