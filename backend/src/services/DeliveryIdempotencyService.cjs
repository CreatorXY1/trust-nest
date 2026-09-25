'use strict';

const crypto = require('node:crypto');

const LEASE_SECONDS = 90;
const RECOVERY_TIMEOUT_SECONDS = 120;
const RESERVATION_TTL_SECONDS = 7 * 24 * 60 * 60;
const MAX_JSON_BYTES = 8192;

function stable(value) {
    if (Array.isArray(value)) return value.map(stable);
    if (value && typeof value === 'object') {
        return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stable(value[key])]));
    }
    return value;
}

function digest(value) {
    return crypto.createHash('sha256').update(value).digest('hex');
}

function commandError(code, status = 409, payload = {}) {
    const error = new Error(code);
    error.code = code;
    error.status = status;
    error.payload = payload;
    return error;
}

class DeliveryIdempotencyService {
    constructor({ boundary, repository, auditRepository, clock = () => new Date() }) {
        this.boundary = boundary;
        this.repository = repository;
        this.auditRepository = auditRepository;
        this.clock = clock;
    }

    async execute({ subject, commandType, idempotencyKey, request, audit = {}, prepare, onCommitted, handler }) {
        this.validate(subject, commandType, idempotencyKey, request, handler);
        const fingerprintData = JSON.stringify(stable(request));
        const replayData = JSON.parse(fingerprintData);
        if (Buffer.byteLength(fingerprintData, 'utf8') > MAX_JSON_BYTES) {
            throw commandError('IDEMPOTENCY_REQUEST_TOO_LARGE', 422);
        }
        const keyHash = digest(idempotencyKey);
        const fingerprint = digest(fingerprintData);
        const ownerTokenHash = digest(crypto.randomBytes(32).toString('hex'));
        const reservation = await this.boundary.execute(async (tx) => {
            const inserted = await this.repository.insertReservation(tx, {
                subject, commandType, keyHash, fingerprint, replayData, ownerTokenHash,
                taskId: audit.taskId ?? null, assignmentId: audit.assignmentId ?? null,
                businessId: audit.businessId ?? null,
                leaseSeconds: LEASE_SECONDS, expirySeconds: RESERVATION_TTL_SECONDS,
            });
            if (inserted) return this.toOwner(inserted);

            const existing = await this.repository.findByScope(tx, subject, commandType, keyHash);
            if (!existing) throw commandError('IDEMPOTENCY_RESERVATION_RACE', 503);
            if (existing.request_fingerprint !== fingerprint) throw commandError('IDEMPOTENCY_KEY_REUSED');
            if (existing.status === 'SUCCEEDED') return { replay: true, result: existing.result_payload };
            if (existing.status === 'FAILED_FINAL') {
                return { replayFailure: true, failure: existing.result_payload };
            }

            const now = this.clock().getTime();
            const leaseExpired = new Date(existing.lease_expires_at).getTime() <= now;
            const recoveryTimedOut = new Date(existing.updated_at).getTime()
                <= now - RECOVERY_TIMEOUT_SECONDS * 1000;
            if (!leaseExpired || !recoveryTimedOut) {
                throw commandError('IDEMPOTENCY_REQUEST_IN_PROGRESS');
            }
            const acquired = await this.repository.hasRecoveryLock(tx, existing.id);
            if (!acquired) throw commandError('IDEMPOTENCY_REQUEST_IN_PROGRESS');
            const current = await this.repository.findByScope(tx, subject, commandType, keyHash, { forUpdate: true });
            if (!current || current.id !== existing.id || current.request_fingerprint !== fingerprint
                || !['PROCESSING', 'FAILED_RETRYABLE'].includes(current.status)
                || new Date(current.lease_expires_at).getTime() > now
                || new Date(current.updated_at).getTime() > now - RECOVERY_TIMEOUT_SECONDS * 1000) {
                if (current?.status === 'SUCCEEDED') return { replay: true, result: current.result_payload };
                if (current?.status === 'FAILED_FINAL') return { replayFailure: true, failure: current.result_payload };
                throw commandError('IDEMPOTENCY_REQUEST_IN_PROGRESS');
            }
            const transferred = await this.repository.transferOwner(
                tx, current, ownerTokenHash, LEASE_SECONDS, RECOVERY_TIMEOUT_SECONDS
            );
            if (!transferred) throw commandError('IDEMPOTENCY_REQUEST_IN_PROGRESS');
            return this.toOwner(transferred);
        });

        if (reservation.replay) return { ...reservation.result, replayed: true };
        if (reservation.replayFailure) throw this.restoreFailure(reservation.failure, true);

        try {
            const prepared = typeof prepare === 'function'
                ? await prepare({ reservationId: reservation.id, reservationVersion: reservation.version })
                : undefined;
            const result = await this.boundary.execute(async (tx) => {
                const lock = await tx.query(
                    'SELECT pg_try_advisory_xact_lock(hashtextextended($1::text, 21213)) AS acquired',
                    [reservation.id]
                );
                if (lock.rows[0]?.acquired !== true) throw commandError('IDEMPOTENCY_REQUEST_IN_PROGRESS');
                if (!(await this.repository.assertOwner(tx, reservation))) {
                    throw commandError('IDEMPOTENCY_RESERVATION_OWNERSHIP_LOST');
                }
                const commandResult = await handler(tx, { id: reservation.id, version: reservation.version }, prepared);
                const safeResult = stable(commandResult ?? {});
                const payload = JSON.stringify(safeResult);
                if (Buffer.byteLength(payload, 'utf8') > MAX_JSON_BYTES) {
                    throw commandError('IDEMPOTENCY_RESULT_TOO_LARGE', 500);
                }
                if (this.auditRepository) {
                    await this.auditRepository.insertOperationalAudit(tx, {
                        eventType: 'COMMAND_SUCCEEDED',
                        actorSubjectType: subject.type,
                        actorUserId: subject.userId,
                        providerSubjectId: subject.providerSubjectId,
                        businessId: audit.businessId,
                        taskId: audit.taskId,
                        assignmentId: audit.assignmentId,
                        attemptId: audit.attemptId,
                        orderId: audit.orderId,
                        commandType,
                        idempotencyKeyHash: keyHash,
                        fingerprintHash: fingerprint,
                        priorState: audit.priorState,
                        resultingState: audit.resultingState,
                        correlationId: audit.correlationId,
                    });
                }
                const finalized = await this.repository.finalize(tx, reservation, {
                    status: 'SUCCEEDED', resultPayload: safeResult,
                    resultReference: audit.resultReference ?? null,
                });
                if (!finalized) throw commandError('IDEMPOTENCY_RESERVATION_OWNERSHIP_LOST');
                return { ...safeResult, replayed: false };
            });
            if (typeof onCommitted === 'function') {
                try { await onCommitted(prepared, result); }
                catch { /* Committed evidence remains private; reconciliation can verify its reference. */ }
            }
            return result;
        } catch (error) {
            await this.markFailure(reservation, error, { subject, commandType, keyHash, fingerprint, audit });
            throw error;
        }
    }

