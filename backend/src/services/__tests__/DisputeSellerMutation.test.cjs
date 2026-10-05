'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { DisputeService } = require('../DisputeService.cjs');
const { DisputeRepository } = require('../../repositories/DisputeRepository.cjs');

function fakeRepository({ dispute = null, appeals = [] } = {}) {
    const client = { name: 'tx-client' };
    const calls = [];
    const record = (name, ...args) => calls.push([name, ...args]);
    return {
        client,
        calls,
        hasCall(name) { return calls.some(([label]) => label === name); },
        async withTransaction(work) {
            record('withTransaction');
            try {
                const result = await work(client);
                record('COMMIT');
                return result;
            } catch (error) {
                record('ROLLBACK');
                throw error;
            }
        },
        async getDisputeByIdForUpdate(conn, id) {
            record('getDisputeByIdForUpdate', conn === client, id);
            return dispute;
        },
        async findDisputeAccess(conn, disputeId, userId, role) {
            record('findDisputeAccess', conn === client, disputeId, userId, role);
            return dispute;
        },
        async getAppealsByDisputeId(disputeId, conn) {
            record('getAppealsByDisputeId', conn === client, disputeId);
            return appeals;
        },
        async updateDisputeSellerResponse(conn, id, payload) {
            record('updateDisputeSellerResponse', conn === client, id, payload);
        },
        async insertDisputeAppeal(conn, payload) {
            record('insertDisputeAppeal', conn === client, payload);
        },
        async updateDisputeStatusAndResolver(conn, id, payload) {
            record('updateDisputeStatusAndResolver', conn === client, id, payload);
        },
    };
}

function makeService(repository) {
    return new DisputeService({
        disputeRepository: repository,
        uuid: () => 'appeal-1',
    });
}

test('SH-RDY-07: seller response runs as a locked transaction and rejects non-eligible source states', async () => {
    const repository = fakeRepository({
        dispute: { id: 'DSP-1', seller_id: 'seller-1', status: 'RESOLVED' },
    });
    const service = makeService(repository);

    await assert.rejects(
        () => service.submitSellerResponse({ disputeId: 'DSP-1', sellerId: 'seller-1', sellerResponse: 'REJECT_CLAIM', note: 'late' }),
        (error) => error.status === 409 && error.message === 'The dispute is not accepting a seller response'
    );
    assert.equal(repository.hasCall('updateDisputeSellerResponse'), false,
        'a resolved dispute must not be regressed to UNDER_REVIEW');
    assert.equal(repository.hasCall('ROLLBACK'), true);
});

test('SH-RDY-07: seller response on an open dispute locks the row and writes on the transaction client', async () => {
    const repository = fakeRepository({
        dispute: { id: 'DSP-1', seller_id: 'seller-1', status: 'OPEN' },
    });
    const service = makeService(repository);

    const result = await service.submitSellerResponse({
        disputeId: 'DSP-1', sellerId: 'seller-1', sellerResponse: 'ACCEPT_CLAIM', note: 'shipping damage accepted',
    });

    assert.deepEqual(result, { success: true });
    const lock = repository.calls.find(([label]) => label === 'getDisputeByIdForUpdate');
    assert.deepEqual(lock, ['getDisputeByIdForUpdate', true, 'DSP-1'], 'the row must be locked on the tx client');
    const write = repository.calls.find(([label]) => label === 'updateDisputeSellerResponse');
    assert.equal(write[1], true, 'the status write must use the same transaction client');
    assert.equal(write[3].status, 'UNDER_REVIEW');
    assert.equal(repository.hasCall('COMMIT'), true);
});

test('SH-RDY-07: seller response denies a dispute owned by another seller with 404', async () => {
    const repository = fakeRepository({
        dispute: { id: 'DSP-1', seller_id: 'other-seller', status: 'OPEN' },
    });
    const service = makeService(repository);

    await assert.rejects(
        () => service.submitSellerResponse({ disputeId: 'DSP-1', sellerId: 'seller-1', sellerResponse: 'REJECT_CLAIM', note: 'x' }),
        (error) => error.status === 404
    );
    assert.equal(repository.hasCall('updateDisputeSellerResponse'), false);
});

