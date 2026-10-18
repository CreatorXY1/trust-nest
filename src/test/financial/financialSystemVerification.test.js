import { createRequire } from 'node:module';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const { createFinancialHarness } = require('./financialTestHarness.cjs');

const auditContext = {
    performedBy: 'actor-1',
    ip: '127.0.0.1',
    userAgent: 'vitest-financial-verification',
};

async function createHeldEscrow(env, options = {}) {
    const order = env.harness.seedOrder(options);
    await env.harness.withTransaction(async (client) => {
        await env.escrowService.recordPaymentHeld(client, order, auditContext);
    });
    return order;
}

function payment(env, orderId = 'ORD-FIN-1', sellerId = 'seller-1') {
    return env.state.payments[`${orderId}:${sellerId}`];
}

function wallet(env, sellerId = 'seller-1') {
    return env.state.wallets[sellerId];
}

describe('Phase 0B financial test infrastructure', () => {
    let env;

    beforeEach(() => {
        env = createFinancialHarness();
    });

    it('creates isolated financial fixtures and transaction-safe cleanup state per test', async () => {
        await createHeldEscrow(env, { amount: 125 });

        expect(Object.keys(env.state.orders)).toHaveLength(1);
        expect(env.state.ledger).toHaveLength(1);

        env.harness.reset();

        expect(Object.keys(env.state.orders)).toHaveLength(0);
        expect(env.state.wallets).toEqual({});
        expect(env.state.ledger).toEqual([]);
        expect(env.state.audit).toEqual([]);
    });

    it('rolls back failed financial transactions in the in-memory database harness', async () => {
        const order = env.harness.seedOrder({ amount: 300 });

        await expect(env.harness.withTransaction(async (client) => {
            await env.escrowService.recordPaymentHeld(client, order, auditContext);
            throw new Error('force rollback');
        })).rejects.toThrow('force rollback');

        expect(env.state.wallets).toEqual({});
        expect(env.state.payments).toEqual({});
        expect(env.state.ledger).toEqual([]);
        expect(env.state.audit).toEqual([]);
    });
});

