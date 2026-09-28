'use strict';

class WalletController {
    constructor({ walletService, formatError }) {
        this.walletService = walletService;
        this.formatError = formatError;
    }

    /**
     * GET /api/seller/wallet
     * Returns the authenticated seller's wallet balances.
     */
    getSellerWallet = async (req, res) => {
        try {
            const wallet = await this.walletService.loadSellerWallet(req.sellerResourceOwnerId ?? req.user.id);
            if (req.storeHubContext) {
                // The legacy wallet combines payout-like and escrow-derived
                // balances. Store Hub Sellers may see released/available funds,
                // but held and refunded escrow amounts belong to the separate
                // Finance/Admin authority.
                return res.json({ wallet: {
                    sellerId: wallet.sellerId,
                    availableBalance: wallet.availableBalance,
                    releasedBalance: wallet.releasedBalance,
                } });
            }
            return res.json({ wallet });
        } catch (err) {
            console.error('[SellerWallet]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to load seller wallet' });
        }
    };
}

module.exports = { WalletController };
