'use strict';

class EscrowRepository {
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

    // --- Transactional Queries (accepting transaction client) ---

    async ensureSellerWallet(client, walletId, sellerId) {
        await client.query(
            `INSERT INTO seller_wallets (id, seller_id)
             VALUES ($1, $2)
             ON CONFLICT (seller_id) DO NOTHING`,
            [walletId, sellerId]
        );
    }

    async getWalletForUpdate(client, sellerId) {
        const result = await client.query(
            `SELECT *
               FROM seller_wallets
              WHERE seller_id = $1
              FOR UPDATE`,
            [sellerId]
        );
        return result.rows[0];
    }

    async getEscrowPaymentForUpdate(client, orderId, sellerId) {
        const result = await client.query(
            `SELECT *
               FROM escrow_payments
              WHERE order_id = $1
                AND seller_id = $2
              FOR UPDATE`,
            [orderId, sellerId]
        );
        return result.rows[0] ?? null;
    }

    async getReviewTimerForUpdate(client, orderId) {
        const result = await client.query(
            'SELECT * FROM escrow_review_timers WHERE order_id = $1 FOR UPDATE',
            [orderId]
        );
        return result.rows[0] ?? null;
    }

    async getLatestDeliveredAt(client, orderId) {
        const result = await client.query(
            `SELECT COALESCE(MAX(created_at), (SELECT updated_at FROM orders WHERE id = $1)) AS delivered_at
               FROM order_tracking WHERE order_id = $1 AND status = 'DELIVERED'`,
            [orderId]
        );
        return result.rows[0]?.delivered_at ?? null;
    }

    async saveReviewTimer(client, { orderId, remainingSeconds, runningSince = null, pausedAt = null, completedAt = null }) {
        await client.query(
            `INSERT INTO escrow_review_timers (order_id, remaining_seconds, running_since, paused_at, completed_at, updated_at)
             VALUES ($1, $2, $3, $4, $5, NOW())
             ON CONFLICT (order_id) DO UPDATE
               SET remaining_seconds = EXCLUDED.remaining_seconds,
                   running_since = EXCLUDED.running_since,
                   paused_at = EXCLUDED.paused_at,
                   completed_at = EXCLUDED.completed_at,
                   updated_at = NOW()`,
            [orderId, remainingSeconds, runningSince, pausedAt, completedAt]
        );
    }

    async hasActiveEscrowFreezes(client, orderId) {
        const result = await client.query(
            "SELECT EXISTS (SELECT 1 FROM escrow_freezes WHERE order_id = $1 AND status = 'FROZEN') AS active",
            [orderId]
        );
        return Boolean(result.rows[0]?.active);
    }

    async getOrderSellers(client, orderId) {
        const result = await client.query(
            `SELECT oi.seller_id,
                    SUM(oi.quantity * oi.price)::numeric(14,2) AS amount
               FROM order_items oi
              WHERE oi.order_id = $1
              GROUP BY oi.seller_id`,
            [orderId]
        );
        return result.rows.map((row) => ({
            sellerId: row.seller_id,
            amount: row.amount
        }));
    }

    async appendEscrowAudit(client, { id, userId, action, orderId, amount, ip, userAgent, metadata }) {
        await client.query(
            `INSERT INTO audit_trail (id, user_id, action, order_id, amount, ip_address, user_agent, metadata)
             VALUES ($1, $2, $3, $4, $5, $6::inet, $7, $8::jsonb)`,
            [
                id,
                userId ?? null,
                action,
                orderId ?? null,
                amount == null ? null : String(amount),
                ip ?? null,
                userAgent ?? null,
                JSON.stringify(metadata ?? {})
            ]
        );
    }

