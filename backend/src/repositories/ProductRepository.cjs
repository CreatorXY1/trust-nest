'use strict';

const { normalizeProductCategory } = require('../constants/productCategories.cjs');

const CANONICAL_CATEGORY_SQL = `(CASE LOWER(BTRIM(COALESCE(cp.category,p.category)))
    WHEN 'furniture' THEN 'Furniture'
    WHEN 'kitchen & dining' THEN 'Kitchen & Dining'
    WHEN 'shoe & apparel' THEN 'Shoe & Apparel'
    WHEN 'consumer electronics' THEN 'Consumer Electronics'
    WHEN 'home storage' THEN 'Home Storage'
    WHEN 'other' THEN 'Other'
    ELSE 'Other'
END)`;

class ProductRepository {
    constructor({ db }) {
        this.db = db;
    }

    async listProducts({ q, category, sort, minPrice, maxPrice, limit, offset }) {
        const effectivePrice = `(CASE WHEN p.product_origin='STORE_HUB_BUSINESS' AND cp.original_price IS NOT NULL
            THEN ROUND(cp.original_price * (100 - cp.discount_percent)::numeric / 100, 2) ELSE p.price END)`;
        const where = [
            'p.is_active = true','p.archived_at IS NULL','p.purged_at IS NULL',
            `(p.product_origin <> 'STORE_HUB_BUSINESS' OR (
                p.catalog_product_id IS NOT NULL
                AND cp.status='ACTIVE'
                AND b.status='ACTIVE'
                AND EXISTS (SELECT 1 FROM business_memberships bm WHERE bm.business_id=p.business_id
                    AND bm.user_id=p.seller_id AND bm.authority_model='STORE_HUB'
                    AND bm.business_role='SELLER' AND bm.status='ACTIVE')
            ))`,
        ];
        const params = [];
        let idx = 1;

        if (q) { where.push(`(COALESCE(cp.name,p.name) ILIKE $${idx} OR COALESCE(cp.description,p.description) ILIKE $${idx})`); params.push(`%${q}%`); idx++; }
        if (category) { where.push(`${CANONICAL_CATEGORY_SQL} = $${idx}`); params.push(normalizeProductCategory(category)); idx++; }
        if (minPrice) { where.push(`${effectivePrice} >= $${idx}`); params.push(parseFloat(minPrice)); idx++; }
        if (maxPrice) { where.push(`${effectivePrice} <= $${idx}`); params.push(parseFloat(maxPrice)); idx++; }

        const orderClause = {
            popular: 'p.sales_count DESC',
            newest: 'p.created_at DESC',
            price_asc: `${effectivePrice} ASC`,
            price_desc: `${effectivePrice} DESC`,
            rating: 'p.avg_rating DESC',
        }[sort] ?? 'p.sales_count DESC';

        const sql = `
      SELECT p.id, COALESCE(cp.name,p.name) AS name,
             CASE WHEN p.product_origin='STORE_HUB_BUSINESS' AND cp.original_price IS NOT NULL
                  THEN ROUND(cp.original_price * (100 - cp.discount_percent)::numeric / 100, 2) ELSE p.price END AS price,
             p.original_price, p.seller_currency,
             CASE WHEN p.product_origin='STORE_HUB_BUSINESS' AND cp.original_price IS NOT NULL
                  THEN ROUND(cp.original_price * (100 - cp.discount_percent)::numeric / 100, 2) ELSE p.seller_price END AS effective_seller_price,
             CASE WHEN p.product_origin='STORE_HUB_BUSINESS' AND cp.original_price IS NOT NULL
                  THEN cp.original_price ELSE p.seller_original_price END AS effective_seller_original_price,
             CASE WHEN p.product_origin='STORE_HUB_BUSINESS' AND cp.original_price IS NOT NULL
                  THEN cp.discount_percent ELSE p.discount END AS effective_discount,
             p.images, p.avg_rating, p.review_count,
             p.stock, ${CANONICAL_CATEGORY_SQL} AS category, p.condition, p.condition_note, p.seller_id, p.escrow_fee,
             COALESCE(NULLIF(BTRIM(b.display_name), ''), NULLIF(BTRIM(b.legal_name), ''),
                      NULLIF(BTRIM(u.store_name), ''), 'Verified business') AS business_name,
             COALESCE(NULLIF(BTRIM(b.business_city), ''), NULLIF(BTRIM(u.business_city), '')) AS business_city,
             (to_jsonb(b)->>'profile_image_url') AS business_profile_image_url,
             u.is_verified AS seller_verified
      FROM products p
      JOIN users u ON u.id = p.seller_id
      LEFT JOIN businesses b ON b.id = p.business_id
      LEFT JOIN store_hub_product_catalog cp ON cp.id=p.catalog_product_id AND cp.business_id=p.business_id
      WHERE ${where.join(' AND ')}
      ORDER BY ${orderClause}
      LIMIT $${idx} OFFSET $${idx + 1}
    `;

        const queryParams = [...params, limit, offset];
        const [rows, countRow] = await Promise.all([
            this.db.query(sql, queryParams),
            this.db.query(`SELECT COUNT(*) FROM products p LEFT JOIN businesses b ON b.id=p.business_id LEFT JOIN store_hub_product_catalog cp ON cp.id=p.catalog_product_id AND cp.business_id=p.business_id WHERE ${where.join(' AND ')}`, params),
        ]);

        return {
            rows: rows.rows,
            total: parseInt(countRow.rows[0].count),
        };
    }

