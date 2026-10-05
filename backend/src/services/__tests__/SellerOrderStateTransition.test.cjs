'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { OrderRepository } = require('../../repositories/OrderRepository.cjs');
const { OrderStateRepository } = require('../../repositories/OrderStateRepository.cjs');
const { OrderStateService } = require('../OrderStateService.cjs');
const { OrderService } = require('../OrderService.cjs');

test('Order State repository fences Seller confirmation by version and eligible source status', async () => {
    const calls = [];
    const tx = { async query(sql, values) {
        calls.push({ sql: String(sql), values });
        return { rows: [{ id: 'order-1', status: 'CONFIRMED', version: 5 }] };
    } };
    const result = await new OrderStateRepository().confirmSellerOrder(tx, 'order-1', 4);
    assert.equal(result.version, 5);
    assert.match(calls[0].sql, /WHERE id = \$1 AND version = \$2 AND status IN \('PENDING', 'PAYMENT_HELD'\)/);
    assert.deepEqual(calls[0].values, ['order-1', 4]);
});

function createSellerConfirmation({ status = 'PENDING', version = 4, ownsOrder = true, boundary = true } = {}) {
    const calls = [];
    const tx = { query: async () => ({ rows: [] }) };
    const orderRepository = new OrderRepository({ db: {} });
    orderRepository.getSellerOrderOwnership = async (_tx, input) => {
        calls.push(['ownership', input]);
        return ownsOrder
            ? { item_count: 1, seller_count: 1, has_access: true }
            : { item_count: 0, seller_count: 0, has_access: false };
    };
    const orderStateRepository = new OrderStateRepository();
    orderStateRepository.lockOrder = async (_tx, orderId) => {
        calls.push(['lock-order', orderId]);
        return { id: orderId, status, version };
    };
    orderStateRepository.confirmSellerOrder = async (_tx, orderId, expectedVersion) => {
        calls.push(['confirm-state', orderId, expectedVersion]);
        return { id: orderId, status: 'CONFIRMED', version: expectedVersion + 1 };
    };
    orderStateRepository.writeTrackingEvent = async (_tx, orderId, event) => calls.push(['state-tracking', orderId, event]);
    const orderStateService = new OrderStateService({ repository: orderStateRepository });
    const transitionBoundary = boundary ? { execute: async (work) => {
        calls.push(['boundary']);
        return work(tx);
    } } : null;
    const service = new OrderService({
        orderRepository,
        orderStateService,
        applicationTransitionBoundary: transitionBoundary,
        appendOrderTrackingEvent: async (client, event) => {
            assert.equal(client, tx);
            calls.push(['tracking', event]);
        },
    });
    return { service, calls };
}

test('Seller confirmation uses the Application Transition Boundary and Order State Service', async () => {
    const { service, calls } = createSellerConfirmation();
    const result = await service.updateSellerOrderStatus({
        orderId: 'order-1', sellerId: 'seller-1', businessId: 'business-1', status: 'CONFIRMED', note: 'Ready',
    });
    assert.deepEqual(result, { success: true, status: 'CONFIRMED', broadcast: true });
    assert.deepEqual(calls.map(([name]) => name), ['boundary', 'ownership', 'lock-order', 'confirm-state', 'tracking']);
    assert.equal(calls[3][2], 4, 'the locked version is passed to the compare-and-set update');
});

test('Seller confirmation remains idempotent and refuses ineligible state or missing ownership', async () => {
    const confirmed = createSellerConfirmation({ status: 'CONFIRMED', version: 9 });
    assert.deepEqual(await confirmed.service.updateSellerOrderStatus({
        orderId: 'order-1', sellerId: 'seller-1', businessId: 'business-1', status: 'CONFIRMED',
    }), { success: true, status: 'CONFIRMED', broadcast: false });
    assert.equal(confirmed.calls.some(([name]) => name === 'confirm-state'), false);

    const shipped = createSellerConfirmation({ status: 'SHIPPED' });
    await assert.rejects(shipped.service.updateSellerOrderStatus({
        orderId: 'order-1', sellerId: 'seller-1', businessId: 'business-1', status: 'CONFIRMED',
    }), { status: 400 });
    assert.equal(shipped.calls.some(([name]) => name === 'confirm-state'), false);

    const denied = createSellerConfirmation({ ownsOrder: false });
    await assert.rejects(denied.service.updateSellerOrderStatus({
        orderId: 'order-1', sellerId: 'seller-1', businessId: 'business-1', status: 'CONFIRMED',
    }), { status: 404 });
    assert.equal(denied.calls.some(([name]) => name === 'lock-order'), false);
});

test('Seller confirmation fails closed if its transition boundary is unavailable', async () => {
    const { service, calls } = createSellerConfirmation({ boundary: false });
    await assert.rejects(service.updateSellerOrderStatus({
        orderId: 'order-1', sellerId: 'seller-1', businessId: 'business-1', status: 'CONFIRMED',
    }), { status: 503 });
    assert.deepEqual(calls, []);
});
