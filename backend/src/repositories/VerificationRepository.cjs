'use strict';

class VerificationRepository {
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

    async findActivePendingVerification(sellerId, client = this.db) {
        const result = await client.query(
            `SELECT * FROM seller_verifications WHERE seller_id = $1 AND status IN ('PENDING','SUBMITTED','UNDER_REVIEW')`,
            [sellerId]
        );
        return result.rows[0] ?? null;
    }

    async insertVerification(data, client = this.db) {
        const result = await client.query(
            `INSERT INTO seller_verifications (
                id, seller_id, status, government_id_type, government_id_url, selfie_url,
                business_permit_url, store_name, store_description, contact_phone,
                contact_email, bank_name, bank_account_number, gcash_number
            ) VALUES ($1, $2, 'PENDING', $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
            RETURNING *`,
            [
                data.id,
                data.sellerId,
                data.governmentIdType,
                data.governmentIdUrl,
                data.selfieUrl,
                data.businessPermitUrl,
                data.storeName,
                data.storeDescription,
                data.contactPhone,
                data.contactEmail,
                data.bankName,
                data.bankAccountNumber,
                data.gcashNumber,
            ]
        );
        return result.rows[0];
    }

    async insertVerificationDocument(data, client = this.db) {
        const result = await client.query(
            `INSERT INTO verification_documents (
                id, verification_id, document_type, file_url, status
            ) VALUES ($1, $2, $3, $4, 'PENDING')
            RETURNING *`,
            [data.id, data.verificationId, data.documentType, data.fileUrl]
        );
        return result.rows[0];
    }

    async insertVerificationLog(data, client = this.db) {
        const result = await client.query(
            `INSERT INTO verification_logs (
                id, verification_id, action, note, previous_status, new_status, performed_by
            ) VALUES ($1, $2, $3, $4, $5, $6, $7)
            RETURNING *`,
            [
                data.id,
                data.verificationId,
                data.action,
                data.note,
                data.previousStatus,
                data.newStatus,
                data.performedBy,
            ]
        );
        return result.rows[0];
    }

    async updateUserVerificationStatus(
        userId,
        status,
        sellerCanSell = false,
        client = this.db
    ) {
        const result = await client.query(
            `UPDATE users
             SET verification_status = $1,
                 seller_can_sell = $2,
                 updated_at = NOW()
             WHERE id = $3
             RETURNING *`,
            [status, sellerCanSell, userId]
        );
        return result.rows[0] ?? null;
    }

    async findVerificationById(verificationId, client = this.db) {
        const result = await client.query(
            `SELECT * FROM seller_verifications WHERE id = $1`,
            [verificationId]
        );
        return result.rows[0] ?? null;
    }

    async findVerificationWithSeller(verificationId, client = this.db) {
        const result = await client.query(
            `SELECT sv.*, u.name as seller_name, u.email as seller_email
             FROM seller_verifications sv
             JOIN users u ON sv.seller_id = u.id
             WHERE sv.id = $1`,
            [verificationId]
        );
        return result.rows[0] ?? null;
    }

    async findLatestVerificationForSeller(sellerId, client = this.db) {
        const result = await client.query(
            `SELECT * FROM seller_verifications
             WHERE seller_id = $1
             ORDER BY submission_date DESC
             LIMIT 1`,
            [sellerId]
        );
        return result.rows[0] ?? null;
    }

    async getVerificationDocuments(verificationId, client = this.db) {
        const result = await client.query(
            `SELECT * FROM verification_documents WHERE verification_id = $1`,
            [verificationId]
        );
        return result.rows;
    }

    async updateVerificationDocumentsStatus(verificationId, verificationStatus, rejectionNote = null, client = this.db) {
        const status = verificationStatus === 'VERIFIED'
            ? 'VERIFIED'
            : verificationStatus === 'REJECTED'
                ? 'REJECTED'
                : verificationStatus === 'NEEDS_RESUBMISSION'
                    ? 'NEEDS_RESUBMISSION'
                    : 'UNDER_REVIEW';
        await client.query(
            `UPDATE verification_documents
                SET status=$1, rejection_note=$2
              WHERE verification_id=$3`,
            [status, rejectionNote ?? null, verificationId]
        );
    }

    async findVerificationDocumentForAdmin(verificationId, documentId, client = this.db) {
        const result = await client.query(
            `SELECT vd.*, sv.seller_id
               FROM verification_documents vd
               JOIN seller_verifications sv ON sv.id = vd.verification_id
              WHERE vd.verification_id = $1 AND vd.id = $2`,
            [verificationId, documentId]
        );
        return result.rows[0] ?? null;
    }

    async listVerifications(status = null, client = this.db) {
        let query = `SELECT * FROM seller_verifications`;
        const params = [];
        if (status) {
            query += ` WHERE status = $1`;
            params.push(status);
        }
        query += ` ORDER BY submission_date DESC`;
        const result = await client.query(query, params);
        return result.rows;
    }

