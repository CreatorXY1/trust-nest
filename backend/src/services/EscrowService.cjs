'use strict';

const {
    normalizeMoney,
    normalizeMoneyDecimal,
    addMoney,
    subtractMoney,
    compareMoney,
    normalizeEscrowLedgerRow,
    normalizeEscrowPaymentRow,
} = require('../utils/escrowHelpers.cjs');

class EscrowService {
    constructor({
        escrowRepository,
        uuid,
        autoReleaseHours = 72,
        largeTransactionThreshold = 50000,
    }) {
        this.escrowRepository = escrowRepository;
        this.uuid = uuid;
        this.autoReleaseHours = autoReleaseHours;
        this.largeTransactionThreshold = largeTransactionThreshold;
    }

    // --- Transactional Logic (used by external callers like confirmReceipt, verifyQr, etc.) ---

    calculateReleasableAmount(payment) {
        const originalAmount = normalizeMoneyDecimal(payment.amount);
        const refundedAmount = normalizeMoneyDecimal(payment.refunded_amount);
        const remainingAmount = subtractMoney(originalAmount, refundedAmount);

        if (compareMoney(remainingAmount, '0') < 0) {
            throw new Error('Escrow refunded amount exceeds original payment amount');
        }

        return remainingAmount;
    }

    async recordPaymentHeld(client, order, { performedBy, ip, userAgent }) {
        const sellers = await this.escrowRepository.getOrderSellers(client, order.id);
        const held = [];

        for (const seller of sellers) {
            const existingPayment = await this.escrowRepository.getEscrowPaymentForUpdate(client, order.id, seller.sellerId);
            if (existingPayment) continue;

            const walletId = this.uuid();
            await this.escrowRepository.ensureSellerWallet(client, walletId, seller.sellerId);
            const wallet = await this.escrowRepository.getWalletForUpdate(client, seller.sellerId);
            const amount = normalizeMoneyDecimal(seller.amount);
            const balanceBefore = normalizeMoneyDecimal(wallet.held_balance);
            const balanceAfter = addMoney(balanceBefore, amount);

            await this.escrowRepository.updateWalletHeldBalance(client, seller.sellerId, balanceAfter, balanceBefore);
            
            const paymentId = this.uuid();
            await this.escrowRepository.insertEscrowPayment(client, {
                id: paymentId,
                orderId: order.id,
                sellerId: seller.sellerId,
                buyerId: order.buyer_id,
                amount,
            });

            const ledgerId = this.uuid();
            await this.escrowRepository.appendEscrowLedger(client, {
                id: ledgerId,
                orderId: order.id,
                sellerId: seller.sellerId,
                buyerId: order.buyer_id,
                transactionType: 'PAYMENT_HELD',
                amount,
                balanceBefore,
                balanceAfter,
                referenceId: order.id,
                notes: 'Payment secured in TrustNest escrow',
                performedBy,
                ip,
                userAgent,
            });

            const auditId = this.uuid();
            await this.escrowRepository.appendEscrowAudit(client, {
                id: auditId,
                userId: performedBy,
                action: 'PAYMENT_HELD',
                orderId: order.id,
                amount,
                ip,
                userAgent,
                metadata: { sellerId: seller.sellerId },
            });

            held.push({ sellerId: seller.sellerId, amount });
        }

        return held;
    }

