'use strict';

class OrderRepository {
    constructor({ db }) {
        this.db = db;
    }

    async listSellerOrders({ sellerId, businessId, status }) {
        const where = [businessId ? 'oi.business_id = $1' : 'oi.seller_id = $1'];
        const params = [businessId || sellerId];
        if (businessId) where.push("p.product_origin = 'STORE_HUB_BUSINESS'");
        if (status) {
            where.push('o.status = $2');
            params.push(String(status));
        }

        const result = await this.db.query(
            `SELECT
          o.id,
          o.status,
          o.total,
          o.created_at,
          o.updated_at,
          o.shipping_address,
          b.name AS buyer_name,
          b.email AS buyer_email,
          b.phone AS buyer_phone,
          SUM(oi.quantity)::int AS total_items,
          COUNT(DISTINCT ${businessId ? 'oi.business_id' : 'oi.seller_id'})::int AS seller_count,
          COALESCE(SUM(oi.quantity * oi.price), 0)::numeric(14,2) AS seller_subtotal,
          json_agg(
            json_build_object(
              'id', oi.id,
              'product_id', oi.product_id,
              'name', p.name,
              'images', p.images,
              'quantity', oi.quantity,
              'price', oi.price
            )
            ORDER BY oi.created_at
          ) AS items
       FROM orders o
       JOIN order_items oi ON oi.order_id = o.id
       JOIN products p ON p.id = oi.product_id
       JOIN users b ON b.id = o.buyer_id
       WHERE ${where.join(' AND ')}
       GROUP BY o.id, b.name, b.email, b.phone
       ORDER BY o.created_at DESC`,
            params
        );
        return result.rows;
    }

    async getSellerOrderOwnership(client, { orderId, sellerId, businessId }) {
        const result = businessId
            ? await client.query(`SELECT COUNT(*)::int AS item_count,
                    COUNT(DISTINCT business_id)::int AS seller_count,
                    BOOL_OR(business_id = $2) AND BOOL_AND(business_id IS NOT NULL) AS has_access
                FROM order_items WHERE order_id=$1`, [orderId,businessId])
            : await client.query(`SELECT COUNT(*)::int AS item_count,
                    COUNT(DISTINCT seller_id)::int AS seller_count,
                    BOOL_OR(seller_id = $2) AS has_access
                FROM order_items WHERE order_id=$1`, [orderId,sellerId]);
        return result.rows[0] ?? null;
    }

    async findOrderStatus(client, orderId) {
        const executor = client || this.db;
        const result = await executor.query('SELECT id, buyer_id, status FROM orders WHERE id=$1', [orderId]);
        return result.rows[0] ?? null;
    }
}

module.exports = { OrderRepository };