    async getAdminVerificationDetail(verificationId, client = this.db) {
        const [verificationResult, documentsResult, logsResult] = await Promise.all([
            client.query(
                `SELECT sv.*, u.name as seller_name, u.email as seller_email
                 FROM seller_verifications sv
                 JOIN users u ON sv.seller_id = u.id
                 WHERE sv.id = $1`,
                [verificationId]
            ),
            client.query(
                `SELECT * FROM verification_documents WHERE verification_id = $1`,
                [verificationId]
            ),
            client.query(
                `SELECT * FROM verification_logs
                 WHERE verification_id = $1
                 ORDER BY created_at DESC`,
                [verificationId]
            ),
        ]);
        return {
            verification: verificationResult.rows[0] ?? null,
            documents: documentsResult.rows,
            logs: logsResult.rows,
        };
    }

    async getVerificationLogs(verificationId, client = this.db) {
        const result = await client.query(
            `SELECT * FROM verification_logs
             WHERE verification_id = $1
             ORDER BY created_at DESC`,
            [verificationId]
        );
        return result.rows;
    }

    async updateVerificationStatus(
        verificationId,
        status,
        reviewedBy = null,
        rejectionReason = null,
        suspensionReason = null,
        reinstatementReason = null,
        client = this.db
    ) {
        const result = await client.query(
            `UPDATE seller_verifications
             SET status = $1,
                 reviewed_by = $2,
                 review_date = NOW(),
                 rejection_reason = $3,
                 suspension_reason = $4,
                 reinstatement_reason = $5,
                 updated_at = NOW()
             WHERE id = $6
             RETURNING *`,
            [
                status,
                reviewedBy,
                rejectionReason,
                suspensionReason,
                reinstatementReason,
                verificationId,
            ]
        );
        return result.rows[0] ?? null;
    }

    async deleteVerificationDocuments(verificationId, client = this.db) {
        await client.query(
            `DELETE FROM verification_documents WHERE verification_id = $1`,
            [verificationId]
        );
    }

    async getSellerForTrustCalc(sellerId, client = this.db) {
        const result = await client.query(
            `SELECT id, created_at, verification_status, response_time_avg, avg_rating, role
             FROM users WHERE id = $1`,
            [sellerId]
        );
        return result.rows[0] ?? null;
    }

    async getSellerOrderMetrics(sellerId, client = this.db) {
        const result = await client.query(
            `SELECT DISTINCT o.id, o.status, o.estimated_delivery_date, o.updated_at
             FROM orders o
             JOIN order_items oi ON o.id = oi.order_id
             WHERE oi.seller_id = $1`,
            [sellerId]
        );
        return result.rows;
    }

    async getSellerDisputeMetrics(sellerId, client = this.db) {
        const result = await client.query(
            `SELECT COUNT(DISTINCT d.id) FILTER (WHERE d.status IN ('RESOLVED', 'CLOSED'))::int AS resolved_count,
                    COUNT(DISTINCT d.id) FILTER (WHERE d.status NOT IN ('RESOLVED', 'CLOSED'))::int AS unresolved_count
             FROM disputes d
             WHERE d.seller_id = $1`,
            [sellerId]
        );
        return result.rows[0] ?? null;
    }

    async getSellerDisputeCount(sellerId, client = this.db) {
        const result = await client.query(
            `SELECT COUNT(DISTINCT d.id)::int AS count
             FROM disputes d
             JOIN orders o ON d.order_id = o.id
             JOIN order_items oi ON o.id = oi.order_id
             WHERE oi.seller_id = $1`,
            [sellerId]
        );
        return result.rows[0]?.count ?? 0;
    }

    async upsertTrustScore(data, client = this.db) {
        const result = await client.query(
            `INSERT INTO trust_scores (
                seller_id, score, category, verification_score, account_age_score,
                order_completion_score, delivery_success_score, customer_rating_score,
                dispute_history_score, refund_frequency_score, response_time_score,
                cancellation_rate_score, last_calculated_at
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW())
            ON CONFLICT (seller_id)
            DO UPDATE SET
                score = EXCLUDED.score,
                category = EXCLUDED.category,
                verification_score = EXCLUDED.verification_score,
                account_age_score = EXCLUDED.account_age_score,
                order_completion_score = EXCLUDED.order_completion_score,
                delivery_success_score = EXCLUDED.delivery_success_score,
                customer_rating_score = EXCLUDED.customer_rating_score,
                dispute_history_score = EXCLUDED.dispute_history_score,
                refund_frequency_score = EXCLUDED.refund_frequency_score,
                response_time_score = EXCLUDED.response_time_score,
                cancellation_rate_score = EXCLUDED.cancellation_rate_score,
                last_calculated_at = NOW(),
                updated_at = NOW()
            RETURNING *`,
            [
                data.sellerId,
                data.score,
                data.category,
                data.verificationScore,
                data.accountAgeScore,
                data.orderCompletionScore,
                data.deliverySuccessScore,
                data.customerRatingScore,
                data.disputeHistoryScore,
                data.refundFrequencyScore,
                data.responseTimeScore,
                data.cancellationRateScore,
            ]
        );
        return result.rows[0];
    }

