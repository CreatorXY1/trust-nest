'use strict';

const { normalizeImageUrls } = require('../utils/sellerHelpers.cjs');
const { mapProductMediaUrls } = require('../utils/productMediaUrls.cjs');

class BuyerRepository {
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

    async listOrders(buyerId) {
        const result = await this.db.query(
            `SELECT o.id, o.status, o.total, o.created_at,
              json_agg(json_build_object('name', p.name)) AS items
       FROM orders o
       JOIN order_items oi ON oi.order_id = o.id
       JOIN products p ON p.id = oi.product_id
       WHERE o.buyer_id = $1
       GROUP BY o.id ORDER BY o.created_at DESC`,
            [buyerId]
        );
        return result.rows;
    }

    async getOrderDetail(orderId, buyerId) {
        const [orderRes, itemsRes, trackingRes] = await Promise.all([
            this.db.query('SELECT * FROM orders WHERE id=$1 AND buyer_id=$2', [orderId, buyerId]),
            this.db.query(
                `SELECT oi.*, p.name, p.images, 
                 CASE 
                   WHEN u.seller_can_sell = TRUE 
                    AND u.seller_type = 'business' 
                    AND TRIM(u.store_name) != '' 
                    AND u.store_name IS NOT NULL
                   THEN u.store_name
                   ELSE u.name
                 END AS seller_name
         FROM order_items oi JOIN products p ON p.id=oi.product_id JOIN users u ON u.id=p.seller_id
         WHERE oi.order_id=$1`, [orderId]
            ),
            this.db.query('SELECT * FROM order_tracking WHERE order_id=$1 ORDER BY created_at ASC', [orderId]),
        ]);

        return {
            order: orderRes.rows[0] ?? null,
            items: itemsRes.rows.map((item) => ({
                ...item,
                images: mapProductMediaUrls(normalizeImageUrls(item.images)),
            })),
            tracking: trackingRes.rows,
        };
    }

    async findBuyerOrder(orderId, buyerId) {
        const result = await this.db.query('SELECT * FROM orders WHERE id=$1 AND buyer_id=$2', [orderId, buyerId]);
        return result.rows[0] ?? null;
    }

    async findBuyerOrderOnClient(client, orderId, buyerId) {
        const result = await client.query('SELECT * FROM orders WHERE id=$1 AND buyer_id=$2 FOR UPDATE', [orderId, buyerId]);
        return result.rows[0] ?? null;
    }

    async findOrderByCheckoutKey(client, buyerId, checkoutKey) {
        const result = await client.query(
            'SELECT * FROM orders WHERE buyer_id=$1 AND checkout_key=$2 FOR UPDATE',
            [buyerId, checkoutKey]
        );
        return result.rows[0] ?? null;
    }

    async findOrderForUpdate(client, orderId) {
        const result = await client.query('SELECT * FROM orders WHERE id=$1 FOR UPDATE', [orderId]);
        return result.rows[0] ?? null;
    }

    async issueHandoverToken(client, { id, orderId, buyerId, tokenHash, expiresAt }) {
        await client.query(
            `DELETE FROM order_handover_tokens
              WHERE order_id = $1
                AND buyer_id = $2
                AND consumed_at IS NULL`,
            [orderId, buyerId]
        );
        await client.query(
            `INSERT INTO order_handover_tokens
                (id, order_id, buyer_id, token_hash, expires_at)
             VALUES ($1, $2, $3, $4, $5)`,
            [id, orderId, buyerId, tokenHash, expiresAt]
        );
    }

    async findHandoverTokenForUpdate(client, { orderId, buyerId, tokenHash }) {
        const result = await client.query(
            `SELECT *
               FROM order_handover_tokens
              WHERE order_id = $1
                AND buyer_id = $2
                AND token_hash = $3
                AND consumed_at IS NULL
              FOR UPDATE`,
            [orderId, buyerId, tokenHash]
        );
        return result.rows[0] ?? null;
    }

    async consumeHandoverToken(client, tokenId) {
        const result = await client.query(
            `UPDATE order_handover_tokens
                SET consumed_at = NOW()
              WHERE id = $1
                AND consumed_at IS NULL
            RETURNING *`,
            [tokenId]
        );
        return result.rows[0] ?? null;
    }

    async listEscrowPayments(orderId) {
        const result = await this.db.query(
            `SELECT ep.*,
                    sw.available_balance,
                    sw.held_balance,
                    sw.released_balance,
                    sw.refunded_balance
               FROM escrow_payments ep
               LEFT JOIN seller_wallets sw ON sw.seller_id = ep.seller_id
              WHERE ep.order_id = $1
              ORDER BY ep.created_at ASC`,
            [orderId]
        );
        return result.rows;
    }

