'use strict';

class AnalyticsRepository {
    constructor({ db }) {
        this.db = db;
    }

    // ── Dashboard ─────────────────────────────────────────────

    async getOverviewCounts() {
        const result = await this.db.query(
            `SELECT
                (SELECT COUNT(*)::int FROM users WHERE role='buyer' AND deleted_at IS NULL) AS buyers,
                (SELECT COUNT(*)::int FROM users WHERE role='seller' AND seller_type='business' AND deleted_at IS NULL) AS business_sellers,
                (SELECT COUNT(*)::int FROM users WHERE role='admin' AND deleted_at IS NULL) AS admins,
                (SELECT COUNT(*)::int FROM orders) AS total_orders,
                (SELECT COUNT(*)::int FROM orders WHERE status IN ('PAYMENT_HELD','CONFIRMED','PROCESSING','SHIPPED','OUT_FOR_DELIVERY','DISPUTED')) AS active_orders,
                (SELECT COUNT(*)::int FROM disputes WHERE status IN ('OPEN','IN_REVIEW')) AS open_disputes,
                (SELECT COUNT(*)::int FROM users WHERE deletion_scheduled_for IS NOT NULL AND deleted_at IS NULL) AS pending_account_deletions`
        );
        return result.rows[0] ?? {};
    }

    async getRecentOrders(limit = 10) {
        const result = await this.db.query(
            `SELECT
                o.id,
                o.status,
                o.total,
                o.created_at,
                b.name AS buyer_name,
                COUNT(oi.id)::int AS item_count,
                COUNT(DISTINCT oi.seller_id)::int AS seller_count
             FROM orders o
             JOIN users b ON b.id = o.buyer_id
             JOIN order_items oi ON oi.order_id = o.id
             GROUP BY o.id, b.name
             ORDER BY o.created_at DESC
             LIMIT $1`,
            [limit]
        );
        return result.rows;
    }

    async getRecentDisputes(limit = 10) {
        const result = await this.db.query(
            `SELECT
                d.id,
                d.order_id,
                d.status,
                d.created_at,
                b.name AS buyer_name
             FROM disputes d
             JOIN users b ON b.id = d.buyer_id
             ORDER BY d.created_at DESC
             LIMIT $1`,
            [limit]
        );
        return result.rows;
    }

    // ── Finance ───────────────────────────────────────────────

    async getFinanceMetrics() {
        const result = await this.db.query(
            `SELECT
                (SELECT COUNT(*)::int
                   FROM orders
                  WHERE status = 'PAYMENT_HELD') AS escrow_held_orders,
                (SELECT COUNT(*)::int
                   FROM orders
                  WHERE status = 'COMPLETED') AS completed_orders,
                (SELECT COUNT(*)::int
                   FROM orders
                  WHERE status = 'REFUNDED') AS refunded_orders,
                (SELECT COALESCE(SUM(total), 0)::numeric(14,2)
                   FROM orders
                  WHERE status = 'DISPUTED') AS disputed_funds,
                (SELECT COUNT(*)::int
                   FROM orders
                  WHERE status IN ('PAYMENT_HELD','CONFIRMED','PROCESSING','DISPUTED','COMPLETED')
                    AND COALESCE(payment_method, '') <> 'COD'
                    AND COALESCE(payment_intent_id, '') = '') AS payment_exceptions,
                (SELECT COUNT(*)::int
                   FROM (
                     SELECT oi.seller_id
                       FROM orders o
                       JOIN order_items oi ON oi.order_id = o.id
                       JOIN users s ON s.id = oi.seller_id
                      WHERE o.status = 'COMPLETED'
                      GROUP BY oi.seller_id, s.payout_method, s.payout_account, s.tax_identification_number
                     HAVING COALESCE(SUM(oi.quantity * oi.price), 0) > 0
                        AND COALESCE(s.payout_method, '') <> ''
                        AND COALESCE(s.payout_account, '') <> ''
                        AND COALESCE(s.tax_identification_number, '') <> ''
                   ) payout_ready) AS payout_ready_sellers,
                (SELECT COALESCE(SUM(total), 0)::numeric(14,2)
                   FROM orders
                  WHERE status IN ('PAYMENT_HELD','COMPLETED','REFUNDED','DISPUTED')) AS finance_volume`
        );
        return result.rows[0] ?? {};
    }

