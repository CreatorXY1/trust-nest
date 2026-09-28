'use strict';

class OrderRepository {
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

    async listAdminOrders({ status, q, limit }) {
        const where = [];
        const params = [];
        let idx = 1;

        if (status) {
            where.push(`o.status = $${idx}`);
            params.push(status);
            idx += 1;
        }
        if (q) {
            where.push(`(o.id::text ILIKE $${idx} OR b.name ILIKE $${idx} OR b.email ILIKE $${idx})`);
            params.push(`%${q}%`);
            idx += 1;
        }

        const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';
        const result = await this.db.query(
            `SELECT
          o.id,
          o.status,
          o.total,
          o.created_at,
          o.updated_at,
          o.courier_partner,
          o.courier_tracking_id,
          o.courier_label_url,
          o.pickup_requested_at,
          o.estimated_delivery_date,
          b.id AS buyer_id,
          b.name AS buyer_name,
          b.email AS buyer_email,
          COUNT(oi.id)::int AS item_count,
          COUNT(DISTINCT oi.seller_id)::int AS seller_count,
          COALESCE(string_agg(DISTINCT s.name, ', '), '') AS seller_names
       FROM orders o
       JOIN users b ON b.id = o.buyer_id
       JOIN order_items oi ON oi.order_id = o.id
       LEFT JOIN users s ON s.id = oi.seller_id
       ${whereClause}
       GROUP BY o.id, o.courier_partner, o.courier_tracking_id, o.courier_label_url, o.pickup_requested_at, o.estimated_delivery_date, b.id, b.name, b.email
       ORDER BY o.created_at DESC
       LIMIT $${idx}`,
            [...params, limit]
        );
        return result.rows;
    }

    async findOrderById(client, orderId) {
        const result = await client.query('SELECT * FROM orders WHERE id = $1', [orderId]);
        return result.rows[0] ?? null;
    }

    async findOrderLogisticsForUpdate(client, orderId) {
        const result = await client.query(
            `SELECT status, courier_tracking_id FROM orders WHERE id = $1 FOR UPDATE`,
            [orderId]
        );
        return result.rows[0] ?? null;
    }

    async updateOrderStatus(client, orderId, status) {
        await client.query('UPDATE orders SET status = $1, version = version + 1, updated_at = NOW() WHERE id = $2', [status, orderId]);
    }

    async getLogisticsSummary() {
        const [countsResult, lowStockResult, recentResult] = await Promise.all([
            this.db.query(
                `SELECT
              SUM((status IN ('CONFIRMED','PROCESSING'))::int) AS awaiting_pickup,
              SUM((status IN ('SHIPPED','OUT_FOR_DELIVERY'))::int) AS in_transit,
              SUM((status = 'DELIVERED')::int) AS delivered,
              SUM((status = 'HANDOVER_VERIFIED')::int) AS handover_verified,
              SUM((status IN ('DISPUTED','CANCELLED','REFUNDED'))::int) AS exception_orders
             FROM orders`
            ),
            this.db.query(
                `SELECT COUNT(*)::int AS low_stock_products
             FROM products
             WHERE stock < 10
               AND is_active = TRUE`
            ),
            this.db.query(
                `SELECT
              o.id,
              o.status,
              o.created_at,
              o.courier_partner,
              o.courier_tracking_id,
              b.name AS buyer_name,
              COALESCE(string_agg(DISTINCT s.name, ', '), '') AS seller_names
             FROM orders o
             JOIN users b ON b.id = o.buyer_id
             JOIN order_items oi ON oi.order_id = o.id
             LEFT JOIN users s ON s.id = oi.seller_id
             WHERE o.status IN ('PROCESSING','SHIPPED','OUT_FOR_DELIVERY','DELIVERED','HANDOVER_VERIFIED','DISPUTED','CANCELLED','REFUNDED')
             GROUP BY o.id, o.status, o.created_at, o.courier_partner, o.courier_tracking_id, b.name
             ORDER BY o.created_at DESC
             LIMIT 12`
            ),
        ]);

        return {
            counts: countsResult.rows[0] ?? {},
            lowStock: lowStockResult.rows[0] ?? {},
            recent: recentResult.rows,
        };
    }

    async updateOrderLogistics(client, { orderId, fields }) {
        const updates = [];
        const params = [];
        let idx = 1;

        for (const [column, value] of fields) {
            if (value === '__NOW__') {
                updates.push(`${column} = NOW()`);
            } else if (value === '__THREE_DAYS__') {
                updates.push(`${column} = NOW() + INTERVAL '3 days'`);
            } else {
                updates.push(`${column} = $${idx++}`);
                params.push(value);
            }
        }

        updates.push('version = version + 1', 'updated_at = NOW()');
        params.push(orderId);
        await client.query(`UPDATE orders SET ${updates.join(', ')} WHERE id = $${idx}`, params);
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
        const result = await client.query('SELECT id, status FROM orders WHERE id=$1', [orderId]);
        return result.rows[0] ?? null;
    }
}

module.exports = { OrderRepository };
