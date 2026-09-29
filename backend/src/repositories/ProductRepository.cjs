'use strict';

class ProductRepository {
    constructor({ db }) {
        this.db = db;
    }

    async listProducts({ q, category, sort, minPrice, maxPrice, limit, offset }) {
        const where = [
            'p.is_active = true','p.archived_at IS NULL','p.purged_at IS NULL',
            `(p.product_origin <> 'STORE_HUB_BUSINESS' OR (
                p.catalog_product_id IS NOT NULL
                AND cp.status='ACTIVE'
                AND EXISTS (SELECT 1 FROM business_memberships bm WHERE bm.business_id=p.business_id
                    AND bm.user_id=p.seller_id AND bm.authority_model='STORE_HUB'
                    AND bm.business_role='SELLER' AND bm.status='ACTIVE')
            ))`,
        ];
        const params = [];
        let idx = 1;

        if (q) { where.push(`(COALESCE(cp.name,p.name) ILIKE $${idx} OR COALESCE(cp.description,p.description) ILIKE $${idx})`); params.push(`%${q}%`); idx++; }
        if (category) { where.push(`COALESCE(cp.category,p.category) = $${idx}`); params.push(category); idx++; }
        if (minPrice) { where.push(`p.price >= $${idx}`); params.push(parseFloat(minPrice)); idx++; }
        if (maxPrice) { where.push(`p.price <= $${idx}`); params.push(parseFloat(maxPrice)); idx++; }

        const orderClause = {
            popular: 'p.sales_count DESC',
            newest: 'p.created_at DESC',
            price_asc: 'p.price ASC',
            price_desc: 'p.price DESC',
            rating: 'p.avg_rating DESC',
        }[sort] ?? 'p.sales_count DESC';

        const sql = `
      SELECT p.id, COALESCE(cp.name,p.name) AS name, p.price, p.original_price, p.seller_currency, p.seller_price, p.seller_original_price, p.discount,
             p.images, p.avg_rating, p.review_count,
             p.stock, COALESCE(cp.category,p.category) AS category, p.condition, p.condition_note, p.seller_id, p.escrow_fee,
             CASE 
               WHEN u.seller_can_sell = TRUE 
                AND u.seller_type = 'business' 
                AND TRIM(u.store_name) != '' 
                AND u.store_name IS NOT NULL
               THEN u.store_name
               ELSE u.name
             END AS seller_name,
             u.is_verified AS seller_verified
      FROM products p
      JOIN users u ON u.id = p.seller_id
      LEFT JOIN store_hub_product_catalog cp ON cp.id=p.catalog_product_id AND cp.business_id=p.business_id
      WHERE ${where.join(' AND ')}
      ORDER BY ${orderClause}
      LIMIT $${idx} OFFSET $${idx + 1}
    `;

        const queryParams = [...params, limit, offset];
        const [rows, countRow] = await Promise.all([
            this.db.query(sql, queryParams),
            this.db.query(`SELECT COUNT(*) FROM products p LEFT JOIN store_hub_product_catalog cp ON cp.id=p.catalog_product_id AND cp.business_id=p.business_id WHERE ${where.join(' AND ')}`, params),
        ]);

        return {
            rows: rows.rows,
            total: parseInt(countRow.rows[0].count),
        };
    }

    async findActiveProductById(productId) {
        const result = await this.db.query(
            `SELECT p.*,COALESCE(cp.name,p.name) AS catalog_name,COALESCE(cp.description,p.description) AS catalog_description,
                         COALESCE(cp.category,p.category) AS catalog_category,cp.sku AS catalog_sku,
                         CASE 
                             WHEN u.seller_can_sell = TRUE 
                                AND u.seller_type = 'business' 
                                AND TRIM(u.store_name) != '' 
                                AND u.store_name IS NOT NULL
                             THEN u.store_name
                             ELSE u.name
                         END AS seller_name,
                         u.is_verified AS seller_verified,
                         u.trust_score AS seller_trust_score,
                         u.trust_category AS seller_trust_category,
                         u.verification_status AS seller_verification_status,
                         u.avg_rating AS seller_rating, u.total_orders AS seller_orders
             FROM products p JOIN users u ON u.id = p.seller_id
             LEFT JOIN store_hub_product_catalog cp ON cp.id=p.catalog_product_id AND cp.business_id=p.business_id
             WHERE p.id = $1
                 AND p.is_active = true
                 AND p.archived_at IS NULL
                 AND p.purged_at IS NULL
                 AND (p.product_origin <> 'STORE_HUB_BUSINESS' OR (
                    p.catalog_product_id IS NOT NULL AND cp.status='ACTIVE'
                    AND EXISTS (SELECT 1 FROM business_memberships bm WHERE bm.business_id=p.business_id
                        AND bm.user_id=p.seller_id AND bm.authority_model='STORE_HUB'
                        AND bm.business_role='SELLER' AND bm.status='ACTIVE')
                 ))`,
            [productId]
        );

        return result.rows[0] ?? null;
    }

    async listProductReviews(productId) {
        const result = await this.db.query(
            `SELECT r.id, r.rating, r.body, r.created_at,
              u.name AS user_name,
              u.avatar_url AS avatar_url
       FROM reviews r JOIN users u ON u.id = r.buyer_id
       WHERE r.product_id = $1
       ORDER BY r.created_at DESC LIMIT 20`,
            [productId]
        );

        return result.rows;
    }
}

module.exports = { ProductRepository };