describe('Phase 0B escrow and wallet verification', () => {
    let env;

    beforeEach(() => {
        env = createFinancialHarness();
    });

    it('records payment holds with wallet balance, escrow payment, ledger, and audit entries', async () => {
        const order = await createHeldEscrow(env, { amount: 1000 });

        expect(wallet(env)).toMatchObject({
            seller_id: 'seller-1',
            available_balance: 0,
            held_balance: 1000,
            released_balance: 0,
            refunded_balance: 0,
        });
        expect(payment(env)).toMatchObject({
            order_id: order.id,
            seller_id: 'seller-1',
            buyer_id: 'buyer-1',
            amount: 1000,
            refunded_amount: 0,
            financial_state: 'HELD',
        });
        expect(env.state.ledger).toMatchObject([
            {
                transaction_type: 'PAYMENT_HELD',
                amount: 1000,
                balance_before: 0,
                balance_after: 1000,
                performed_by: 'actor-1',
            },
        ]);
        expect(env.state.audit).toMatchObject([
            {
                action: 'PAYMENT_HELD',
                order_id: order.id,
                amount: 1000,
                user_id: 'actor-1',
            },
        ]);

        await env.harness.withTransaction(async (client) => {
            await env.escrowService.recordPaymentHeld(client, order, auditContext);
        });

        expect(env.state.ledger).toHaveLength(1);
        expect(wallet(env).held_balance).toBe(1000);
    });

    it('adds consecutive decimal holds numerically and records exact ledger balances', async () => {
        const firstOrder = await createHeldEscrow(env, { orderId: 'ORD-HOLD-1', amount: '100.00' });
        const secondOrder = await createHeldEscrow(env, { orderId: 'ORD-HOLD-2', amount: '100.00' });
        const thirdOrder = await createHeldEscrow(env, { orderId: 'ORD-HOLD-3', amount: '50.25' });

        expect(firstOrder.id).toBe('ORD-HOLD-1');
        expect(secondOrder.id).toBe('ORD-HOLD-2');
        expect(thirdOrder.id).toBe('ORD-HOLD-3');
        expect(wallet(env)).toMatchObject({ held_balance: 250.25 });
        expect(env.state.ledger.map(({ balance_before, balance_after }) => [balance_before, balance_after])).toEqual([
            [0, 100],
            [100, 200],
            [200, 250.25],
        ]);
        expect(env.state.payments['ORD-HOLD-2:seller-1']).toMatchObject({ amount: 100, financial_state: 'HELD' });
        expect(env.state.audit.map(({ action, amount }) => [action, amount])).toEqual([
            ['PAYMENT_HELD', 100],
            ['PAYMENT_HELD', 100],
            ['PAYMENT_HELD', 50.25],
        ]);
    });

    it('releases and refunds balances correctly after multiple holds', async () => {
        const firstOrder = await createHeldEscrow(env, { orderId: 'ORD-MULTI-1', amount: '100.00' });
        const secondOrder = await createHeldEscrow(env, { orderId: 'ORD-MULTI-2', amount: '100.00' });

        await env.harness.withTransaction((client) => env.escrowService.refundEscrowPayment(
            client,
            firstOrder,
            'seller-1',
            '25.25',
            'PARTIAL',
            auditContext,
        ));
        expect(wallet(env)).toMatchObject({ held_balance: 174.75, refunded_balance: 25.25 });
        expect(env.state.ledger.at(-1)).toMatchObject({ balance_before: 200, balance_after: 174.75 });

        await env.harness.withTransaction((client) => env.escrowService.releaseEscrowPayment(
            client,
            secondOrder,
            'seller-1',
            null,
            'MANUAL',
            auditContext,
        ));
        expect(wallet(env)).toMatchObject({ held_balance: 74.75, available_balance: 100, released_balance: 100 });
        expect(env.state.ledger.at(-1)).toMatchObject({ balance_before: 174.75, balance_after: 74.75 });

        await env.harness.withTransaction((client) => env.escrowService.refundEscrowPayment(
            client,
            firstOrder,
            'seller-1',
            0,
            'FULL',
            auditContext,
        ));
        expect(wallet(env)).toMatchObject({ held_balance: 0, available_balance: 100, released_balance: 100, refunded_balance: 100 });
        expect(env.state.ledger.at(-1)).toMatchObject({ balance_before: 74.75, balance_after: 0 });
    });

    it('keeps held balances and ledgers isolated across multiple sellers', async () => {
        const order = env.harness.seedOrder({ orderId: 'ORD-MULTI-SELLER', amount: '100.00', sellerId: 'seller-1' });
        env.state.orderItems.push({
            id: 'item-seller-2',
            order_id: order.id,
            seller_id: 'seller-2',
            quantity: 1,
            price: '50.25',
        });

        await env.harness.withTransaction((client) => env.escrowService.recordPaymentHeld(client, order, auditContext));

        expect(wallet(env, 'seller-1')).toMatchObject({ held_balance: 100 });
        expect(wallet(env, 'seller-2')).toMatchObject({ held_balance: 50.25 });
        expect(env.state.ledger.map(({ seller_id, balance_before, balance_after }) => [seller_id, balance_before, balance_after])).toEqual([
            ['seller-1', 0, 100],
            ['seller-2', 0, 50.25],
        ]);
    });

    it('moves buyer-confirmed receipt to finance review without releasing escrow', async () => {
        const order = await createHeldEscrow(env, { amount: 450, status: 'DELIVERED' });

        const result = await env.buyerService.confirmReceipt({
            orderId: order.id,
            userId: order.buyer_id,
            ip: '127.0.0.1',
            userAgent: 'buyer-confirm',
        });

        expect(result).toEqual({ success: true, status: 'HANDOVER_VERIFIED' });
        expect(env.state.orders[order.id].status).toBe('HANDOVER_VERIFIED');
        expect(payment(env).financial_state).toBe('HELD');
        expect(wallet(env)).toMatchObject({
            held_balance: 450,
            available_balance: 0,
            released_balance: 0,
        });
        expect(env.state.settlements).toEqual([]);
        expect(env.state.ledger.map((row) => row.transaction_type)).toEqual(['PAYMENT_HELD']);

        const repeatedConfirmation = await env.buyerService.confirmReceipt({
            orderId: order.id,
            userId: order.buyer_id,
            ip: '127.0.0.1',
            userAgent: 'buyer-confirm-retry',
        });
        expect(repeatedConfirmation).toEqual({ success: true, status: 'HANDOVER_VERIFIED' });
        expect(env.state.settlements).toEqual([]);
    });

    it('moves QR handover verification to finance review without releasing escrow', async () => {
        const order = await createHeldEscrow(env, { amount: 275, status: 'OUT_FOR_DELIVERY' });
        const { qrData: qrPayload } = await env.buyerService.getQr(order.id, order.buyer_id);

        const result = await env.buyerService.verifyQr({
            qrPayload,
            userId: order.buyer_id,
            ip: '127.0.0.1',
            userAgent: 'qr-scan',
        });

        expect(result).toEqual({ success: true, status: 'HANDOVER_VERIFIED', orderId: order.id });
        expect(payment(env).financial_state).toBe('HELD');
        expect(env.state.orders[order.id].status).toBe('HANDOVER_VERIFIED');
        expect(wallet(env)).toMatchObject({ held_balance: 275, available_balance: 0, released_balance: 0 });
        expect(env.state.settlements).toEqual([]);
        expect(Object.values(env.state.handoverTokens)).toMatchObject([{ consumed_at: expect.any(String) }]);
    });

    it('rejects cross-user, forged, malformed, and replayed QR attempts without financial side effects', async () => {
        const order = await createHeldEscrow(env, { amount: 325, status: 'OUT_FOR_DELIVERY' });
        const { qrData } = await env.buyerService.getQr(order.id, order.buyer_id);
        const [signedBody, signature] = qrData.split('.');
        const signedPayload = JSON.parse(Buffer.from(signedBody, 'base64url').toString('utf8'));
        const forgedBuyerQr = `${Buffer.from(JSON.stringify({ ...signedPayload, buyerId: 'attacker-buyer' })).toString('base64url')}.${signature}`;
        const forgedOrderQr = `${Buffer.from(JSON.stringify({ ...signedPayload, orderId: 'ORD-FORGED' })).toString('base64url')}.${signature}`;
        const before = JSON.stringify({
            order: env.state.orders[order.id],
            payment: env.state.payments[env.paymentKey(order.id, 'seller-1')],
            settlements: env.state.settlements,
            ledger: env.state.ledger,
            refunds: env.state.refunds,
        });

        await expect(env.buyerService.verifyQr({ qrPayload: qrData, userId: 'attacker-buyer' }))
            .rejects.toMatchObject({ status: 403 });
        await expect(env.buyerService.verifyQr({ qrPayload: forgedBuyerQr, userId: order.buyer_id }))
            .rejects.toMatchObject({ status: 400 });
        await expect(env.buyerService.verifyQr({ qrPayload: forgedOrderQr, userId: order.buyer_id }))
            .rejects.toMatchObject({ status: 400 });
        await expect(env.buyerService.verifyQr({ qrPayload: `${qrData.slice(0, -1)}x`, userId: order.buyer_id }))
            .rejects.toMatchObject({ status: 400 });
        await expect(env.buyerService.verifyQr({ qrPayload: 'not-a-qr', userId: order.buyer_id }))
            .rejects.toMatchObject({ status: 400 });

        expect(JSON.stringify({
            order: env.state.orders[order.id],
            payment: env.state.payments[env.paymentKey(order.id, 'seller-1')],
            settlements: env.state.settlements,
            ledger: env.state.ledger,
            refunds: env.state.refunds,
        })).toBe(before);

        await env.buyerService.verifyQr({ qrPayload: qrData, userId: order.buyer_id });
        await expect(env.buyerService.verifyQr({ qrPayload: qrData, userId: order.buyer_id }))
            .rejects.toMatchObject({ status: expect.any(Number) });
        expect(env.state.settlements).toHaveLength(0);
        expect(env.state.refunds).toHaveLength(0);
        expect(env.state.orders[order.id].status).toBe('HANDOVER_VERIFIED');
        expect(payment(env).financial_state).toBe('HELD');
    });

    it('allows admin override release after a verified order freeze is resolved', async () => {
        const order = await createHeldEscrow(env, { amount: 600, status: 'HANDOVER_VERIFIED' });

        await env.harness.withTransaction(async (client) => {
            await env.escrowService.freezeEscrowPayment(client, order, 'seller-1', {
                ...auditContext,
                reason: 'Admin review',
            });
        });

        await env.harness.withTransaction(async (client) => {
            await env.escrowService.unfreezeEscrowPayment(client, order, 'seller-1', {
                ...auditContext,
                reason: 'Dispute resolved in favor of the seller',
            });
        });

        const releaseRequest = {
            orderId: order.id,
            reason: 'Verified order released after dispute review',
            userId: 'admin-1',
            ip: '127.0.0.1',
            userAgent: 'admin-release',
        };
        await env.escrowService.releaseOrderEscrowFromAdmin(releaseRequest);
        const retry = await env.escrowService.releaseOrderEscrowFromAdmin(releaseRequest);

        expect(payment(env).financial_state).toBe('RELEASED');
        expect(retry).toEqual({ success: true, releases: [null], orderStatus: 'COMPLETED' });
        expect(wallet(env)).toMatchObject({ held_balance: 0, available_balance: 600, released_balance: 600 });
        expect(env.state.settlements).toMatchObject([{ release_method: 'MANUAL' }]);
        expect(env.state.audit.at(-1)).toMatchObject({
            action: 'FUND_RELEASED',
            user_id: 'admin-1',
            amount: 600,
        });
    });

    it('moves eligible delivered escrow to finance review without releasing funds', async () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-07-24T00:00:00.000Z'));
        const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

        try {
            await createHeldEscrow(env, {
                amount: 700,
                status: 'DELIVERED',
                updatedAt: new Date('2026-07-19T00:00:00.000Z').toISOString(),
            });

            await env.releaseEscrowFundsJob();
            await env.releaseEscrowFundsJob();

            expect(env.state.orders['ORD-FIN-1']).toMatchObject({ status: 'HANDOVER_VERIFIED', version: 1 });
            expect(payment(env).financial_state).toBe('HELD');
            expect(env.state.settlements).toEqual([]);
            expect(wallet(env)).toMatchObject({ held_balance: 700, available_balance: 0, released_balance: 0 });
            expect(env.state.trackingEvents).toContainEqual(expect.objectContaining({
                orderId: 'ORD-FIN-1',
                status: 'HANDOVER_VERIFIED',
            }));
            expect(env.state.emittedEvents).toMatchObject([
                { room: 'order:ORD-FIN-1', event: 'order:updated', payload: { orderId: 'ORD-FIN-1', status: 'HANDOVER_VERIFIED' } },
            ]);
        } finally {
            consoleSpy.mockRestore();
            vi.useRealTimers();
        }
    });

    it('processes partial and full refunds with correct balances, states, ledger rows, and audit rows', async () => {
        const order = await createHeldEscrow(env, { amount: 1000 });

        await env.harness.withTransaction(async (client) => {
            await env.escrowService.refundEscrowPayment(client, order, 'seller-1', 300, 'PARTIAL', {
                ...auditContext,
                reason: 'Damaged accessory',
            });
        });

        expect(payment(env)).toMatchObject({ financial_state: 'PARTIALLY_REFUNDED', refunded_amount: 300 });
        expect(wallet(env)).toMatchObject({ held_balance: 700, refunded_balance: 300 });

        await env.harness.withTransaction(async (client) => {
            await env.escrowService.refundEscrowPayment(client, order, 'seller-1', 0, 'FULL', {
                ...auditContext,
                reason: 'Remaining refund',
            });
        });

        expect(payment(env)).toMatchObject({ financial_state: 'REFUNDED', refunded_amount: 1000 });
        expect(wallet(env)).toMatchObject({ held_balance: 0, refunded_balance: 1000 });
        expect(env.state.refunds.map((row) => row.refund_type)).toEqual(['PARTIAL', 'FULL']);
        expect(env.state.ledger.map((row) => row.transaction_type)).toEqual(['PAYMENT_HELD', 'PARTIAL_REFUND', 'REFUND']);
        expect(env.state.audit.map((row) => row.action)).toEqual(['PAYMENT_HELD', 'REFUND_ISSUED', 'REFUND_ISSUED']);
    });

    it('rejects invalid refunds and released-escrow refund attempts without balance corruption', async () => {
        const order = await createHeldEscrow(env, { amount: 250 });

        await expect(env.harness.withTransaction(async (client) => {
            await env.escrowService.refundEscrowPayment(client, order, 'seller-1', 300, 'PARTIAL', auditContext);
        })).rejects.toThrow('Refund amount exceeds remaining held escrow balance');

        expect(wallet(env).held_balance).toBe(250);
        expect(env.state.refunds).toHaveLength(0);

        await env.harness.withTransaction(async (client) => {
            await env.escrowService.releaseOrderEscrow(client, order, 'MANUAL', auditContext);
        });

        await expect(env.harness.withTransaction(async (client) => {
            await env.escrowService.refundEscrowPayment(client, order, 'seller-1', 1, 'PARTIAL', auditContext);
        })).rejects.toThrow('Released escrow funds cannot be refunded');

        expect(wallet(env)).toMatchObject({ held_balance: 0, available_balance: 250, refunded_balance: 0 });
    });

    it('freezes escrow, blocks non-admin release, and records freeze ledger/audit markers', async () => {
        const order = await createHeldEscrow(env, { amount: 500 });

        await env.harness.withTransaction(async (client) => {
            await env.escrowService.freezeEscrowPayment(client, order, 'seller-1', {
                ...auditContext,
                reason: 'Dispute review',
            });
        });

        expect(payment(env).financial_state).toBe('FROZEN');
        expect(wallet(env).held_balance).toBe(500);
        expect(env.state.freezes).toMatchObject([{ status: 'FROZEN', reason: 'Dispute review' }]);
        expect(env.state.ledger.at(-1)).toMatchObject({
            transaction_type: 'ADJUSTMENT',
            amount: 0,
            balance_before: 500,
            balance_after: 500,
        });
        expect(env.state.audit.at(-1)).toMatchObject({ action: 'ESCROW_FROZEN', amount: 0 });

        await expect(env.harness.withTransaction(async (client) => {
            await env.escrowService.releaseOrderEscrow(client, order, 'MANUAL', auditContext);
        })).rejects.toThrow('Frozen escrow cannot be released until the freeze is resolved');
    });

    it('releases the non-refunded remainder after a partial refund', async () => {
        const order = await createHeldEscrow(env, { amount: 1000 });

        await env.harness.withTransaction(async (client) => {
            await env.escrowService.refundEscrowPayment(client, order, 'seller-1', 300, 'PARTIAL', auditContext);
        });

        await env.harness.withTransaction(async (client) => {
            await env.escrowService.releaseOrderEscrow(client, order, 'MANUAL', auditContext);
        });

        expect(wallet(env)).toMatchObject({
            held_balance: 0,
            available_balance: 700,
            released_balance: 700,
            refunded_balance: 300,
        });
        expect(payment(env)).toMatchObject({
            financial_state: 'RELEASED',
            refunded_amount: 300,
        });
        expect(env.state.settlements).toMatchObject([{ release_method: 'MANUAL', amount: 700 }]);
        expect(env.state.ledger.map((row) => row.transaction_type)).toEqual(['PAYMENT_HELD', 'PARTIAL_REFUND', 'RELEASE']);
    });

    it('releases the non-refunded remainder after multiple partial refunds', async () => {
        const order = await createHeldEscrow(env, { amount: 1000 });

        await env.harness.withTransaction(async (client) => {
            await env.escrowService.refundEscrowPayment(client, order, 'seller-1', 200, 'PARTIAL', auditContext);
        });
        await env.harness.withTransaction(async (client) => {
            await env.escrowService.refundEscrowPayment(client, order, 'seller-1', 125, 'PARTIAL', auditContext);
        });

        await env.harness.withTransaction(async (client) => {
            await env.escrowService.releaseOrderEscrow(client, order, 'MANUAL', auditContext);
        });

        expect(wallet(env)).toMatchObject({
            held_balance: 0,
            available_balance: 675,
            released_balance: 675,
            refunded_balance: 325,
        });
        expect(payment(env)).toMatchObject({
            financial_state: 'RELEASED',
            refunded_amount: 325,
        });
        expect(env.state.settlements).toMatchObject([{ release_method: 'MANUAL', amount: 675 }]);
    });

    it('moves partially refunded delivered escrow to finance review without releasing the remainder', async () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-07-24T00:00:00.000Z'));
        const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

        try {
            const order = await createHeldEscrow(env, {
                amount: 1000,
                status: 'DELIVERED',
                updatedAt: new Date('2026-07-19T00:00:00.000Z').toISOString(),
            });

            await env.harness.withTransaction(async (client) => {
                await env.escrowService.refundEscrowPayment(client, order, 'seller-1', 250, 'PARTIAL', auditContext);
            });

            await env.releaseEscrowFundsJob();

            expect(env.state.orders[order.id].status).toBe('HANDOVER_VERIFIED');
            expect(payment(env)).toMatchObject({ financial_state: 'PARTIALLY_REFUNDED', refunded_amount: 250 });
            expect(wallet(env)).toMatchObject({
                held_balance: 750,
                available_balance: 0,
                released_balance: 0,
                refunded_balance: 250,
            });
            expect(env.state.settlements).toEqual([]);
        } finally {
            consoleSpy.mockRestore();
            vi.useRealTimers();
        }
    });

    it('admin single-seller override releases held funds after a verified dispute freeze is resolved', async () => {
        const order = await createHeldEscrow(env, { amount: 600, status: 'HANDOVER_VERIFIED' });

        await env.harness.withTransaction(async (client) => {
            await env.escrowService.freezeEscrowPayment(client, order, 'seller-1', {
                ...auditContext,
                reason: 'Admin review',
            });
        });

        await env.harness.withTransaction(async (client) => {
            await env.escrowService.unfreezeEscrowPayment(client, order, 'seller-1', {
                ...auditContext,
                reason: 'Dispute resolved in favor of the seller',
            });
        });

        await env.escrowService.releaseOrderEscrowFromAdmin({
            orderId: order.id,
            sellerId: 'seller-1',
            reason: 'Verified order released after dispute review',
            userId: 'admin-1',
            ip: '127.0.0.1',
            userAgent: 'admin-release',
        });

        expect(payment(env).financial_state).toBe('RELEASED');
        expect(wallet(env)).toMatchObject({ held_balance: 0, available_balance: 600, released_balance: 600 });
        expect(env.state.settlements).toMatchObject([{ release_method: 'MANUAL', amount: 600 }]);
        expect(env.state.audit.at(-1)).toMatchObject({ action: 'FUND_RELEASED', user_id: 'admin-1', amount: 600 });
    });
});

