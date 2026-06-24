'use strict';

const DELIVERY_TRACKING_ROUTE_STEPS = [
    'PAYMENT_HELD',
    'CONFIRMED',
    'PROCESSING',
    'SHIPPED',
    'OUT_FOR_DELIVERY',
    'DELIVERED',
    'HANDOVER_VERIFIED',
    'COMPLETED',
];

function hashToUnitInterval(input) {
    const str = String(input ?? '');
    let hash = 2166136261;
    for (let i = 0; i < str.length; i += 1) {
        hash ^= str.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
    }
    const normalized = (hash >>> 0) / 4294967295;
    return Number.isFinite(normalized) ? normalized : 0.5;
}

function getTrackingBasePoint(orderId) {
    const baseLat = 14.5995;
    const baseLon = 120.9842;
    const latOffset = (hashToUnitInterval(`${orderId}:lat`) - 0.5) * 0.7;
    const lonOffset = (hashToUnitInterval(`${orderId}:lon`) - 0.5) * 0.7;
    return {
        latitude: baseLat + latOffset,
        longitude: baseLon + lonOffset,
    };
}

function getTrackingProgress(status) {
    const normalized = String(status ?? '').trim().toUpperCase();
    const idx = DELIVERY_TRACKING_ROUTE_STEPS.indexOf(normalized);
    if (idx >= 0) return idx / Math.max(DELIVERY_TRACKING_ROUTE_STEPS.length - 1, 1);
    if (normalized === 'DISPUTED') return 0.8;
    if (normalized === 'CANCELLED' || normalized === 'REFUNDED') return 0.35;
    return 0;
}

function buildSyntheticTrackingPoint(orderId, status, label) {
    const base = getTrackingBasePoint(orderId);
    const progress = getTrackingProgress(status);
    const endLat = base.latitude + 0.22;
    const endLon = base.longitude + 0.28;
    const wobble = (hashToUnitInterval(`${orderId}:${status}:wobble`) - 0.5) * 0.04;
    const latitude = base.latitude + ((endLat - base.latitude) * progress) + wobble;
    const longitude = base.longitude + ((endLon - base.longitude) * progress) - wobble;
    return {
        status: String(status ?? '').toUpperCase(),
        label: label || `Order ${String(status ?? '').replaceAll('_', ' ').toLowerCase()}`,
        latitude: Number(latitude.toFixed(6)),
        longitude: Number(longitude.toFixed(6)),
    };
}

function createOrderTrackingHelpers({ uuid, triggerSellerTrustUpdateFromOrder }) {
    async function appendOrderTrackingEvent(client, { orderId, status, note, createdAt = null }) {
        const trackingId = uuid();
        await client.query(
            `INSERT INTO order_tracking (id, order_id, status, note, created_at)
             VALUES ($1, $2, $3, $4, COALESCE($5::timestamptz, NOW()))`,
            [trackingId, orderId, status, note, createdAt]
        );

        const point = buildSyntheticTrackingPoint(orderId, status, note);
        await client.query(
            `INSERT INTO order_tracking_locations (id, order_id, status, label, latitude, longitude, created_at)
             VALUES ($1, $2, $3, $4, $5, $6, COALESCE($7::timestamptz, NOW()))`,
            [uuid(), orderId, point.status, point.label, point.latitude, point.longitude, createdAt]
        );

        if (typeof triggerSellerTrustUpdateFromOrder === 'function') {
            triggerSellerTrustUpdateFromOrder(orderId, `ORDER_${status}`).catch((err) => {
                console.error('[appendOrderTrackingEvent] Trust score update trigger failed:', err);
            });
        }
    }

    return { appendOrderTrackingEvent, buildSyntheticTrackingPoint };
}

module.exports = {
    DELIVERY_TRACKING_ROUTE_STEPS,
    hashToUnitInterval,
    getTrackingBasePoint,
    getTrackingProgress,
    buildSyntheticTrackingPoint,
    createOrderTrackingHelpers,
};