    async releaseEscrowPayment(client, order, sellerId, amount, releaseMethod, { performedBy, ip, userAgent }) {
        const payment = await this.escrowRepository.getEscrowPaymentForUpdate(client, order.id, sellerId);
        if (!payment) throw new Error('Escrow payment not found');
        if (payment.financial_state === 'RELEASED') return null;
        if (payment.financial_state === 'FROZEN' && releaseMethod !== 'ADMIN_OVERRIDE') {
            throw new Error('Frozen escrow requires admin override to release');
        }
        if (payment.financial_state === 'REFUNDED') {
            return null;
        }

        const existingSettlement = await this.escrowRepository.getCompletedSettlement(client, order.id, sellerId);
        if (existingSettlement) return null;

        const releaseAmount = this.calculateReleasableAmount(payment);
        if (compareMoney(releaseAmount, '0') <= 0) {
            return null;
        }
        if (amount != null && compareMoney(amount, '0') > 0 && compareMoney(releaseAmount, amount) > 0) {
            throw new Error('Invalid escrow release amount');
        }

        const walletId = this.uuid();
        await this.escrowRepository.ensureSellerWallet(client, walletId, sellerId);
        const wallet = await this.escrowRepository.getWalletForUpdate(client, sellerId);
        const heldBefore = normalizeMoneyDecimal(wallet.held_balance);
        if (compareMoney(heldBefore, releaseAmount) < 0) {
            throw new Error('Insufficient held escrow balance');
        }

        const heldAfter = subtractMoney(heldBefore, releaseAmount);
        const availableAfter = addMoney(wallet.available_balance, releaseAmount);
        const releasedAfter = addMoney(wallet.released_balance, releaseAmount);

        await this.escrowRepository.updateWalletReleased(client, sellerId, heldAfter, availableAfter, releasedAfter, releaseAmount);

        const settlementId = this.uuid();
        const settlement = await this.escrowRepository.insertSettlementRelease(client, {
            id: settlementId,
            orderId: order.id,
            sellerId,
            amount: releaseAmount,
            releaseMethod,
        }) || await this.escrowRepository.findSettlementRelease(client, order.id, sellerId);

        await this.escrowRepository.updateEscrowPaymentState(client, order.id, sellerId, 'RELEASED');

        const ledgerId = this.uuid();
        await this.escrowRepository.appendEscrowLedger(client, {
            id: ledgerId,
            orderId: order.id,
            sellerId,
            buyerId: order.buyer_id,
            transactionType: 'RELEASE',
            amount: releaseAmount,
            balanceBefore: heldBefore,
            balanceAfter: heldAfter,
            referenceId: settlement.id,
            notes: `Escrow funds released via ${releaseMethod}`,
            performedBy,
            ip,
            userAgent,
        });

        const auditId = this.uuid();
        await this.escrowRepository.appendEscrowAudit(client, {
            id: auditId,
            userId: performedBy,
            action: 'FUND_RELEASED',
            orderId: order.id,
            amount: releaseAmount,
            ip,
            userAgent,
            metadata: { sellerId, releaseMethod, settlementId: settlement.id },
        });

        return settlement;
    }

    async releaseOrderEscrow(client, order, releaseMethod, auditContext) {
        const sellers = await this.escrowRepository.getOrderSellers(client, order.id);
        const releases = [];

        for (const seller of sellers) {
            if (compareMoney(seller.amount, '0') <= 0) continue;
            const settlement = await this.releaseEscrowPayment(client, order, seller.sellerId, null, releaseMethod, auditContext);
            if (settlement) releases.push(settlement);
        }

        if (releases.length) {
            const count = await this.escrowRepository.getUnreleasedPaymentsCount(client, order.id);
            if (!count) {
                await this.escrowRepository.updateOrderStatus(client, order.id, 'COMPLETED');
            }
        }

        return releases;
    }