    async getPreviousTrustScore(sellerId, client = this.db) {
        const result = await client.query(
            `SELECT score, category FROM trust_scores WHERE seller_id = $1`,
            [sellerId]
        );
        return result.rows[0] ?? null;
    }

    async insertTrustScoreHistory(data, client = this.db) {
        const result = await client.query(
            `INSERT INTO trust_score_history (
                id, seller_id, previous_score, new_score, previous_category, new_category,
                change_reason, triggered_by
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
            RETURNING *`,
            [
                data.id,
                data.sellerId,
                data.previousScore,
                data.newScore,
                data.previousCategory,
                data.newCategory,
                data.changeReason,
                data.triggeredBy,
            ]
        );
        return result.rows[0];
    }

    async updateUserTrustDenorm(sellerId, score, category, client = this.db) {
        const result = await client.query(
            `UPDATE users
             SET trust_score = $1, trust_category = $2, updated_at = NOW()
             WHERE id = $3
             RETURNING *`,
            [score, category, sellerId]
        );
        return result.rows[0] ?? null;
    }

    async getTrustScoreRow(sellerId, client = this.db) {
        const result = await client.query(
            `SELECT * FROM trust_scores WHERE seller_id = $1`,
            [sellerId]
        );
        return result.rows[0] ?? null;
    }

    async getTrustScoreWithBadgesAndHistory(sellerId, client = this.db) {
        const [scoreResult, badgesResult, historyResult] = await Promise.all([
            client.query(
                `SELECT * FROM trust_scores WHERE seller_id = $1`,
                [sellerId]
            ),
            client.query(
                `SELECT * FROM seller_badges WHERE seller_id = $1 AND is_active = TRUE`,
                [sellerId]
            ),
            client.query(
                `SELECT * FROM trust_score_history
                 WHERE seller_id = $1
                 ORDER BY created_at DESC
                 LIMIT 20`,
                [sellerId]
            ),
        ]);
        return {
            trustScore: scoreResult.rows[0] ?? null,
            badges: badgesResult.rows,
            history: historyResult.rows,
        };
    }

    async getSellerBadgeData(sellerId, client = this.db) {
        const [userResult, scoreResult, ordersResult] = await Promise.all([
            client.query(
                `SELECT created_at, verification_status, response_time_avg, avg_rating
                 FROM users WHERE id = $1 AND role = 'seller'`,
                [sellerId]
            ),
            client.query(
                `SELECT score FROM trust_scores WHERE seller_id = $1`,
                [sellerId]
            ),
            client.query(
                `SELECT COUNT(DISTINCT o.id)::int AS count
                 FROM orders o
                 JOIN order_items oi ON o.id = oi.order_id
                 WHERE oi.seller_id = $1 AND o.status IN ('COMPLETED', 'HANDOVER_VERIFIED')`,
                [sellerId]
            ),
        ]);
        return {
            user: userResult.rows[0] ?? null,
            trustScore: scoreResult.rows[0]?.score ?? 50,
            totalOrders: ordersResult.rows[0]?.count ?? 0,
        };
    }

    async getActiveBadges(sellerId, client = this.db) {
        const result = await client.query(
            `SELECT * FROM seller_badges WHERE seller_id = $1 AND is_active = TRUE`,
            [sellerId]
        );
        return result.rows;
    }

    async upsertBadge(data, client = this.db) {
        const result = await client.query(
            `INSERT INTO seller_badges (
                seller_id, badge_type, criteria_snapshot, is_active, awarded_at
            ) VALUES ($1, $2, $3, TRUE, NOW())
            ON CONFLICT (seller_id, badge_type)
            DO UPDATE SET is_active = TRUE, awarded_at = NOW(), criteria_snapshot = $3
            RETURNING *`,
            [data.sellerId, data.badgeType, data.criteriaSnapshot]
        );
        return result.rows[0];
    }

    async revokeBadge(sellerId, badgeType, client = this.db) {
        const result = await client.query(
            `UPDATE seller_badges
             SET is_active = FALSE, expires_at = NOW()
             WHERE seller_id = $1 AND badge_type = $2
             RETURNING *`,
            [sellerId, badgeType]
        );
        return result.rows[0] ?? null;
    }

    async findOpenRiskFlag(sellerId, flagType, client = this.db) {
        const result = await client.query(
            `SELECT id FROM seller_risk_flags
             WHERE seller_id = $1 AND flag_type = $2 AND status = 'OPEN'`,
            [sellerId, flagType]
        );
        return result.rows[0] ?? null;
    }

    async insertRiskFlag(data, client = this.db) {
        const result = await client.query(
            `INSERT INTO seller_risk_flags (
                seller_id, flag_type, severity, description, status
            ) VALUES ($1, $2, $3, $4, 'OPEN')
            RETURNING *`,
            [data.sellerId, data.flagType, data.severity, data.description]
        );
        return result.rows[0];
    }
}

module.exports = { VerificationRepository };
