'use strict';

const { EscrowService } = require('../../../backend/src/services/EscrowService.cjs');
const { BuyerService } = require('../../../backend/src/services/BuyerService.cjs');
const { DisputeService } = require('../../../backend/src/services/DisputeService.cjs');
const { createReleaseEscrowJob } = require('../../../backend/jobs/escrowRelease.cjs');

function clone(value) {
    return JSON.parse(JSON.stringify(value));
}

function money(value) {
    return Math.round(Number(value ?? 0) * 100) / 100;
}

function paymentKey(orderId, sellerId) {
    return `${orderId}:${sellerId}`;
}

function createInitialState() {
    return {
        orders: {},
        orderItems: [],
        wallets: {},
        payments: {},
        ledger: [],
        audit: [],
        settlements: [],
        refunds: [],
        freezes: [],
        reviewTimers: {},
        adjustments: [],
        disputes: {},
        disputeResolutions: [],
        disputeAppeals: [],
        handoverTokens: {},
        buyerRiskFlags: [],
        trustScores: {},
        trackingEvents: [],
        redisDeletes: [],
        emittedEvents: [],
    };
}

class FinancialHarness {
    constructor() {
        this.state = createInitialState();
        this.idCounter = 0;
        this.lock = Promise.resolve();
    }

    uuid(prefix = 'id') {
        this.idCounter += 1;
        return `${prefix}-${String(this.idCounter).padStart(4, '0')}`;
    }

    reset() {
        this.state = createInitialState();
        this.idCounter = 0;
    }

    seedOrder({
        orderId = 'ORD-FIN-1',
        buyerId = 'buyer-1',
        sellerId = 'seller-1',
        amount = 1000,
        status = 'PAYMENT_HELD',
        updatedAt = new Date('2026-07-20T00:00:00.000Z').toISOString(),
    } = {}) {
        this.state.orders[orderId] = {
            id: orderId,
            buyer_id: buyerId,
            status,
            version: 0,
            updated_at: updatedAt,
            estimated_delivery_date: null,
            total: amount,
        };
        this.state.orderItems.push({
            id: this.uuid('item'),
            order_id: orderId,
            seller_id: sellerId,
            quantity: 1,
            price: amount,
        });
        if (status === 'DELIVERED') {
            this.state.trackingEvents.push({
                id: this.uuid('tracking'),
                orderId,
                status: 'DELIVERED',
                created_at: updatedAt,
            });
        }
        return this.state.orders[orderId];
    }

    async withTransaction(work) {
        let releaseLock;
        const previousLock = this.lock;
        this.lock = new Promise((resolve) => {
            releaseLock = resolve;
        });
        await previousLock;

        const snapshot = clone(this.state);
        const client = this.createClient();
        try {
            const result = await work(client);
            return result;
        } catch (err) {
            this.state = snapshot;
            throw err;
        } finally {
            releaseLock();
        }
    }

    createClient() {
        return {
            query: async (sql, params = []) => this.query(sql, params),
            release: () => {},
        };
    }

    createDb() {
        return {
            connect: async () => this.createClient(),
            query: async (sql, params = []) => this.query(sql, params),
        };
    }

