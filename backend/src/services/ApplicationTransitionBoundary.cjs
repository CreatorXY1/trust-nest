'use strict';

const { TransactionContext } = require('./TransactionContext.cjs');

class ApplicationTransitionBoundary {
    constructor({ db, logger = console }) {
        if (!db || typeof db.connect !== 'function') throw new TypeError('A PostgreSQL pool is required.');
        this.db = db;
        this.logger = logger;
    }

    async execute(work) {
        if (typeof work !== 'function') throw new TypeError('A transaction callback is required.');
        const client = await this.db.connect();
        const tx = new TransactionContext(client);
        let began = false;
        try {
            await client.query('BEGIN');
            began = true;
            const result = await work(tx);
            await client.query('COMMIT');
            began = false;
            return result;
        } catch (error) {
            if (began) {
                try { await client.query('ROLLBACK'); }
                catch (rollbackError) {
                    this.logger.error('[ApplicationTransitionBoundary] rollback failed', {
                        error: String(rollbackError?.message ?? rollbackError),
                    });
                }
            }
            throw error;
        } finally {
            tx.close();
            client.release();
        }
    }

    async startSellerDelivery({ orderStateService, deliveryTaskService, orderId,
        actorUserId, correlationId, validateOwnership }) {
        if (!orderStateService || !deliveryTaskService) {
            const error = new Error('SELLER_DELIVERY_HANDOFF_NOT_CONFIGURED');
            error.code = 'SELLER_DELIVERY_HANDOFF_NOT_CONFIGURED';
            error.status = 503;
            throw error;
        }
        return this.execute(async (tx) => {
            if (typeof validateOwnership !== 'function') {
                const error = new Error('SELLER_ORDER_OWNERSHIP_REQUIRED');
                error.code = 'SELLER_ORDER_OWNERSHIP_REQUIRED';
                error.status = 403;
                throw error;
            }
            await validateOwnership(tx);
            const transition = await orderStateService.startSellerDelivery(orderId, tx);
            if (!transition.found) {
                const error = new Error('ORDER_NOT_FOUND');
                error.code = 'ORDER_NOT_FOUND';
                error.status = 404;
                throw error;
            }
            if (transition.transitioned) {
                const task = await deliveryTaskService.createTaskForObligation(tx, {
                    orderId, obligationKey: 'standard_delivery',
                    transition: { ...transition, correlationId }, actorUserId,
                });
                return { transition, task, replayed: task.replayed };
            }
            if (transition.status === 'SHIPPED') {
                const task = await deliveryTaskService.findExistingTaskForDelivery(tx, { orderId });
                if (task) return { transition, task, replayed: true };
            }
            const error = new Error('DELIVERY_START_STATE_INVALID');
            error.code = 'DELIVERY_START_STATE_INVALID';
            error.status = 409;
            throw error;
        });
    }

    async lockEligibleDeliveryOrder({ orderStateService, tx, orderId, expectedVersion, businessId }) {
        if (!orderStateService || !tx) {
            const error = new Error('DELIVERY_COMPLETION_NOT_CONFIGURED');
            error.code = 'DELIVERY_COMPLETION_NOT_CONFIGURED';
            error.status = 503;
            throw error;
        }
        const order = await orderStateService.lockOrder(orderId, tx);
        if (!order) {
            const error = new Error('ORDER_NOT_FOUND');
            error.code = 'ORDER_NOT_FOUND';
            error.status = 404;
            throw error;
        }
        const eligibility = await orderStateService.validateLockedDeliveryCompletion(
            order, expectedVersion, tx, businessId
        );
        if (!eligibility.eligible) {
            const status = eligibility.error === 'DELIVERY_COMPLETION_GATE_CLOSED' ? 409
                : eligibility.error === 'ORDER_NOT_FOUND' ? 404 : 409;
            const error = new Error(eligibility.error);
            error.code = eligibility.error;
            error.status = status;
            throw error;
        }
        return order;
    }

    async transitionEligibleDeliveryOrder({ orderStateService, tx, order, expectedVersion }) {
        if (!orderStateService || !tx) {
            const error = new Error('DELIVERY_COMPLETION_NOT_CONFIGURED');
            error.code = 'DELIVERY_COMPLETION_NOT_CONFIGURED';
            error.status = 503;
            throw error;
        }
        return orderStateService.transitionLockedOrderToDelivered(order, expectedVersion, tx);
    }
}

module.exports = { ApplicationTransitionBoundary };
