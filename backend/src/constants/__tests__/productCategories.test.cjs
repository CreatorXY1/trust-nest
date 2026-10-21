'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
    PRODUCT_CATEGORY_OPTIONS,
    normalizeProductCategory,
    isCanonicalProductCategory,
} = require('../productCategories.cjs');

test('marketplace exposes exactly the six manager categories', () => {
    assert.deepEqual(PRODUCT_CATEGORY_OPTIONS, [
        'Furniture',
        'Kitchen & Dining',
        'Shoe & Apparel',
        'Consumer Electronics',
        'Home Storage',
        'Other',
    ]);
});

test('legacy categories normalize to Other without changing canonical values', () => {
    assert.equal(normalizeProductCategory('Electrical Tools'), 'Other');
    assert.equal(normalizeProductCategory(' furniture '), 'Furniture');
    assert.equal(isCanonicalProductCategory('consumer electronics'), true);
    assert.equal(isCanonicalProductCategory('Electrical Tools'), false);
});
