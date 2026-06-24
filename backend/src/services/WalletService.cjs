'use strict';

const {
    normalizeWalletBalance,
    buildDefaultWallet,
} = require('../utils/walletHelpers.cjs');

class WalletService {
    constructor({ walletRepository }) {
        this.walletRepository = walletRepository;
    }

    /**
     * Loads and normalizes a seller's wallet. Returns a zero-balance
     * default wallet if no wallet row exists for the seller.
     *
     * @param {string} sellerId - The seller's user ID.
     * @returns {Promise<Object>} Normalized wallet object.
     */
    async loadSellerWallet(sellerId) {
        const row = await this.walletRepository.loadSellerWallet(sellerId);
        return normalizeWalletBalance(row) ?? buildDefaultWallet(sellerId);
    }
}

module.exports = { WalletService };
