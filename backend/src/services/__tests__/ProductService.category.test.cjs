'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { ProductService } = require('../ProductService.cjs');

function service() {
    return new ProductService({
        productRepository: {},
        normalizeCurrencyCode: (value) => value,
        normalizeProductTextList: (value) => Array.isArray(value) ? value : [],
    });
}

test('buyer product responses expose legacy categories as Other', () => {
    const product = service().normalize({
        id: 'product-1', name: 'Legacy item', price: 100, images: [], avg_rating: 0,
        review_count: 0, stock: 2, category: 'Electrical Tools', condition: 'NEW',
        seller_id: 'seller-1', business_name: 'Example shop', seller_verified: true,
    });
    assert.equal(product.category, 'Other');
});
