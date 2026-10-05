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

    async applyPickupRequest(orderId, input, expectedVersion, tx) {
        const order = await this.lockOrder(orderId, tx);
        if (!order) return null;
        if (Number(order.version) !== Number(expectedVersion)) {
            const error = new Error('ORDER_VERSION_CONFLICT');
            error.code = 'ORDER_VERSION_CONFLICT';
            throw error;
        }
        if (!['PENDING', 'PAYMENT_HELD', 'CONFIRMED', 'PROCESSING'].includes(order.status)) return null;
        const transitioned = await this.repository.applyPickupRequest(tx, orderId, expectedVersion, input);
        if (!transitioned) return null;
        await this.writeTrackingEvent(orderId, { status: 'SHIPPED', note: 'Pickup requested.' }, tx);
        return {
            orderId: transitioned.id,
            obligationKey: 'standard_delivery',
            sourceStatus: order.status,
            status: transitioned.status,
            version: Number(transitioned.version),
            paymentMethod: transitioned.payment_method,
        };
    }

    async requestPickup(orderId, input, tx) {
        const order = await this.lockOrder(orderId, tx);
        if (!order) return { found: false };
        if (!['PENDING', 'PAYMENT_HELD', 'CONFIRMED', 'PROCESSING'].includes(order.status)) {
            return { found: true, transitioned: false, orderId: order.id, status: order.status,
                version: Number(order.version), courierPartner: order.courier_partner ?? null,
                trackingId: order.courier_tracking_id ?? null,
                estimatedDeliveryDate: order.estimated_delivery_date ?? null };
        }
        const pickupInput = {
            ...input,
            trackingId: input.trackingId ?? order.courier_tracking_id ?? input.generatedTrackingId ?? null,
        };
        const transitioned = await this.repository.applyPickupRequest(tx, orderId, order.version, pickupInput);
        if (!transitioned) {
            const error = new Error('ORDER_VERSION_CONFLICT');
            error.code = 'ORDER_VERSION_CONFLICT';
            error.status = 409;
            throw error;
        }
        await this.writeTrackingEvent(orderId, {
            status: 'SHIPPED',
            note: `Pickup requested with ${pickupInput.courierPartner ?? 'TrustNest Logistics'}. Tracking: ${pickupInput.trackingId ?? ''}`,
        }, tx);
        return {
            found: true, transitioned: true, orderId: transitioned.id,
            sourceStatus: order.status, status: transitioned.status,
            version: Number(transitioned.version), paymentMethod: transitioned.payment_method,
            courierPartner: transitioned.courier_partner ?? null,
            trackingId: transitioned.courier_tracking_id ?? null,
            estimatedDeliveryDate: transitioned.estimated_delivery_date ?? null,
        };
    }

    async applyShippingLabel(orderId, input, tx) {
        const order = await this.lockOrder(orderId, tx);
        if (!order) return null;
        const labelInput = {
            ...input,
            trackingId: input.trackingId ?? order.courier_tracking_id ?? input.generatedTrackingId ?? null,
        };
        const updated = await this.repository.applyShippingLabel(tx, orderId, order.version, labelInput);
        if (!updated) {
            const error = new Error('ORDER_VERSION_CONFLICT');
            error.code = 'ORDER_VERSION_CONFLICT';
            error.status = 409;
            throw error;
        }
        await this.writeTrackingEvent(orderId, {
            status: updated.status,
            note: `Shipping label created. Label URL assigned. Tracking: ${updated.courier_tracking_id}`,
        }, tx);
        return { orderId: updated.id, status: updated.status, version: Number(updated.version),
            courierPartner: updated.courier_partner, trackingId: updated.courier_tracking_id,
            labelUrl: updated.courier_label_url, estimatedDeliveryDate: updated.estimated_delivery_date };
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
