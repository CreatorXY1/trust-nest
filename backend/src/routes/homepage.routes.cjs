'use strict';

const { HomepageController } = require('../controllers/HomepageController.cjs');
const { HomepageRepository } = require('../repositories/HomepageRepository.cjs');
const { HomepageService } = require('../services/HomepageService.cjs');
const { ProductRepository } = require('../repositories/ProductRepository.cjs');
const { ProductService } = require('../services/ProductService.cjs');

function createHomepageController(deps) {
    const homepageRepository = new HomepageRepository({ db: deps.db });
    const productRepository = new ProductRepository({ db: deps.db });
    const productService = new ProductService({
        productRepository,
        normalizeCurrencyCode: deps.normalizeCurrencyCode,
        normalizeProductTextList: deps.normalizeProductTextList,
    });
    const homepageService = new HomepageService({
        productService,
        homepageRepository,
    });
    return new HomepageController({ homepageService });
}

function registerHomepageRoutes(app, deps) {
    const controller = createHomepageController(deps);
    app.get('/api/homepage/content', controller.getContent);
}

module.exports = { createHomepageController, registerHomepageRoutes };