describe('Phase 0B dispute integration verification', () => {
    let env;

    beforeEach(() => {
        env = createFinancialHarness();
    });

    it('opens a dispute, freezes escrow, creates an OPEN dispute, and adds order tracking', async () => {
        const order = await createHeldEscrow(env, { amount: 800 });

        const result = await env.disputeService.createDispute({
            orderId: order.id,
            category: 'DAMAGED_PRODUCT',
            description: 'Item arrived damaged',
            requestedResolution: 'REFUND',
            userId: order.buyer_id,
        });

        expect(result.status).toBe('OPEN');
        expect(env.state.disputes[result.disputeId]).toMatchObject({
            order_id: order.id,
            buyer_id: order.buyer_id,
            seller_id: 'seller-1',
            status: 'OPEN',
        });
        expect(payment(env).financial_state).toBe('FROZEN');
        expect(env.state.orders[order.id].status).toBe('DISPUTED');
        expect(env.state.freezes).toMatchObject([{ status: 'FROZEN', reason: 'Dispute Opened' }]);
        expect(env.state.trackingEvents.at(-1)).toMatchObject({
            orderId: order.id,
            status: 'DISPUTED',
            note: 'Buyer opened a dispute. Funds frozen.',
        });
    });

    it('resolves buyer-wins disputes with a full refund and traceable ledger/audit output', async () => {
        const order = await createHeldEscrow(env, { amount: 800 });
        const { disputeId } = await env.disputeService.createDispute({
            orderId: order.id,
            category: 'DAMAGED_PRODUCT',
            description: 'Item arrived damaged',
            requestedResolution: 'REFUND',
            userId: order.buyer_id,
        });

        await env.disputeService.resolveDispute({
            disputeId,
            resolutionType: 'BUYER_WINS',
            decisionSummary: 'Evidence supports buyer',
            refundAmount: 0,
            adminId: 'admin-1',
            adminRole: 'DISPUTE_RESOLUTION_SPECIALIST',
            ip: '127.0.0.1',
            userAgent: 'admin-dispute',
        });

        expect(env.state.disputes[disputeId].status).toBe('RESOLVED');
        expect(env.state.orders[order.id].status).toBe('REFUNDED');
        expect(payment(env)).toMatchObject({ financial_state: 'REFUNDED', refunded_amount: 800 });
        expect(wallet(env)).toMatchObject({ held_balance: 0, refunded_balance: 800 });
        expect(env.state.disputeResolutions).toMatchObject([{ resolution_type: 'BUYER_WINS' }]);
        expect(env.state.ledger.at(-1)).toMatchObject({ transaction_type: 'REFUND', amount: 800 });
        expect(env.state.audit.at(-1)).toMatchObject({ action: 'REFUND_ISSUED', user_id: 'admin-1' });

        const financialCounts = {
            refunds: env.state.refunds.length,
            settlements: env.state.settlements.length,
            ledger: env.state.ledger.length,
            audit: env.state.audit.length,
        };
        await expect(env.disputeService.resolveDispute({
            disputeId,
            resolutionType: 'BUYER_WINS',
            decisionSummary: 'Duplicate resolution attempt',
            refundAmount: 800,
            adminId: 'admin-1',
            adminRole: 'DISPUTE_RESOLUTION_SPECIALIST',
        })).rejects.toMatchObject({ status: 409 });
        expect({
            refunds: env.state.refunds.length,
            settlements: env.state.settlements.length,
            ledger: env.state.ledger.length,
            audit: env.state.audit.length,
        }).toEqual(financialCounts);
    });

    it('rejects unauthorized dispute resolution before any financial mutation', async () => {
        const order = await createHeldEscrow(env, { amount: 700 });
        const { disputeId } = await env.disputeService.createDispute({
            orderId: order.id,
            category: 'DAMAGED_PRODUCT',
            description: 'Unauthorized resolution test',
            requestedResolution: 'REFUND',
            userId: order.buyer_id,
        });
        const before = JSON.stringify({
            order: env.state.orders[order.id],
            payment: env.state.payments[env.paymentKey(order.id, 'seller-1')],
            freezes: env.state.freezes,
            refunds: env.state.refunds,
            settlements: env.state.settlements,
            ledger: env.state.ledger,
            dispute: env.state.disputes[disputeId],
        });

        await expect(env.disputeService.resolveDispute({
            disputeId,
            resolutionType: 'BUYER_WINS',
            decisionSummary: 'Audit viewer must not resolve',
            refundAmount: 700,
            adminId: 'audit-viewer-1',
            adminRole: 'AUDIT_VIEWER',
        })).rejects.toMatchObject({ status: 403 });
        await expect(env.disputeService.resolveDispute({
            disputeId,
            resolutionType: 'BUYER_WINS',
            decisionSummary: 'Payment officer must not resolve without dispute role',
            refundAmount: 700,
            adminId: 'finance-admin-1',
            adminRole: 'PAYMENT_SETTLEMENT_OFFICER',
        })).rejects.toMatchObject({ status: 403 });
        await expect(env.disputeService.resolveDispute({
            disputeId,
            resolutionType: 'BUYER_WINS',
            decisionSummary: 'Buyer cannot resolve as an administrator',
            refundAmount: 700,
            adminId: order.buyer_id,
        })).rejects.toMatchObject({ status: 403 });

        expect(JSON.stringify({
            order: env.state.orders[order.id],
            payment: env.state.payments[env.paymentKey(order.id, 'seller-1')],
            freezes: env.state.freezes,
            refunds: env.state.refunds,
            settlements: env.state.settlements,
            ledger: env.state.ledger,
            dispute: env.state.disputes[disputeId],
        })).toBe(before);
    });

    it('resolves partial settlements with partial refund accounting and completed order status', async () => {
        const order = await createHeldEscrow(env, { amount: 900 });
        const { disputeId } = await env.disputeService.createDispute({
            orderId: order.id,
            category: 'WRONG_ITEM',
            description: 'Partial item mismatch',
            requestedResolution: 'PARTIAL_REFUND',
            userId: order.buyer_id,
        });

        await env.disputeService.resolveDispute({
            disputeId,
            resolutionType: 'PARTIAL_SETTLEMENT',
            decisionSummary: 'Partial settlement approved',
            refundAmount: 250,
            adminId: 'admin-1',
            adminRole: 'DISPUTE_RESOLUTION_SPECIALIST',
            ip: '127.0.0.1',
            userAgent: 'admin-dispute',
        });

        expect(env.state.orders[order.id].status).toBe('COMPLETED');
        expect(payment(env)).toMatchObject({ financial_state: 'PARTIALLY_REFUNDED', refunded_amount: 250 });
        expect(wallet(env)).toMatchObject({ held_balance: 650, refunded_balance: 250 });
        expect(env.state.ledger.at(-1)).toMatchObject({ transaction_type: 'PARTIAL_REFUND', amount: 250 });
    });

    it('supports one appeal after resolution and closes the case after appeal review', async () => {
        const order = await createHeldEscrow(env, { amount: 450 });
        const { disputeId } = await env.disputeService.createDispute({
            orderId: order.id,
            category: 'DAMAGED_PRODUCT',
            description: 'Item arrived damaged',
            requestedResolution: 'REFUND',
            userId: order.buyer_id,
        });
        await env.disputeService.resolveDispute({
            disputeId,
            resolutionType: 'SELLER_WINS',
            decisionSummary: 'Seller evidence accepted',
            correctionReason: 'Seller evidence supports the governed correction.',
            refundAmount: 0,
            adminId: 'admin-1',
            adminRole: 'DISPUTE_RESOLUTION_SPECIALIST',
        });

        await env.disputeService.submitAppeal({
            disputeId,
            userId: order.buyer_id,
            role: 'buyer',
            appealReason: 'NEW_EVIDENCE',
            writtenJustification: 'I have additional photos.',
        });

        expect(env.state.disputes[disputeId].status).toBe('APPEALED');
        await expect(env.disputeService.submitAppeal({
            disputeId,
            userId: order.buyer_id,
            role: 'buyer',
            appealReason: 'NEW_EVIDENCE',
            writtenJustification: 'Duplicate appeal',
        })).rejects.toThrow('Dispute must be resolved or closed to appeal');

        await env.disputeService.resolveAppeal({
            disputeId,
            status: 'DENIED',
            finalDecisionNote: 'Original decision stands',
            adminId: 'admin-2',
            adminRole: 'DISPUTE_RESOLUTION_SPECIALIST',
        });

        expect(env.state.disputeAppeals[0]).toMatchObject({ status: 'DENIED', reviewed_by: 'admin-2' });
        expect(env.state.disputes[disputeId]).toMatchObject({ status: 'CLOSED', admin_id: 'admin-2' });
    });

    it('writes ledger and audit records when a buyer opens a dispute freeze', async () => {
        const order = await createHeldEscrow(env, { amount: 800 });
        const startingLedgerCount = env.state.ledger.length;
        const startingAuditCount = env.state.audit.length;

        await env.disputeService.createDispute({
            orderId: order.id,
            category: 'DAMAGED_PRODUCT',
            description: 'Item arrived damaged',
            requestedResolution: 'REFUND',
            userId: order.buyer_id,
        });

        expect(env.state.ledger).toHaveLength(startingLedgerCount + 1);
        expect(env.state.audit).toHaveLength(startingAuditCount + 1);
        expect(env.state.ledger.at(-1)).toMatchObject({
            transaction_type: 'ADJUSTMENT',
            amount: 0,
            balance_before: 800,
            balance_after: 800,
        });
        expect(env.state.audit.at(-1)).toMatchObject({ action: 'ESCROW_FROZEN' });
    });

    it('unfreezes escrow financial state when a seller wins a dispute', async () => {
        const order = await createHeldEscrow(env, { amount: 500 });
        const { disputeId } = await env.disputeService.createDispute({
            orderId: order.id,
            category: 'DAMAGED_PRODUCT',
            description: 'Item arrived damaged',
            requestedResolution: 'REFUND',
            userId: order.buyer_id,
        });

        await env.disputeService.resolveDispute({
            disputeId,
            resolutionType: 'SELLER_WINS',
            decisionSummary: 'Seller evidence accepted',
            correctionReason: 'Seller evidence supports the governed correction.',
            refundAmount: 0,
            adminId: 'admin-1',
            adminRole: 'DISPUTE_RESOLUTION_SPECIALIST',
        });

        expect(payment(env).financial_state).toBe('HELD');
        expect(env.state.freezes[0].status).toBe('RESOLVED');
        expect(env.state.orders[order.id].status).toBe('DELIVERED');
        expect(env.state.ledger.at(-1)).toMatchObject({
            transaction_type: 'ADJUSTMENT',
            amount: 0,
            balance_before: 500,
            balance_after: 500,
        });
        expect(env.state.audit.at(-1)).toMatchObject({ action: 'ESCROW_UNFROZEN', user_id: 'admin-1' });
    });

    it('moves seller-wins dispute escrow to finance review after funds are unfrozen', async () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-07-24T00:00:00.000Z'));
        const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

        try {
            const order = await createHeldEscrow(env, {
                amount: 500,
                status: 'DELIVERED',
                updatedAt: new Date('2026-07-19T00:00:00.000Z').toISOString(),
            });
            const { disputeId } = await env.disputeService.createDispute({
                orderId: order.id,
                category: 'DAMAGED_PRODUCT',
                description: 'Item arrived damaged',
                requestedResolution: 'REFUND',
                userId: order.buyer_id,
            });

            await env.disputeService.resolveDispute({
                disputeId,
                resolutionType: 'SELLER_WINS',
                decisionSummary: 'Seller evidence accepted',
                correctionReason: 'Seller evidence supports the governed correction.',
                refundAmount: 0,
                adminId: 'admin-1',
                adminRole: 'DISPUTE_RESOLUTION_SPECIALIST',
                ip: '127.0.0.1',
                userAgent: 'admin-dispute',
            });

            env.state.orders[order.id].updated_at = new Date('2026-07-19T00:00:00.000Z').toISOString();
            await env.releaseEscrowFundsJob();

            expect(env.state.orders[order.id].status).toBe('HANDOVER_VERIFIED');
            expect(payment(env).financial_state).toBe('HELD');
            expect(wallet(env)).toMatchObject({ held_balance: 500, available_balance: 0, released_balance: 0 });
            expect(env.state.settlements).toEqual([]);
        } finally {
            consoleSpy.mockRestore();
            vi.useRealTimers();
        }
    });
});

