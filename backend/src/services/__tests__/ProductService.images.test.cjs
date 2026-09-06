'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { ProductService } = require('../ProductService.cjs');
const { normalizeImageUrls } = require('../../utils/sellerHelpers.cjs');

function createService() {
    return new ProductService({
        productRepository: {},
        normalizeProductTextList: (value, fallback) => (Array.isArray(value) ? value : fallback),
    });
}

describe('product image normalization', () => {
    it('converts legacy strings and JSON arrays to usable image arrays', () => {
        const url = 'https://example.com/product.jpg';

        assert.deepEqual(normalizeImageUrls(url), [url]);
        assert.deepEqual(normalizeImageUrls(JSON.stringify([url, ''])), [url]);
        assert.deepEqual(normalizeImageUrls([url, url]), [url]);
        assert.deepEqual(normalizeImageUrls(''), []);
    });

    it('exposes a legacy string image as both image and images in public products', () => {
        const product = createService().normalize({
            id: 'product-1',
            name: 'Legacy image product',
            images: 'https://example.com/product.jpg',
            price: 100,
        });

        assert.equal(product.image, 'https://example.com/product.jpg');
        assert.deepEqual(product.images, ['https://example.com/product.jpg']);
    });
});
