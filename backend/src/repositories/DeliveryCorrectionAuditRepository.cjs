'use strict';

class DeliveryCorrectionAuditRepository {
    async insertCorrection(client, { actorId, orderId, ip, userAgent, writer, reason, disputeId = null, requestId = null }) {
        if (!client) throw new TypeError('A caller transaction client is required.');
        await client.query(
            `INSERT INTO audit_trail (user_id, action, order_id, ip_address, user_agent, metadata)
             VALUES ($1, 'ORDER_DELIVERED_CORRECTION', $2, $3, $4, $5::jsonb)`,
            [actorId, orderId, ip ?? null, userAgent ?? null, JSON.stringify({
                schema_version: 1,
                writer,
                reason,
                ...(disputeId ? { dispute_id: disputeId } : {}),
                request_id: requestId ?? null,
            })]
        );
    }
}

module.exports = { DeliveryCorrectionAuditRepository };