    async appendEscrowLedger(client, { id, orderId, sellerId, buyerId, transactionType, amount, balanceBefore, balanceAfter, referenceId, notes, performedBy, ip, userAgent }) {
        await client.query(
            `INSERT INTO escrow_ledger
              (id, order_id, seller_id, buyer_id, transaction_type, amount, balance_before, balance_after, reference_id, notes, performed_by, ip_address, user_agent)
             VALUES ($1, $2, $3, $4, $5, $6::numeric, $7::numeric, $8::numeric, $9, $10, $11, $12::inet, $13)`,
            [
                id,
                orderId ?? null,
                sellerId ?? null,
                buyerId ?? null,
                transactionType,
                String(amount),
                String(balanceBefore),
                String(balanceAfter),
                referenceId ?? null,
                notes ?? null,
                performedBy ?? null,
                ip ?? null,
                userAgent ?? null
            ]
        );
    }

    async updateWalletHeldBalance(client, sellerId, heldAfter, heldBefore) {
        await client.query(
            `UPDATE seller_wallets
                SET held_balance = $1::numeric,
                    updated_at = NOW()
              WHERE seller_id = $2
                AND held_balance >= $3::numeric`,
            [String(heldAfter), sellerId, String(heldBefore)]
        );
    }

    async updateWalletReleased(client, sellerId, heldAfter, availableAfter, releasedAfter, releaseAmount) {
        await client.query(
            `UPDATE seller_wallets
                SET held_balance = $1::numeric,
                    available_balance = $2::numeric,
                    released_balance = $3::numeric,
                    updated_at = NOW()
              WHERE seller_id = $4
                AND held_balance >= $5::numeric`,
            [String(heldAfter), String(availableAfter), String(releasedAfter), sellerId, String(releaseAmount)]
        );
    }

    async updateWalletRefunded(client, sellerId, heldAfter, refundedAfter, refundAmount) {
        await client.query(
            `UPDATE seller_wallets
                SET held_balance = $1::numeric,
                    refunded_balance = $2::numeric,
                    updated_at = NOW()
              WHERE seller_id = $3
                AND held_balance >= $4::numeric`,
            [String(heldAfter), String(refundedAfter), sellerId, String(refundAmount)]
        );
    }

    async updateWalletAdjustment(client, sellerId, heldAfter) {
        await client.query(
            `UPDATE seller_wallets
                SET held_balance = $1::numeric,
                    updated_at = NOW()
              WHERE seller_id = $2
                AND held_balance >= 0`,
            [String(heldAfter), sellerId]
        );
    }

    async insertEscrowPayment(client, { id, orderId, sellerId, buyerId, amount }) {
        await client.query(
            `INSERT INTO escrow_payments
              (id, order_id, seller_id, buyer_id, amount, financial_state)
             VALUES ($1, $2, $3, $4, $5::numeric, 'HELD')`,
            [id, orderId, sellerId, buyerId, String(amount)]
        );
    }

    async updateEscrowPaymentState(client, orderId, sellerId, state) {
        await client.query(
            `UPDATE escrow_payments
                SET financial_state = $1,
                    updated_at = NOW()
              WHERE order_id = $2
                AND seller_id = $3`,
            [state, orderId, sellerId]
        );
    }

    async updateEscrowPaymentRefunded(client, orderId, sellerId, state, refundedAmount) {
        await client.query(
            `UPDATE escrow_payments
                SET financial_state = $1,
                    refunded_amount = $2::numeric,
                    updated_at = NOW()
              WHERE order_id = $3
                AND seller_id = $4`,
            [state, String(refundedAmount), orderId, sellerId]
        );
    }

    async updateEscrowPaymentAmount(client, orderId, sellerId, amount) {
        await client.query(
            `UPDATE escrow_payments
                SET amount = $1::numeric,
                    updated_at = NOW()
              WHERE order_id = $2
                AND seller_id = $3`,
            [String(amount), orderId, sellerId]
        );
    }

    async getCompletedSettlement(client, orderId, sellerId) {
        const result = await client.query(
            `SELECT id
               FROM settlement_releases
              WHERE order_id = $1
                AND seller_id = $2
                AND status = 'COMPLETED'`,
            [orderId, sellerId]
        );
        return result.rows[0] ?? null;
    }

