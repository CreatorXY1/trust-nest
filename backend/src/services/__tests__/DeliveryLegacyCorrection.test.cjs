'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { OrderService } = require('../OrderService.cjs');
const { DisputeService } = require('../DisputeService.cjs');

function makeOrderService({ hasTask, audit = async () => {} }) {
    const calls = [];
    const client = {};
    const service = new OrderService({
        orderRepository: {
            withTransaction: (work) => work(client),
            updateOrderStatus: async (...args) => calls.push(['updateOrderStatus', ...args]),
        },
        orderStateService: { lockOrder: async () => ({ id: 'ORD-1', payment_method: 'COD' }) },
        deliveryTaskRepository: { hasTaskForOrder: async (tx, id) => { assert.equal(tx, client); return hasTask(id); } },
        deliveryCorrectionAuditRepository: { insertCorrection: async (tx, data) => { assert.equal(tx, client); calls.push(['audit', data]); await audit(); } },
        appendOrderTrackingEvent: async (...args) => calls.push(['tracking', ...args]),
        releaseOrderEscrow: async () => {},
        freezeOrderEscrow: async () => {},
        refundOrderPayments: async () => {},
        uuid: () => 'id',
    });
    return { service, calls };
}

function makeDisputeService({ hasTask, calls }) {
    const client = {};
    const service = new DisputeService({
        disputeRepository: {
            withTransaction: (work) => work(client),
            getDisputeByIdForUpdate: async () => ({ id: 'DSP-1', status: 'OPEN', order_id: 'ORD-1', seller_id: 'seller-1' }),
        },
        orderStateService: { lockOrder: async (tx, id) => { assert.equal(tx, client); assert.equal(id, 'ORD-1'); return { id, status: 'DISPUTED', payment_method: 'COD' }; } },
        deliveryTaskRepository: { hasTaskForOrder: async (tx, id) => { assert.equal(tx, client); assert.equal(id, 'ORD-1'); return hasTask; } },
        deliveryCorrectionAuditRepository: { insertCorrection: async (tx, data) => { assert.equal(tx, client); calls.push(['audit', data]); } },
        escrowService: {
            unfreezeEscrowPayment: async (...args) => calls.push(['unfreeze', ...args]),
            freezeOrderEscrow: async () => {},
            refundOrderPayments: async () => {},
            refundEscrowPayment: async () => {},
        },
        appendOrderTrackingEvent: async (...args) => calls.push(['tracking', ...args]),
        uuid: () => 'id',
        io: { to: () => ({ emit: (...args) => calls.push(['emit', ...args]) }) },
    });
    service.disputeRepository.insertDisputeResolution = async (...args) => calls.push(['resolution', ...args]);
    service.disputeRepository.updateDisputeStatusAndResolver = async (...args) => calls.push(['disputeStatus', ...args]);
    service.disputeRepository.updateDisputeAdminFields = async (...args) => calls.push(['disputeFields', ...args]);
    service.disputeRepository.updateOrderStatus = async (...args) => calls.push(['orderStatus', ...args]);
    service.disputeRepository.updateEscrowFreezeStatus = async (...args) => calls.push(['freezeStatus', ...args]);
    service.disputeRepository.adjustSellerTrustScore = async (...args) => calls.push(['trust', ...args]);
    return service;
}

test('Writer A rejects DELIVERED correction when any delivery task exists before audit or mutation', async () => {
    const { service, calls } = makeOrderService({ hasTask: () => true });
    await assert.rejects(
        service.updateAdminOrderStatus({ orderId: 'ORD-1', status: 'DELIVERED', note: 'verified correction', user: { id: 'admin-1' } }),
        { status: 409 }
    );
    assert.deepEqual(calls, []);
});

test('Writer A requires a bounded reason and audits a taskless correction in its transaction', async () => {
    const { service, calls } = makeOrderService({ hasTask: () => false });
    await service.updateAdminOrderStatus({
        orderId: 'ORD-1', status: 'DELIVERED', note: 'verified correction',
        user: { id: 'admin-1' }, requestId: 'request-12345678',
    });
    assert.equal(calls[0][0], 'audit');
    assert.equal(calls[0][1].writer, 'A');
    assert.equal(calls[1][0], 'updateOrderStatus');
});

test('Writer B seller-wins correction rejects before resolution or escrow mutation when a task exists', async () => {
    const calls = [];
    const service = makeDisputeService({ hasTask: true, calls });
    await assert.rejects(
        service.resolveDispute({
            disputeId: 'DSP-1', resolutionType: 'SELLER_WINS', decisionSummary: 'evidence reviewed',
            correctionReason: 'Seller evidence supports the correction.',
            adminId: 'admin-1', adminRole: 'ADMIN', requestId: 'request-12345678',
        }),
        { status: 409 }
    );
    assert.deepEqual(calls, []);
});

test('Writer B audits a taskless seller-wins correction before its dispute and order mutations', async () => {
    const calls = [];
    const service = makeDisputeService({ hasTask: false, calls });
    await service.resolveDispute({
        disputeId: 'DSP-1', resolutionType: 'SELLER_WINS',
        decisionSummary: 'Seller evidence accepted', correctionReason: 'Independent evidence supports correction.',
        adminId: 'admin-1', adminRole: 'ADMIN', requestId: 'request-12345678',
    });
    assert.equal(calls[0][0], 'audit');
    assert.equal(calls[0][1].writer, 'B');
    assert.equal(calls[0][1].reason, 'Independent evidence supports correction.');
    assert.ok(calls.some(([name]) => name === 'orderStatus'));
});

test('Writer C keeps correction reason separate from resolutionNote and rejects tasks before mutation', async () => {
    const calls = [];
    const service = makeDisputeService({ hasTask: true, calls });
    await assert.rejects(
        service.updateDisputeAdminStatus({
            disputeId: 'DSP-1', status: 'RESOLVED', orderStatus: 'DELIVERED',
            reason: 'historical correction basis', resolutionNote: 'dispute resolution details',
            adminId: 'admin-1', adminRole: 'ADMIN', requestId: 'request-12345678',
        }),
        { status: 409 }
    );
    assert.deepEqual(calls, []);
});

test('Writer C audits a taskless correction with its separate reason and resolution note', async () => {
    const calls = [];
    const service = makeDisputeService({ hasTask: false, calls });
    await service.updateDisputeAdminStatus({
        disputeId: 'DSP-1', status: 'RESOLVED', orderStatus: 'DELIVERED',
        reason: 'Independent correction basis.', resolutionNote: 'Dispute closed after review.',
        adminId: 'admin-1', adminRole: 'ADMIN', requestId: 'request-12345678',
    });
    const audit = calls.find(([name]) => name === 'audit')[1];
    const disputeFields = calls.find(([name]) => name === 'disputeFields')[3];
    assert.equal(audit.writer, 'C');
    assert.equal(audit.reason, 'Independent correction basis.');
    assert.equal(disputeFields.resolutionNote, 'Dispute closed after review.');
});
