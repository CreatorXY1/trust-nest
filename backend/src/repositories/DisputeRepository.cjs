'use strict';

class DisputeRepository {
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

    // --- Read Queries (connection pools or clients) ---

    async findDisputeAccess(client, disputeId, userId, role) {
        const conn = client ?? this.db;
        const query = role === 'admin' ?
            'SELECT * FROM disputes WHERE id=$1' :
            'SELECT * FROM disputes WHERE id=$1 AND (buyer_id=$2 OR seller_id=$2)';
        const params = role === 'admin' ? [disputeId] : [disputeId, userId];
        const res = await conn.query(query, params);
        return res.rows[0] ?? null;
    }

    async listDisputes(userId, role) {
        let query, params;
        if (role === 'admin') {
            query = `SELECT d.*, o.total, b.name as buyer_name, s.name as seller_name 
                     FROM disputes d
                     JOIN orders o ON o.id = d.order_id
                     JOIN users b ON b.id = d.buyer_id
                     JOIN users s ON s.id = d.seller_id
                     ORDER BY d.created_at DESC`;
            params = [];
        } else {
            query = `SELECT d.*, o.total, b.name as buyer_name, s.name as seller_name 
                     FROM disputes d
                     JOIN orders o ON o.id = d.order_id
                     JOIN users b ON b.id = d.buyer_id
                     JOIN users s ON s.id = d.seller_id
                     WHERE d.buyer_id = $1 OR d.seller_id = $1
                     ORDER BY d.created_at DESC`;
            params = [userId];
        }
        const result = await this.db.query(query, params);
        return result.rows;
    }

    async getDisputeById(id) {
        const result = await this.db.query('SELECT * FROM disputes WHERE id=$1', [id]);
        return result.rows[0] ?? null;
    }

    async getDisputeByIdForUpdate(client, id) {
        const result = await client.query('SELECT * FROM disputes WHERE id=$1 FOR UPDATE', [id]);
        return result.rows[0] ?? null;
    }

    async getEvidenceByDisputeId(disputeId) {
        const result = await this.db.query('SELECT * FROM dispute_evidence WHERE dispute_id=$1', [disputeId]);
        return result.rows;
    }

    async getEvidenceById(disputeId, evidenceId) {
        const result = await this.db.query(
            'SELECT * FROM dispute_evidence WHERE dispute_id=$1 AND id=$2',
            [disputeId, evidenceId]
        );
        return result.rows[0] ?? null;
    }

    async getMessagesByDisputeId(disputeId) {
        const result = await this.db.query(
            'SELECT m.*, u.name as sender_name FROM dispute_messages m JOIN users u ON u.id=m.sender_id WHERE m.dispute_id=$1 ORDER BY m.created_at ASC',
            [disputeId]
        );
        return result.rows;
    }

    async getStatusLogsByDisputeId(disputeId) {
        const result = await this.db.query('SELECT * FROM dispute_status_logs WHERE dispute_id=$1 ORDER BY created_at ASC', [disputeId]);
        return result.rows;
    }

    async getResolutionsByDisputeId(disputeId) {
        const result = await this.db.query('SELECT * FROM dispute_resolutions WHERE dispute_id=$1 ORDER BY created_at DESC', [disputeId]);
        return result.rows;
    }

    async getAppealsByDisputeId(disputeId, client = null) {
        const conn = client ?? this.db;
        const result = await conn.query('SELECT * FROM dispute_appeals WHERE dispute_id=$1 ORDER BY created_at DESC', [disputeId]);
        return result.rows;
    }

    async countBuyerDisputes(client, buyerId) {
        const result = await client.query('SELECT COUNT(*)::int FROM disputes WHERE buyer_id=$1', [buyerId]);
        return result.rows[0].count;
    }

    async getOrderById(client, orderId) {
        const result = await client.query('SELECT * FROM orders WHERE id=$1', [orderId]);
        return result.rows[0] ?? null;
    }

    async getOrderBuyerId(client, orderId, buyerId) {
        const result = await client.query('SELECT * FROM orders WHERE id=$1 AND buyer_id=$2', [orderId, buyerId]);
        return result.rows[0] ?? null;
    }

    async getOrderSellerId(client, orderId) {
        const result = await client.query('SELECT seller_id FROM order_items WHERE order_id=$1 LIMIT 1', [orderId]);
        return result.rows[0]?.seller_id ?? null;
    }

