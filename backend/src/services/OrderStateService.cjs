'use strict';

class OrderStateService {
    constructor({ repository }) {
        this.repository = repository;
    }

    // Legacy callers pass the checked-out client first. Keep that adapter while
    // the Job 2.14/2.17 route integrations are pending.
    async lockOrder(clientOrOrderId, orderIdOrTx) {
        const { client, orderId, canonical } = this.resolve(clientOrOrderId, orderIdOrTx);
        try {
            return await this.repository.lockOrder(client, orderId, { snapshot: canonical });
        } catch (cause) {
            const error = new Error('ORDER_LOCK_FAILED', { cause });
            error.code = 'ORDER_LOCK_FAILED';
            throw error;
        }
    }

    async validateDeliveryCompletion(orderId, expectedVersion, tx) {
        const order = await this.lockOrder(orderId, tx);
        if (!order) return { eligible: false, error: 'ORDER_NOT_FOUND' };
        return this.validateLockedDeliveryCompletion(order, expectedVersion, tx);
    }

    async validateLockedDeliveryCompletion(order, expectedVersion, tx, expectedBusinessId) {
        if (Number(order.version) !== Number(expectedVersion)) return { eligible: false, error: 'ORDER_VERSION_CONFLICT' };
        const ineligibleCode = {
            CANCELLED: 'ORDER_CANCELLED',
            DISPUTED: 'ORDER_DISPUTED',
            REFUNDED: 'ORDER_REFUNDED',
            DELIVERED: 'ORDER_TERMINAL',
            HANDOVER_VERIFIED: 'ORDER_TERMINAL',
            COMPLETED: 'ORDER_TERMINAL',
        }[order.status] ?? 'ORDER_COMPLETION_SOURCE_INVALID';
        if (!['SHIPPED', 'OUT_FOR_DELIVERY'].includes(order.status)) return { eligible: false, error: ineligibleCode };
        const gate = await this.repository.isRuntimeGateOpen(tx, 'DELIVERY_COMPLETION');
        if (!gate) return { eligible: false, error: 'DELIVERY_COMPLETION_GATE_CLOSED' };
        if (expectedBusinessId) {
            const identity = await this.repository.hasSingleDeliveryBusiness(tx, order.id, expectedBusinessId);
            if (!identity) return { eligible: false, error: 'DELIVERY_BUSINESS_IDENTITY_MISMATCH' };
        }
        return { eligible: true, orderId: order.id, version: Number(order.version), status: order.status };
    }

    async transitionToDelivered(orderId, expectedVersion, tx) {
        const eligibility = await this.validateDeliveryCompletion(orderId, expectedVersion, tx);
        if (!eligibility.eligible) {
            const error = new Error(eligibility.error);
            error.code = eligibility.error;
            throw error;
        }
        const result = await this.repository.transitionToDelivered(tx, orderId, expectedVersion);
        await this.writeTrackingEvent(orderId, { status: 'DELIVERED', note: 'Delivery completed.' }, tx);
        return { orderId, status: 'DELIVERED', version: Number(result.version) };
    }

    async transitionLockedOrderToOutForDelivery(order, expectedBusinessId, tx) {
        if (!order) throw Object.assign(new Error('ORDER_NOT_FOUND'), { code: 'ORDER_NOT_FOUND', status: 404 });
        if (order.status !== 'SHIPPED') {
            throw Object.assign(new Error('ORDER_DELIVERY_SOURCE_INVALID'), {
                code: 'ORDER_DELIVERY_SOURCE_INVALID', status: 409,
            });
        }
        if (expectedBusinessId) {
            const identity = await this.repository.hasSingleDeliveryBusiness(tx, order.id, expectedBusinessId);
            if (!identity) {
                throw Object.assign(new Error('DELIVERY_BUSINESS_IDENTITY_MISMATCH'), {
                    code: 'DELIVERY_BUSINESS_IDENTITY_MISMATCH', status: 409,
                });
            }
        }
        const result = await this.repository.transitionToOutForDelivery(tx, order.id, Number(order.version));
        await this.writeTrackingEvent(order.id, {
            status: 'OUT_FOR_DELIVERY', note: 'Delivery worker started the delivery.',
        }, tx);
        return { orderId: order.id, status: 'OUT_FOR_DELIVERY', version: Number(result.version) };
    }

    async confirmSellerOrder(orderId, tx) {
        const order = await this.lockOrder(orderId, tx);
        if (!order) return { found: false, transitioned: false };
        if (order.status === 'CONFIRMED') {
            return { found: true, transitioned: false, orderId: order.id, status: order.status,
                version: Number(order.version) };
        }
        if (!['PENDING', 'PAYMENT_HELD'].includes(order.status)) {
            return { found: true, transitioned: false, eligible: false, orderId: order.id,
                status: order.status, version: Number(order.version) };
        }

        const result = await this.repository.confirmSellerOrder(tx, orderId, order.version);
        if (!result) {
            const error = new Error('ORDER_VERSION_CONFLICT');
            error.code = 'ORDER_VERSION_CONFLICT';
            error.status = 409;
            throw error;
        }
        return { found: true, transitioned: true, orderId: result.id, status: result.status,
            version: Number(result.version) };
    }

    async transitionLockedOrderToDelivered(order, expectedVersion, tx) {
        if (!order || Number(order.version) !== Number(expectedVersion)) {
            const error = new Error('ORDER_VERSION_CONFLICT');
            error.code = 'ORDER_VERSION_CONFLICT';
            error.status = 409;
            throw error;
        }
        const result = await this.repository.transitionToDelivered(tx, order.id, expectedVersion);
        await this.writeTrackingEvent(order.id, { status: 'DELIVERED', note: 'Delivery completed.' }, tx);
        return { orderId: order.id, status: 'DELIVERED', version: Number(result.version) };
    }

    async startSellerDelivery(orderId, tx) {
        const order = await this.lockOrder(orderId, tx);
        if (!order) return { found: false };
        if (!['CONFIRMED', 'PROCESSING'].includes(order.status)) {
            return { found: true, transitioned: false, orderId: order.id, status: order.status,
                version: Number(order.version) };
        }
        const transitioned = await this.repository.startSellerDelivery(tx, orderId, order.version);
        if (!transitioned) {
            const error = new Error('ORDER_VERSION_CONFLICT'); error.code = 'ORDER_VERSION_CONFLICT'; error.status = 409; throw error;
        }
        await this.writeTrackingEvent(orderId, { status: 'SHIPPED', note: 'Seller started the delivery handoff.' }, tx);
        return {
            found: true, transitioned: true, orderId: transitioned.id,
            sourceStatus: order.status, status: transitioned.status,
            version: Number(transitioned.version), paymentMethod: transitioned.payment_method,
        };
    }

    async writeTrackingEvent(orderId, event, tx) {
        return this.repository.writeTrackingEvent(tx, orderId, event);
    }

    returnCommittedTransition(result) {
        return { orderId: result.orderId, status: result.status, version: result.version };
    }

    resolve(orderIdOrClient, txOrOrderId) {
        if (typeof orderIdOrClient === 'string' || typeof orderIdOrClient === 'number') {
            return { client: txOrOrderId, orderId: orderIdOrClient, canonical: true };
        }
        return { client: orderIdOrClient, orderId: txOrOrderId, canonical: false };
    }
}

module.exports = { OrderStateService };
