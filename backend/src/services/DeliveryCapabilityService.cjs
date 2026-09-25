'use strict';

function capabilityError(code, status = 409) {
    const error = new Error(code);
    error.code = code;
    error.status = status;
    return error;
}

class DeliveryCapabilityService {
    constructor({ db, boundary, repository, idempotencyService, auditRepository }) {
        this.db = db;
        this.boundary = boundary;
        this.repository = repository;
        this.idempotencyService = idempotencyService;
        this.auditRepository = auditRepository;
    }

    async list({ businessId, userId }) {
        await this.assertManagerOrOwner(this.db, businessId, userId);
        return this.repository.listByBusiness(this.db, businessId);
    }

    async grant({ businessId, actorUserId, targetUserId, expectedCapabilityVersion, reason, idempotencyKey, correlationId }) {
        this.validateCommand({ businessId, actorUserId, reason, idempotencyKey, correlationId });
        if (Number(expectedCapabilityVersion) !== 0 || !targetUserId) throw capabilityError('CAPABILITY_VERSION_CONFLICT', 409);
        await this.assertGateOpen();
        await this.assertOwner(this.db, businessId, actorUserId);
        return this.idempotencyService.execute({
            subject: { type: 'INTERNAL_USER', userId: actorUserId },
            commandType: 'GRANT_DELIVERY_CAPABILITY',
            idempotencyKey,
            request: { businessId, targetUserId, expectedCapabilityVersion: 0, reason: reason.trim() },
            audit: { businessId, correlationId },
            handler: async (tx) => {
                await this.assertOwner(tx, businessId, actorUserId);
                if (!(await this.repository.findActiveTargetMembership(tx, businessId, targetUserId))) {
                    throw capabilityError('TARGET_MEMBERSHIP_NOT_FOUND', 404);
                }
                const current = await this.repository.findCurrent(tx, businessId, targetUserId, { forUpdate: true });
                if (current) throw capabilityError('ACTIVE_CAPABILITY_EXISTS', 409);
                let capability;
                try {
                    capability = await this.repository.create(tx, { businessId, userId: targetUserId, actorUserId, reason: reason.trim() });
                } catch (error) {
                    if (error?.code === '23505') throw capabilityError('ACTIVE_CAPABILITY_EXISTS', 409);
                    throw error;
                }
                await this.writeAudit(tx, 'CAPABILITY_GRANTED', capability, actorUserId, reason, correlationId, null, 'ACTIVE');
                return { capabilityId: capability.id, targetUserId, status: capability.status, version: Number(capability.version) };
            },
        });
    }

    async suspend(input) { return this.transition({ ...input, action: 'SUSPEND', from: 'ACTIVE', to: 'SUSPENDED' }); }
    async restore(input) { return this.transition({ ...input, action: 'RESTORE', from: 'SUSPENDED', to: 'ACTIVE' }); }
    async revoke(input) { return this.transition({ ...input, action: 'REVOKE', from: ['ACTIVE', 'SUSPENDED'], to: 'REVOKED' }); }