    async refundEscrowPayment(client, order, sellerId, amount, refundType, { performedBy, ip, userAgent, reason }) {
        const payment = await this.escrowRepository.getEscrowPaymentForUpdate(client, order.id, sellerId);
        if (!payment) throw new Error('Escrow payment not found');
        if (payment.financial_state === 'RELEASED') {
            throw new Error('Released escrow funds cannot be refunded');
        }

        const paymentAmount = normalizeMoneyDecimal(payment.amount);
        const refundedAmount = normalizeMoneyDecimal(payment.refunded_amount);
        const remainingAmount = subtractMoney(paymentAmount, refundedAmount);
        const refundAmount = refundType === 'FULL'
            ? remainingAmount
            : normalizeMoneyDecimal(amount);

        if (compareMoney(refundAmount, '0') <= 0) throw new Error('Refund amount must be greater than zero');
        if (compareMoney(refundAmount, remainingAmount) > 0) {
            throw new Error('Refund amount exceeds remaining held escrow balance');
        }

        const walletId = this.uuid();
        await this.escrowRepository.ensureSellerWallet(client, walletId, sellerId);
        const wallet = await this.escrowRepository.getWalletForUpdate(client, sellerId);
        const heldBefore = normalizeMoneyDecimal(wallet.held_balance);
        if (compareMoney(heldBefore, refundAmount) < 0) {
            throw new Error('Insufficient held escrow balance for refund');
        }

        const heldAfter = subtractMoney(heldBefore, refundAmount);
        const refundedAfter = addMoney(wallet.refunded_balance, refundAmount);
        const refundedPaymentAfter = addMoney(refundedAmount, refundAmount);
        const nextFinancialState = compareMoney(refundedPaymentAfter, paymentAmount) >= 0 ? 'REFUNDED' : 'PARTIALLY_REFUNDED';
        const ledgerType = refundType === 'FULL' ? 'REFUND' : 'PARTIAL_REFUND';

        await this.escrowRepository.updateWalletRefunded(client, sellerId, heldAfter, refundedAfter, refundAmount);
        await this.escrowRepository.updateEscrowPaymentRefunded(client, order.id, sellerId, nextFinancialState, refundedPaymentAfter);

        const refundId = this.uuid();
        await this.escrowRepository.insertEscrowRefund(client, {
            id: refundId,
            orderId: order.id,
            sellerId,
            amount: refundAmount,
            refundType,
            reason,
            performedBy,
        });

        const ledgerId = this.uuid();
        await this.escrowRepository.appendEscrowLedger(client, {
            id: ledgerId,
            orderId: order.id,
            sellerId,
            buyerId: order.buyer_id,
            transactionType: ledgerType,
            amount: refundAmount,
            balanceBefore: heldBefore,
            balanceAfter: heldAfter,
            referenceId: refundId,
            notes: reason || `${refundType} refund processed`,
            performedBy,
            ip,
            userAgent,
        });

        const auditId = this.uuid();
        await this.escrowRepository.appendEscrowAudit(client, {
            id: auditId,
            userId: performedBy,
            action: 'REFUND_ISSUED',
            orderId: order.id,
            amount: refundAmount,
            ip,
            userAgent,
            metadata: { sellerId, refundType, refundId },
        });

        return { refundId, amount: refundAmount, financialState: nextFinancialState };
    }

    async refundOrderPayments(client, order, refundType, auditContext) {
        const sellers = await this.escrowRepository.getOrderSellers(client, order.id);
        const refunds = [];

        for (const seller of sellers) {
            const payment = await this.escrowRepository.getEscrowPaymentForUpdate(client, order.id, seller.sellerId);
            if (!payment) throw new Error('Escrow payment not found');
            if (payment.financial_state === 'REFUNDED') continue;
            const refund = await this.refundEscrowPayment(client, order, seller.sellerId, 0, refundType, auditContext);
            refunds.push(refund);
        }

        if (refunds.length) {
            const count = await this.escrowRepository.getUnsettledPaymentsCount(client, order.id);
            if (!count) {
                await this.escrowRepository.updateOrderStatus(client, order.id, 'REFUNDED');
            }
        }

        return refunds;
    }

