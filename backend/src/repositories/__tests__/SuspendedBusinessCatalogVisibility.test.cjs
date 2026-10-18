'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { ProductRepository } = require('../ProductRepository.cjs');
const { BuyerRepository } = require('../BuyerRepository.cjs');

test('suspended Store Hub businesses are excluded from public product lists and detail lookup', async () => {
    const statements = [];
    const repository = new ProductRepository({
        db: { query: async (sql) => { statements.push(sql); return { rows: [{ count: '0' }] }; } },
    });

    await repository.listProducts({ limit: 20, offset: 0 });
    await repository.findActiveProductById('product-1');

    assert.equal(statements.length, 3);
    for (const sql of statements) {
        assert.match(sql, /b\.status\s*=\s*'ACTIVE'/);
    }
    assert.match(statements[1], /LEFT JOIN businesses b/);
});

test('suspended Store Hub businesses cannot be checked out through the active-order product lookup', async () => {
    let statement = '';
    const repository = new BuyerRepository({
        db: { query: async (sql) => { statement = sql; return { rows: [] }; } },
    });

    await repository.findActiveProductsForOrder({ query: repository.db.query }, ['product-1']);

    assert.match(statement, /LEFT JOIN businesses b ON b\.id=p\.business_id/);
    assert.match(statement, /b\.status='ACTIVE'/);
});
