'use strict';

class SellerRepository {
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
        } catch (err) {
            await client.query('ROLLBACK');
            throw err;
        } finally {
            client.release();
        }
    }


    async getUserById(userId, userPublicSelect) {
        const result = await this.db.query(
            `SELECT ${userPublicSelect}
               FROM users
              WHERE id = $1`,
            [userId]
        );
        return result.rows[0] ?? null;
    }

    async activateBusinessSeller({ userId, onboarding, userPublicSelect }) {
        const result = await this.db.query(
            `UPDATE users
                SET role='seller',
                    seller_type=$2,
                    seller_onboarding_step=$3,
                    seller_onboarding_completed=$4,
                    seller_can_sell=$5
              WHERE id=$1
              RETURNING ${userPublicSelect}`,
            [userId, 'business', onboarding.step, onboarding.completed, onboarding.canSell]
        );
        return result.rows[0] ?? null;
    }

    async loadDashboard(sellerId, { rangeDays, monthsBack }) {
        const [
            metricsRes,
            ordersRes,
            productCategoryRes,
            orderTrendRes,
            orderStatusRes,
            lowStockRes,
            revenueTrendRes,
            completedMonthlyRes,
        ] = await Promise.all([
            this.db.query(
                `SELECT
          (SELECT COUNT(*)::int FROM products WHERE seller_id=$1 AND purged_at IS NULL AND archived_at IS NULL) AS total_products,
          (SELECT COUNT(*)::int FROM products WHERE seller_id=$1 AND is_active=true AND purged_at IS NULL AND archived_at IS NULL) AS active_products,
          (SELECT COUNT(*)::int FROM products WHERE seller_id=$1 AND is_active=true AND stock <= 5 AND purged_at IS NULL AND archived_at IS NULL) AS low_stock_products,
          (SELECT COUNT(DISTINCT o.id)::int
             FROM orders o
             JOIN order_items oi ON oi.order_id = o.id
            WHERE oi.seller_id=$1
              AND o.status IN ('PAYMENT_HELD','CONFIRMED','PROCESSING','SHIPPED','OUT_FOR_DELIVERY')) AS active_orders,
          (SELECT COUNT(DISTINCT o.id)::int
             FROM orders o
             JOIN order_items oi ON oi.order_id = o.id
            WHERE oi.seller_id=$1
              AND o.status='COMPLETED') AS completed_orders,
          (SELECT COALESCE(SUM(oi.quantity * oi.price), 0)::numeric(14,2)
             FROM orders o
             JOIN order_items oi ON oi.order_id = o.id
            WHERE oi.seller_id=$1
              AND o.status='COMPLETED') AS gross_revenue`,
                [sellerId]
            ),
            this.db.query(
                `SELECT o.id, o.status, o.total, o.created_at,
                b.name AS buyer_name,
                SUM(oi.quantity)::int AS item_count,
                COALESCE(SUM(oi.quantity * oi.price), 0)::numeric(14,2) AS seller_subtotal
           FROM orders o
           JOIN order_items oi ON oi.order_id = o.id
           JOIN users b ON b.id = o.buyer_id
          WHERE oi.seller_id = $1
          GROUP BY o.id, b.name
          ORDER BY o.created_at DESC
          LIMIT 8`,
                [sellerId]
            ),
            this.db.query(
                `SELECT
                  COALESCE(NULLIF(TRIM(category), ''), 'Uncategorized') AS label,
                  COUNT(*)::int AS value
             FROM products
            WHERE seller_id = $1
              AND purged_at IS NULL
              AND archived_at IS NULL
            GROUP BY COALESCE(NULLIF(TRIM(category), ''), 'Uncategorized')
            ORDER BY value DESC, label ASC
            LIMIT 8`,
                [sellerId]
            ),
            this.db.query(
                `SELECT
                  TO_CHAR(day::date, 'Mon DD') AS label,
                  COUNT(DISTINCT CASE WHEN oi.id IS NOT NULL THEN o.id END)::int AS value
             FROM generate_series(CURRENT_DATE - ($2::int - 1) * INTERVAL '1 day', CURRENT_DATE, INTERVAL '1 day') AS day
             LEFT JOIN orders o ON o.created_at >= day AND o.created_at < day + INTERVAL '1 day'
             LEFT JOIN order_items oi ON oi.order_id = o.id AND oi.seller_id = $1
            GROUP BY day
            ORDER BY day`,
                [sellerId, rangeDays]
            ),
            this.db.query(
                `SELECT
                  o.status AS label,
                  COUNT(DISTINCT o.id)::int AS value
             FROM orders o
             JOIN order_items oi ON oi.order_id = o.id
            WHERE oi.seller_id = $1
            GROUP BY o.status
            ORDER BY value DESC, label ASC`,
                [sellerId]
            ),
            this.db.query(
                `SELECT
                  name AS label,
                  category,
                  stock::int AS value
             FROM products
            WHERE seller_id = $1
              AND is_active = true
              AND stock <= 5
              AND purged_at IS NULL
              AND archived_at IS NULL
            ORDER BY stock ASC, name ASC
            LIMIT 8`,
                [sellerId]
            ),
            this.db.query(
                `SELECT
                  TO_CHAR(day::date, 'Mon DD') AS label,
                  COALESCE(SUM(CASE WHEN oi.id IS NOT NULL AND o.status = 'COMPLETED' THEN oi.quantity * oi.price ELSE 0 END), 0)::numeric(14,2) AS value
             FROM generate_series(CURRENT_DATE - ($2::int - 1) * INTERVAL '1 day', CURRENT_DATE, INTERVAL '1 day') AS day
             LEFT JOIN orders o ON o.created_at >= day AND o.created_at < day + INTERVAL '1 day'
             LEFT JOIN order_items oi ON oi.order_id = o.id AND oi.seller_id = $1
            GROUP BY day
            ORDER BY day`,
                [sellerId, rangeDays]
            ),
            this.db.query(
                `SELECT
                  TO_CHAR(month::date, 'Mon') AS label,
                  COUNT(DISTINCT CASE WHEN oi.id IS NOT NULL THEN o.id END)::int AS value
             FROM generate_series(DATE_TRUNC('month', CURRENT_DATE) - ($2::int) * INTERVAL '1 month', DATE_TRUNC('month', CURRENT_DATE), INTERVAL '1 month') AS month
             LEFT JOIN orders o
               ON o.created_at >= month
              AND o.created_at < month + INTERVAL '1 month'
              AND o.status = 'COMPLETED'
             LEFT JOIN order_items oi ON oi.order_id = o.id AND oi.seller_id = $1
            GROUP BY month
            ORDER BY month`,
                [sellerId, monthsBack]
            ),
        ]);

        return {
            metrics: metricsRes.rows[0] ?? {},
            orders: ordersRes.rows,
            productCategories: productCategoryRes.rows,
            orderTrend: orderTrendRes.rows,
            orderStatuses: orderStatusRes.rows,
            lowStock: lowStockRes.rows,
            revenueTrend: revenueTrendRes.rows,
            completedMonthly: completedMonthlyRes.rows,
        };
    }

    async listProducts(sellerId) {
        const result = await this.db.query(
            `SELECT *
               FROM products
              WHERE seller_id = $1
                AND purged_at IS NULL
              ORDER BY
                CASE WHEN archived_at IS NULL THEN 0 ELSE 1 END,
                updated_at DESC,
                created_at DESC`,
            [sellerId]
        );
        return result.rows;
    }

    async findEditableProduct(productId, sellerId) {
        const result = await this.db.query(
            'SELECT * FROM products WHERE id=$1 AND seller_id=$2 AND archived_at IS NULL AND purged_at IS NULL',
            [productId, sellerId]
        );
        return result.rows[0] ?? null;
    }

    async createProduct(product) {
        const result = await this.db.query(
            `INSERT INTO products (
          id, seller_id, name, description, category, condition, condition_note,
          price, original_price, seller_currency, seller_price, seller_original_price, discount,
          stock, images, specs, variants, escrow_fee, is_active
       ) VALUES ($1,$2,$3,$4,$5,'NEW',$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb,$16::jsonb,$17,$18)
       RETURNING *`,
            [
                product.id,
                product.sellerId,
                product.name,
                product.description,
                product.category,
                product.conditionNote,
                product.price,
                product.originalPrice,
                product.sellerCurrency,
                product.sellerPrice,
                product.sellerOriginalPrice,
                product.discount,
                product.stock,
                product.images,
                JSON.stringify(product.specs),
                JSON.stringify(product.variants),
                product.escrowFee,
                product.isActive,
            ]
        );
        return result.rows[0];
    }

    async updateProduct(product) {
        const result = await this.db.query(
            `UPDATE products
                SET name=$1,
                    description=$2,
                    category=$3,
                    condition='NEW',
                    condition_note=$4,
                    price=$5,
                    original_price=$6,
                    seller_currency=$7,
                    seller_price=$8,
                    seller_original_price=$9,
                    discount=$10,
                    stock=$11,
                    images=$12,
                    specs=$13::jsonb,
                    variants=$14::jsonb,
                    escrow_fee=$15,
                    is_active=$16
              WHERE id=$17
                AND seller_id=$18
                AND archived_at IS NULL
                AND purged_at IS NULL
              RETURNING *`,
            [
                product.name,
                product.description,
                product.category,
                product.conditionNote,
                product.price,
                product.originalPrice,
                product.sellerCurrency,
                product.sellerPrice,
                product.sellerOriginalPrice,
                product.discount,
                product.stock,
                product.images,
                JSON.stringify(product.specs),
                JSON.stringify(product.variants),
                product.escrowFee,
                product.isActive,
                product.productId,
                product.sellerId,
            ]
        );
        return result.rows[0] ?? null;
    }

    async updateProductActive(productId, sellerId, isActive) {
        const result = await this.db.query(
            'UPDATE products SET is_active=$1 WHERE id=$2 AND seller_id=$3 AND archived_at IS NULL AND purged_at IS NULL RETURNING *',
            [isActive, productId, sellerId]
        );
        return result.rows[0] ?? null;
    }

    async archiveProduct(productId, sellerId, archiveExpiresAt) {
        const result = await this.db.query(
            `UPDATE products
                SET archived_at = NOW(),
                    archive_expires_at = $1,
                    is_active = FALSE
              WHERE id = $2
                AND seller_id = $3
                AND archived_at IS NULL
                AND purged_at IS NULL
              RETURNING *`,
            [archiveExpiresAt, productId, sellerId]
        );
        return result.rows[0] ?? null;
    }

    async restoreProduct(productId, sellerId) {
        const result = await this.db.query(
            `UPDATE products
                SET archived_at = NULL,
                    archive_expires_at = NULL,
                    is_active = TRUE
              WHERE id = $1
                AND seller_id = $2
                AND archived_at IS NOT NULL
                AND purged_at IS NULL
                AND archive_expires_at > NOW()
              RETURNING *`,
            [productId, sellerId]
        );
        return result.rows[0] ?? null;
    }

    async listCustomers(sellerId) {
        const result = await this.db.query(
            `SELECT 
                u.id, 
                u.name, 
                u.email, 
                u.phone, 
                u.avatar_url, 
                COUNT(o.id)::int AS orders_count, 
                SUM(oi.price * oi.quantity)::numeric(12,2) AS total_spent, 
                MAX(o.created_at) AS last_order_date
            FROM orders o
            JOIN order_items oi ON oi.order_id = o.id
            JOIN users u ON u.id = o.buyer_id
            WHERE oi.seller_id = $1
            GROUP BY u.id, u.name, u.email, u.phone, u.avatar_url
            ORDER BY last_order_date DESC`,
            [sellerId]
        );
        return result.rows;
    }

    async listReviews(sellerId) {
        const result = await this.db.query(
            `SELECT 
                r.id, 
                r.rating, 
                r.body, 
                r.created_at, 
                p.name AS product_name, 
                p.id AS product_id, 
                u.name AS buyer_name, 
                u.avatar_url AS buyer_avatar
            FROM reviews r
            JOIN products p ON p.id = r.product_id
            JOIN users u ON u.id = r.buyer_id
            WHERE p.seller_id = $1
            ORDER BY r.created_at DESC`,
            [sellerId]
        );
        return result.rows;
    }

    async listMessageConversations(sellerId) {
        const result = await this.db.query(
            `SELECT
          c.id,
          c.product_id,
          c.updated_at,
          u.name AS buyer_name,
          u.email AS buyer_email,
          u.avatar_url AS buyer_avatar_url,
          p.name AS product_name,
          p.images AS product_images,
          (SELECT content FROM messages WHERE conversation_id=c.id ORDER BY created_at DESC LIMIT 1) AS last_message,
          (SELECT created_at FROM messages WHERE conversation_id=c.id ORDER BY created_at DESC LIMIT 1) AS last_at,
          (SELECT COUNT(*) FROM messages WHERE conversation_id=c.id AND sender_id != $1 AND is_read=false)::int AS unread
       FROM conversations c
       JOIN users u ON u.id = c.buyer_id
       JOIN products p ON p.id = c.product_id
       WHERE c.seller_id = $1
       ORDER BY c.updated_at DESC`,
            [sellerId]
        );
        return result.rows;
    }

    async findSellerConversation(conversationId, sellerId) {
        const result = await this.db.query(
            'SELECT id FROM conversations WHERE id=$1 AND seller_id=$2',
            [conversationId, sellerId]
        );
        return result.rows[0] ?? null;
    }

    async listConversationMessages(conversationId, sellerId) {
        const result = await this.db.query(
            `SELECT
          m.id,
          m.sender_id,
          m.content,
          m.edited_at,
          m.deleted_at,
          m.created_at,
          CASE WHEN m.sender_id = $2 THEN 'seller' ELSE 'buyer' END AS sender_role,
          u.avatar_url AS sender_avatar_url,
          u.name AS sender_name
       FROM messages m
       JOIN users u ON u.id = m.sender_id
       WHERE m.conversation_id = $1
       ORDER BY m.created_at ASC
       LIMIT 200`,
            [conversationId, sellerId]
        );
        return result.rows;
    }

    async markConversationRead(conversationId, sellerId) {
        await this.db.query(
            'UPDATE messages SET is_read=true WHERE conversation_id=$1 AND sender_id!=$2',
            [conversationId, sellerId]
        );
    }

    async createMessage({ id, conversationId, senderId, content }) {
        const result = await this.db.query(
            `INSERT INTO messages (id, conversation_id, sender_id, content)
         VALUES ($1, $2, $3, $4)
         RETURNING id, conversation_id, sender_id, content, created_at`,
            [id, conversationId, senderId, content]
        );
        return result.rows[0];
    }

    async touchConversation(conversationId) {
        await this.db.query('UPDATE conversations SET updated_at=NOW() WHERE id=$1', [conversationId]);
    }

    async updateSellerOnboarding(client, {
        userId,
        role,
        sellerType,
        onboardingStep,
        onboardingCompleted,
        canSell,
        businessType,
        storeName,
        businessAddress,
        businessCity,
        businessCountry,
        governmentIdNumber,
        businessRegistrationNumber,
        taxIdentificationNumber,
        payoutMethod,
        payoutAccount,
        preferredCurrency,
        userPublicSelect,
    }) {
        const result = await client.query(
            `UPDATE users
                SET role=$1,
                    seller_type=$2,
                    seller_onboarding_step=$3,
                    seller_onboarding_completed=$4,
                    seller_can_sell=$5,
                    business_type=$6,
                    store_name=$7,
                    business_address=$8,
                    business_city=$9,
                    business_country=$10,
                    government_id_number=$11,
                    business_registration_number=$12,
                    tax_identification_number=$13,
                    payout_method=$14,
                    payout_account=$15,
                    preferred_currency=$16,
                    verification_status = CASE
                      WHEN verification_status IN ('VERIFIED','SUSPENDED') THEN verification_status
                      ELSE 'PENDING'
                    END
              WHERE id=$17
              RETURNING ${userPublicSelect}`,
            [
                role,
                sellerType,
                onboardingStep,
                onboardingCompleted,
                canSell,
                businessType,
                storeName,
                businessAddress,
                businessCity,
                businessCountry,
                governmentIdNumber,
                businessRegistrationNumber,
                taxIdentificationNumber,
                payoutMethod,
                payoutAccount,
                preferredCurrency,
                userId,
            ]
        );
        return result.rows[0] ?? null;
    }

    async findExistingVerification(client, sellerId) {
        const result = await client.query(
            `SELECT id FROM seller_verifications
              WHERE seller_id = $1 AND status IN ('PENDING','VERIFIED','SUSPENDED')
              ORDER BY submission_date DESC
              LIMIT 1`,
            [sellerId]
        );
        return result.rows[0] ?? null;
    }

    async createSellerVerification(client, {
        id,
        sellerId,
        governmentIdType,
        storeName,
        contactPhone,
        contactEmail,
        bankName,
        bankAccountNumber,
        gcashNumber,
    }) {
        await client.query(
            `INSERT INTO seller_verifications (
                id, seller_id, status, government_id_type, store_name, contact_phone,
                contact_email, bank_name, bank_account_number, gcash_number
             ) VALUES ($1, $2, 'PENDING', $3, $4, $5, $6, $7, $8, $9)`,
            [
                id,
                sellerId,
                governmentIdType,
                storeName,
                contactPhone,
                contactEmail,
                bankName,
                bankAccountNumber,
                gcashNumber,
            ]
        );
    }

    async createVerificationLog(client, { id, verificationId, action, note, newStatus }) {
        await client.query(
            `INSERT INTO verification_logs (id, verification_id, action, note, new_status)
             VALUES ($1, $2, $3, $4, $5)`,
            [id, verificationId, action, note, newStatus]
        );
    }

    async getPublicSellerProfile(sellerId) {
        const result = await this.db.query(
            `SELECT id, name, avatar_url, created_at, is_verified, verification_status, trust_score, trust_category, response_time_avg, avg_rating, total_orders
               FROM users WHERE id = $1 AND role = 'seller' AND deleted_at IS NULL`,
            [sellerId]
        );
        return result.rows[0] ?? null;
    }

    async getSellerActiveBadges(sellerId) {
        const result = await this.db.query(
            `SELECT badge_type FROM seller_badges WHERE seller_id = $1 AND is_active = TRUE`,
            [sellerId]
        );
        return result.rows;
    }

    async getSellerRecentProducts(sellerId, limit) {
        const result = await this.db.query(
            `SELECT id, name, price, original_price, images, category, avg_rating FROM products 
              WHERE seller_id = $1 AND is_active = TRUE AND archived_at IS NULL LIMIT $2`,
            [sellerId, limit]
        );
        return result.rows;
    }
}


module.exports = { SellerRepository };