    async getEscrowOrders(limit = 40) {
        const result = await this.db.query(
            `SELECT
                o.id,
                o.status,
                o.subtotal,
                o.shipping,
                o.escrow_fee,
                o.total,
                o.payment_method,
                o.payment_intent_id,
                o.created_at,
                o.updated_at,
                b.name AS buyer_name,
                b.email AS buyer_email,
                COUNT(oi.id)::int AS item_count,
                COUNT(DISTINCT oi.seller_id)::int AS seller_count,
                COALESCE(string_agg(DISTINCT s.name, ', '), '') AS seller_names
               FROM orders o
               JOIN users b ON b.id = o.buyer_id
               LEFT JOIN order_items oi ON oi.order_id = o.id
               LEFT JOIN users s ON s.id = oi.seller_id
              WHERE o.status IN ('PAYMENT_HELD','DISPUTED','REFUNDED','COMPLETED')
              GROUP BY o.id, b.name, b.email
              ORDER BY o.updated_at DESC, o.created_at DESC
              LIMIT $1`,
            [limit]
        );
        return result.rows;
    }

    async getPayoutReadiness(limit = 40) {
        const result = await this.db.query(
            `SELECT
                s.id AS seller_id,
                s.name AS seller_name,
                s.email AS seller_email,
                COALESCE(p.method, s.payout_method) AS payout_method,
                (BOOL_OR(NULLIF(TRIM(s.payout_account), '') IS NOT NULL)
                  OR BOOL_OR(p.id IS NOT NULL)) AS has_payout_account,
                (BOOL_OR(NULLIF(TRIM(s.tax_identification_number), '') IS NOT NULL)
                  OR BOOL_OR(a.tax_identification_number_encrypted IS NOT NULL OR a.tax_not_applicable)) AS has_tax_id,
                COUNT(DISTINCT o.id)::int AS completed_orders,
                COALESCE(SUM(oi.quantity * oi.price), 0)::numeric(14,2) AS seller_net_amount
               FROM orders o
               JOIN order_items oi ON oi.order_id = o.id
               JOIN users s ON s.id = oi.seller_id
               LEFT JOIN seller_payout_accounts p
                 ON p.seller_id = s.id AND p.is_active = TRUE
               LEFT JOIN seller_onboarding_applications a
                 ON a.seller_id = s.id
              WHERE o.status = 'COMPLETED'
              GROUP BY s.id, s.name, s.email, s.payout_method, p.method
             HAVING COALESCE(SUM(oi.quantity * oi.price), 0) > 0
              ORDER BY seller_net_amount DESC
              LIMIT $1`,
            [limit]
        );
        return result.rows;
    }

    async getRiskSignals(limit = 40) {
        const result = await this.db.query(
            `SELECT
                o.id,
                o.status,
                o.total,
                o.payment_method,
                o.payment_intent_id,
                o.updated_at,
                b.name AS buyer_name
               FROM orders o
               JOIN users b ON b.id = o.buyer_id
              WHERE o.status IN ('DISPUTED','REFUNDED','CANCELLED')
                 OR o.total >= 50000
                 OR (
                   o.status IN ('PAYMENT_HELD','CONFIRMED','PROCESSING','COMPLETED')
                   AND COALESCE(o.payment_method, '') <> 'COD'
                   AND COALESCE(o.payment_intent_id, '') = ''
                 )
              ORDER BY o.updated_at DESC, o.created_at DESC
              LIMIT $1`,
            [limit]
        );
        return result.rows;
    }

    async getFinanceReporting() {
        const result = await this.db.query(
            `SELECT
                COALESCE(SUM(subtotal), 0)::numeric(14,2) AS subtotal,
                COALESCE(SUM(escrow_fee), 0)::numeric(14,2) AS escrow_fees,
                COALESCE(SUM(shipping), 0)::numeric(14,2) AS shipping,
                COALESCE(SUM(total), 0)::numeric(14,2) AS total_volume,
                COALESCE(SUM(CASE WHEN status = 'PAYMENT_HELD' THEN total ELSE 0 END), 0)::numeric(14,2) AS pending_release,
                COALESCE(SUM(CASE WHEN status = 'REFUNDED' THEN total ELSE 0 END), 0)::numeric(14,2) AS refunded_volume,
                COALESCE(SUM(CASE WHEN status = 'DISPUTED' THEN total ELSE 0 END), 0)::numeric(14,2) AS disputed_volume
               FROM orders
              WHERE status IN ('PAYMENT_HELD','COMPLETED','REFUNDED','DISPUTED')`
        );
        return result.rows[0] ?? {};
    }

    // ── Buyer Support ─────────────────────────────────────────