    async insertSettlementRelease(client, { id, orderId, sellerId, amount, releaseMethod }) {
        const result = await client.query(
            `INSERT INTO settlement_releases
              (id, order_id, seller_id, amount, release_method, status, released_at)
             VALUES ($1, $2, $3, $4::numeric, $5, 'COMPLETED', NOW())
             ON CONFLICT DO NOTHING
             RETURNING *`,
            [id, orderId, sellerId, String(amount), releaseMethod]
        );
        return result.rows[0] ?? null;
    }

    async findSettlementRelease(client, orderId, sellerId) {
        const result = await client.query(
            `SELECT * FROM settlement_releases WHERE order_id=$1 AND seller_id=$2 AND status='COMPLETED'`,
            [orderId, sellerId]
        );
        return result.rows[0] ?? null;
    }

    async insertEscrowRefund(client, { id, orderId, sellerId, amount, refundType, reason, performedBy }) {
        await client.query(
            `INSERT INTO escrow_refunds
              (id, order_id, seller_id, amount, refund_type, status, reason, performed_by)
             VALUES ($1, $2, $3, $4::numeric, $5, 'COMPLETED', $6, $7)`,
            [id, orderId, sellerId, String(amount), refundType, reason ?? null, performedBy ?? null]
        );
    }

    async insertEscrowFreeze(client, { id, orderId, sellerId, reason, performedBy }) {
        await client.query(
            `INSERT INTO escrow_freezes
              (id, order_id, seller_id, status, reason, performed_by)
             VALUES ($1, $2, $3, 'FROZEN', $4, $5)
             ON CONFLICT DO NOTHING`,
            [id, orderId, sellerId, reason ?? null, performedBy ?? null]
        );
    }

    async resolveEscrowFreeze(client, { orderId, sellerId, resolvedBy }) {
        const result = await client.query(
            `UPDATE escrow_freezes
                SET status = 'RESOLVED',
                    resolved_at = NOW(),
                    resolved_by = $3
              WHERE order_id = $1
                AND seller_id = $2
                AND status = 'FROZEN'
              RETURNING *`,
            [orderId, sellerId, resolvedBy ?? null]
        );
        return result.rows[0] ?? null;
    }

    async insertEscrowAdjustment(client, { id, orderId, sellerId, amount, direction, reason, performedBy }) {
        await client.query(
            `INSERT INTO escrow_adjustments
              (id, order_id, seller_id, amount, direction, reason, performed_by)
             VALUES ($1, $2, $3, $4::numeric, $5, $6, $7)`,
            [id, orderId, sellerId, String(amount), direction, reason ?? null, performedBy ?? null]
        );
    }

    async getUnreleasedPaymentsCount(client, orderId) {
        const result = await client.query(
            `SELECT COUNT(*)::int AS count
               FROM escrow_payments
              WHERE order_id = $1
                AND financial_state <> 'RELEASED'`,
            [orderId]
        );
        return parseInt(result.rows[0]?.count ?? 0, 10);
    }

    async getUnsettledPaymentsCount(client, orderId) {
        const result = await client.query(
            `SELECT COUNT(*)::int AS count
               FROM escrow_payments
              WHERE order_id = $1
                AND financial_state NOT IN ('REFUNDED','PARTIALLY_REFUNDED')`,
            [orderId]
        );
        return parseInt(result.rows[0]?.count ?? 0, 10);
    }

    async updateOrderStatus(client, orderId, status) {
        await client.query('UPDATE orders SET status = $1, version = version + 1, updated_at = NOW() WHERE id = $2', [status, orderId]);
    }