    async transition({ businessId, actorUserId, capabilityId, expectedCapabilityVersion, reason, idempotencyKey, correlationId, action, from, to }) {
        this.validateCommand({ businessId, actorUserId, reason, idempotencyKey, correlationId });
        if (!capabilityId || !Number.isInteger(Number(expectedCapabilityVersion)) || Number(expectedCapabilityVersion) < 1) {
            throw capabilityError('VERSION_CONFLICT', 409);
        }
        await this.assertGateOpen();
        await this.assertOwner(this.db, businessId, actorUserId);
        const commandType = `${action}_DELIVERY_CAPABILITY`;
        return this.idempotencyService.execute({
            subject: { type: 'INTERNAL_USER', userId: actorUserId },
            commandType,
            idempotencyKey,
            request: { businessId, capabilityId, expectedCapabilityVersion: Number(expectedCapabilityVersion), reason: reason.trim() },
            audit: { businessId, correlationId },
            handler: async (tx) => {
                await this.assertOwner(tx, businessId, actorUserId);
                const selected = await tx.query(
                    `SELECT id, business_id, user_id, status, status_reason, version
                       FROM delivery_capabilities WHERE id = $1 AND business_id = $2 FOR UPDATE`,
                    [capabilityId, businessId]
                );
                const current = selected.rows[0];
                if (!current) throw capabilityError('CAPABILITY_NOT_FOUND', 404);
                if (Number(current.version) !== Number(expectedCapabilityVersion)) throw capabilityError('VERSION_CONFLICT', 409);
                const permittedFrom = Array.isArray(from) ? from : [from];
                if (!permittedFrom.includes(current.status)) throw capabilityError('INVALID_CAPABILITY_STATE', 409);
                const changed = await this.repository.transition(tx, current, to, actorUserId, reason.trim());
                if (!changed) throw capabilityError('VERSION_CONFLICT', 409);
                const eventType = { SUSPEND: 'CAPABILITY_SUSPENDED', RESTORE: 'CAPABILITY_RESTORED', REVOKE: 'CAPABILITY_REVOKED' }[action];
                await this.writeAudit(tx, eventType, changed, actorUserId, reason, correlationId, current.status, to);
                return { capabilityId: changed.id, targetUserId: changed.user_id, status: changed.status, version: Number(changed.version) };
            },
        });
    }

    async assertGateOpen(queryable = this.db) {
        const state = await this.repository.gateState(queryable, 'CAPABILITY_MANAGEMENT');
        if (state !== 'OPEN') throw capabilityError('CAPABILITY_MANAGEMENT_GATE_CLOSED', 503);
    }

    async assertOwner(queryable, businessId, userId) {
        if (!businessId || !userId) throw capabilityError('CAPABILITY_MANAGEMENT_DENIED', 403);
        const membership = await this.repository.findOwnerMembership(queryable, businessId, userId);
        if (membership?.business_role !== 'OWNER') throw capabilityError('CAPABILITY_MANAGEMENT_DENIED', 403);
        return membership;
    }

    async assertManagerOrOwner(queryable, businessId, userId) {
        if (!businessId || !userId) throw capabilityError('CAPABILITY_VIEW_DENIED', 403);
        const membership = await this.repository.findOwnerMembership(queryable, businessId, userId);
        if (!['OWNER', 'MANAGER'].includes(membership?.business_role)) throw capabilityError('CAPABILITY_VIEW_DENIED', 403);
        return membership;
    }

    async writeAudit(tx, eventType, capability, actorUserId, reason, correlationId, priorState, resultingState) {
        await this.auditRepository.insertOperationalAudit(tx, {
            eventType,
            actorSubjectType: 'INTERNAL_USER',
            actorUserId,
            businessId: capability.business_id,
            commandType: eventType,
            priorState,
            resultingState,
            reason: reason.trim(),
            correlationId: correlationId ?? null,
            governanceContext: { capabilityId: capability.id, targetUserId: capability.user_id, version: Number(capability.version) },
        });
    }

    validateCommand({ businessId, actorUserId, reason, idempotencyKey, correlationId }) {
        if (!businessId || !actorUserId) throw capabilityError('CAPABILITY_MANAGEMENT_DENIED', 403);
        const reasonLength = Array.from(String(reason ?? '').trim()).length;
        if (reasonLength < 1 || reasonLength > 1024) throw capabilityError('REASON_REQUIRED', 422);
        if (typeof idempotencyKey !== 'string' || idempotencyKey.length < 16 || idempotencyKey.length > 128) {
            throw capabilityError('IDEMPOTENCY_KEY_INVALID', 422);
        }
        if (correlationId != null && (String(correlationId).trim().length < 1 || String(correlationId).length > 128)) {
            throw capabilityError('CORRELATION_ID_INVALID', 422);
        }
    }
}

module.exports = { DeliveryCapabilityService, deliveryCapabilityError: capabilityError };