    async getBuyerSupportMetrics() {
        const result = await this.db.query(
            `SELECT
                (SELECT COUNT(*)::int
                   FROM disputes
                  WHERE status IN ('OPEN','IN_REVIEW'))
                +
                (SELECT COUNT(*)::int
                   FROM feedback_entries
                  WHERE role = 'buyer'
                    AND status = 'open'
                    AND (
                      LOWER(CONCAT(COALESCE(category, ''), ' ', title, ' ', message)) LIKE '%question%'
                      OR LOWER(CONCAT(COALESCE(category, ''), ' ', title, ' ', message)) LIKE '%inquiry%'
                      OR LOWER(CONCAT(COALESCE(category, ''), ' ', title, ' ', message)) LIKE '%support%'
                    )) AS open_inquiries,
                (SELECT COUNT(*)::int
                   FROM orders
                  WHERE status IN ('DISPUTED','CANCELLED','REFUNDED')) AS return_refund_cases,
                (SELECT COUNT(*)::int
                   FROM orders
                  WHERE status IN ('PAYMENT_HELD','CONFIRMED','PROCESSING','SHIPPED','OUT_FOR_DELIVERY','DISPUTED')) AS active_buyer_orders,
                ((SELECT COUNT(*)::int
                    FROM disputes
                   WHERE status IN ('OPEN','IN_REVIEW'))
                 +
                 (SELECT COUNT(*)::int
                    FROM feedback_entries
                   WHERE role = 'buyer'
                     AND status = 'open'
                     AND LOWER(COALESCE(category, title, '')) LIKE '%complaint%')) AS open_complaints,
                (SELECT COUNT(*)::int
                   FROM feedback_entries
                  WHERE role = 'buyer'
                    AND status = 'open') AS open_buyer_feedback,
                (SELECT COUNT(*)::int
                   FROM disputes
                  WHERE status = 'RESOLVED'
                    AND updated_at >= NOW() - INTERVAL '30 days') AS resolved_30_days,
                (SELECT COUNT(*)::int
                   FROM users
                  WHERE role = 'buyer'
                    AND deleted_at IS NULL) AS active_buyers`
        );
        return result.rows[0] ?? {};
    }

    async getOpenInquiries(limit = 25) {
        const result = await this.db.query(
            `SELECT
                d.id,
                d.order_id,
                d.status,
                d.description,
                d.created_at,
                d.updated_at,
                b.name AS buyer_name,
                b.email AS buyer_email,
                COALESCE(string_agg(DISTINCT s.name, ', '), '') AS seller_names
               FROM disputes d
               JOIN users b ON b.id = d.buyer_id
               LEFT JOIN order_items oi ON oi.order_id = d.order_id
               LEFT JOIN users s ON s.id = oi.seller_id
              WHERE d.status IN ('OPEN','IN_REVIEW')
              GROUP BY d.id, b.name, b.email
              ORDER BY d.created_at DESC
              LIMIT $1`,
            [limit]
        );
        return result.rows;
    }

    async getReturnRefundCases(limit = 25) {
        const result = await this.db.query(
            `SELECT
                o.id,
                o.status,
                o.total,
                o.created_at,
                o.updated_at,
                b.name AS buyer_name,
                b.email AS buyer_email,
                COUNT(oi.id)::int AS item_count,
                COALESCE(string_agg(DISTINCT s.name, ', '), '') AS seller_names
               FROM orders o
               JOIN users b ON b.id = o.buyer_id
               LEFT JOIN order_items oi ON oi.order_id = o.id
               LEFT JOIN users s ON s.id = oi.seller_id
              WHERE o.status IN ('DISPUTED','CANCELLED','REFUNDED','DELIVERED')
              GROUP BY o.id, b.name, b.email
              ORDER BY o.updated_at DESC, o.created_at DESC
              LIMIT $1`,
            [limit]
        );
        return result.rows;
    }

    async getBuyerFeedback(limit = 25) {
        const result = await this.db.query(
            `SELECT
                f.id,
                f.title,
                f.category,
                f.message,
                f.status,
                f.created_at,
                f.updated_at,
                u.name AS buyer_name,
                u.email AS buyer_email
               FROM feedback_entries f
               JOIN users u ON u.id = f.user_id
              WHERE f.role = 'buyer'
              ORDER BY f.created_at DESC
              LIMIT $1`,
            [limit]
        );
        return result.rows;
    }

    // ── Product Category ──────────────────────────────────────

    async getProductCategoryMetrics() {
        const result = await this.db.query(
            `SELECT
                (SELECT COUNT(*)::int
                   FROM products
                  WHERE is_active = TRUE
                    AND archived_at IS NULL
                    AND purged_at IS NULL) AS active_products,
                (SELECT COUNT(*)::int
                   FROM products
                  WHERE purged_at IS NULL
                    AND archived_at IS NULL
                    AND (
                      description IS NULL OR trim(description) = ''
                      OR category IS NULL OR trim(category) = ''
                      OR COALESCE(cardinality(images), 0) = 0
                    )) AS incomplete_products,
                (SELECT COUNT(*)::int
                   FROM products
                  WHERE is_active = TRUE
                    AND archived_at IS NULL
                    AND purged_at IS NULL
                    AND stock > 0
                    AND stock <= 5) AS low_stock_products,
                (SELECT COUNT(*)::int
                   FROM products
                  WHERE purged_at IS NULL
                    AND (
                      is_active = FALSE
                      OR archived_at IS NOT NULL
                    )) AS hidden_or_archived_products,
                (SELECT COUNT(*)::int
                   FROM products
                  WHERE created_at >= NOW() - INTERVAL '7 days'
                    AND purged_at IS NULL) AS recently_created_products,
                (SELECT COUNT(*)::int
                   FROM products
                  WHERE purged_at IS NULL) AS total_products`
        );
        return result.rows[0] ?? {};
    }