    async getDisputeAnalytics() {
        const result = await this.db.query(`
            SELECT 
                COUNT(*) as total_disputes,
                COUNT(CASE WHEN status IN ('OPEN', 'UNDER_REVIEW', 'WAITING_FOR_SELLER_RESPONSE', 'INVESTIGATION', 'RESOLUTION_PENDING') THEN 1 END) as open_cases,
                COUNT(CASE WHEN status IN ('RESOLVED', 'CLOSED') THEN 1 END) as resolved_cases,
                COUNT(CASE WHEN status = 'APPEALED' THEN 1 END) as appealed_cases,
                AVG(EXTRACT(EPOCH FROM (updated_at - created_at))) FILTER (WHERE status IN ('RESOLVED', 'CLOSED')) as avg_resolution_time_seconds
            FROM disputes
        `);
        return result.rows[0];
    }

    async getResolutionWinRates() {
        const result = await this.db.query(`
            SELECT 
                COUNT(CASE WHEN resolution_type = 'BUYER_WINS' THEN 1 END) as buyer_wins,
                COUNT(CASE WHEN resolution_type = 'SELLER_WINS' THEN 1 END) as seller_wins,
                COUNT(*) as total_resolutions,
                SUM(refund_amount) as total_refund_amount
            FROM dispute_resolutions
        `);
        return result.rows[0];
    }

    async getDisputeFraudRiskFlags() {
        const result = await this.db.query(`
            SELECT COUNT(*)::int as fraud_cases
            FROM seller_risk_flags
            WHERE flag_type IN ('FAKE_EVIDENCE', 'COLLUSION_ATTEMPT', 'SELLER_FRAUD')
        `);
        return result.rows[0]?.fraud_cases ?? 0;
    }

    async listAdminDisputes(status, limit) {
        const where = [];
        const params = [];
        let idx = 1;

        if (status) {
            where.push(`d.status = $${idx}`);
            params.push(status);
            idx += 1;
        }

        const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';

        const result = await this.db.query(
            `SELECT
          d.id,
          d.order_id,
          d.status,
          d.description,
          d.resolution_note,
          d.created_at,
          d.updated_at,
          b.id AS buyer_id,
          b.name AS buyer_name,
          b.email AS buyer_email,
          COALESCE(string_agg(DISTINCT s.name, ', '), '') AS seller_names
       FROM disputes d
       JOIN users b ON b.id = d.buyer_id
       LEFT JOIN order_items oi ON oi.order_id = d.order_id
       LEFT JOIN users s ON s.id = oi.seller_id
       ${whereClause}
       GROUP BY d.id, b.id, b.name, b.email
       ORDER BY d.created_at DESC
       LIMIT $${idx}`,
            [...params, limit]
        );
        return result.rows;
    }

    // --- Mutation Queries (using connection clients for transactions) ---

    async insertDispute(client, { id, orderId, buyerId, sellerId, category, description, requestedResolution }) {
        await client.query(
            `INSERT INTO disputes (id, order_id, buyer_id, seller_id, status, category, description, requested_resolution, seller_response_deadline) 
             VALUES ($1, $2, $3, $4, 'OPEN', $5, $6, $7, NOW() + INTERVAL '72 hours')`,
            [id, orderId, buyerId, sellerId, category, description, requestedResolution]
        );
    }

    async updateOrderStatus(client, orderId, status) {
        await client.query('UPDATE orders SET status=$1, version=version+1, updated_at=NOW() WHERE id=$2', [status, orderId]);
    }

    async insertEscrowFreeze(client, { orderId, sellerId, performedBy }) {
        await client.query(
            `INSERT INTO escrow_freezes (order_id, seller_id, status, reason, performed_by) 
             VALUES ($1, $2, 'FROZEN', 'Dispute Opened', $3)
             ON CONFLICT (order_id, seller_id) WHERE status = 'FROZEN' DO NOTHING`,
            [orderId, sellerId, performedBy]
        );
    }

    async updateEscrowPaymentState(client, orderId, sellerId, state) {
        await client.query(
            `UPDATE escrow_payments SET financial_state = $1, updated_at = NOW() WHERE order_id = $2 AND seller_id = $3`,
            [state, orderId, sellerId]
        );
    }

