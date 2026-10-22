'use strict';

const { createSensitiveDataCipher } = require('../utils/secureData.cjs');
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

class StoreHubPayoutError extends Error {
    constructor(message, status = 500) { super(message); this.status = status; }
}

class StoreHubPayoutService {
    constructor({ repository, uuid, sensitiveDataKey, createNotification }) {
        this.repository = repository;
        this.uuid = uuid;
        this.createNotification = createNotification;
        const encryptionKey = sensitiveDataKey || process.env.SENSITIVE_DATA_ENCRYPTION_KEY || process.env.JWT_SECRET;
        if (!encryptionKey) throw new Error('Payout destination encryption key is required.');
        this.cipher = createSensitiveDataCipher(encryptionKey);
    }

    requireBusiness(businessId) {
        if (!businessId) throw new StoreHubPayoutError('An active Store Hub business is required.', 403);
    }

    validateReason(value, required = true) {
        const reason = String(value ?? '').trim();
        if (required && (reason.length < 10 || reason.length > 500)) {
            throw new StoreHubPayoutError('Reason must be between 10 and 500 characters.', 400);
        }
        if (!required && reason.length > 500) throw new StoreHubPayoutError('Reason must be 500 characters or fewer.', 400);
        return reason || null;
    }

    async getOverview(businessId) {
        this.requireBusiness(businessId);
        return this.repository.getOverview(businessId);
    }

    async requestChange({ businessId, actorId, reason, requestId }) {
        this.requireBusiness(businessId);
        const normalizedReason = this.validateReason(reason);
        try {
            const result = await this.repository.withTransaction(async (client) => {
                const changeRequest = await this.repository.createChangeRequest({
                    id: this.uuid(), businessId, actorId, reason: normalizedReason, requestId,
                }, client);
                const managerUserId = await this.repository.findActiveManagerUserId?.(businessId, client) ?? null;
                return { changeRequest, managerUserId };
            });
            if (result.managerUserId && this.createNotification) {
                await this.createNotification(
                    result.managerUserId,
                    'STORE_HUB_PAYOUT_CHANGE_REQUESTED',
                    'Payout change request needs review',
                    'A Seller submitted a payout change request for this business.',
                    { eventType: 'STORE_HUB_PAYOUT_CHANGE_REQUESTED', businessId }
                );
            }
            return result.changeRequest;
        } catch (error) {
            if (error.code === '23505') throw new StoreHubPayoutError('A payout change request is already open for this business.', 409);
            throw error;
        }
    }

    async listChangeRequests(businessId, requesterId = null) {
        this.requireBusiness(businessId);
        return this.repository.listChangeRequests(businessId, requesterId);
    }

    async reviewChangeRequest({ businessId, requestId, actorId, decision, reason, traceId }) {
        this.requireBusiness(businessId);
        const status = String(decision ?? '').toUpperCase();
        if (!['APPROVED','DECLINED'].includes(status)) throw new StoreHubPayoutError('Choose APPROVED or DECLINED.', 400);
        const normalizedReason = this.validateReason(reason, status === 'DECLINED');
        const result = await this.repository.withTransaction((client) => this.repository.reviewChangeRequest({
            businessId, requestId, actorId, decision: status, reason: normalizedReason, traceId,
        }, client));
        if (!result) throw new StoreHubPayoutError('Open payout change request not found.', 404);
        return result;
    }

    async submitDestination({ businessId, actorId, requestId, body, traceId }) {
        this.requireBusiness(businessId);
        if (!UUID_PATTERN.test(String(requestId ?? ''))) throw new StoreHubPayoutError('A valid approved payout change request is required.', 400);
        const method = String(body?.method ?? '').trim().toUpperCase();
        const holder = String(body?.accountHolderName ?? '').trim();
        const providerInput = String(body?.provider ?? '').trim();
        const rawIdentifier = String(body?.accountIdentifier ?? '').trim().replace(/[\s-]/g, '');
        if (!['BANK_ACCOUNT', 'GCASH', 'MAYA'].includes(method)) {
            throw new StoreHubPayoutError('Choose a supported bank or e-wallet destination.', 400);
        }
        if (holder.length < 2 || holder.length > 120) throw new StoreHubPayoutError('Account holder name must be 2 to 120 characters.', 400);
        let provider = providerInput;
        let identifier = rawIdentifier;
        if (method === 'BANK_ACCOUNT') {
            if (provider.length < 2 || provider.length > 100) throw new StoreHubPayoutError('Bank name must be 2 to 100 characters.', 400);
            if (!/^[A-Za-z0-9]{6,34}$/.test(identifier)) throw new StoreHubPayoutError('Bank account number must contain 6 to 34 letters or digits.', 400);
        } else {
            provider = method === 'GCASH' ? 'GCash' : 'Maya';
            identifier = identifier.replace(/^\+/, '');
            if (!/^(?:09\d{9}|639\d{9})$/.test(identifier)) {
                throw new StoreHubPayoutError('Enter a Philippine mobile number in 09XXXXXXXXX or +639XXXXXXXXX format.', 400);
            }
        }
        const result = await this.repository.withTransaction((client) => this.repository.submitDestination({
            id: this.uuid(), businessId, actorId, requestId, method, holder, provider,
            encrypted: this.cipher.encrypt(identifier), last4: identifier.slice(-4), traceId,
        }, client));
        if (!result) throw new StoreHubPayoutError('Approved payout change request not found.', 404);
        return result;
    }

    async reviewDestination({ destinationId, actorId, status, reason, traceId }) {
        const decision = String(status ?? '').toUpperCase();
        if (!['VERIFIED','REJECTED'].includes(decision)) throw new StoreHubPayoutError('Choose VERIFIED or REJECTED.', 400);
        const normalizedReason = this.validateReason(reason, decision === 'REJECTED');
        const result = await this.repository.withTransaction((client) => this.repository.reviewDestination({
            destinationId, actorId, status: decision, reason: normalizedReason, traceId,
        }, client));
        if (!result) throw new StoreHubPayoutError('Submitted payout destination not found.', 404);
        return result;
    }

    async listAdminSubmittedDestinations() {
        return this.repository.listAdminSubmittedDestinations();
    }
}

module.exports = { StoreHubPayoutError, StoreHubPayoutService };
