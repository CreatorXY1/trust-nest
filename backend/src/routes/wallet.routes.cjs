'use strict';

const { WalletRepository } = require('../repositories/WalletRepository.cjs');
const { WalletService } = require('../services/WalletService.cjs');
const { WalletController } = require('../controllers/WalletController.cjs');
const { requireStoreHubFeatureReadiness: createStoreHubReadinessGuard } = require('../database/storeHubReadiness.cjs');

function createWalletController(deps) {
    const walletRepository = new WalletRepository({ db: deps.db });
    const walletService = new WalletService({ walletRepository });
    return new WalletController({
        walletService,
        formatError: deps.formatError,
    });
}

function registerWalletRoutes(app, deps) {
    const controller = createWalletController(deps);
    const { auth, requireSellerType } = deps;
    const readiness = deps.requireStoreHubFeatureReadiness?.('SELLER_WALLET')
        ?? createStoreHubReadinessGuard(null, 'SELLER_WALLET');

    app.get('/api/seller/wallet', auth, requireSellerType('business'), readiness, controller.getSellerWallet);
}

module.exports = {
    createWalletController,
    registerWalletRoutes,
};
