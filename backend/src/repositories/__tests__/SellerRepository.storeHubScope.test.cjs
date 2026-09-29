'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { SellerRepository } = require('../SellerRepository.cjs');

function repositoryFor(calls) {
    const query = async (sql, params) => {
        calls.push({ sql, params });
        if (sql.includes('WITH authorized')) return { rows: [{ id: params[0], seller_id: params[2], business_id: params[1], product_origin: 'STORE_HUB_BUSINESS' }] };
        return { rows: [] };
    };
    return new SellerRepository({ db: {
        query,
        connect: async () => ({ query, release() {} }),
    } });
}

test('Store Hub product reads use business ownership and explicit origin, not seller identity', async () => {
    const calls = [];
    await repositoryFor(calls).listProducts({ sellerId: 'employee-id', businessId: 'business-id' });
    assert.match(calls[0].sql, /p\.business_id = \$1 AND p\.product_origin = 'STORE_HUB_BUSINESS'/);
    assert.deepEqual(calls[0].params, ['business-id']);
    assert.doesNotMatch(calls[0].sql, /seller_id = \$1/);
});

test('Store Hub product writes persist server scope and actor attribution', async () => {
    const calls = [];
    await repositoryFor(calls).createProduct({
        id:'product-id',sellerId:'employee-id',businessId:'business-id',catalogProductId:'catalog-product-id',name:'Table',description:null,
        category:'Furniture',conditionNote:null,price:100,originalPrice:100,sellerCurrency:'PHP',
        sellerPrice:100,sellerOriginalPrice:100,discount:null,stock:1,images:[],specs:[],variants:[],escrowFee:2.5,isActive:true,
    });
    const insert = calls.find((call) => call.sql.includes('INSERT INTO products'));
    assert.ok(insert);
    assert.match(insert.sql, /seller_id,business_id,catalog_product_id,product_origin/);
    assert.equal(insert.params[0], 'product-id');
    assert.equal(insert.params[1], 'business-id');
    assert.equal(insert.params[2], 'employee-id');
    assert.equal(insert.params[3], 'catalog-product-id');
});

test('legacy product creation remains explicitly legacy and does not infer a business', async () => {
    const calls = [];
    await repositoryFor(calls).createProduct({
        id:'product-id',sellerId:'legacy-seller',businessId:null,name:'Chair',description:null,
        category:'Furniture',conditionNote:null,price:100,originalPrice:100,sellerCurrency:'PHP',
        sellerPrice:100,sellerOriginalPrice:100,discount:null,stock:1,images:[],specs:[],variants:[],escrowFee:2.5,isActive:true,
    });
    const insert = calls.find((call) => call.sql.includes('INSERT INTO products'));
    assert.equal(insert.params[2], null);
    assert.equal(insert.params[3], 'LEGACY_SELLER');
});