    async getCategoryBreakdown(limit = 12) {
        const result = await this.db.query(
            `SELECT
                COALESCE(NULLIF(trim(category), ''), 'Uncategorized') AS category,
                COUNT(*)::int AS count
               FROM products
              WHERE purged_at IS NULL
                AND archived_at IS NULL
              GROUP BY COALESCE(NULLIF(trim(category), ''), 'Uncategorized')
              ORDER BY count DESC, category ASC
              LIMIT $1`,
            [limit]
        );
        return result.rows;
    }

    async getRecentProducts(limit = 10) {
        const result = await this.db.query(
            `SELECT
                p.id,
                p.name,
                p.category,
                p.stock,
                p.is_active,
                p.created_at,
                CASE
                  WHEN u.seller_can_sell = TRUE
                   AND u.seller_type = 'business'
                   AND u.store_name IS NOT NULL
                   AND trim(u.store_name) != ''
                  THEN u.store_name
                  ELSE u.name
                END AS seller_name
               FROM products p
               JOIN users u ON u.id = p.seller_id
              WHERE p.purged_at IS NULL
              ORDER BY p.created_at DESC
              LIMIT $1`,
            [limit]
        );
        return result.rows;
    }

    async getFilteredProducts({ where, params, limit, includeModerationFlags = false }) {
        const result = await this.db.query(
            `SELECT
              p.id,
              p.name,
              p.description,
              p.category,
              p.condition,
              p.condition_note,
              p.price,
              p.seller_price,
              p.seller_currency,
              p.stock,
              p.images,
              p.is_active,
              p.archived_at,
              p.created_at,
              p.avg_rating,
              p.review_count,
              CASE
                WHEN u.seller_can_sell = TRUE
                 AND u.seller_type = 'business'
                 AND u.store_name IS NOT NULL
                 AND trim(u.store_name) != ''
                THEN u.store_name
                ELSE u.name
              END AS seller_name,
              u.email AS seller_email,
              COALESCE((SELECT json_agg(json_build_object(
                'id', recent.id, 'rating', recent.rating, 'body', recent.body,
                'createdAt', recent.created_at, 'buyerName', recent.buyer_name
              ) ORDER BY recent.created_at DESC) FROM (
                SELECT r.id, r.rating, r.body, r.created_at, buyer.name AS buyer_name
                  FROM reviews r JOIN users buyer ON buyer.id = r.buyer_id
                 WHERE r.product_id = p.id ORDER BY r.created_at DESC LIMIT 3
              ) recent), '[]'::json) AS customer_reviews,
              ${includeModerationFlags
                ? `(SELECT json_build_object('reason', pmf.reason, 'category', pmf.category, 'disputeId', pmf.dispute_id, 'createdAt', pmf.created_at, 'actorName', COALESCE(actor.name, 'Marketplace & Catalog'))
                     FROM product_moderation_flags pmf LEFT JOIN users actor ON actor.id = pmf.actor_id
                    WHERE pmf.product_id = p.id AND pmf.status = 'OPEN'
                    ORDER BY pmf.created_at DESC LIMIT 1)`
                : 'NULL::json'} AS moderation_flag
           FROM products p
           JOIN users u ON u.id = p.seller_id
          WHERE ${where.join(' AND ')}
          ORDER BY p.updated_at DESC, p.created_at DESC
          LIMIT $${params.length + 1}`,
            [...params, limit]
        );
        return result.rows;
    }

