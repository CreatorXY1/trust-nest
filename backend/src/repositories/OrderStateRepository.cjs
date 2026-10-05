'use strict';

const { randomUUID } = require('node:crypto');

class OrderStateRepository {
    async lockOrder(client, orderId, { snapshot = false } = {}) {
        if (!client) throw new TypeError('A caller transaction client is required.');
        const result = await client.query(
            `SELECT ${snapshot
                ? 'id, status, version, payment_method, courier_partner, courier_tracking_id, courier_label_url, pickup_requested_at, estimated_delivery_date'
                : '*'}
               FROM orders WHERE id = $1 FOR UPDATE`,
            [orderId]
        );
        return result.rows[0] ?? null;
    }

    async isRuntimeGateOpen(tx, gateId) {
        const result = await tx.query(
            'SELECT state FROM delivery_runtime_gates WHERE gate_id = $1',
            [gateId]
        );
        return result.rows[0]?.state === 'OPEN';
    }

    async hasSingleDeliveryBusiness(tx, orderId, businessId) {
        const result = await tx.query(
            `SELECT COUNT(*)::int AS item_count,
                    COUNT(DISTINCT business_id)::int AS business_count,
                    COUNT(*) FILTER (WHERE business_id IS NULL OR business_id <> $2::uuid)::int AS mismatches
               FROM order_items WHERE order_id = $1`,
            [orderId, businessId]
        );
        const identity = result.rows[0];
        return Number(identity?.item_count) > 0 && Number(identity.business_count) === 1
            && Number(identity.mismatches) === 0;
    }

    async transitionToDelivered(tx, orderId, expectedVersion) {
        const result = await tx.query(
            `UPDATE orders SET status = 'DELIVERED', version = version + 1, updated_at = NOW()
              WHERE id = $1 AND version = $2 AND status IN ('SHIPPED', 'OUT_FOR_DELIVERY')
              RETURNING version`,
            [orderId, expectedVersion]
        );
        if (!result.rows[0]) {
            const error = new Error('ORDER_VERSION_CONFLICT');
            error.code = 'ORDER_VERSION_CONFLICT';
            throw error;
        }
        return result.rows[0];
    }

    async confirmSellerOrder(tx, orderId, expectedVersion) {
        const result = await tx.query(
            `UPDATE orders SET status = 'CONFIRMED', version = version + 1, updated_at = NOW()
              WHERE id = $1 AND version = $2 AND status IN ('PENDING', 'PAYMENT_HELD')
              RETURNING id, status, version`,
            [orderId, expectedVersion]
        );
        return result.rows[0] ?? null;
    }

    async applyPickupRequest(tx, orderId, expectedVersion, input = {}) {
        const result = await tx.query(
            `UPDATE orders
                SET status = 'SHIPPED', version = version + 1,
                    pickup_requested_at = COALESCE(pickup_requested_at, NOW()),
                    courier_partner = COALESCE($3, courier_partner),
                    courier_tracking_id = COALESCE($4, courier_tracking_id),
                    courier_label_url = COALESCE($5, courier_label_url),
                    estimated_delivery_date = COALESCE($6::timestamptz, estimated_delivery_date),
                    updated_at = NOW()
              WHERE id = $1 AND version = $2
                AND status IN ('PENDING', 'PAYMENT_HELD', 'CONFIRMED', 'PROCESSING')
            RETURNING id, status, version, payment_method, courier_partner,
                      courier_tracking_id, estimated_delivery_date`,
            [orderId, expectedVersion, input.courierPartner ?? null,
                input.trackingId ?? null, input.labelUrl ?? null, input.estimatedDeliveryDate ?? null]
        );
        return result.rows[0] ?? null;
    }

    async applyShippingLabel(tx, orderId, expectedVersion, input = {}) {
        const result = await tx.query(
            `UPDATE orders
                SET status = CASE
                      WHEN status IN ('PENDING','PAYMENT_HELD','CONFIRMED','PROCESSING','SHIPPED')
                      THEN 'OUT_FOR_DELIVERY' ELSE status END,
                    version = version + 1,
                    courier_partner = COALESCE($3, courier_partner),
                    courier_tracking_id = COALESCE($4, courier_tracking_id),
                    courier_label_url = COALESCE($5, courier_label_url),
                    estimated_delivery_date = COALESCE($6::timestamptz, estimated_delivery_date),
                    updated_at = NOW()
              WHERE id = $1 AND version = $2
             RETURNING id, status, version, courier_partner, courier_tracking_id,
                       courier_label_url, estimated_delivery_date`,
            [orderId, expectedVersion, input.courierPartner ?? null, input.trackingId ?? null,
                input.labelUrl ?? null, input.estimatedDeliveryDate ?? null]
        );
        return result.rows[0] ?? null;
    }

    async writeTrackingEvent(tx, orderId, event) {
        await tx.query(
            `INSERT INTO order_tracking (id, order_id, status, note, created_at)
             VALUES ($1, $2, $3, $4, NOW())`,
            [randomUUID(), orderId, event.status, event.note]
        );
    }
}

module.exports = { OrderStateRepository };