    async listSettlementReleases(orderId) {
        const result = await this.db.query(
            `SELECT *
               FROM settlement_releases
              WHERE order_id = $1
              ORDER BY created_at DESC`,
            [orderId]
        );
        return result.rows;
    }

    async getOrderForTrackingMap(orderId, buyerId) {
        const result = await this.db.query(
            'SELECT id, status, shipping_address FROM orders WHERE id = $1 AND buyer_id = $2',
            [orderId, buyerId]
        );
        return result.rows[0] ?? null;
    }

    async listTrackingLocations(orderId) {
        const result = await this.db.query(
            `SELECT id, status, label, latitude, longitude, created_at
               FROM order_tracking_locations
              WHERE order_id = $1
              ORDER BY created_at ASC`,
            [orderId]
        );
        return result.rows;
    }

    async listTrackingEvents(orderId) {
        const result = await this.db.query(
            `SELECT id, status, note, created_at
               FROM order_tracking
              WHERE order_id = $1
              ORDER BY created_at ASC`,
            [orderId]
        );
        return result.rows;
    }

    async findActiveProductsForOrder(client, productIds) {
        const result = await client.query(
            `SELECT p.*,
                    CASE WHEN p.product_origin='STORE_HUB_BUSINESS' AND cp.original_price IS NOT NULL
                         THEN ROUND(cp.original_price * (100 - cp.discount_percent)::numeric / 100, 2)
                         ELSE p.seller_price END AS effective_seller_price
               FROM products p
              LEFT JOIN store_hub_product_catalog cp ON cp.id=p.catalog_product_id AND cp.business_id=p.business_id
              LEFT JOIN businesses b ON b.id=p.business_id
              WHERE p.id = ANY($1) AND p.is_active = true AND p.archived_at IS NULL AND p.purged_at IS NULL
                AND (p.product_origin <> 'STORE_HUB_BUSINESS' OR (
                    p.catalog_product_id IS NOT NULL
                    AND b.status='ACTIVE'
                    AND EXISTS (SELECT 1 FROM store_hub_product_catalog cp WHERE cp.id=p.catalog_product_id
                        AND cp.business_id=p.business_id AND cp.status='ACTIVE')
                    AND EXISTS (SELECT 1 FROM business_memberships bm WHERE bm.business_id=p.business_id
                        AND bm.user_id=p.seller_id AND bm.authority_model='STORE_HUB'
                        AND bm.business_role='SELLER' AND bm.status='ACTIVE')
                ))
              ORDER BY p.id FOR UPDATE OF p`,
            [productIds]
        );
        return result.rows;
    }

    async lockSellerAccountsForBusinessIdentity(client, sellerIds) {
        const result = await client.query(
            `SELECT id, role, seller_can_sell, verification_status, deleted_at
               FROM users
              WHERE id = ANY($1::uuid[])
              ORDER BY id
              FOR UPDATE`,
            [sellerIds]
        );
        return result.rows;
    }

    async findBusinessCandidatesForSeller(client, sellerId) {
        const result = await client.query(
            `SELECT id, seller_account_id, status, verification_status, migration_status
               FROM businesses
              WHERE seller_account_id = $1
              ORDER BY id
              FOR UPDATE`,
            [sellerId]
        );
        return result.rows;
    }

    async lockBusinessesForOrderIdentity(client, { sellerIds = [], businessIds = [] }) {
        const result = await client.query(
            `SELECT id, seller_account_id, status, verification_status, migration_status
               FROM businesses
              WHERE (cardinality($1::uuid[]) > 0 AND seller_account_id = ANY($1::uuid[]))
                 OR (cardinality($2::uuid[]) > 0 AND id = ANY($2::uuid[]))
              ORDER BY id
              FOR UPDATE`,
            [sellerIds, businessIds]
        );
        return result.rows;
    }

    async lockStoreHubOrderAuthorities(client, identities) {
        const businessIds=[...new Set(identities.map((row)=>row.businessId))].sort();
        const catalogIds=[...new Set(identities.map((row)=>row.catalogProductId).filter(Boolean))].sort();
        const memberships=await client.query(
            `SELECT business_id,user_id,business_role
               FROM business_memberships
              WHERE authority_model='STORE_HUB' AND business_role IN ('SELLER', 'MANAGER') AND status='ACTIVE'
                AND business_id=ANY($1::uuid[])
              ORDER BY business_id,user_id
              FOR SHARE`,[businessIds]);
        const catalog=await client.query(
            `SELECT id,business_id,status FROM store_hub_product_catalog
              WHERE id=ANY($1::uuid[]) AND business_id=ANY($2::uuid[])
              ORDER BY id FOR SHARE`,[catalogIds,businessIds]);
        return {memberships:memberships.rows,catalog:catalog.rows};
    }

