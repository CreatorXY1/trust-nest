'use strict';

const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const test = require('node:test');

const {
    SAFE_FAILURE_CATEGORIES,
    attachSafeDatabaseDiagnostics,
    classifyDatabaseFailure,
} = require('../dbFailureDiagnostics.cjs');

function makeLogger() {
    const entries = [];
    return {
        entries,
        error(...args) { entries.push(args); },
    };
}

test('database errors map to bounded safe categories', () => {
    assert.equal(classifyDatabaseFailure({ code: '08006' }), SAFE_FAILURE_CATEGORIES.CONNECTION_UNAVAILABLE);
    assert.equal(classifyDatabaseFailure({ code: 'ECONNREFUSED' }), SAFE_FAILURE_CATEGORIES.CONNECTION_UNAVAILABLE);
    assert.equal(classifyDatabaseFailure({ code: '28P01' }), SAFE_FAILURE_CATEGORIES.PERMISSION_DENIED);
    assert.equal(classifyDatabaseFailure({ code: '42501' }), SAFE_FAILURE_CATEGORIES.PERMISSION_DENIED);
    assert.equal(classifyDatabaseFailure({ code: '42P01' }), SAFE_FAILURE_CATEGORIES.OBJECT_MISSING);
    assert.equal(classifyDatabaseFailure({ code: '57014' }), SAFE_FAILURE_CATEGORIES.CHECK_TIMEOUT);
    assert.equal(classifyDatabaseFailure({ code: '42601' }), SAFE_FAILURE_CATEGORIES.INSPECTION_ERROR);
    assert.equal(classifyDatabaseFailure(new Error('contains private details')), SAFE_FAILURE_CATEGORIES.INSPECTION_ERROR);
});

test('failed queries rethrow the original error but log no SQL, parameters, or raw error data', async () => {
    const logger = makeLogger();
    const rawError = Object.assign(new Error('sensitive database error detail'), {
        code: '42P01',
        detail: 'private detail',
        hint: 'private hint',
    });
    const pool = new EventEmitter();
    pool.query = async () => { throw rawError; };
    attachSafeDatabaseDiagnostics(pool, logger);

    const sql = 'INSERT INTO private_table (email) VALUES ($1)';
    const params = ['private@example.invalid'];
    await assert.rejects(pool.query(sql, params), (error) => error === rawError);

    assert.deepEqual(logger.entries, [['[DB]', { event: 'query_failed', category: 'OBJECT_MISSING' }]]);
    const serialized = JSON.stringify(logger.entries);
    for (const privateValue of [sql, ...params, rawError.message, rawError.detail, rawError.hint]) {
        assert.equal(serialized.includes(privateValue), false);
    }
});

test('pool errors log only an allow-listed event and category', () => {
    const logger = makeLogger();
    const pool = new EventEmitter();
    pool.query = async () => ({ rows: [] });
    attachSafeDatabaseDiagnostics(pool, logger);

    pool.emit('error', Object.assign(new Error('host and secret details'), { code: 'ECONNRESET' }));

    assert.deepEqual(logger.entries, [['[DB]', { event: 'pool_error', category: 'CONNECTION_UNAVAILABLE' }]]);
    assert.equal(JSON.stringify(logger.entries).includes('host and secret details'), false);
});
