'use strict';

const ESCROW_RELEASE_METHODS = new Set(['AUTO', 'MANUAL', 'ADMIN_OVERRIDE']);
const ESCROW_REFUND_TYPES = new Set(['FULL', 'PARTIAL']);
const ESCROW_ADJUSTMENT_DIRECTIONS = new Set(['CREDIT', 'DEBIT']);

function normalizeMoney(value, fallback = 0) {
    const amount = Number.parseFloat(String(value ?? fallback));
    return Number.isFinite(amount) ? amount : fallback;
}

/**
 * Convert a database/API monetary value to exact minor units without using
 * JavaScript floating-point arithmetic. Financial tables use NUMERIC(..., 2),
 * so values are normalized to cents before service-side calculations.
 */
function toMoneyMinorUnits(value, fallback = '0') {
    let raw = String(value ?? fallback).trim();
    if (!/^[+-]?\d+(?:\.\d+)?$/.test(raw)) {
        raw = String(fallback).trim();
    }
    if (!/^[+-]?\d+(?:\.\d+)?$/.test(raw)) {
        return 0n;
    }

    const negative = raw.startsWith('-');
    const unsigned = raw.replace(/^[+-]/, '');
    const [wholePart, fractionPart = ''] = unsigned.split('.');
    const centsText = (fractionPart + '00').slice(0, 2);
    let cents = (BigInt(wholePart) * 100n) + BigInt(centsText);

    // Match NUMERIC(14,2) rounding for values supplied with more than two
    // decimal places, without converting through Number.
    if (fractionPart.length > 2 && fractionPart[2] >= '5') cents += 1n;
    return negative ? -cents : cents;
}

function formatMoneyMinorUnits(minorUnits) {
    const cents = typeof minorUnits === 'bigint' ? minorUnits : BigInt(minorUnits);
    const negative = cents < 0n;
    const absolute = negative ? -cents : cents;
    const whole = absolute / 100n;
    const fraction = String(absolute % 100n).padStart(2, '0');
    return `${negative ? '-' : ''}${whole}.${fraction}`;
}

function normalizeMoneyDecimal(value, fallback = '0') {
    return formatMoneyMinorUnits(toMoneyMinorUnits(value, fallback));
}

function addMoney(left, right) {
    return formatMoneyMinorUnits(toMoneyMinorUnits(left) + toMoneyMinorUnits(right));
}

function subtractMoney(left, right) {
    return formatMoneyMinorUnits(toMoneyMinorUnits(left) - toMoneyMinorUnits(right));
}

function compareMoney(left, right) {
    const leftMinorUnits = toMoneyMinorUnits(left);
    const rightMinorUnits = toMoneyMinorUnits(right);
    return leftMinorUnits === rightMinorUnits ? 0 : leftMinorUnits > rightMinorUnits ? 1 : -1;
}

function normalizeAuditIp(value) {
    const ip = String(value ?? '').replace(/^::ffff:/, '').trim();
    return ip || null;
}

function getAuditContext(req) {
    return {
        ip: normalizeAuditIp(req.ip),
        userAgent: req.get('user-agent') || null,
    };
}

function normalizeEscrowLedgerRow(row) {
    return {
        id: row.id,
        orderId: row.order_id,
        sellerId: row.seller_id,
        buyerId: row.buyer_id,
        transactionType: row.transaction_type,
        amount: normalizeMoney(row.amount),
        balanceBefore: normalizeMoney(row.balance_before),
        balanceAfter: normalizeMoney(row.balance_after),
        referenceId: row.reference_id,
        notes: row.notes,
        performedBy: row.performed_by,
        performedByName: row.performed_by_name,
        ipAddress: row.ip_address,
        userAgent: row.user_agent,
        createdAt: row.created_at,
        financialState: row.financial_state,
        settlementStatus: row.settlement_status,
        settlementReleasedAt: row.settlement_released_at,
    };
}

function normalizeEscrowPaymentRow(row) {
    return {
        id: row.id,
        orderId: row.order_id,
        sellerId: row.seller_id,
        buyerId: row.buyer_id,
        amount: normalizeMoney(row.amount),
        refundedAmount: normalizeMoney(row.refunded_amount),
        financialState: row.financial_state,
        orderStatus: row.order_status,
        orderTotal: normalizeMoney(row.order_total),
        availableBalance: normalizeMoney(row.available_balance),
        heldBalance: normalizeMoney(row.held_balance),
        releasedBalance: normalizeMoney(row.released_balance),
        refundedBalance: normalizeMoney(row.refunded_balance),
        createdAt: row.created_at,
        updatedAt: row.updated_at,
    };
}

function calculateSettlementAmount(amount, feePercent = 2.5) {
    const numAmount = normalizeMoney(amount);
    const numFee = normalizeMoney(feePercent);
    const fee = numAmount * (numFee / 100);
    return normalizeMoney(numAmount - fee);
}

function calculateEscrowBalance(available, held, released, refunded) {
    return {
        available: normalizeMoney(available),
        held: normalizeMoney(held),
        released: normalizeMoney(released),
        refunded: normalizeMoney(refunded),
    };
}

function buildEscrowSummary(balances) {
    return {
        availableBalance: normalizeMoney(balances.available_balance ?? balances.availableBalance),
        heldBalance: normalizeMoney(balances.held_balance ?? balances.heldBalance),
        releasedBalance: normalizeMoney(balances.released_balance ?? balances.releasedBalance),
        refundedBalance: normalizeMoney(balances.refunded_balance ?? balances.refundedBalance),
    };
}

module.exports = {
    ESCROW_RELEASE_METHODS,
    ESCROW_REFUND_TYPES,
    ESCROW_ADJUSTMENT_DIRECTIONS,
    normalizeMoney,
    toMoneyMinorUnits,
    normalizeMoneyDecimal,
    addMoney,
    subtractMoney,
    compareMoney,
    normalizeAuditIp,
    getAuditContext,
    normalizeEscrowLedgerRow,
    normalizeEscrowPaymentRow,
    calculateSettlementAmount,
    calculateEscrowBalance,
    buildEscrowSummary,
};