    async query(sql, params = []) {
        const normalized = String(sql).replace(/\s+/g, ' ').trim();
        if (['BEGIN', 'COMMIT', 'ROLLBACK'].includes(normalized)) {
            return { rows: [], rowCount: 0 };
        }

        if (normalized.startsWith("UPDATE orders SET status = 'HANDOVER_VERIFIED'")
            && normalized.includes("AND status = 'DELIVERED' RETURNING id")) {
            const order = this.state.orders[params[0]];
            if (!order || order.status !== 'DELIVERED') return { rows: [], rowCount: 0 };
            order.status = 'HANDOVER_VERIFIED';
            order.version += 1;
            order.updated_at = new Date().toISOString();
            return { rows: [{ id: order.id }], rowCount: 1 };
        }

        if (normalized.startsWith('SELECT o.*') && normalized.includes('LEFT JOIN escrow_review_timers')) {
            const hours = Number(params[0] ?? 72);
            const thresholdMs = Date.now() - hours * 60 * 60 * 1000;
            const rows = Object.values(this.state.orders)
                .filter((order) => order.status === 'DELIVERED')
                .filter((order) => {
                    const timer = this.state.reviewTimers[order.id];
                    if (!timer) return new Date(order.updated_at).getTime() <= thresholdMs;
                    if (timer.completed_at || timer.paused_at || !timer.running_since) return false;
                    return new Date(timer.running_since).getTime() + Number(timer.remaining_seconds) * 1000 <= Date.now();
                })
                .filter((order) => String(order.payment_method ?? '').toUpperCase() !== 'COD')
                .filter((order) => Object.values(this.state.payments).some((payment) => (
                    payment.order_id === order.id && ['HELD', 'PENDING_RELEASE', 'PARTIALLY_REFUNDED', 'FROZEN'].includes(payment.financial_state)
                )))
                .filter((order) => !this.state.freezes.some((freeze) => freeze.order_id === order.id && freeze.status === 'FROZEN'))
                .sort((a, b) => new Date(a.updated_at) - new Date(b.updated_at))
                .slice(0, 200);
            return { rows, rowCount: rows.length };
        }

        if (normalized.startsWith('UPDATE escrow_review_timers SET remaining_seconds = 0')) {
            const timer = this.state.reviewTimers[params[0]];
            if (!timer || timer.completed_at) return { rows: [], rowCount: 0 };
            Object.assign(timer, {
                remaining_seconds: 0,
                running_since: null,
                paused_at: null,
                completed_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
            });
            return { rows: [], rowCount: 1 };
        }

        throw new Error(`Unhandled financial test query: ${normalized}`);
    }
}

class InMemoryEscrowRepository {
    constructor(harness) {
        this.harness = harness;
    }

    get state() {
        return this.harness.state;
    }

    async withTransaction(work) {
        return this.harness.withTransaction(work);
    }

    async ensureSellerWallet(client, walletId, sellerId) {
        if (!this.state.wallets[sellerId]) {
            this.state.wallets[sellerId] = {
                id: walletId,
                seller_id: sellerId,
                available_balance: 0,
                held_balance: 0,
                released_balance: 0,
                refunded_balance: 0,
                updated_at: new Date().toISOString(),
            };
        }
    }

    async getWalletForUpdate(client, sellerId) {
        return this.state.wallets[sellerId] ?? null;
    }

    async getEscrowPaymentForUpdate(client, orderId, sellerId) {
        return this.state.payments[paymentKey(orderId, sellerId)] ?? null;
    }

    async getOrderEscrowPaymentsForUpdate(client, orderId) {
        return Object.values(this.state.payments)
            .filter((payment) => payment.order_id === orderId)
            .sort((left, right) => left.seller_id.localeCompare(right.seller_id))
            .map(({ seller_id, financial_state, amount, refunded_amount }) => ({
                seller_id,
                financial_state,
                amount,
                refunded_amount,
            }));
    }

    async getOrderSellers(client, orderId) {
        const totals = {};
        for (const item of this.state.orderItems.filter((entry) => entry.order_id === orderId)) {
            totals[item.seller_id] = money((totals[item.seller_id] ?? 0) + Number(item.quantity) * Number(item.price));
        }
        // PostgreSQL's NUMERIC columns are returned by pg as strings. Keep
        // this harness aligned with that runtime contract so string
        // concatenation regressions fail here as well as in PostgreSQL.
        return Object.entries(totals).map(([sellerId, amount]) => ({ sellerId, amount: amount.toFixed(2) }));
    }

    async appendEscrowAudit(client, entry) {
        this.state.audit.push({
            id: entry.id,
            user_id: entry.userId ?? null,
            action: entry.action,
            order_id: entry.orderId ?? null,
            amount: entry.amount == null ? null : money(entry.amount),
            ip_address: entry.ip ?? null,
            user_agent: entry.userAgent ?? null,
            metadata: entry.metadata ?? {},
            created_at: new Date().toISOString(),
        });
    }

    async appendEscrowLedger(client, entry) {
        this.state.ledger.push({
            id: entry.id,
            order_id: entry.orderId ?? null,
            seller_id: entry.sellerId ?? null,
            buyer_id: entry.buyerId ?? null,
            transaction_type: entry.transactionType,
            amount: money(entry.amount),
            balance_before: money(entry.balanceBefore),
            balance_after: money(entry.balanceAfter),
            reference_id: entry.referenceId ?? null,
            notes: entry.notes ?? null,
            performed_by: entry.performedBy ?? null,
            ip_address: entry.ip ?? null,
            user_agent: entry.userAgent ?? null,
            created_at: new Date().toISOString(),
        });
    }