    async createOrder(client, { orderId, buyerId, checkoutKey, subtotal, shipping, escrowFee, total, shippingAddress, paymentMethod, status = 'PENDING' }) {
        await client.query(
            `INSERT INTO orders (id, buyer_id, status, subtotal, shipping, escrow_fee, total, shipping_address, payment_method, checkout_key)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
            [orderId, buyerId, status, subtotal, shipping, escrowFee, total, JSON.stringify(shippingAddress), paymentMethod, checkoutKey]
        );
    }

    async createOrderItem(client, { id, orderId, productId, sellerId, businessId, quantity, price }) {
        await client.query(
            'INSERT INTO order_items (id,order_id,product_id,seller_id,business_id,quantity,price) VALUES ($1,$2,$3,$4,$5,$6,$7)',
            [id, orderId, productId, sellerId, businessId, quantity, price]
        );
    }

    async decrementProductStock(client, productId, quantity) {
        const result = await client.query('UPDATE products SET stock = stock - $1 WHERE id = $2 RETURNING stock, name', [quantity, productId]);
        return result.rows[0] ?? null;
    }

    async incrementProductStock(client, productId, quantity) {
        await client.query('UPDATE products SET stock = stock + $1 WHERE id = $2', [quantity, productId]);
    }

    async updateOrderStatus(client, orderId, status) {
        await client.query('UPDATE orders SET status=$1, version=version+1, updated_at=NOW() WHERE id=$2', [status, orderId]);
    }

    async updateOrderPaymentIntent(orderId, paymentIntentId) {
        await this.db.query('UPDATE orders SET payment_intent_id=$1, version=version+1, updated_at=NOW() WHERE id=$2', [paymentIntentId, orderId]);
    }

    async findOrderByPaymentIntentOnClient(client, paymentIntentId) {
        const result = await client.query('SELECT * FROM orders WHERE payment_intent_id=$1 FOR UPDATE', [paymentIntentId]);
        return result.rows[0] ?? null;
    }

    async markPaymentHeld(client, { orderId, buyerId, paymentIntentId }) {
        const result = await client.query(
            "UPDATE orders SET status='PAYMENT_HELD', payment_intent_id=$1, version=version+1, updated_at=NOW() WHERE id=$2 AND buyer_id=$3 AND status='PENDING' RETURNING *",
            [paymentIntentId, orderId, buyerId]
        );
        return result.rows[0] ?? null;
    }

    async findOrderByIdOnClient(client, orderId) {
        const result = await client.query('SELECT * FROM orders WHERE id=$1', [orderId]);
        return result.rows[0] ?? null;
    }

    async markPendingOrderPaymentHeld(client, { orderId, paymentIntentId }) {
        const result = await client.query(
            "UPDATE orders SET status='PAYMENT_HELD', payment_intent_id=$2, version=version+1, updated_at=NOW() WHERE id=$1 AND status='PENDING' AND (payment_intent_id IS NULL OR payment_intent_id=$2) RETURNING *",
            [orderId, paymentIntentId]
        );
        return result.rows[0] ?? null;
    }

    async cancelPendingOrder(client, orderId) {
        const items = await client.query('SELECT product_id, quantity FROM order_items WHERE order_id=$1', [orderId]);
        for (const item of items.rows) {
            await this.incrementProductStock(client, item.product_id, item.quantity);
        }
        const result = await client.query(
            "UPDATE orders SET status='CANCELLED', version=version+1, updated_at=NOW() WHERE id=$1 AND status='PENDING' RETURNING *",
            [orderId]
        );
        return result.rows[0] ?? null;
    }

    async listAddresses(userId) {
        const result = await this.db.query('SELECT * FROM addresses WHERE user_id=$1 ORDER BY is_default DESC', [userId]);
        return result.rows;
    }

    async clearDefaultAddresses(userId) {
        await this.db.query('UPDATE addresses SET is_default=false WHERE user_id=$1', [userId]);
    }

    async createAddress({ id, userId, fullName, phone, line1, line2, city, province, zip, country, isDefault }) {
        const result = await this.db.query(
            `INSERT INTO addresses (id,user_id,full_name,phone,line1,line2,city,province,zip,country,is_default)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
            [id, userId, fullName, phone, line1, line2, city, province, zip, country ?? 'Philippines', isDefault ?? false]
        );
        return result.rows[0];
    }

    async updateAddress({ id, userId, fullName, phone, line1, line2, city, province, zip, country }) {
        const result = await this.db.query(
            'UPDATE addresses SET full_name=$1,phone=$2,line1=$3,line2=$4,city=$5,province=$6,zip=$7,country=$8 WHERE id=$9 AND user_id=$10 RETURNING *',
            [fullName, phone, line1, line2, city, province, zip, country, id, userId]
        );
        return result.rows[0];
    }