    async freezeEscrowPayment(client, order, sellerId, { performedBy, ip, userAgent, reason }) {
        const payment = await this.escrowRepository.getEscrowPaymentForUpdate(client, order.id, sellerId);
        if (!payment) throw new Error('Escrow payment not found');
        if (payment.financial_state === 'FROZEN') return null;
        if (['RELEASED', 'REFUNDED', 'PARTIALLY_REFUNDED'].includes(payment.financial_state)) {
            throw new Error('Released or refunded escrow cannot be frozen');
        }

        const walletId = this.uuid();
        await this.escrowRepository.ensureSellerWallet(client, walletId, sellerId);
        const wallet = await this.escrowRepository.getWalletForUpdate(client, sellerId);
        const heldBalance = normalizeMoneyDecimal(wallet.held_balance);
        const freezeId = this.uuid();

        await this.escrowRepository.insertEscrowFreeze(client, {
            id: freezeId,
            orderId: order.id,
            sellerId,
            reason,
            performedBy,
        });

        await this.escrowRepository.updateEscrowPaymentState(client, order.id, sellerId, 'FROZEN');

        const ledgerId = this.uuid();
        await this.escrowRepository.appendEscrowLedger(client, {
            id: ledgerId,
            orderId: order.id,
            sellerId,
            buyerId: order.buyer_id,
            transactionType: 'ADJUSTMENT',
            amount: 0,
            balanceBefore: heldBalance,
            balanceAfter: heldBalance,
            referenceId: freezeId,
            notes: reason || 'Escrow frozen for review',
            performedBy,
            ip,
            userAgent,
        });

        const auditId = this.uuid();
        await this.escrowRepository.appendEscrowAudit(client, {
            id: auditId,
            userId: performedBy,
            action: 'ESCROW_FROZEN',
            orderId: order.id,
            amount: 0,
            ip,
            userAgent,
            metadata: { sellerId, freezeId },
        });

        return { freezeId, amount: heldBalance };
    }

    async unfreezeEscrowPayment(client, order, sellerId, { performedBy, ip, userAgent, reason }) {
        const payment = await this.escrowRepository.getEscrowPaymentForUpdate(client, order.id, sellerId);
        if (!payment) throw new Error('Escrow payment not found');
        if (payment.financial_state !== 'FROZEN') return null;

        const walletId = this.uuid();
        await this.escrowRepository.ensureSellerWallet(client, walletId, sellerId);
        const wallet = await this.escrowRepository.getWalletForUpdate(client, sellerId);
        const heldBalance = normalizeMoneyDecimal(wallet.held_balance);

        const freeze = await this.escrowRepository.resolveEscrowFreeze(client, {
            orderId: order.id,
            sellerId,
            resolvedBy: performedBy,
        });

        await this.escrowRepository.updateEscrowPaymentState(client, order.id, sellerId, 'HELD');

        const ledgerId = this.uuid();
        await this.escrowRepository.appendEscrowLedger(client, {
            id: ledgerId,
            orderId: order.id,
            sellerId,
            buyerId: order.buyer_id,
            transactionType: 'ADJUSTMENT',
            amount: 0,
            balanceBefore: heldBalance,
            balanceAfter: heldBalance,
            referenceId: freeze?.id ?? order.id,
            notes: reason || 'Escrow unfrozen after dispute resolution',
            performedBy,
            ip,
            userAgent,
        });

        const auditId = this.uuid();
        await this.escrowRepository.appendEscrowAudit(client, {
            id: auditId,
            userId: performedBy,
            action: 'ESCROW_UNFROZEN',
            orderId: order.id,
            amount: 0,
            ip,
            userAgent,
            metadata: { sellerId, freezeId: freeze?.id ?? null },
        });

        return { freezeId: freeze?.id ?? null, amount: heldBalance };
    }

    async freezeOrderEscrow(client, order, auditContext) {
        const sellers = await this.escrowRepository.getOrderSellers(client, order.id);
        const freezes = [];

        for (const seller of sellers) {
            const freeze = await this.freezeEscrowPayment(client, order, seller.sellerId, auditContext);
            if (freeze) freezes.push(freeze);
        }

        return freezes;
    }