    async updateWalletHeldBalance(client, sellerId, heldAfter) {
        this.state.wallets[sellerId].held_balance = money(heldAfter);
        this.state.wallets[sellerId].updated_at = new Date().toISOString();
    }

    async updateWalletReleased(client, sellerId, heldAfter, availableAfter, releasedAfter) {
        Object.assign(this.state.wallets[sellerId], {
            held_balance: money(heldAfter),
            available_balance: money(availableAfter),
            released_balance: money(releasedAfter),
            updated_at: new Date().toISOString(),
        });
    }

    async updateWalletRefunded(client, sellerId, heldAfter, refundedAfter) {
        Object.assign(this.state.wallets[sellerId], {
            held_balance: money(heldAfter),
            refunded_balance: money(refundedAfter),
            updated_at: new Date().toISOString(),
        });
    }

    async updateWalletAdjustment(client, sellerId, heldAfter) {
        this.state.wallets[sellerId].held_balance = money(heldAfter);
        this.state.wallets[sellerId].updated_at = new Date().toISOString();
    }

    async insertEscrowPayment(client, { id, orderId, sellerId, buyerId, amount }) {
        this.state.payments[paymentKey(orderId, sellerId)] = {
            id,
            order_id: orderId,
            seller_id: sellerId,
            buyer_id: buyerId,
            amount: money(amount),
            refunded_amount: 0,
            financial_state: 'HELD',
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
        };
    }

    async updateEscrowPaymentState(client, orderId, sellerId, state) {
        const payment = this.state.payments[paymentKey(orderId, sellerId)];
        payment.financial_state = state;
        payment.updated_at = new Date().toISOString();
    }

    async updateEscrowPaymentRefunded(client, orderId, sellerId, state, refundedAmount) {
        const payment = this.state.payments[paymentKey(orderId, sellerId)];
        payment.financial_state = state;
        payment.refunded_amount = money(refundedAmount);
        payment.updated_at = new Date().toISOString();
    }

    async updateEscrowPaymentAmount(client, orderId, sellerId, amount) {
        const payment = this.state.payments[paymentKey(orderId, sellerId)];
        payment.amount = money(amount);
        payment.updated_at = new Date().toISOString();
    }

    async getCompletedSettlement(client, orderId, sellerId) {
        return this.state.settlements.find((row) => row.order_id === orderId && row.seller_id === sellerId && row.status === 'COMPLETED') ?? null;
    }

    async insertSettlementRelease(client, { id, orderId, sellerId, amount, releaseMethod }) {
        const existing = await this.getCompletedSettlement(client, orderId, sellerId);
        if (existing) return null;
        const row = {
            id,
            order_id: orderId,
            seller_id: sellerId,
            amount: money(amount),
            release_method: releaseMethod,
            status: 'COMPLETED',
            released_at: new Date().toISOString(),
            created_at: new Date().toISOString(),
        };
        this.state.settlements.push(row);
        return row;
    }

    async findSettlementRelease(client, orderId, sellerId) {
        return this.getCompletedSettlement(client, orderId, sellerId);
    }

    async insertEscrowRefund(client, { id, orderId, sellerId, amount, refundType, reason, performedBy }) {
        const duplicate = this.state.refunds.find((row) => (
            row.order_id === orderId
            && row.seller_id === sellerId
            && row.refund_type === refundType
            && (refundType === 'FULL' || money(row.amount) === money(amount))
        ));
        if (duplicate) {
            throw new Error('duplicate escrow refund');
        }
        this.state.refunds.push({
            id,
            order_id: orderId,
            seller_id: sellerId,
            amount: money(amount),
            refund_type: refundType,
            status: 'COMPLETED',
            reason: reason ?? null,
            performed_by: performedBy ?? null,
            created_at: new Date().toISOString(),
        });
    }

    async insertEscrowFreeze(client, { id, orderId, sellerId, reason, performedBy }) {
        const existing = this.state.freezes.find((row) => row.order_id === orderId && row.seller_id === sellerId && row.status === 'FROZEN');
        if (existing) return;
        this.state.freezes.push({
            id,
            order_id: orderId,
            seller_id: sellerId,
            status: 'FROZEN',
            reason: reason ?? null,
            performed_by: performedBy ?? null,
            created_at: new Date().toISOString(),
        });
    }