describe('Phase 0B concurrency and audit safety verification', () => {
    let env;

    beforeEach(() => {
        env = createFinancialHarness();
    });

    it('serializes concurrent holds for one seller without losing a balance update', async () => {
        const first = env.harness.seedOrder({ orderId: 'ORD-CONCURRENT-1', amount: '100.00' });
        const second = env.harness.seedOrder({ orderId: 'ORD-CONCURRENT-2', amount: '100.00' });

        await Promise.all([
            env.harness.withTransaction((client) => env.escrowService.recordPaymentHeld(client, first, auditContext)),
            env.harness.withTransaction((client) => env.escrowService.recordPaymentHeld(client, second, auditContext)),
        ]);

        expect(wallet(env)).toMatchObject({ held_balance: 200 });
        expect(env.state.ledger.map(({ balance_before, balance_after }) => [balance_before, balance_after])).toEqual([
            [0, 100],
            [100, 200],
        ]);
    });

    it('prevents double release under concurrent release requests', async () => {
        const order = await createHeldEscrow(env, { amount: 1000 });

        const results = await Promise.all([
            env.harness.withTransaction((client) => env.escrowService.releaseOrderEscrow(client, order, 'MANUAL', auditContext)),
            env.harness.withTransaction((client) => env.escrowService.releaseOrderEscrow(client, order, 'MANUAL', auditContext)),
        ]);

        expect(results.flat()).toHaveLength(1);
        expect(env.state.settlements).toHaveLength(1);
        expect(env.state.ledger.filter((row) => row.transaction_type === 'RELEASE')).toHaveLength(1);
        expect(wallet(env)).toMatchObject({ held_balance: 0, available_balance: 1000, released_balance: 1000 });
    });

    it('prevents duplicate partial refunds under concurrent retry requests without corrupting balances', async () => {
        const order = await createHeldEscrow(env, { amount: 1000 });

        const results = await Promise.allSettled([
            env.harness.withTransaction((client) => env.escrowService.refundEscrowPayment(client, order, 'seller-1', 250, 'PARTIAL', auditContext)),
            env.harness.withTransaction((client) => env.escrowService.refundEscrowPayment(client, order, 'seller-1', 250, 'PARTIAL', auditContext)),
        ]);

        expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
        expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
        expect(env.state.refunds).toHaveLength(1);
        expect(env.state.ledger.filter((row) => row.transaction_type === 'PARTIAL_REFUND')).toHaveLength(1);
        expect(payment(env)).toMatchObject({ financial_state: 'PARTIALLY_REFUNDED', refunded_amount: 250 });
        expect(wallet(env)).toMatchObject({ held_balance: 750, refunded_balance: 250 });
    });

    it('keeps every completed financial action traceable with timestamps and actor attribution', async () => {
        const order = await createHeldEscrow(env, { amount: 1200, status: 'HANDOVER_VERIFIED' });
        await env.harness.withTransaction(async (client) => {
            await env.escrowService.freezeEscrowPayment(client, order, 'seller-1', {
                ...auditContext,
                reason: 'Manual compliance hold',
            });
        });
        await env.harness.withTransaction(async (client) => {
            await env.escrowService.unfreezeEscrowPayment(client, order, 'seller-1', {
                ...auditContext,
                reason: 'Dispute resolved in favor of the seller',
            });
        });
        await env.escrowService.releaseOrderEscrowFromAdmin({
            orderId: order.id,
            reason: 'Verified order released after compliance review',
            userId: 'admin-1',
            ip: '127.0.0.1',
            userAgent: 'admin-release',
        });

        const ledgerTypes = env.state.ledger.map((row) => row.transaction_type);
        const auditActions = env.state.audit.map((row) => row.action);

        expect(ledgerTypes).toEqual(['PAYMENT_HELD', 'ADJUSTMENT', 'ADJUSTMENT', 'RELEASE']);
        expect(auditActions).toEqual(['PAYMENT_HELD', 'ESCROW_FROZEN', 'ESCROW_UNFROZEN', 'FUND_RELEASED']);

        for (const ledger of env.state.ledger) {
            expect(ledger.order_id).toBe(order.id);
            expect(ledger.seller_id).toBe('seller-1');
            expect(ledger.created_at).toEqual(expect.any(String));
            expect(Number.isNaN(Date.parse(ledger.created_at))).toBe(false);
            expect(ledger.user_agent).toEqual(expect.any(String));
        }

        for (const audit of env.state.audit) {
            expect(audit.order_id).toBe(order.id);
            expect(audit.created_at).toEqual(expect.any(String));
            expect(Number.isNaN(Date.parse(audit.created_at))).toBe(false);
            expect(audit.ip_address).toBe('127.0.0.1');
        }

        expect(env.state.audit.at(-1)).toMatchObject({
            user_id: 'admin-1',
            action: 'FUND_RELEASED',
            metadata: expect.objectContaining({ sellerId: 'seller-1', releaseMethod: 'MANUAL' }),
        });
    });
});
