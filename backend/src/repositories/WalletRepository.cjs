'use strict';

class WalletRepository {
    constructor({ db }) {
        this.db = db;
    }

    /**
     * Loads a seller's wallet row by seller ID.
     * Returns the raw database row or null if no wallet exists.
     *
     * @param {string} sellerId - The seller's user ID.
     * @returns {Promise<Object|null>} Raw seller_wallets row or null.
     */
    async loadSellerWallet(sellerId) {
        const result = await this.db.query(
            `SELECT *
               FROM seller_wallets
              WHERE seller_id = $1`,
            [sellerId]
        );
        return result.rows[0] ?? null;
    }
}

module.exports = { WalletRepository };