    async resolveEscrowFreeze(client, { orderId, sellerId, resolvedBy }) {
        const freeze = this.state.freezes.find((row) => row.order_id === orderId && row.seller_id === sellerId && row.status === 'FROZEN');
        if (!freeze) return null;
        freeze.status = 'RESOLVED';
        freeze.resolved_by = resolvedBy ?? null;
        freeze.resolved_at = new Date().toISOString();
        return freeze;
    }

    async hasActiveEscrowFreezes(client, orderId) {
        return this.state.freezes.some((freeze) => freeze.order_id === orderId && freeze.status === 'FROZEN');
    }

    async getReviewTimerForUpdate(client, orderId) {
        return this.state.reviewTimers[orderId] ?? null;
    }

    async getLatestDeliveredAt(client, orderId) {
        const deliveredEvents = this.state.trackingEvents
            .filter((event) => event.orderId === orderId && event.status === 'DELIVERED')
            .map((event) => event.created_at)
            .filter(Boolean)
            .sort((left, right) => new Date(right).getTime() - new Date(left).getTime());
        return deliveredEvents[0] ?? this.state.orders[orderId]?.updated_at ?? null;
    }

    async saveReviewTimer(client, { orderId, remainingSeconds, runningSince = null, pausedAt = null, completedAt = null }) {
        const now = new Date().toISOString();
        this.state.reviewTimers[orderId] = {
            order_id: orderId,
            remaining_seconds: Number(remainingSeconds),
            running_since: runningSince ? new Date(runningSince).toISOString() : null,
            paused_at: pausedAt ? new Date(pausedAt).toISOString() : null,
            completed_at: completedAt ? new Date(completedAt).toISOString() : null,
            updated_at: now,
        };
    }

    async insertEscrowAdjustment(client, { id, orderId, sellerId, amount, direction, reason, performedBy }) {
        this.state.adjustments.push({
            id,
            order_id: orderId,
            seller_id: sellerId,
            amount: money(amount),
            direction,
            reason: reason ?? null,
            performed_by: performedBy ?? null,
            created_at: new Date().toISOString(),
        });
    }

    async getUnreleasedPaymentsCount(client, orderId) {
        return Object.values(this.state.payments).filter((row) => row.order_id === orderId && row.financial_state !== 'RELEASED').length;
    }

    async getUnsettledPaymentsCount(client, orderId) {
        return Object.values(this.state.payments).filter((row) => row.order_id === orderId && !['REFUNDED', 'PARTIALLY_REFUNDED'].includes(row.financial_state)).length;
    }

    async updateOrderStatus(client, orderId, status) {
        this.state.orders[orderId].status = status;
        this.state.orders[orderId].updated_at = new Date().toISOString();
    }

    async findOrderById(client, orderId) {
        return this.state.orders[orderId] ?? null;
    }
}

class InMemoryDisputeRepository {
    constructor(harness) {
        this.harness = harness;
    }

    get state() {
        return this.harness.state;
    }

    async withTransaction(work) {
        return this.harness.withTransaction(work);
    }

    async getOrderBuyerId(client, orderId, buyerId) {
        const order = this.state.orders[orderId];
        return order?.buyer_id === buyerId ? clone(order) : null;
    }

    async getOrderSellerId(client, orderId) {
        return this.state.orderItems.find((row) => row.order_id === orderId)?.seller_id ?? null;
    }

    async insertDispute(client, { id, orderId, buyerId, sellerId, category, description, requestedResolution }) {
        this.state.disputes[id] = {
            id,
            order_id: orderId,
            buyer_id: buyerId,
            seller_id: sellerId,
            status: 'OPEN',
            category,
            description,
            requested_resolution: requestedResolution,
            admin_id: null,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
        };
    }

    async updateOrderStatus(client, orderId, status) {
        this.state.orders[orderId].status = status;
        this.state.orders[orderId].updated_at = new Date().toISOString();
    }

    async insertEscrowFreeze(client, { orderId, sellerId, performedBy }) {
        const existing = this.state.freezes.find((row) => row.order_id === orderId && row.seller_id === sellerId && row.status === 'FROZEN');
        if (existing) return;
        this.state.freezes.push({
            id: this.harness.uuid('freeze'),
            order_id: orderId,
            seller_id: sellerId,
            status: 'FROZEN',
            reason: 'Dispute Opened',
            performed_by: performedBy,
            created_at: new Date().toISOString(),
        });
    }

