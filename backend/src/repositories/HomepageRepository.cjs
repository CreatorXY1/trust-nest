'use strict';

class HomepageRepository {
    constructor({ db }) {
        this.db = db;
    }

    async listPublishedTestimonials(limit = 6) {
        const result = await this.db.query(`
            SELECT r.id, r.rating, r.body, r.created_at,
                   u.name AS buyer_name,
                   p.id AS product_id,
                   COALESCE(cp.name, p.name) AS product_name
              FROM reviews r
              JOIN orders o ON o.id = r.order_id
              JOIN users u ON u.id = r.buyer_id
              JOIN products p ON p.id = r.product_id
              LEFT JOIN store_hub_product_catalog cp
                     ON cp.id = p.catalog_product_id
                    AND cp.business_id = p.business_id
             WHERE NULLIF(BTRIM(r.body), '') IS NOT NULL
               AND o.status IN ('DELIVERED', 'HANDOVER_VERIFIED', 'COMPLETED')
               AND p.is_active = TRUE
               AND p.archived_at IS NULL
               AND p.purged_at IS NULL
               AND (
                    p.product_origin <> 'STORE_HUB_BUSINESS'
                    OR (cp.id IS NOT NULL AND cp.status = 'ACTIVE')
               )
             ORDER BY r.created_at DESC
             LIMIT $1
        `, [limit]);
        return result.rows;
    }
}

module.exports = { HomepageRepository };
