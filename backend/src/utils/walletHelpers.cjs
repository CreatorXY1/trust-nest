'use strict';

const { normalizeMoney } = require('./escrowHelpers.cjs');

/**
 * Normalizes a raw `seller_wallets` database row into the camelCase API shape.
 * Returns `null` if the input row is falsy.
 *
 * @param {Object|null} row - Raw database row from `seller_wallets`.
 * @returns {Object|null} Normalized wallet object or null.
 */
function normalizeWalletBalance(row) {
    if (!row) return null;
    return {
        sellerId: row.seller_id,
        availableBalance: normalizeMoney(row.available_balance),
        heldBalance: normalizeMoney(row.held_balance),
        releasedBalance: normalizeMoney(row.released_balance),
        refundedBalance: normalizeMoney(row.refunded_balance),
    };
}

/**
 * Builds a default zero-balance wallet object for a given seller.
 * Used as a fallback when no wallet row exists in the database.
 *
 * @param {string} sellerId - The seller's user ID.
 * @returns {Object} Default wallet object with all balances set to 0.
 */
function buildDefaultWallet(sellerId) {
    return {
        sellerId,
        availableBalance: 0,
        heldBalance: 0,
        releasedBalance: 0,
        refundedBalance: 0,
    };
}

/**
 * Calculates the withdrawable balance for a seller wallet.
 * Currently equals `availableBalance`. Future-proofed for minimum-balance
 * or hold rules.
 *
 * @param {Object} wallet - Normalized wallet object.
 * @returns {number} Withdrawable balance.
 */
function calculateWithdrawableBalance(wallet) {
    return normalizeMoney(wallet?.availableBalance ?? wallet?.available_balance);
}

/**
 * Builds a wallet summary combining normalized balances with computed fields.
 *
 * @param {Object|null} row - Raw database row from `seller_wallets`.
 * @param {string} sellerId - The seller's user ID (used for fallback).
 * @returns {Object} Wallet summary object.
 */
function buildWalletSummary(row, sellerId) {
    const wallet = normalizeWalletBalance(row) ?? buildDefaultWallet(sellerId);
    return {
        ...wallet,
        withdrawableBalance: calculateWithdrawableBalance(wallet),
    };
}

module.exports = {
    normalizeWalletBalance,
    buildDefaultWallet,
    calculateWithdrawableBalance,
    buildWalletSummary,
};