    async updateEscrowPaymentState(client, orderId, sellerId, state) {
        this.state.payments[paymentKey(orderId, sellerId)].financial_state = state;
        this.state.payments[paymentKey(orderId, sellerId)].updated_at = new Date().toISOString();
    }

    async countBuyerDisputes(client, buyerId) {
        return Object.values(this.state.disputes).filter((row) => row.buyer_id === buyerId).length;
    }

    async insertBuyerRiskFlag(client, row) {
        this.state.buyerRiskFlags.push(row);
    }

    async getDisputeByIdForUpdate(client, id) {
        return this.state.disputes[id] ?? null;
    }

    async getOrderById(client, orderId) {
        return this.state.orders[orderId] ?? null;
    }

    async insertDisputeResolution(client, { id, disputeId, resolutionType, decisionSummary, refundAmount, resolvedBy }) {
        this.state.disputeResolutions.push({
            id,
            dispute_id: disputeId,
            resolution_type: resolutionType,
            decision_summary: decisionSummary,
            refund_amount: money(refundAmount),
            resolved_by: resolvedBy,
            created_at: new Date().toISOString(),
        });
    }

    async updateDisputeStatusAndResolver(client, id, { status, adminId }) {
        Object.assign(this.state.disputes[id], {
            status,
            admin_id: adminId,
            updated_at: new Date().toISOString(),
        });
    }

    async updateEscrowFreezeStatus(client, orderId, sellerId, { status, resolvedBy }) {
        const freeze = this.state.freezes.find((row) => row.order_id === orderId && row.seller_id === sellerId && row.status === 'FROZEN');
        if (freeze) {
            freeze.status = status;
            freeze.resolved_by = resolvedBy;
            freeze.resolved_at = new Date().toISOString();
        }
    }

    async adjustSellerTrustScore(client, sellerId, delta, boundary) {
        const current = this.state.trustScores[sellerId] ?? 50;
        this.state.trustScores[sellerId] = delta < 0
            ? Math.max(boundary, current + delta)
            : Math.min(boundary, current + delta);
    }

    async findDisputeAccess(client, disputeId, userId, role) {
        const dispute = this.state.disputes[disputeId];
        if (!dispute) return null;
        if (role === 'admin' || dispute.buyer_id === userId || dispute.seller_id === userId) return dispute;
        return null;
    }

    async getAppealsByDisputeId(disputeId) {
        return this.state.disputeAppeals.filter((row) => row.dispute_id === disputeId);
    }

    async insertDisputeAppeal(client, { id, disputeId, submittedBy, appealReason, writtenJustification }) {
        this.state.disputeAppeals.push({
            id,
            dispute_id: disputeId,
            submitted_by: submittedBy,
            appeal_reason: appealReason,
            written_justification: writtenJustification,
            status: 'OPEN',
            created_at: new Date().toISOString(),
        });
    }

    async updateDisputeAppealStatus(client, disputeId, { status, finalDecisionNote, reviewedBy }) {
        for (const appeal of this.state.disputeAppeals.filter((row) => row.dispute_id === disputeId)) {
            Object.assign(appeal, {
                status,
                final_decision_note: finalDecisionNote,
                reviewed_by: reviewedBy,
                updated_at: new Date().toISOString(),
            });
        }
    }
}

class InMemoryBuyerRepository {
    constructor(harness) {
        this.harness = harness;
    }

    get state() {
        return this.harness.state;
    }

    async withTransaction(work) {
        return this.harness.withTransaction(work);
    }

    async findBuyerOrderOnClient(client, orderId, userId) {
        const order = this.state.orders[orderId];
        return order?.buyer_id === userId ? order : null;
    }

    async findBuyerOrder(orderId, userId) {
        const order = this.state.orders[orderId];
        return order?.buyer_id === userId ? order : null;
    }

    async findOrderForUpdate(client, orderId) {
        return this.state.orders[orderId] ?? null;
    }

    async issueHandoverToken(client, { id, orderId, buyerId, tokenHash, expiresAt }) {
        for (const [tokenId, token] of Object.entries(this.state.handoverTokens)) {
            if (token.order_id === orderId && token.buyer_id === buyerId && !token.consumed_at) {
                delete this.state.handoverTokens[tokenId];
            }
        }
        this.state.handoverTokens[id] = {
            id,
            order_id: orderId,
            buyer_id: buyerId,
            token_hash: tokenHash,
            expires_at: new Date(expiresAt).toISOString(),
            consumed_at: null,
        };
    }

