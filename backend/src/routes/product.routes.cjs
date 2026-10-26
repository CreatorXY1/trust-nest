'use strict';

const { ProductController } = require('../controllers/ProductController.cjs');
const { ProductRepository } = require('../repositories/ProductRepository.cjs');
const { ProductService } = require('../services/ProductService.cjs');

function createProductController(deps) {
    const productRepository = new ProductRepository({ db: deps.db });
    const productService = new ProductService({
        productRepository,
        normalizeCurrencyCode: deps.normalizeCurrencyCode,
        normalizeProductTextList: deps.normalizeProductTextList,
    });
    return new ProductController({ productService });
}

function registerProductRoutes(app, deps) {
    const controller = createProductController(deps);

    app.get('/api/products',                         controller.listProducts);
    app.get('/api/products/:id',                     controller.getProduct);
    app.get('/api/products/:id/reviews',             controller.listReviews);
    app.get('/api/products/:id/reviews/stats',       controller.getReviewStats);
}

module.exports = { createProductController, registerProductRoutes };