    async getProductCategoryProductDetail(productId, { includeModerationFlags = false } = {}) {
        const result = await this.db.query(
            `SELECT
              p.id,
              p.seller_id,
              p.product_origin,
              p.name,
              COALESCE(cp.description, p.description) AS description,
              COALESCE(cp.category, p.category) AS category,
              cp.sku,
              cp.barcode,
              cp.gtin,
              p.condition,
              p.condition_note,
              p.price,
              p.seller_price,
              p.seller_currency,
              p.stock,
              COALESCE(p.images, ARRAY[]::text[]) AS images,
              CASE WHEN p.product_origin = 'STORE_HUB_BUSINESS' AND cp.id IS NOT NULL
                   THEN COALESCE(cp.specifications, '[]'::jsonb)
                   ELSE COALESCE(p.specs, '[]'::jsonb)
              END AS specifications,
              CASE WHEN p.product_origin = 'STORE_HUB_BUSINESS' AND cp.id IS NOT NULL
                   THEN COALESCE(cp.variants, '[]'::jsonb)
                   ELSE COALESCE(p.variants, '[]'::jsonb)
              END AS variants,
              cp.status AS catalog_status,
              p.is_active,
              p.archived_at,
              p.created_at,
              p.updated_at,
              CASE
                WHEN u.seller_can_sell = TRUE
                 AND u.seller_type = 'business'
                 AND u.store_name IS NOT NULL
                 AND trim(u.store_name) != ''
                THEN u.store_name
                ELSE u.name
              END AS seller_name,
              COALESCE((SELECT AVG(r.rating)::numeric(3,2) FROM reviews r WHERE r.product_id=p.id), 0) AS avg_rating,
              (SELECT COUNT(*)::int FROM reviews r WHERE r.product_id=p.id) AS review_count,
              COALESCE((SELECT json_agg(recent.review ORDER BY recent.created_at DESC) FROM (
                SELECT json_build_object(
                  'id', r.id, 'rating', r.rating, 'body', r.body,
                  'createdAt', r.created_at, 'buyerName', buyer.name
                ) AS review, r.created_at
                  FROM reviews r
                  JOIN users buyer ON buyer.id=r.buyer_id
                 WHERE r.product_id=p.id
                 ORDER BY r.created_at DESC
                 LIMIT 100
              ) recent), '[]'::json) AS customer_reviews,
              ${includeModerationFlags
                ? `(SELECT json_build_object('reason', pmf.reason, 'category', pmf.category, 'disputeId', pmf.dispute_id, 'createdAt', pmf.created_at, 'actorName', COALESCE(actor.name, 'Marketplace & Catalog'))
                     FROM product_moderation_flags pmf LEFT JOIN users actor ON actor.id=pmf.actor_id
                    WHERE pmf.product_id=p.id AND pmf.status='OPEN'
                    ORDER BY pmf.created_at DESC LIMIT 1)`
                : 'NULL::json'} AS moderation_flag,
              (SELECT COUNT(*) > 100 FROM reviews r WHERE r.product_id=p.id) AS reviews_truncated
             FROM products p
             JOIN users u ON u.id=p.seller_id
             LEFT JOIN store_hub_product_catalog cp
               ON cp.id=p.catalog_product_id AND cp.business_id=p.business_id
            WHERE p.id=$1 AND p.purged_at IS NULL
            LIMIT 1`,
            [productId]
        );
        return result.rows[0] ?? null;
    }

    async productAppearsInDispute(productId, disputeId) {
        const result = await this.db.query(
            `SELECT EXISTS (
               SELECT 1
                 FROM disputes d
                 JOIN order_items oi ON oi.order_id = d.order_id
                WHERE d.id = $1 AND oi.product_id = $2
             ) AS valid`,
            [disputeId, productId]
        );
        return Boolean(result.rows[0]?.valid);
    }

    async createProductModerationFlag(productId, actorId, category, reason, disputeId = null) {
        const result = await this.db.query(
            `INSERT INTO product_moderation_flags (product_id, actor_id, category, reason, dispute_id)
             SELECT id, $2, $3, $4, $5 FROM products WHERE id = $1 AND purged_at IS NULL
             RETURNING id, product_id, category, reason, dispute_id, status, created_at`,
            [productId, actorId, category, reason, disputeId]
        );
        return result.rows[0] ?? null;
    }

    async hasProductModerationFlagsTable() {
        const result = await this.db.query("SELECT to_regclass('public.product_moderation_flags') IS NOT NULL AS available");
        return Boolean(result.rows[0]?.available);
    }

    // ── User Administration ───────────────────────────────────