    async markFailure(reservation, error, context) {
        const retryable = Number(error?.status ?? 500) >= 500
            || error?.retryable === true
            || error?.code === 'IDEMPOTENCY_RESERVATION_OWNERSHIP_LOST';
        const payload = {
            code: String(error?.code ?? 'DELIVERY_COMMAND_FAILED').slice(0, 64),
            message: String(error?.message ?? 'Delivery command failed').slice(0, 256),
            status: Number(error?.status ?? 500),
        };
        try {
            await this.boundary.execute(async (tx) => {
                const finalized = await this.repository.finalize(tx, reservation, {
                    status: retryable ? 'FAILED_RETRYABLE' : 'FAILED_FINAL',
                    resultPayload: payload,
                });
                if (finalized && this.auditRepository) {
                    await this.auditRepository.insertOperationalAudit(tx, {
                        eventType: retryable ? 'COMMAND_FAILED' : 'COMMAND_DENIED',
                        actorSubjectType: context.subject.type,
                        actorUserId: context.subject.userId,
                        providerSubjectId: context.subject.providerSubjectId,
                        businessId: context.audit.businessId,
                        taskId: context.audit.taskId,
                        assignmentId: context.audit.assignmentId,
                        attemptId: context.audit.attemptId,
                        orderId: context.audit.orderId,
                        commandType: context.commandType,
                        idempotencyKeyHash: context.keyHash,
                        fingerprintHash: context.fingerprint,
                        priorState: context.audit.priorState,
                        resultingState: context.audit.resultingState,
                        reason: String(error?.code ?? 'DELIVERY_COMMAND_FAILED').slice(0, 1024),
                        correlationId: context.audit.correlationId,
                    });
                }
            });
        } catch { /* The reservation lease and fencing protocol recover uncertain outcomes. */ }
    }

    validate(subject, commandType, key, request, handler) {
        if (!subject || !['INTERNAL_USER', 'EXTERNAL_PROVIDER_SUBJECT'].includes(subject.type)) {
            throw new TypeError('A concrete authenticated delivery subject is required.');
        }
        const subjectValid = subject.type === 'INTERNAL_USER'
            ? Boolean(subject.userId) && !subject.providerSubjectId
            : Boolean(subject.providerSubjectId) && !subject.userId;
        if (!subjectValid) throw new TypeError('Idempotency subject identity must be concrete and exclusive.');
        if (!/^[A-Z][A-Z0-9_]{1,63}$/.test(String(commandType))) throw new TypeError('Invalid delivery command type.');
        if (typeof key !== 'string' || key.length < 16 || key.length > 128) {
            throw commandError('IDEMPOTENCY_KEY_INVALID', 422);
        }
        if (!request || typeof request !== 'object' || Array.isArray(request)) throw new TypeError('A normalized command object is required.');
        if (typeof handler !== 'function') throw new TypeError('A command handler is required.');
    }

    toOwner(row) {
        return {
            id: row.id,
            version: Number(row.reservation_version),
            ownerTokenHash: row.reservation_owner_token_hash,
        };
    }

    restoreFailure(failure, replayed = false) {
        const error = commandError(failure?.code ?? 'DELIVERY_COMMAND_FAILED', failure?.status ?? 500, { replayed });
        error.message = failure?.message ?? error.code;
        return error;
    }
}

module.exports = { DeliveryIdempotencyService, stableDeliveryCommandData: stable };