    async findHandoverTokenForUpdate(client, { orderId, buyerId, tokenHash }) {
        return Object.values(this.state.handoverTokens).find((token) => (
            token.order_id === orderId
            && token.buyer_id === buyerId
            && token.token_hash === tokenHash
            && !token.consumed_at
            && new Date(token.expires_at).getTime() > Date.now()
        )) ?? null;
    }

    async consumeHandoverToken(client, tokenId) {
        const token = this.state.handoverTokens[tokenId];
        if (!token || token.consumed_at) return null;
        token.consumed_at = new Date().toISOString();
        return token;
    }

    async updateOrderStatus(client, orderId, status) {
        this.state.orders[orderId].status = status;
        this.state.orders[orderId].updated_at = new Date().toISOString();
    }
}

function createFinancialHarness() {
    const harness = new FinancialHarness();
    const escrowRepository = new InMemoryEscrowRepository(harness);
    const disputeRepository = new InMemoryDisputeRepository(harness);
    const buyerRepository = new InMemoryBuyerRepository(harness);

    const escrowService = new EscrowService({
        escrowRepository,
        uuid: () => harness.uuid('escrow'),
        autoReleaseHours: 72,
        largeTransactionThreshold: 50000,
    });

    const appendOrderTrackingEvent = async (client, event) => {
        harness.state.trackingEvents.push({
            id: harness.uuid('tracking'),
            ...event,
            created_at: new Date().toISOString(),
        });
    };

    const buyerService = new BuyerService({
        buyerRepository,
        uuid: () => harness.uuid('buyer'),
        stripe: null,
        redis: {
            get: async () => null,
            setex: async () => {},
            del: async (key) => harness.state.redisDeletes.push(key),
        },
        qrSigningSecret: 'test-only-qr-signing-secret',
        qrTtlSeconds: 3600,
        normalizeMoney: money,
        normalizeOrderPaymentMethod: (value) => value,
        buildSyntheticTrackingPoint: () => ({ label: 'Test point', latitude: 0, longitude: 0 }),
        appendOrderTrackingEvent,
        recordPaymentHeld: escrowService.recordPaymentHeld.bind(escrowService),
        releaseOrderEscrow: escrowService.releaseOrderEscrow.bind(escrowService),
        uploadFile: async () => 'https://example.test/file',
        sanitizeText: (value) => String(value ?? '').trim(),
        resolveSenderRole: (user) => user.role,
        updateTrustScoreOnEvent: async () => {},
    });

    const disputeService = new DisputeService({
        disputeRepository,
        escrowService,
        appendOrderTrackingEvent,
        uploadFile: async () => 'https://example.test/evidence',
        uuid: () => harness.uuid('dispute'),
        orderStateService: {
            lockOrder: async (_client, orderId) => disputeRepository.getOrderById(null, orderId),
        },
        deliveryTaskRepository: { hasTaskForOrder: async () => false },
        deliveryCorrectionAuditRepository: {
            insertCorrection: async (_client, entry) => {
                harness.state.audit.push({
                    action: 'ORDER_DELIVERED_CORRECTION',
                    user_id: entry.actorId,
                    order_id: entry.orderId,
                    ip_address: entry.ip ?? null,
                    user_agent: entry.userAgent ?? null,
                    metadata: {
                        schema_version: 1,
                        writer: entry.writer,
                        reason: entry.reason,
                        ...(entry.disputeId ? { dispute_id: entry.disputeId } : {}),
                        request_id: entry.requestId ?? null,
                    },
                });
            },
        },
        io: {
            to: (room) => ({
                emit: (event, payload) => harness.state.emittedEvents.push({ room, event, payload }),
            }),
        },
    });

    const releaseEscrowFundsJob = createReleaseEscrowJob({
        db: harness.createDb(),
        io: {
            to: (room) => ({
                emit: (event, payload) => harness.state.emittedEvents.push({ room, event, payload }),
            }),
        },
        appendOrderTrackingEvent,
        formatError: (err) => err.message,
        ESCROW_AUTO_RELEASE_HOURS: 72,
    });

    return {
        harness,
        get state() {
            return harness.state;
        },
        escrowRepository,
        disputeRepository,
        buyerRepository,
        escrowService,
        buyerService,
        disputeService,
        releaseEscrowFundsJob,
        paymentKey,
        money,
    };
}

module.exports = {
    createFinancialHarness,
    paymentKey,
    money,
};