    async findOrderById(client, orderId) {
        const result = await client.query('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [orderId]);
        return result.rows[0] ?? null;
    }

    async getOrderEscrowPaymentsForUpdate(client, orderId) {
        const result = await client.query(
            `SELECT seller_id, financial_state, amount, refunded_amount
               FROM escrow_payments
              WHERE order_id = $1
              ORDER BY seller_id
              FOR UPDATE`,
            [orderId]
        );
        return result.rows;
    }

    // --- Read-only queries (using this.db) ---

    async loadSellerWallet(sellerId) {
        const result = await this.db.query(
            `SELECT *
               FROM seller_wallets
              WHERE seller_id = $1`,
            [sellerId]
        );
        return result.rows[0] ?? null;
    }

    async loadSellerEscrowActivity(sellerId, filters = {}) {
        const where = ['el.seller_id = $1'];
        const params = [sellerId];
        let idx = 2;

        if (filters.type && filters.type !== 'ALL') {
            const typeMap = {
                HELD: 'PAYMENT_HELD',
                RELEASED: 'RELEASE',
                REFUNDED: 'REFUND',
                'PARTIAL_REFUND': 'PARTIAL_REFUND',
            };
            where.push(`transaction_type = $${idx}`);
            params.push(typeMap[filters.type] ?? filters.type);
            idx += 1;
        }

        const requestedLimit = parseInt(filters.limit ?? '100', 10);
        const limit = Math.min(Math.max(Number.isFinite(requestedLimit) ? requestedLimit : 100, 1), 500);
        params.push(limit);

        const result = await this.db.query(
            `SELECT el.*,
                    ep.financial_state,
                    sr.status AS settlement_status,
                    sr.released_at AS settlement_released_at
               FROM escrow_ledger el
               LEFT JOIN escrow_payments ep ON ep.order_id = el.order_id AND ep.seller_id = el.seller_id
               LEFT JOIN settlement_releases sr ON sr.id::text = el.reference_id
              WHERE ${where.join(' AND ')}
              ORDER BY el.created_at DESC
              LIMIT $${idx}`,
            params
        );

        return result.rows;
    }

    async loadSellerPendingSettlements(sellerId, autoReleaseHours) {
        const result = await this.db.query(
            `SELECT ep.order_id,
                    ep.seller_id,
                    ep.amount,
                    ep.financial_state,
                    o.status AS order_status,
                    COALESCE(delivery.delivered_at, o.updated_at) AS delivered_at,
                    CASE
                      WHEN ert.completed_at IS NOT NULL THEN ert.completed_at
                      WHEN ert.paused_at IS NOT NULL THEN NOW() + (ert.remaining_seconds * INTERVAL '1 second')
                      WHEN ert.order_id IS NOT NULL THEN ert.running_since + (ert.remaining_seconds * INTERVAL '1 second')
                      ELSE COALESCE(delivery.delivered_at, o.updated_at) + ($1::text || ' hours')::interval
                    END AS expected_finance_review_at,
                    sr.status AS settlement_status,
                    sr.released_at
               FROM escrow_payments ep
               JOIN orders o ON o.id = ep.order_id
               LEFT JOIN LATERAL (
                 SELECT MAX(ot.created_at) AS delivered_at
                   FROM order_tracking ot
                  WHERE ot.order_id = o.id AND ot.status = 'DELIVERED'
               ) delivery ON TRUE
               LEFT JOIN escrow_review_timers ert ON ert.order_id = o.id
               LEFT JOIN settlement_releases sr ON sr.order_id = ep.order_id AND sr.seller_id = ep.seller_id AND sr.status = 'COMPLETED'
              WHERE ep.seller_id = $2
                AND ep.financial_state IN ('HELD', 'PENDING_RELEASE', 'PARTIALLY_REFUNDED', 'FROZEN')
                AND UPPER(COALESCE(o.payment_method, '')) <> 'COD'
                AND o.status IN ('DELIVERED', 'HANDOVER_VERIFIED')
              ORDER BY expected_finance_review_at ASC`,
            [String(autoReleaseHours), sellerId]
        );
        return result.rows;
    }

    async loadAdminSettlements(filters = {}) {
        const where = [];
        const params = [];
        let idx = 1;

        if (filters.status && filters.status !== 'ALL') {
            where.push(`sr.status = $${idx}`);
            params.push(filters.status);
            idx += 1;
        }
        if (filters.orderId) {
            where.push(`sr.order_id = $${idx}`);
            params.push(filters.orderId);
            idx += 1;
        }
        if (filters.sellerId) {
            where.push(`sr.seller_id = $${idx}`);
            params.push(filters.sellerId);
            idx += 1;
        }

        const requestedLimit = parseInt(filters.limit ?? '200', 10);
        const limit = Math.min(Math.max(Number.isFinite(requestedLimit) ? requestedLimit : 200, 1), 500);
        params.push(limit);

        const result = await this.db.query(
            `SELECT sr.*,
                    u.name AS seller_name
               FROM settlement_releases sr
               JOIN users u ON u.id = sr.seller_id
              ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
              ORDER BY sr.created_at DESC
              LIMIT $${idx}`,
            params
        );

        return result.rows;
    }

    async loadAdminEscrowOverviewBalances() {
        const result = await this.db.query(
            `SELECT
                COALESCE(SUM(held_balance), 0)::numeric(14,2) AS total_held_funds,
                COALESCE(SUM(available_balance), 0)::numeric(14,2) AS total_available_funds,
                COALESCE(SUM(released_balance), 0)::numeric(14,2) AS total_released_funds,
                COALESCE(SUM(refunded_balance), 0)::numeric(14,2) AS total_refunded_funds
               FROM seller_wallets`
        );
        return result.rows[0];
    }

    async loadAdminEscrowOverviewPending() {
        const result = await this.db.query(
            `SELECT COUNT(*)::int AS count,
                    COALESCE(SUM(ep.amount), 0)::numeric(14,2) AS amount
               FROM escrow_payments ep
               JOIN orders o ON o.id = ep.order_id
              WHERE ep.financial_state IN ('HELD', 'PENDING_RELEASE', 'FROZEN')
                AND UPPER(COALESCE(o.payment_method, '')) <> 'COD'
                AND o.status IN ('DELIVERED', 'HANDOVER_VERIFIED')`
        );
        return result.rows[0];
    }

    async loadAdminEscrowReleaseQueue() {
        const result = await this.db.query(
            `SELECT o.id AS order_id,
                    o.status AS order_status,
                    o.created_at,
                    COALESCE(NULLIF(buyer.name, ''), NULLIF(buyer.email, ''), '—') AS buyer_name,
                    SUM(GREATEST(ep.amount - ep.refunded_amount, 0))::numeric(14,2) AS releasable_amount,
                    CASE WHEN BOOL_OR(ep.financial_state = 'FROZEN') THEN 'FROZEN'
                         ELSE 'HELD' END AS escrow_state
               FROM orders o
               JOIN escrow_payments ep ON ep.order_id = o.id
               LEFT JOIN users buyer ON buyer.id = o.buyer_id
              WHERE o.status = 'HANDOVER_VERIFIED'
                AND UPPER(COALESCE(o.payment_method, '')) <> 'COD'
                AND ep.financial_state IN ('HELD', 'PENDING_RELEASE', 'PARTIALLY_REFUNDED', 'FROZEN')
              GROUP BY o.id, o.status, o.created_at, buyer.name, buyer.email
              ORDER BY o.created_at ASC
              LIMIT 200`
        );
        return result.rows;
    }

    async loadAdminEscrowOverviewFrozen() {
        const result = await this.db.query(
            `SELECT COUNT(*)::int AS count,
                    COALESCE(SUM(ep.amount), 0)::numeric(14,2) AS amount
               FROM escrow_payments ep
              WHERE ep.financial_state = 'FROZEN'`
        );
        return result.rows[0];
    }

    async loadAdminEscrowOverviewBreakdown() {
        const result = await this.db.query(
            `SELECT u.id,
                    COALESCE(NULLIF(u.store_name, ''), u.name) AS seller_name,
                    u.email,
                    sw.available_balance,
                    sw.held_balance,
                    sw.released_balance,
                    sw.refunded_balance
               FROM seller_wallets sw
               JOIN users u ON u.id = sw.seller_id
              ORDER BY sw.held_balance DESC, sw.released_balance DESC
              LIMIT 50`
        );
        return result.rows;
    }

    async loadAdminEscrowLedger(filters = {}) {
        const where = [];
        const params = [];
        let idx = 1;

        if (filters.orderId) {
            where.push(`el.order_id = $${idx}`);
            params.push(filters.orderId);
            idx += 1;
        }
        if (filters.type && filters.type !== 'ALL') {
            where.push(`el.transaction_type = $${idx}`);
            params.push(filters.type);
            idx += 1;
        }
        if (filters.sellerId) {
            where.push(`el.seller_id = $${idx}`);
            params.push(filters.sellerId);
            idx += 1;
        }

        const requestedLimit = parseInt(filters.limit ?? '200', 10);
        const limit = Math.min(Math.max(Number.isFinite(requestedLimit) ? requestedLimit : 200, 1), 500);
        params.push(limit);

        const result = await this.db.query(
            `SELECT el.*,
                    u.name AS performed_by_name,
                    COALESCE(NULLIF(buyer.name, ''), NULLIF(buyer.email, ''), '—') AS buyer_name,
                    COALESCE(NULLIF(seller.store_name, ''), NULLIF(seller.name, ''), NULLIF(seller.email, ''), '—') AS seller_name,
                    ep.financial_state
               FROM escrow_ledger el
               LEFT JOIN users u ON u.id = el.performed_by
               LEFT JOIN users buyer ON buyer.id = el.buyer_id
               LEFT JOIN users seller ON seller.id = el.seller_id
               LEFT JOIN escrow_payments ep ON ep.order_id = el.order_id AND ep.seller_id = el.seller_id
              ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
              ORDER BY el.created_at DESC
              LIMIT $${idx}`,
            params
        );

        return result.rows;
    }

    async loadAdminEscrowMonitoringLargeTransactions(threshold) {
        const result = await this.db.query(
            `SELECT el.*,
                    u.name AS performed_by_name,
                    seller.store_name AS seller_name
               FROM escrow_ledger el
               LEFT JOIN users u ON u.id = el.performed_by
               LEFT JOIN users seller ON seller.id = el.seller_id
              WHERE el.amount >= $1
              ORDER BY el.created_at DESC
              LIMIT 100`,
            [String(threshold)]
        );
        return result.rows;
    }

    async loadAdminEscrowMonitoringRefundRates() {
        const result = await this.db.query(
            `SELECT seller.id AS seller_id,
                    COALESCE(NULLIF(seller.store_name, ''), seller.name) AS seller_name,
                    COALESCE(SUM(CASE WHEN el.transaction_type IN ('REFUND', 'PARTIAL_REFUND') THEN el.amount ELSE 0 END), 0)::numeric(14,2) AS refunded_amount,
                    COALESCE(SUM(CASE WHEN el.transaction_type IN ('PAYMENT_HELD', 'RELEASE') THEN el.amount ELSE 0 END), 0)::numeric(14,2) AS gross_amount
               FROM seller_wallets sw
               JOIN users seller ON seller.id = sw.seller_id
               LEFT JOIN escrow_ledger el ON el.seller_id = sw.seller_id
              GROUP BY seller.id
              HAVING COALESCE(SUM(CASE WHEN el.transaction_type IN ('PAYMENT_HELD', 'RELEASE') THEN el.amount ELSE 0 END), 0) > 0
              ORDER BY refunded_amount DESC
              LIMIT 50`
        );
        return result.rows;
    }

    async loadAdminEscrowMonitoringSellerIssues() {
        const result = await this.db.query(
            `SELECT srf.*,
                    COALESCE(NULLIF(u.store_name, ''), u.name) AS seller_name
               FROM seller_risk_flags srf
               JOIN users u ON u.id = srf.seller_id
              WHERE srf.status IN ('OPEN', 'INVESTIGATING')
              ORDER BY CASE srf.severity WHEN 'CRITICAL' THEN 1 WHEN 'HIGH' THEN 2 WHEN 'MEDIUM' THEN 3 ELSE 4 END,
                       srf.created_at DESC
              LIMIT 100`
        );
        return result.rows;
    }

    async loadAdminEscrowMonitoringHighRiskAccounts() {
        const result = await this.db.query(
            `SELECT id,
                    name,
                    email,
                    role,
                    trust_score,
                    trust_category,
                    verification_status,
                    created_at
               FROM users
              WHERE trust_category = 'HIGH_RISK'
                 OR verification_status = 'SUSPENDED'
              ORDER BY created_at DESC
              LIMIT 100`
        );
        return result.rows;
    }

    async loadSellerEscrowReportsActivity(sellerId, periodFilter, periodParams) {
        const result = await this.db.query(
            `SELECT
                COALESCE(SUM(CASE WHEN el.transaction_type = 'RELEASE' THEN el.amount ELSE 0 END), 0)::numeric(14,2) AS released_funds,
                COALESCE(SUM(CASE WHEN el.transaction_type IN ('REFUND', 'PARTIAL_REFUND') THEN el.amount ELSE 0 END), 0)::numeric(14,2) AS refund_totals,
                COALESCE(SUM(CASE WHEN el.transaction_type = 'PAYMENT_HELD' THEN el.amount ELSE 0 END), 0)::numeric(14,2) AS gross_volume,
                COUNT(*)::int AS transaction_count
               FROM escrow_ledger el
              WHERE el.seller_id = $1 ${periodFilter}`,
            periodParams
        );
        return result.rows[0];
    }

    async loadAdminEscrowReportsMetrics(periodFilter, params) {
        const result = await this.db.query(
            `SELECT
                COALESCE(SUM(CASE WHEN el.transaction_type = 'PAYMENT_HELD' THEN el.amount ELSE 0 END), 0)::numeric(14,2) AS gross_marketplace_volume,
                COALESCE(SUM(CASE WHEN el.transaction_type = 'RELEASE' THEN el.amount ELSE 0 END), 0)::numeric(14,2) AS total_released_funds,
                COALESCE(SUM(CASE WHEN el.transaction_type IN ('REFUND', 'PARTIAL_REFUND') THEN el.amount ELSE 0 END), 0)::numeric(14,2) AS refund_volume,
                COUNT(*)::int AS transaction_count
               FROM escrow_ledger el
              ${periodFilter}`,
            params
        );
        return result.rows[0];
    }

    async loadAdminEscrowReportsSettlementMetrics(safeMonth, params) {
        const result = await this.db.query(
            `SELECT
                COUNT(*)::int AS settlement_count,
                COALESCE(AVG(EXTRACT(EPOCH FROM (sr.released_at - o.updated_at)) / 3600), 0)::numeric(14,2) AS avg_release_hours
               FROM settlement_releases sr
               JOIN orders o ON o.id = sr.order_id
              ${safeMonth ? 'WHERE sr.released_at >= $1::timestamptz AND sr.released_at < $2::timestamptz' : ''}`,
            params
        );
        return result.rows[0];
    }

    async loadAdminAuditTrail(limit) {
        const result = await this.db.query(
            `SELECT at.*,
                    u.name AS user_name
               FROM audit_trail at
               LEFT JOIN users u ON u.id = at.user_id
              ORDER BY at.created_at DESC
              LIMIT $1`,
            [limit]
        );
        return result.rows;
    }
}

module.exports = { EscrowRepository };