    async deleteAddress(id, userId) {
        await this.db.query('DELETE FROM addresses WHERE id=$1 AND user_id=$2', [id, userId]);
    }

    async setDefaultAddress(id, userId) {
        await this.withTransaction(async (client) => {
            await client.query('UPDATE addresses SET is_default=FALSE WHERE user_id=$1', [userId]);
            await client.query('UPDATE addresses SET is_default=TRUE WHERE id=$1 AND user_id=$2', [id, userId]);
        });
    }

    async insertEvidenceFile({ id, orderId, uploaderId, fileUrl, fileType, s3Key }) {
        await this.db.query(
            'INSERT INTO evidence_files (id,order_id,uploader_id,file_url,file_type,s3_key) VALUES ($1,$2,$3,$4,$5,$6)',
            [id, orderId, uploaderId, fileUrl, fileType, s3Key]
        );
    }

    async listEvidenceFiles(orderId) {
        const result = await this.db.query('SELECT * FROM evidence_files WHERE order_id=$1 ORDER BY created_at DESC', [orderId]);
        return result.rows;
    }

    async getEvidenceFile(orderId, evidenceId) {
        const result = await this.db.query(
            'SELECT * FROM evidence_files WHERE order_id=$1 AND id=$2',
            [orderId, evidenceId]
        );
        return result.rows[0] ?? null;
    }

    async createFeedback({ id, userId, role, title, category, message }) {
        const result = await this.db.query(
            `INSERT INTO feedback_entries (id, user_id, role, title, category, message)
             VALUES ($1, $2, $3, $4, $5, $6)
             RETURNING id, role, title, category, message, status, created_at, updated_at`,
            [id, userId, role, title, category, message]
        );
        return result.rows[0];
    }

    async listFeedback(userId) {
        const result = await this.db.query(
            `SELECT id, role, title, category, message, status, created_at, updated_at
               FROM feedback_entries
              WHERE user_id = $1
              ORDER BY created_at DESC
              LIMIT 200`,
            [userId]
        );
        return result.rows;
    }

    async createReview({ id, productId, orderId, buyerId, rating, body }) {
        await this.db.query(
            'INSERT INTO reviews (id,product_id,order_id,buyer_id,rating,body) VALUES ($1,$2,$3,$4,$5,$6)',
            [id, productId, orderId, buyerId, rating, body]
        );
    }

    /**
     * Verifies that a buyer is eligible to review a specific product on a specific order.
     * Returns { eligible: true } when all conditions pass, or throws otherwise.
     * Checks performed:
     *   1. The order exists and belongs to the buyer.
     *   2. The order status is 'COMPLETED'.
     *   3. The product is part of the order (order_items).
     *   4. No duplicate review exists for (order_id, product_id, buyer_id).
     */
    async verifyReviewEligibility(orderId, productId, buyerId) {
        const result = await this.db.query(
            `SELECT
               o.id                    AS order_id,
               o.buyer_id,
               o.order_status,
               oi.product_id,
               r.id                    AS existing_review_id
             FROM orders o
             JOIN order_items oi
               ON oi.order_id = o.id AND oi.product_id = $2
             LEFT JOIN reviews r
               ON r.order_id = o.id AND r.product_id = $2 AND r.buyer_id = $3
             WHERE o.id = $1
               AND o.buyer_id = $3`,
            [orderId, productId, buyerId]
        );

        if (result.rows.length === 0) {
            return { eligible: false, reason: 'ORDER_NOT_FOUND' };
        }

        const row = result.rows[0];

        if (row.order_status !== 'COMPLETED') {
            return { eligible: false, reason: 'ORDER_NOT_COMPLETED' };
        }

        if (row.existing_review_id) {
            return { eligible: false, reason: 'ALREADY_REVIEWED' };
        }

        return { eligible: true };
    }

    async refreshProductRating(productId) {
        await this.db.query(
            `UPDATE products SET avg_rating = (SELECT AVG(rating) FROM reviews WHERE product_id=$1),
       review_count = (SELECT COUNT(*) FROM reviews WHERE product_id=$1) WHERE id=$1`,
            [productId]
        );
    }

    async findProductSeller(productId) {
        const result = await this.db.query('SELECT seller_id FROM products WHERE id = $1', [productId]);
        return result.rows[0]?.seller_id ?? null;
    }

    async refreshSellerRating(sellerId) {
        await this.db.query(
            `UPDATE users SET avg_rating = (
                    SELECT AVG(r.rating) FROM reviews r
                    JOIN products p ON r.product_id = p.id
                    WHERE p.seller_id = $1
                 ) WHERE id = $1`,
            [sellerId]
        );
    }
}

module.exports = { BuyerRepository };