    async adjustEscrowPayment(client, order, sellerId, amount, direction, { performedBy, ip, userAgent, reason }) {
        const payment = await this.escrowRepository.getEscrowPaymentForUpdate(client, order.id, sellerId);
        if (!payment) throw new Error('Escrow payment not found');
        if (payment.financial_state === 'RELEASED') throw new Error('Released escrow cannot be adjusted');

        const adjustmentAmount = normalizeMoneyDecimal(amount);
        if (compareMoney(adjustmentAmount, '0') <= 0) throw new Error('Adjustment amount must be greater than zero');
        const directions = new Set(['CREDIT', 'DEBIT']);
        if (!directions.has(direction)) throw new Error('Invalid adjustment direction');

        const walletId = this.uuid();
        await this.escrowRepository.ensureSellerWallet(client, walletId, sellerId);
        const wallet = await this.escrowRepository.getWalletForUpdate(client, sellerId);
        const heldBefore = normalizeMoneyDecimal(wallet.held_balance);
        const paymentAmount = normalizeMoneyDecimal(payment.amount);
        const heldAfter = direction === 'CREDIT'
            ? addMoney(heldBefore, adjustmentAmount)
            : subtractMoney(heldBefore, adjustmentAmount);
        const nextPaymentAmount = direction === 'CREDIT'
            ? addMoney(paymentAmount, adjustmentAmount)
            : subtractMoney(paymentAmount, adjustmentAmount);

        if (compareMoney(heldAfter, '0') < 0) throw new Error('Adjustment would create a negative escrow balance');
        if (direction === 'DEBIT' && compareMoney(adjustmentAmount, paymentAmount) >= 0) {
            throw new Error('Debit adjustment cannot reduce escrow payment to zero');
        }

        await this.escrowRepository.updateWalletAdjustment(client, sellerId, heldAfter);
        await this.escrowRepository.updateEscrowPaymentAmount(client, order.id, sellerId, nextPaymentAmount);

        const adjustmentId = this.uuid();
        await this.escrowRepository.insertEscrowAdjustment(client, {
            id: adjustmentId,
            orderId: order.id,
            sellerId,
            amount: adjustmentAmount,
            direction,
            reason,
            performedBy,
        });

        const ledgerId = this.uuid();
        await this.escrowRepository.appendEscrowLedger(client, {
            id: ledgerId,
            orderId: order.id,
            sellerId,
            buyerId: order.buyer_id,
            transactionType: 'ADJUSTMENT',
            amount: adjustmentAmount,
            balanceBefore: heldBefore,
            balanceAfter: heldAfter,
            referenceId: adjustmentId,
            notes: reason || `${direction} adjustment processed`,
            performedBy,
            ip,
            userAgent,
        });

        const auditId = this.uuid();
        await this.escrowRepository.appendEscrowAudit(client, {
            id: auditId,
            userId: performedBy,
            action: 'ESCROW_ADJUSTED',
            orderId: order.id,
            amount: adjustmentAmount,
            ip,
            userAgent,
            metadata: { sellerId, direction, adjustmentId },
        });

        return { adjustmentId, amount: adjustmentAmount, direction };
    }

    // --- Read operations ---

    async loadSellerWallet(sellerId) {
        return this.escrowRepository.loadSellerWallet(sellerId);
    }

    async loadSellerEscrow(sellerId) {
        const wallet = await this.escrowRepository.loadSellerWallet(sellerId);
        const pendingSettlements = await this.escrowRepository.loadSellerPendingSettlements(sellerId, this.autoReleaseHours);
        const activity = await this.escrowRepository.loadSellerEscrowActivity(sellerId, { limit: 25 });
        
        return {
            wallet: wallet ?? { sellerId, availableBalance: 0, heldBalance: 0, releasedBalance: 0, refundedBalance: 0 },
            pendingSettlements: pendingSettlements.map((row) => ({
                orderId: row.order_id,
                amount: normalizeMoney(row.amount),
                expectedReleaseDate: row.expected_release_at,
                status: row.financial_state,
                orderStatus: row.order_status,
                updatedAt: row.updated_at,
                estimatedDeliveryDate: row.estimated_delivery_date,
                settlementStatus: row.settlement_status,
            })),
            recentActivity: activity.map(normalizeEscrowLedgerRow),
        };
    }

