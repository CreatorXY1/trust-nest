'use strict';

class CollaborationRepository {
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
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally {
            client.release();
        }
    }

    async resolveCase(caseType, caseId) {
        if (caseType === 'ORDER_EXCEPTION') {
            const result = await this.db.query(`
                SELECT o.id, o.status, o.total, o.buyer_id, o.courier_partner,
                       o.courier_tracking_id, o.estimated_delivery_date,
                       o.delivery_proof_url, o.courier_label_url, o.created_at,
                       o.updated_at,
                       (o.status IN ('DISPUTED', 'CANCELLED', 'REFUNDED')
                        OR EXISTS (SELECT 1 FROM disputes d WHERE d.order_id = o.id)
                        OR EXISTS (
                            SELECT 1 FROM order_tracking t
                            WHERE t.order_id = o.id
                              AND (LOWER(COALESCE(t.status, '')) LIKE '%exception%'
                                   OR LOWER(COALESCE(t.status, '')) LIKE '%delay%'
                                   OR LOWER(COALESCE(t.note, '')) LIKE '%exception%'
                                   OR LOWER(COALESCE(t.note, '')) LIKE '%delay%'
                                   OR LOWER(COALESCE(t.note, '')) LIKE '%failed%')
                        )
                       ) AS qualified
                  FROM orders o
                 WHERE o.id = $1`, [caseId]);
            if (result.rows.length === 0) return null;
            return { row: result.rows[0], source: 'orders' };
        }

        if (caseType === 'HANDOVER_FAILURE') {
            const result = await this.db.query(`
                SELECT o.id, o.status, o.total, o.buyer_id, o.courier_partner,
                       o.courier_tracking_id, o.estimated_delivery_date,
                       o.delivery_proof_url, o.courier_label_url, o.created_at,
                       o.updated_at,
                       EXISTS (
                           SELECT 1 FROM order_handover_tokens t
                           WHERE t.order_id = o.id
                             AND t.consumed_at IS NULL
                             AND t.expires_at < NOW()
                       )
                       OR EXISTS (
                           SELECT 1 FROM order_tracking t
                           WHERE t.order_id = o.id
                             AND LOWER(COALESCE(t.note, '')) LIKE '%handover%fail%'
                       )
                       OR (o.status = 'OUT_FOR_DELIVERY'
                           AND o.updated_at < NOW() - INTERVAL '48 hours') AS qualified,
                       (SELECT CASE
                           WHEN t.consumed_at IS NOT NULL THEN 'CONSUMED'
                           WHEN t.expires_at < NOW() THEN 'EXPIRED'
                           ELSE 'ACTIVE'
                         END
                          FROM order_handover_tokens t
                         WHERE t.order_id = o.id
                         ORDER BY t.created_at DESC LIMIT 1) AS handover_status,
                       (SELECT t.expires_at
                          FROM order_handover_tokens t
                         WHERE t.order_id = o.id
                         ORDER BY t.created_at DESC LIMIT 1) AS handover_expires_at
                  FROM orders o
                 WHERE o.id = $1`, [caseId]);
            if (result.rows.length === 0) return null;
            return { row: result.rows[0], source: 'orders' };
        }

        if (caseType === 'DISPUTE_INVESTIGATION') {
            const result = await this.db.query(`
                SELECT d.id, d.order_id, d.buyer_id, d.seller_id, d.status,
                       d.category, d.description, d.requested_resolution,
                       d.created_at, d.updated_at,
                       (d.status IN (
                         'OPEN', 'UNDER_REVIEW', 'WAITING_FOR_SELLER_RESPONSE',
                         'INVESTIGATION', 'RESOLUTION_PENDING', 'APPEALED'
                       ) OR EXISTS (
                         SELECT 1 FROM case_rfis cr
                          WHERE cr.case_type = 'DISPUTE_INVESTIGATION'
                            AND cr.case_id = d.id::text
                            AND cr.status IN ('OPEN', 'ACKNOWLEDGED', 'RESPONDED')
                       )) AS qualified
                  FROM disputes d
                 WHERE d.id = $1`, [caseId]);
            if (result.rows.length === 0) return null;
            return { row: result.rows[0], source: 'disputes' };
        }

        if (caseType === 'MERCHANT_CATALOG_INVESTIGATION') {
            const result = await this.db.query(`
                SELECT b.id, b.display_name, b.legal_name, b.verification_status,
                       b.status AS business_status,
                       EXISTS (
                           SELECT 1
                             FROM businesses related
                             JOIN LATERAL (
                                 SELECT DISTINCT linked.user_id
                                   FROM (
                                       SELECT related.seller_account_id AS user_id
                                       UNION ALL SELECT related.legacy_source_user_id
                                       UNION ALL
                                       SELECT bm.user_id FROM business_memberships bm
                                        WHERE bm.business_id = related.id AND bm.status = 'ACTIVE'
                                   ) linked
                                  WHERE linked.user_id IS NOT NULL
                             ) seller ON TRUE
                             JOIN LATERAL (
                                 SELECT sv.status
                                   FROM seller_verifications sv
                                  WHERE sv.seller_id = seller.user_id
                                  ORDER BY sv.updated_at DESC NULLS LAST, sv.created_at DESC
                                  LIMIT 1
                             ) sv ON TRUE
                            WHERE related.id = b.id
                              AND sv.status IN ('PENDING', 'UNDER_REVIEW', 'NEEDS_RESUBMISSION', 'REJECTED', 'SUSPENDED')
                       ) AS has_verification_evidence,
                       EXISTS (
                           SELECT 1 FROM business_memberships bm
                           JOIN seller_risk_flags rf ON rf.seller_id = bm.user_id
                            WHERE bm.business_id = b.id AND bm.status = 'ACTIVE'
                              AND rf.status IN ('OPEN', 'INVESTIGATING')
                       ) OR EXISTS (
                           SELECT 1 FROM seller_risk_flags rf
                            WHERE rf.seller_id IN (b.seller_account_id, b.legacy_source_user_id)
                              AND rf.status IN ('OPEN', 'INVESTIGATING')
                       ) AS has_risk_flags,
                       EXISTS (
                           SELECT 1 FROM business_memberships bm
                           JOIN admin_seller_actions asa ON asa.seller_id = bm.user_id
                            WHERE bm.business_id = b.id AND bm.status = 'ACTIVE'
                       ) OR EXISTS (
                           SELECT 1 FROM admin_seller_actions asa
                            WHERE asa.seller_id IN (b.seller_account_id, b.legacy_source_user_id)
                       ) AS has_admin_actions,
                       EXISTS (SELECT 1 FROM products p WHERE p.business_id = b.id AND p.is_active = FALSE)
                       OR EXISTS (
                           SELECT 1 FROM business_memberships bm JOIN products p ON p.seller_id = bm.user_id
                            WHERE bm.business_id = b.id AND bm.status = 'ACTIVE' AND p.is_active = FALSE
                       ) AS has_catalog_evidence
                  FROM businesses b
                 WHERE b.id = $1`, [caseId]);
            if (result.rows.length === 0) return null;
            const row = result.rows[0];
            row.qualified = ['PENDING', 'REJECTED', 'SUSPENDED'].includes(row.verification_status)
                || ['SUSPENDED', 'INACTIVE'].includes(row.business_status)
                || row.has_verification_evidence || row.has_risk_flags || row.has_admin_actions || row.has_catalog_evidence;
            return { row, source: 'businesses' };
        }

        return null;
    }

    async getOrderItems(orderId, client = this.db) {
        const result = await client.query(`
            SELECT oi.product_id, oi.quantity, oi.price, p.name AS product_name
              FROM order_items oi
              LEFT JOIN products p ON p.id = oi.product_id
             WHERE oi.order_id = $1
             ORDER BY oi.created_at ASC`, [orderId]);
        return result.rows;
    }

    async getOrderSellers(orderId, client = this.db) {
        const result = await client.query(`
            SELECT DISTINCT oi.seller_id, s.name AS seller_name
              FROM order_items oi
              JOIN users s ON s.id = oi.seller_id
             WHERE oi.order_id = $1
             ORDER BY s.name, oi.seller_id`, [orderId]);
        return result.rows;
    }

    async searchEligibleMerchantBusinesses(query, limit = 20) {
        const result = await this.db.query(`
            SELECT b.id, b.display_name
              FROM businesses b
             WHERE (b.display_name ILIKE $1 ESCAPE '\\' OR b.id::text ILIKE $1 ESCAPE '\\')
               AND (
                   (
                       b.verification_status IN ('PENDING', 'REJECTED', 'SUSPENDED')
                       OR b.status IN ('SUSPENDED', 'INACTIVE')
                   )
                   OR EXISTS (
                       SELECT 1
                         FROM (
                             SELECT b.seller_account_id AS user_id
                             UNION ALL SELECT b.legacy_source_user_id
                             UNION ALL SELECT bm.user_id FROM business_memberships bm
                                 WHERE bm.business_id = b.id AND bm.status = 'ACTIVE'
                         ) linked
                         JOIN LATERAL (
                             SELECT sv.status FROM seller_verifications sv
                              WHERE sv.seller_id = linked.user_id
                              ORDER BY sv.updated_at DESC NULLS LAST, sv.created_at DESC
                              LIMIT 1
                         ) sv ON TRUE
                        WHERE sv.status IN ('PENDING', 'UNDER_REVIEW', 'NEEDS_RESUBMISSION', 'REJECTED', 'SUSPENDED')
                   )
                   OR EXISTS (
                       SELECT 1 FROM seller_risk_flags rf
                        WHERE rf.seller_id IN (b.seller_account_id, b.legacy_source_user_id)
                          AND rf.status IN ('OPEN', 'INVESTIGATING')
                   )
                   OR EXISTS (SELECT 1 FROM business_memberships bm JOIN seller_risk_flags rf ON rf.seller_id = bm.user_id WHERE bm.business_id = b.id AND bm.status = 'ACTIVE' AND rf.status IN ('OPEN', 'INVESTIGATING'))
                   OR EXISTS (SELECT 1 FROM admin_seller_actions asa WHERE asa.seller_id IN (b.seller_account_id, b.legacy_source_user_id))
                   OR EXISTS (SELECT 1 FROM business_memberships bm JOIN admin_seller_actions asa ON asa.seller_id = bm.user_id WHERE bm.business_id = b.id AND bm.status = 'ACTIVE')
                   OR EXISTS (SELECT 1 FROM products p WHERE p.business_id = b.id AND p.is_active = FALSE)
                   OR EXISTS (SELECT 1 FROM business_memberships bm JOIN products p ON p.seller_id = bm.user_id WHERE bm.business_id = b.id AND bm.status = 'ACTIVE' AND p.is_active = FALSE)
               )
             ORDER BY b.display_name ASC, b.id ASC
             LIMIT $2`, [`%${query.replace(/[\\%_]/g, '\\$&')}%`, limit]);
        return result.rows;
    }

    async getMerchantBusinessProducts(businessId) {
        const result = await this.db.query(`
            SELECT p.id, COALESCE(cp.name, p.name) AS product_name,
                   COALESCE(cp.category, p.category) AS category,
                   p.is_active, p.updated_at
              FROM products p
              LEFT JOIN store_hub_product_catalog cp
                ON cp.id = p.catalog_product_id AND cp.business_id = p.business_id
             WHERE p.business_id = $1
                OR p.seller_id IN (
                    SELECT bm.user_id FROM business_memberships bm
                     WHERE bm.business_id = $1 AND bm.status = 'ACTIVE'
                    UNION SELECT b.seller_account_id FROM businesses b WHERE b.id = $1 AND b.seller_account_id IS NOT NULL
                    UNION SELECT b.legacy_source_user_id FROM businesses b WHERE b.id = $1 AND b.legacy_source_user_id IS NOT NULL
                )
             ORDER BY p.updated_at DESC, p.id`, [businessId]);
        return result.rows;
    }

    async getDisputeProductFlags(disputeId, client = this.db) {
        const available = await client.query("SELECT to_regclass('public.product_moderation_flags') IS NOT NULL AS available");
        if (!available.rows[0]?.available) return [];
        const result = await client.query(`
            SELECT pmf.id, pmf.product_id, p.name AS product_name,
                   pmf.category, pmf.reason, pmf.status, pmf.created_at
              FROM product_moderation_flags pmf
              JOIN products p ON p.id = pmf.product_id
             WHERE pmf.dispute_id = $1
             ORDER BY pmf.created_at DESC`, [disputeId]);
        return result.rows;
    }

    async getDisputeBusiness(orderId, client = this.db) {
        const result = await client.query(`
            SELECT b.id AS business_id, b.display_name, b.legal_name,
                   b.status AS business_status,
                   r.designated_manager_name, r.designated_manager_email,
                   r.designated_manager_phone, b.business_contact_number, b.business_email
              FROM order_items oi
              JOIN businesses b ON b.id = oi.business_id
              LEFT JOIN store_hub_business_registrations r ON r.business_id = b.id
             WHERE oi.order_id = $1 AND oi.business_id IS NOT NULL
             GROUP BY b.id, r.designated_manager_name, r.designated_manager_email,
                      r.designated_manager_phone, b.business_contact_number, b.business_email
             ORDER BY b.display_name`, [orderId]);
        return result.rows.length === 1 ? result.rows[0] : null;
    }

    async hasActiveTsrBusinessReferral(disputeId, client = this.db) {
        const result = await client.query(`
            SELECT EXISTS (
                SELECT 1 FROM case_rfis
                 WHERE case_type = 'DISPUTE_INVESTIGATION' AND case_id = $1
                   AND requesting_team = 'TRUST_SAFETY_AND_RESOLUTION'
                   AND target_team = 'STORE_HUB_AND_ACCOUNT_OPERATIONS'
                   AND status IN ('OPEN', 'ACKNOWLEDGED', 'RESPONDED')
            ) AS active`, [disputeId]);
        return Boolean(result.rows[0]?.active);
    }

    async getDisputeBusinessForUpdate(client, orderId) {
        const ids = await client.query(
            `SELECT DISTINCT business_id FROM order_items
              WHERE order_id = $1 AND business_id IS NOT NULL`, [orderId]
        );
        if (ids.rows.length !== 1) return null;
        const result = await client.query(`
            SELECT b.id AS business_id, b.display_name, b.status AS business_status
              FROM businesses b WHERE b.id = $1 FOR UPDATE`, [ids.rows[0].business_id]);
        return result.rows[0] ?? null;
    }

    async getOrderParties(orderId, client = this.db) {
        const result = await client.query(`
            SELECT b.name AS buyer_name, b.email AS buyer_email,
                   COALESCE(string_agg(DISTINCT s.name, ', '), '') AS seller_names
              FROM orders o
              JOIN users b ON b.id = o.buyer_id
              LEFT JOIN order_items oi ON oi.order_id = o.id
              LEFT JOIN users s ON s.id = oi.seller_id
             WHERE o.id = $1
             GROUP BY b.name, b.email`, [orderId]);
        return result.rows[0] ?? null;
    }

    async listRfiAttachments(rfiId, client = this.db) {
        const result = await client.query(`
            SELECT id, file_name, mime_type, file_size, phase, uploader_team, created_at
              FROM case_rfi_attachments
             WHERE rfi_id = $1
             ORDER BY created_at ASC`, [rfiId]);
        return result.rows;
    }

    async getRfi(id, client = this.db, forUpdate = false) {
        const result = await client.query(`
            SELECT * FROM case_rfis WHERE id = $1${forUpdate ? ' FOR UPDATE' : ''}`, [id]);
        return result.rows[0] ?? null;
    }

    async getRfiAttachment(rfiId, attachmentId, client = this.db) {
        const result = await client.query(`
            SELECT a.*, r.case_type, r.case_id, r.requesting_team, r.target_team
              FROM case_rfi_attachments a
              JOIN case_rfis r ON r.id = a.rfi_id
             WHERE a.rfi_id = $1 AND a.id = $2`, [rfiId, attachmentId]);
        return result.rows[0] ?? null;
    }
}

module.exports = { CollaborationRepository };