    async getFilteredUsers({ where, params, limit }) {
        const idx = params.length + 1;
        const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';
        const result = await this.db.query(
            `SELECT
              u.id,
              u.name,
              u.email,
              u.role,
              COALESCE(NULLIF(to_jsonb(u)->>'account_status', ''), 'ACTIVE') AS account_status,
              to_jsonb(u)->>'account_status_changed_at' AS account_status_changed_at,
              u.store_hub_employee_id,
              u.admin_role,
              u.seller_type,
              u.is_verified,
              u.seller_can_sell,
              u.seller_onboarding_completed,
              u.business_type,
              u.store_name,
              u.business_city,
              u.business_country,
              (NULLIF(TRIM(u.government_id_number), '') IS NOT NULL) AS has_government_id,
              (NULLIF(TRIM(u.business_registration_number), '') IS NOT NULL) AS has_business_registration,
              (NULLIF(TRIM(u.payout_account), '') IS NOT NULL) AS has_payout_account,
              u.preferred_currency,
              u.total_orders,
              u.avg_rating,
              COALESCE((
                SELECT json_agg(json_build_object(
                  'businessId', membership.business_id,
                  'businessName', membership.business_name,
                  'role', membership.relationship_role,
                  'status', membership.relationship_status
                ) ORDER BY membership.business_name, membership.relationship_role, membership.business_id)
                FROM (
                  SELECT bm.business_id, b.display_name AS business_name,
                         bm.business_role AS relationship_role, bm.status AS relationship_status
                  FROM business_memberships bm
                  JOIN businesses b ON b.id=bm.business_id
                  WHERE bm.user_id=u.id AND bm.authority_model='STORE_HUB'
                  UNION ALL
                  SELECT dw.business_id, b.display_name AS business_name,
                         'DELIVERY_WORKER'::text AS relationship_role, dw.status AS relationship_status
                  FROM delivery_worker_memberships dw
                  JOIN businesses b ON b.id=dw.business_id
                  WHERE dw.user_id=u.id
                ) membership
              ), '[]'::json) AS store_hub_relationships,
              u.created_at,
              u.deletion_scheduled_for,
              u.deleted_at
           FROM users u
           ${whereClause}
           ORDER BY u.created_at DESC
           LIMIT $${idx}`,
            [...params, limit]
        );
        return result.rows;
    }

    async updateUserVerification(userId, isVerified) {
        const result = await this.db.query(
            `UPDATE users
         SET is_verified = $2,
             updated_at = NOW()
       WHERE id = $1
         AND (
           role = 'buyer'
           OR (
             role = 'store_hub'
             AND EXISTS (
               SELECT 1
                 FROM business_memberships bm
                WHERE bm.user_id = users.id
                  AND bm.authority_model = 'STORE_HUB'
                  AND bm.business_role = 'MANAGER'
             )
           )
         )
       RETURNING id, name, email, role, admin_role, seller_type, is_verified`,
            [userId, isVerified]
        );
        return result.rows[0] ?? null;
    }