    async loadSellerEscrowTransactions(sellerId, query) {
        const transactions = await this.escrowRepository.loadSellerEscrowActivity(sellerId, query);
        return { transactions: transactions.map(normalizeEscrowLedgerRow) };
    }

    async loadSellerEscrowSettlements(sellerId, query) {
        const settlements = await this.escrowRepository.loadAdminSettlements({ ...query, sellerId });
        return {
            settlements: settlements.map((row) => ({
                id: row.id,
                orderId: row.order_id,
                sellerId: row.seller_id,
                sellerName: row.seller_name,
                amount: normalizeMoney(row.amount),
                releaseMethod: row.release_method,
                status: row.status,
                releasedAt: row.released_at,
                createdAt: row.created_at,
            }))
        };
    }

    async loadSellerEscrowReports(sellerId, month) {
        const safeMonth = /^\d{4}-\d{2}$/.test(month || '') ? month : null;
        const start = safeMonth ? `${safeMonth}-01T00:00:00.000Z` : null;
        const end = safeMonth ? new Date(new Date(start).setMonth(new Date(start).getMonth() + 1)).toISOString() : null;
        const wallet = await this.escrowRepository.loadSellerWallet(sellerId);
        const periodFilter = safeMonth ? 'AND el.created_at >= $2::timestamptz AND el.created_at < $3::timestamptz' : '';
        const periodParams = safeMonth ? [sellerId, start, end] : [sellerId];

        const activity = await this.escrowRepository.loadSellerEscrowReportsActivity(sellerId, periodFilter, periodParams);

        return {
            report: {
                month: safeMonth,
                monthlyRevenue: normalizeMoney(activity?.released_funds),
                releasedFunds: normalizeMoney(activity?.released_funds),
                heldFunds: normalizeMoney(wallet?.held_balance),
                refundTotals: normalizeMoney(activity?.refund_totals),
                grossVolume: normalizeMoney(activity?.gross_volume),
                transactionCount: normalizeMoney(activity?.transaction_count),
            }
        };
    }

    async loadAdminEscrowOverview() {
        const balances = await this.escrowRepository.loadAdminEscrowOverviewBalances();
        const pending = await this.escrowRepository.loadAdminEscrowOverviewPending();
        const frozen = await this.escrowRepository.loadAdminEscrowOverviewFrozen();
        const breakdown = await this.escrowRepository.loadAdminEscrowOverviewBreakdown();

        return {
            totalHeldFunds: normalizeMoney(balances?.total_held_funds),
            totalAvailableFunds: normalizeMoney(balances?.total_available_funds),
            totalReleasedFunds: normalizeMoney(balances?.total_released_funds),
            totalRefundedFunds: normalizeMoney(balances?.total_refunded_funds),
            pendingSettlements: normalizeMoney(pending?.count),
            pendingSettlementAmount: normalizeMoney(pending?.amount),
            frozenEscrows: normalizeMoney(frozen?.count),
            frozenEscrowAmount: normalizeMoney(frozen?.amount),
            sellerBreakdown: breakdown.map((row) => ({
                sellerId: row.id,
                sellerName: row.seller_name,
                email: row.email,
                availableBalance: normalizeMoney(row.available_balance),
                heldBalance: normalizeMoney(row.held_balance),
                releasedBalance: normalizeMoney(row.released_balance),
                refundedBalance: normalizeMoney(row.refunded_balance),
            })),
        };
    }