    async insertBuyerRiskFlag(client, { id, buyerId, flagType, severity, description }) {
        await client.query(
            `INSERT INTO buyer_risk_flags (id, buyer_id, flag_type, severity, description)
             VALUES ($1, $2, $3, $4, $5)`,
            [id, buyerId, flagType, severity, description]
        );
    }

    async updateDisputeSellerResponse(client, id, { sellerResponse, note, status }) {
        const conn = client ?? this.db;
        await conn.query(
            `UPDATE disputes SET seller_response=$1, seller_response_note=$2, status=$3, updated_at=NOW() WHERE id=$4`,
            [sellerResponse, note, status, id]
        );
    }

    async insertDisputeEvidence(client, { id, disputeId, uploadedBy, fileUrl, fileType, fileSize, s3Key }) {
        const conn = client ?? this.db;
        await conn.query(
            'INSERT INTO dispute_evidence (id, dispute_id, uploaded_by, file_url, file_type, file_size, s3_key) VALUES ($1, $2, $3, $4, $5, $6, $7)',
            [id, disputeId, uploadedBy, fileUrl, fileType, fileSize, s3Key]
        );
    }

    async insertDisputeMessage(client, { id, disputeId, senderId, message, isInternalNote }) {
        const conn = client ?? this.db;
        await conn.query(
            'INSERT INTO dispute_messages (id, dispute_id, sender_id, message, is_internal_note) VALUES ($1, $2, $3, $4, $5)',
            [id, disputeId, senderId, message, isInternalNote]
        );
    }

    async insertDisputeResolution(client, { id, disputeId, resolutionType, decisionSummary, refundAmount, resolvedBy }) {
        await client.query(
            `INSERT INTO dispute_resolutions (id, dispute_id, resolution_type, decision_summary, refund_amount, resolved_by) 
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [id, disputeId, resolutionType, decisionSummary, refundAmount, resolvedBy]
        );
    }

    async updateDisputeStatusAndResolver(client, id, { status, adminId }) {
        const conn = client ?? this.db;
        await conn.query(
            `UPDATE disputes SET status=$1, admin_id=$2, updated_at=NOW() WHERE id=$3`,
            [status, adminId, id]
        );
    }

    async updateEscrowFreezeStatus(client, orderId, sellerId, { status, resolvedBy }) {
        await client.query(
            `UPDATE escrow_freezes SET status=$1, resolved_at=NOW(), resolved_by=$2 WHERE order_id=$3 AND seller_id=$4 AND status='FROZEN'`,
            [status, resolvedBy, orderId, sellerId]
        );
    }

    async adjustSellerTrustScore(client, sellerId, delta, boundary) {
        if (delta < 0) {
            await client.query(
                `UPDATE trust_scores SET dispute_history_score = GREATEST($1, dispute_history_score + $2) WHERE seller_id=$3`,
                [boundary, delta, sellerId]
            );
        } else {
            await client.query(
                `UPDATE trust_scores SET dispute_history_score = LEAST($1, dispute_history_score + $2) WHERE seller_id=$3`,
                [boundary, delta, sellerId]
            );
        }
    }

    async insertDisputeAppeal(client, { id, disputeId, submittedBy, appealReason, writtenJustification }) {
        const conn = client ?? this.db;
        await conn.query(
            `INSERT INTO dispute_appeals (id, dispute_id, submitted_by, appeal_reason, written_justification)
             VALUES ($1, $2, $3, $4, $5)`,
            [id, disputeId, submittedBy, appealReason, writtenJustification]
        );
    }

    async updateDisputeAppealStatus(client, disputeId, { status, finalDecisionNote, reviewedBy }) {
        const conn = client ?? this.db;
        await conn.query(
            `UPDATE dispute_appeals SET status=$1, final_decision_note=$2, reviewed_by=$3, updated_at=NOW() WHERE dispute_id=$4`,
            [status, finalDecisionNote, reviewedBy, disputeId]
        );
    }

    async updateDisputeAdminFields(client, id, { status, resolutionNote, resolvedBy }) {
        await client.query(
            `UPDATE disputes
                SET status = $1,
                    resolution_note = $2,
                    resolved_by = $3,
                    updated_at = NOW()
              WHERE id = $4`,
            [status, resolutionNote || null, resolvedBy, id]
        );
    }
}

module.exports = { DisputeRepository };
