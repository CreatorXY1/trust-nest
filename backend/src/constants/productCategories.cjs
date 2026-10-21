'use strict';

const PRODUCT_CATEGORY_OPTIONS = Object.freeze([
    'Furniture',
    'Kitchen & Dining',
    'Shoe & Apparel',
    'Consumer Electronics',
    'Home Storage',
    'Other',
]);

const CANONICAL_CATEGORY_BY_KEY = new Map(PRODUCT_CATEGORY_OPTIONS.map((category) => [category.toLowerCase(), category]));

function normalizeProductCategory(value) {
    const key = String(value ?? '').trim().toLowerCase();
    return CANONICAL_CATEGORY_BY_KEY.get(key) ?? 'Other';
}

function isCanonicalProductCategory(value) {
    const key = String(value ?? '').trim().toLowerCase();
    return CANONICAL_CATEGORY_BY_KEY.has(key);
}

module.exports = { PRODUCT_CATEGORY_OPTIONS, normalizeProductCategory, isCanonicalProductCategory };