    async loadAdminEscrowLedger(query) {
        const ledger = await this.escrowRepository.loadAdminEscrowLedger(query);
        return {
            entries: ledger.map((row) => {
                const normalized = normalizeEscrowLedgerRow(row);
                return {
                    id: normalized.id,
                    orderId: normalized.orderId ?? null,
                    buyerName: row.buyer_name,
                    sellerName: row.seller_name,
                    amount: normalized.amount,
                    currency: 'PHP',
                    status: String(row.financial_state ?? normalized.transactionType).toLowerCase(),
                    createdAt: normalized.createdAt,
                };
            }),
        };
    }

    async loadAdminSettlements(query) {
        const settlements = await this.escrowRepository.loadAdminSettlements(query);
        return {
            settlements: settlements.map((row) => ({
                id: row.id,
                orderId: row.order_id,
                sellerId: row.seller_id,
                sellerName: row.seller_name,
                amount: normalizeMoney(row.amount),
                releaseMethod: row.release_method,
                status: row.status,
                releasedAt: row.released_at,
                createdAt: row.created_at,
            }))
        };
    }

    async loadAdminEscrowMonitoring() {
        const largeTransactions = await this.escrowRepository.loadAdminEscrowMonitoringLargeTransactions(this.largeTransactionThreshold);
        const refundRates = await this.escrowRepository.loadAdminEscrowMonitoringRefundRates();
        const sellerIssues = await this.escrowRepository.loadAdminEscrowMonitoringSellerIssues();
        const highRiskAccounts = await this.escrowRepository.loadAdminEscrowMonitoringHighRiskAccounts();

        return {
            largeTransactions: largeTransactions.map((row) => ({
                ...normalizeEscrowLedgerRow({ ...row, financial_state: null }),
                sellerName: row.seller_name,
            })),
            refundRates: refundRates.map((row) => ({
                sellerId: row.seller_id,
                sellerName: row.seller_name,
                refundedAmount: normalizeMoney(row.refunded_amount),
                grossAmount: normalizeMoney(row.gross_amount),
                refundRate: normalizeMoney(row.gross_amount) > 0 ? normalizeMoney(row.refunded_amount) / normalizeMoney(row.gross_amount) : 0,
            })),
            sellerIssues: sellerIssues.map((row) => ({
                id: row.id,
                sellerId: row.seller_id,
                sellerName: row.seller_name,
                flagType: row.flag_type,
                severity: row.severity,
                description: row.description,
                status: row.status,
                createdAt: row.created_at,
            })),
            highRiskAccounts: highRiskAccounts.map((row) => ({
                userId: row.id,
                name: row.name,
                email: row.email,
                role: row.role,
                trustScore: row.trust_score,
                trustCategory: row.trust_category,
                verificationStatus: row.verification_status,
                createdAt: row.created_at,
            })),
        };
    }

    async loadAdminEscrowAudit(limit) {
        const audit = await this.escrowRepository.loadAdminAuditTrail(limit);
        return {
            audit: audit.map((row) => ({
                id: row.id,
                userId: row.user_id,
                userName: row.user_name,
                action: row.action,
                orderId: row.order_id,
                amount: normalizeMoney(row.amount),
                ipAddress: row.ip_address,
                userAgent: row.user_agent,
                metadata: row.metadata,
                createdAt: row.created_at,
            }))
        };
    }