    async updateAdminAccountStatus({ userId, actorId, status, reason, requestId }) {
        const client = await this.db.connect();
        try {
            await client.query('BEGIN');
            const targetResult = await client.query(
                `SELECT id, role, COALESCE(NULLIF(to_jsonb(users)->>'account_status',''),'ACTIVE') AS account_status,
                        deleted_at,
                        EXISTS (
                          SELECT 1 FROM business_memberships bm
                           WHERE bm.user_id=users.id AND bm.authority_model='STORE_HUB'
                             AND bm.business_role='MANAGER' AND bm.status IN ('INVITED','ACTIVE','SUSPENDED')
                        ) AS has_manager_relationship
                   FROM users WHERE id=$1 FOR UPDATE`,
                [userId]
            );
            const target = targetResult.rows[0];
            if (!target || target.deleted_at) {
                await client.query('ROLLBACK');
                return { error: 'Account not found or already deleted.', statusCode: 404 };
            }
            const eligible = target.role === 'buyer'
                || (target.role === 'store_hub' && target.has_manager_relationship);
            if (!eligible) {
                await client.query('ROLLBACK');
                return { error: 'Admin lifecycle controls apply only to Buyer accounts and Store Hub Manager accounts.', statusCode: 409 };
            }
            if (target.account_status === status) {
                await client.query('ROLLBACK');
                return { error: `Account is already ${status.toLowerCase()}.`, statusCode: 409 };
            }
            const updated = await client.query(
                `UPDATE users
                    SET account_status=$2,
                        account_status_reason=$3,
                        account_status_changed_at=NOW(),
                        account_status_changed_by=$4,
                        auth_token_version=COALESCE(auth_token_version,0)+1,
                        updated_at=NOW()
                  WHERE id=$1
                  RETURNING id, role, account_status, account_status_changed_at`,
                [userId, status, reason, actorId]
            );
            await client.query(
                `INSERT INTO admin_user_account_status_events
                    (target_user_id,actor_user_id,previous_status,new_status,reason,request_id)
                 VALUES ($1,$2,$3,$4,$5,$6)`,
                [userId, actorId, target.account_status, status, reason, requestId || null]
            );
            await client.query('COMMIT');
            return { user: updated.rows[0] };
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally {
            client.release();
        }
    }

    // ── Team Management ───────────────────────────────────────

    async checkAccessCodeExists(hash, client) {
        const result = await client.query(
            'SELECT 1 FROM admin_codes WHERE access_code_hash = $1 LIMIT 1',
            [hash]
        );
        return result.rows.length > 0;
    }

    async checkEmployeeIdInUsers(id, client) {
        const result = await client.query(
            'SELECT 1 FROM users WHERE admin_employee_id = $1 LIMIT 1',
            [id]
        );
        return result.rows.length > 0;
    }

    async checkEmployeeIdInCodes(id, client) {
        const result = await client.query(
            'SELECT 1 FROM admin_codes WHERE assigned_employee_id = $1 LIMIT 1',
            [id]
        );
        return result.rows.length > 0;
    }

    async insertAccessCode(codeData, client) {
        const {
            id,
            adminRole,
            department,
            accessCodeHash,
            assignedEmployeeId,
            createdBy,
            expiresHours,
            intendedEmail = null,
            targetTeam = null,
            targetFunctionalRole = null,
            targetModules = null,
            targetPermissions = null,
        } = codeData;

        const sql = `INSERT INTO admin_codes (
            id, admin_role, code_department, access_code_hash, assigned_employee_id, created_by, expires_at,
            intended_email, target_team, target_functional_role, target_modules, target_permissions
        ) VALUES (
            $1, $2, $3, $4, $5, $6, NOW() + (($7::text || ' hours')::interval),
            $8, $9, $10, $11, $12
        ) RETURNING id, admin_role, code_department, assigned_employee_id, created_at, expires_at,
                    intended_email, target_team, target_functional_role, target_modules, target_permissions`;

        const params = [
            id,
            adminRole,
            department,
            accessCodeHash,
            assignedEmployeeId,
            createdBy || null,
            expiresHours,
            intendedEmail,
            targetTeam,
            targetFunctionalRole,
            targetModules,
            targetPermissions ? JSON.stringify(targetPermissions) : null,
        ];

        const result = await client.query(sql, params);
        return result.rows[0] ?? null;
    }

    async getFilteredInvites({ where = [], params = [], limit = 100 }) {
        const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';
        const limitParamIndex = params.length + 1;
        const result = await this.db.query(
            `SELECT
              i.id,
              i.email,
              i.admin_role,
              i.invite_department,
              i.target_team,
              i.target_functional_role,
              i.target_modules,
              i.target_permissions,
              i.created_at,
              i.expires_at,
              i.used_at,
              i.revoked_at,
              creator.id AS created_by_id,
              creator.name AS created_by_name,
              used_user.id AS used_by_id,
              used_user.name AS used_by_name,
              revoked_user.id AS revoked_by_id,
              revoked_user.name AS revoked_by_name
           FROM admin_invites i
           JOIN users creator ON creator.id = i.created_by
           LEFT JOIN users used_user ON used_user.id = i.used_by
           LEFT JOIN users revoked_user ON revoked_user.id = i.revoked_by
           ${whereClause}
           ORDER BY i.created_at DESC
           LIMIT $${limitParamIndex}`,
            [...params, limit]
        );
        return result.rows;
    }

    async checkExistingAdmin(email, client) {
        const result = await client.query(
            `SELECT id
               FROM users
              WHERE email=$1
                AND role='admin'
                AND deleted_at IS NULL
              LIMIT 1`,
            [email]
        );
        return result.rows.length > 0;
    }

    async checkInviteCodeExists(hash, client) {
        const result = await client.query(
            'SELECT 1 FROM admin_invites WHERE invite_code_hash = $1 LIMIT 1',
            [hash]
        );
        return result.rows.length > 0;
    }

    async checkEmployeeIdInUsersOnly(id, client) {
        const result = await client.query(
            'SELECT 1 FROM users WHERE admin_employee_id = $1 LIMIT 1',
            [id]
        );
        return result.rows.length > 0;
    }

    async revokeActiveInvitesForEmail(email, adminId, client) {
        await client.query(
            `UPDATE admin_invites
                SET revoked_at = NOW(),
                    revoked_by = $2
              WHERE email = $1
                AND used_at IS NULL
                AND revoked_at IS NULL
                AND expires_at > NOW()`,
            [email, adminId]
        );
    }

    async insertInvite(inviteData, client) {
        const {
            id,
            email,
            adminRole,
            department,
            accessCodeHash,
            assignedEmployeeId,
            createdBy,
            expiresHours,
            targetTeam = null,
            targetFunctionalRole = null,
            targetModules = null,
            targetPermissions = null,
        } = inviteData;

        const result = await client.query(
            `INSERT INTO admin_invites (
              id, email, admin_role, invite_department, invite_code_hash, assigned_employee_id, created_by, expires_at,
              target_team, target_functional_role, target_modules, target_permissions
           )
           VALUES ($1,$2,$3,$4,$5,$6,$7, NOW() + (($8::text || ' hours')::interval), $9, $10, $11, $12)
           RETURNING id, email, admin_role, invite_department, assigned_employee_id, created_at, expires_at,
                     target_team, target_functional_role, target_modules, target_permissions`,
            [
                id,
                email,
                adminRole,
                department,
                accessCodeHash,
                assignedEmployeeId,
                createdBy,
                expiresHours,
                targetTeam,
                targetFunctionalRole,
                targetModules,
                targetPermissions ? JSON.stringify(targetPermissions) : null,
            ]
        );
        return result.rows[0] ?? null;
    }

    async findInviteById(inviteId) {
        const result = await this.db.query(
            `SELECT * FROM admin_invites WHERE id = $1`,
            [inviteId]
        );
        return result.rows[0] ?? null;
    }

    async revokeInvite(inviteId, adminId) {
        const result = await this.db.query(
            `UPDATE admin_invites
              SET revoked_at = NOW(),
                  revoked_by = $2
            WHERE id = $1
              AND used_at IS NULL
              AND revoked_at IS NULL
              AND expires_at > NOW()
          RETURNING id, email, admin_role, target_team, target_functional_role, created_at, expires_at, revoked_at`,
            [inviteId, adminId]
        );
        return result.rows[0] ?? null;
    }

    async getTeamMembers({ team = null } = {}) {
        let sql = `
            SELECT
              u.id,
              u.name,
              u.email,
              u.admin_role,
              u.admin_employee_id,
              u.admin_department,
              u.created_at,
              a.id AS assignment_id,
              a.team,
              a.functional_role,
              a.modules,
              a.permissions,
              a.status AS assignment_status,
              a.assigned_at
           FROM users u
           LEFT JOIN LATERAL (
             SELECT a0.id, a0.team, a0.functional_role, a0.modules,
                    a0.permissions, a0.status, a0.assigned_at
               FROM admin_assignments a0
              WHERE a0.user_id = u.id
              ORDER BY a0.assigned_at DESC,
                       CASE WHEN a0.status = 'ACTIVE' THEN 1
                            WHEN a0.status = 'SUSPENDED' THEN 2
                            ELSE 3 END
              LIMIT 1
           ) a ON TRUE
           WHERE u.role = 'admin'
             AND u.deleted_at IS NULL
        `;
        const params = [];
        if (team) {
            params.push(team);
            sql += ` AND a.team = $1`;
        }
        sql += ` ORDER BY u.created_at DESC`;
        const result = await this.db.query(sql, params);
        return result.rows;
    }

    // ── Risk & Trust ──────────────────────────────────────────

    async getRiskDashboardOverview() {
        const result = await this.db.query(`
            SELECT
                (SELECT COUNT(*)::int FROM seller_risk_flags WHERE status = 'OPEN') as open_flags,
                (SELECT COUNT(*)::int FROM seller_risk_flags WHERE status = 'INVESTIGATING') as investigating_flags,
                (SELECT COUNT(DISTINCT seller_id)::int FROM seller_risk_flags WHERE status IN ('OPEN', 'INVESTIGATING')) as flagged_sellers,
                (SELECT COUNT(*)::int FROM users WHERE role = 'seller' AND trust_category IN ('RISKY', 'HIGH_RISK') AND deleted_at IS NULL) as high_risk_sellers
        `);
        return result.rows[0] ?? {};
    }

    async getRiskFlags(status) {
        let query = `
            SELECT rf.*, u.name as seller_name, u.email as seller_email, u.trust_score
            FROM seller_risk_flags rf
            JOIN users u ON rf.seller_id = u.id
        `;
        const params = [];
        if (status) {
            query += ` WHERE rf.status = $1`;
            params.push(status);
        }
        query += ` ORDER BY rf.created_at DESC`;
        const result = await this.db.query(query, params);
        return result.rows;
    }

    async updateRiskFlagStatus(flagId, status, resolutionNote, resolvedBy) {
        await this.db.query(
            `UPDATE seller_risk_flags
             SET status = $1, resolution_note = $2, resolved_by = $3, resolved_at = NOW(), updated_at = NOW()
             WHERE id = $4`,
            [status, resolutionNote || null, resolvedBy, flagId]
        );
    }

    async getTrustAnalyticsStats() {
        const result = await this.db.query(`
            SELECT
                AVG(trust_score)::numeric(5,2) as avg_trust_score,
                (SELECT COUNT(*)::int FROM users WHERE role='seller' AND verification_status='VERIFIED' AND deleted_at IS NULL) as verified_sellers,
                (SELECT COUNT(*)::int FROM users WHERE role='seller' AND verification_status='PENDING' AND deleted_at IS NULL) as pending_verifications,
                (SELECT COUNT(*)::int FROM seller_badges WHERE is_active=TRUE) as active_badges_awarded
            FROM users
            WHERE role = 'seller' AND deleted_at IS NULL
        `);
        return result.rows[0] ?? {};
    }
}

module.exports = { AnalyticsRepository };