test('SH-RDY-08: appeal submission runs every read and write on one transaction client', async () => {
    const repository = fakeRepository({
        dispute: { id: 'DSP-1', buyer_id: 'buyer-1', seller_id: 'seller-1', status: 'RESOLVED', admin_id: 'admin-1' },
        appeals: [],
    });
    const service = makeService(repository);

    const result = await service.submitAppeal({
        disputeId: 'DSP-1', userId: 'buyer-1', role: 'buyer',
        appealReason: 'NEW_EVIDENCE', writtenJustification: 'Additional photos.',
    });

    assert.deepEqual(result, { success: true });
    for (const name of ['findDisputeAccess', 'getDisputeByIdForUpdate', 'getAppealsByDisputeId',
        'insertDisputeAppeal', 'updateDisputeStatusAndResolver']) {
        const call = repository.calls.find(([label]) => label === name);
        assert.ok(call, `expected ${name} to be called`);
        assert.equal(call[1], true, `${name} must receive the transaction client`);
    }
    const statusWrite = repository.calls.find(([label]) => label === 'updateDisputeStatusAndResolver');
    assert.equal(statusWrite[3].status, 'APPEALED');
    assert.equal(repository.hasCall('COMMIT'), true);
    assert.equal(repository.hasCall('ROLLBACK'), false);
});

test('SH-RDY-08: appeal on a non-resolved dispute fails closed before any insert', async () => {
    const repository = fakeRepository({
        dispute: { id: 'DSP-1', buyer_id: 'buyer-1', status: 'OPEN', admin_id: null },
        appeals: [],
    });
    const service = makeService(repository);

    await assert.rejects(
        () => service.submitAppeal({ disputeId: 'DSP-1', userId: 'buyer-1', role: 'buyer', appealReason: 'NEW_EVIDENCE', writtenJustification: 'x' }),
        (error) => error.status === 400 && error.message === 'Dispute must be resolved or closed to appeal'
    );
    assert.equal(repository.hasCall('insertDisputeAppeal'), false);
    assert.equal(repository.hasCall('updateDisputeStatusAndResolver'), false);
    assert.equal(repository.hasCall('ROLLBACK'), true);
});

test('SH-RDY-08: a second appeal is rejected inside the transaction without a duplicate insert', async () => {
    const repository = fakeRepository({
        dispute: { id: 'DSP-1', buyer_id: 'buyer-1', status: 'RESOLVED', admin_id: 'admin-1' },
        appeals: [{ id: 'APL-1', dispute_id: 'DSP-1' }],
    });
    const service = makeService(repository);

    await assert.rejects(
        () => service.submitAppeal({ disputeId: 'DSP-1', userId: 'buyer-1', role: 'buyer', appealReason: 'NEW_EVIDENCE', writtenJustification: 'x' }),
        (error) => error.status === 400 && error.message === 'An appeal has already been submitted for this dispute'
    );
    assert.equal(repository.hasCall('insertDisputeAppeal'), false);
    assert.equal(repository.hasCall('ROLLBACK'), true);
});

test('SH-RDY-08: repository status write falls back to the pool when no client is passed', async () => {
    const queries = [];
    const repository = new DisputeRepository({
        db: {
            query: async (sql, params) => { queries.push([String(sql), params]); return { rows: [] }; },
            connect: async () => { throw new Error('the pool must not be bypassed'); },
        },
    });

    await repository.updateDisputeStatusAndResolver(null, 'DSP-1', { status: 'CLOSED', adminId: 'admin-1' });
    assert.equal(queries.length, 1, 'a null client must fall back to this.db instead of throwing');
    assert.equal(queries[0][0].includes('UPDATE disputes SET status='), true);
    assert.deepEqual(queries[0][1], ['CLOSED', 'admin-1', 'DSP-1']);
});

test('repository appeal read uses the provided transaction client when given', async () => {
    const poolQueries = [];
    const clientQueries = [];
    const repository = new DisputeRepository({
        db: { query: async (sql) => { poolQueries.push(String(sql)); return { rows: [] }; } },
    });
    const client = { query: async (sql) => { clientQueries.push(String(sql)); return { rows: [{ id: 'APL-1' }] }; } };

    const withClient = await repository.getAppealsByDisputeId('DSP-1', client);
    assert.deepEqual(withClient, [{ id: 'APL-1' }]);
    assert.equal(clientQueries.length, 1);
    assert.equal(poolQueries.length, 0);

    const withoutClient = await repository.getAppealsByDisputeId('DSP-1');
    assert.deepEqual(withoutClient, []);
    assert.equal(poolQueries.length, 1, 'the default path must still read from the pool');
});