    async loadAdminEscrowReports(month) {
        const safeMonth = /^\d{4}-\d{2}$/.test(month || '') ? month : null;
        const start = safeMonth ? `${safeMonth}-01T00:00:00.000Z` : null;
        const end = safeMonth ? new Date(new Date(start).setMonth(new Date(start).getMonth() + 1)).toISOString() : null;
        const periodFilter = safeMonth ? 'WHERE el.created_at >= $1::timestamptz AND el.created_at < $2::timestamptz' : '';
        const params = safeMonth ? [start, end] : [];

        const metrics = await this.escrowRepository.loadAdminEscrowReportsMetrics(periodFilter, params);
        const settlementMetrics = await this.escrowRepository.loadAdminEscrowReportsSettlementMetrics(safeMonth, params);
        const overview = await this.loadAdminEscrowOverview();

        return {
            month: safeMonth,
            grossMarketplaceVolume: normalizeMoney(metrics?.gross_marketplace_volume),
            totalHeldFunds: normalizeMoney(overview.totalHeldFunds),
            totalReleasedFunds: normalizeMoney(metrics?.total_released_funds),
            refundVolume: normalizeMoney(metrics?.refund_volume),
            transactionCount: normalizeMoney(metrics?.transaction_count),
            settlementMetrics: {
                settlementCount: normalizeMoney(settlementMetrics?.settlement_count),
                avgReleaseHours: normalizeMoney(settlementMetrics?.avg_release_hours),
            },
        };
    }

    // --- Admin Mutations (managing transaction orchestration) ---

    async releaseOrderEscrowFromAdmin({ orderId, sellerId, userId, ip, userAgent }) {
        return this.escrowRepository.withTransaction(async (client) => {
            const order = await this.escrowRepository.findOrderById(client, orderId);
            if (!order) throw new Error('Order not found');

            const releases = sellerId
                ? [await this.releaseEscrowPayment(client, order, sellerId, null, 'ADMIN_OVERRIDE', {
                    performedBy: userId,
                    ip,
                    userAgent,
                })]
                : await this.releaseOrderEscrow(client, order, 'ADMIN_OVERRIDE', {
                    performedBy: userId,
                    ip,
                    userAgent,
                });

            return { success: true, releases };
        });
    }

    async refundEscrowFromAdmin({ orderId, sellerId, reason, userId, ip, userAgent }) {
        return this.escrowRepository.withTransaction(async (client) => {
            const order = await this.escrowRepository.findOrderById(client, orderId);
            if (!order) throw new Error('Order not found');

            const refunds = sellerId
                ? [await this.refundEscrowPayment(client, order, sellerId, 0, 'FULL', {
                    performedBy: userId,
                    ip,
                    userAgent,
                    reason,
                })]
                : await this.refundOrderPayments(client, order, 'FULL', {
                    performedBy: userId,
                    ip,
                    userAgent,
                    reason,
                });

            return { success: true, refunds };
        });
    }

    async partialRefundEscrowFromAdmin({ orderId, sellerId, amount, reason, userId, ip, userAgent }) {
        return this.escrowRepository.withTransaction(async (client) => {
            const order = await this.escrowRepository.findOrderById(client, orderId);
            if (!order) throw new Error('Order not found');

            const refund = await this.refundEscrowPayment(client, order, sellerId, amount, 'PARTIAL', {
                performedBy: userId,
                ip,
                userAgent,
                reason,
            });

            return { success: true, refund };
        });
    }

    async freezeEscrowFromAdmin({ orderId, sellerId, reason, userId, ip, userAgent }) {
        return this.escrowRepository.withTransaction(async (client) => {
            const order = await this.escrowRepository.findOrderById(client, orderId);
            if (!order) throw new Error('Order not found');

            const freeze = await this.freezeEscrowPayment(client, order, sellerId, {
                performedBy: userId,
                ip,
                userAgent,
                reason,
            });

            return { success: true, freeze };
        });
    }

    async adjustEscrowFromAdmin({ orderId, sellerId, amount, direction, reason, userId, ip, userAgent }) {
        return this.escrowRepository.withTransaction(async (client) => {
            const order = await this.escrowRepository.findOrderById(client, orderId);
            if (!order) throw new Error('Order not found');

            const adjustment = await this.adjustEscrowPayment(client, order, sellerId, amount, direction, {
                performedBy: userId,
                ip,
                userAgent,
                reason,
            });

            return { success: true, adjustment };
        });
    }
}

module.exports = { EscrowService };