    async findActiveProductById(productId) {
        const result = await this.db.query(
            `SELECT p.*,COALESCE(cp.name,p.name) AS catalog_name,COALESCE(cp.description,p.description) AS catalog_description,
                         ${CANONICAL_CATEGORY_SQL.replace(/cp\.category,p\.category/g, 'cp.category,p.category')} AS catalog_category,cp.sku AS catalog_sku,
                         CASE WHEN p.product_origin='STORE_HUB_BUSINESS' AND cp.original_price IS NOT NULL
                              THEN ROUND(cp.original_price * (100 - cp.discount_percent)::numeric / 100, 2) ELSE p.price END AS effective_price,
                         CASE WHEN p.product_origin='STORE_HUB_BUSINESS' AND cp.original_price IS NOT NULL
                              THEN ROUND(cp.original_price * (100 - cp.discount_percent)::numeric / 100, 2) ELSE p.seller_price END AS effective_seller_price,
                         CASE WHEN p.product_origin='STORE_HUB_BUSINESS' AND cp.original_price IS NOT NULL
                              THEN cp.original_price ELSE p.seller_original_price END AS effective_seller_original_price,
                         CASE WHEN p.product_origin='STORE_HUB_BUSINESS' AND cp.original_price IS NOT NULL
                              THEN cp.discount_percent ELSE p.discount END AS effective_discount,
                         COALESCE(NULLIF(BTRIM(b.display_name), ''), NULLIF(BTRIM(b.legal_name), ''),
                                  NULLIF(BTRIM(u.store_name), ''), 'Verified business') AS business_name,
                         COALESCE(NULLIF(BTRIM(b.business_city), ''), NULLIF(BTRIM(u.business_city), '')) AS business_city,
                         (to_jsonb(b)->>'profile_image_url') AS business_profile_image_url,
                         u.is_verified AS seller_verified,
                         u.trust_score AS seller_trust_score,
                         u.trust_category AS seller_trust_category,
                         u.verification_status AS seller_verification_status,
                         u.avg_rating AS seller_rating, u.total_orders AS seller_orders
             FROM products p JOIN users u ON u.id = p.seller_id
             LEFT JOIN businesses b ON b.id = p.business_id
             LEFT JOIN store_hub_product_catalog cp ON cp.id=p.catalog_product_id AND cp.business_id=p.business_id
             WHERE p.id = $1
                 AND p.is_active = true
                 AND p.archived_at IS NULL
                 AND p.purged_at IS NULL
                 AND (p.product_origin <> 'STORE_HUB_BUSINESS' OR (
                    p.catalog_product_id IS NOT NULL AND cp.status='ACTIVE' AND b.status='ACTIVE'
                    AND EXISTS (SELECT 1 FROM business_memberships bm WHERE bm.business_id=p.business_id
                        AND bm.user_id=p.seller_id AND bm.authority_model='STORE_HUB'
                        AND bm.business_role='SELLER' AND bm.status='ACTIVE')
                 ))`,
            [productId]
        );

        return result.rows[0] ?? null;
    }

    /**
     * Returns a page of reviews for a product with optional sorting.
     * @param {string} productId
     * @param {{ sort?: 'newest'|'highest'|'lowest'|'most_helpful', limit?: number, offset?: number }} options
     */
    async listProductReviews(productId, { sort = 'newest', limit = 20, offset = 0 } = {}) {
        const ORDER_CLAUSES = {
            newest:      'r.created_at DESC',
            highest:     'r.rating DESC, r.created_at DESC',
            lowest:      'r.rating ASC,  r.created_at DESC',
        };
        const orderBy = ORDER_CLAUSES[sort] ?? ORDER_CLAUSES.newest;
        const safeLimit  = Math.min(Math.max(parseInt(limit,  10) || 20, 1), 50);
        const safeOffset = Math.max(parseInt(offset, 10) || 0, 0);

        const result = await this.db.query(
            `SELECT r.id, r.rating, r.body, r.created_at,
                    u.name       AS user_name,
                    u.avatar_url AS avatar_url
               FROM reviews r
               JOIN users u ON u.id = r.buyer_id
              WHERE r.product_id = $1
              ORDER BY ${orderBy}
              LIMIT  $2
              OFFSET $3`,
            [productId, safeLimit, safeOffset]
        );

        return result.rows;
    }

    /**
     * Returns rating distribution stats for a product.
     * Returns: { average, totalCount, distribution: { 1..5: count } }
     */
    async getReviewStats(productId) {
        const result = await this.db.query(
            `SELECT
               ROUND(AVG(rating)::numeric, 1)  AS average,
               COUNT(*)::int                   AS total_count,
               COUNT(*) FILTER (WHERE rating = 5)::int AS count_5,
               COUNT(*) FILTER (WHERE rating = 4)::int AS count_4,
               COUNT(*) FILTER (WHERE rating = 3)::int AS count_3,
               COUNT(*) FILTER (WHERE rating = 2)::int AS count_2,
               COUNT(*) FILTER (WHERE rating = 1)::int AS count_1
             FROM reviews
            WHERE product_id = $1`,
            [productId]
        );

        const row = result.rows[0];
        const total = row.total_count || 0;

        return {
            average:    total > 0 ? parseFloat(row.average) : 0,
            totalCount: total,
            distribution: {
                5: row.count_5,
                4: row.count_4,
                3: row.count_3,
                2: row.count_2,
                1: row.count_1,
            },
        };
    }
}

module.exports = { ProductRepository };
