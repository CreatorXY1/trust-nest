'use strict';

const { WalletRepository } = require('../repositories/WalletRepository.cjs');
const { WalletService } = require('../services/WalletService.cjs');
const { WalletController } = require('../controllers/WalletController.cjs');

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

    app.get('/api/seller/wallet', auth, requireSellerType('business'), controller.getSellerWallet);
}

module.exports = {
    createWalletController,
    registerWalletRoutes,
};
