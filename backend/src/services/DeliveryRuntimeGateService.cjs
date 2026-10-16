'use strict';

const MANAGED_GATE = 'DELIVERY_COMPLETION';
const DELIVERY_COMPLETION_PREREQUISITES = [
    'stable_business_identity', 'approved_evidence_foundation', 'database_verification',
    'transaction_ownership', 'task_assignment_attempt_state', 'idempotency_and_fencing',
    'isolation_and_concurrency', 'security_review', 'regression_verification',
];

function gateError(code, status, message) {
    const error = new Error(message);
    error.code = code;
    error.status = status;
    return error;
}

class DeliveryRuntimeGateService {
    constructor({ boundary, repository }) {
        this.boundary = boundary;
        this.repository = repository;
    }

    async change({ actorUserId, assignmentId, gateId, nextState, expectedVersion,
        reason, evidenceReference, prerequisiteEvidence, ip, userAgent }) {
        if (gateId !== MANAGED_GATE || !['OPEN', 'CLOSED'].includes(nextState)) {
            throw gateError('INVALID_GATE_CHANGE', 400, 'This operation manages only DELIVERY_COMPLETION.');
        }
        if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
            throw gateError('INVALID_EXPECTED_VERSION', 400, 'A positive expectedVersion is required.');
        }
        if (typeof reason !== 'string' || reason.trim().length < 1 || reason.trim().length > 1024) {
            throw gateError('INVALID_CHANGE_REASON', 400, 'A bounded non-empty reason is required.');
        }
        if (typeof evidenceReference !== 'string' || evidenceReference.trim().length < 1 || evidenceReference.trim().length > 512) {
            throw gateError('INVALID_EVIDENCE_REFERENCE', 400, 'A bounded evidence reference is required.');
        }

        let evidence = [];
        if (nextState === 'OPEN' && gateId === 'DELIVERY_COMPLETION') {
            if (!Array.isArray(prerequisiteEvidence)) {
                throw gateError('GATE_PREREQUISITES_UNVERIFIED', 409,
                    'Opening DELIVERY_COMPLETION requires a verified evidence record for every named prerequisite.');
            }
            const byId = new Map();
            for (const item of prerequisiteEvidence) {
                if (!item || !DELIVERY_COMPLETION_PREREQUISITES.includes(item.id)
                    || byId.has(item.id) || typeof item.evidenceReference !== 'string'
                    || item.evidenceReference.trim().length < 1 || item.evidenceReference.trim().length > 512
                    || item.status !== 'VERIFIED') {
                    throw gateError('GATE_PREREQUISITES_UNVERIFIED', 409,
                        'Each gate prerequisite must have VERIFIED status and a bounded evidence reference.');
                }
                byId.set(item.id, item.evidenceReference.trim());
            }
            const missing = DELIVERY_COMPLETION_PREREQUISITES.filter((id) => !byId.has(id));
            if (missing.length) {
                throw gateError('GATE_PREREQUISITES_UNVERIFIED', 409,
                    `Required DELIVERY_COMPLETION evidence is missing: ${missing.join(', ')}.`);
            }
            evidence = DELIVERY_COMPLETION_PREREQUISITES.map((id) => ({
                id, status: 'VERIFIED', evidenceReference: byId.get(id),
            }));
        } else if (nextState === 'OPEN') {
            throw gateError('GATE_OPENING_NOT_SUPPORTED', 409,
                'This operation can open DELIVERY_COMPLETION only after its full prerequisite evidence is supplied.');
        }

        return this.boundary.execute(async (tx) => {
            const assignment = await this.repository.findAuthorizedAssignment(tx, {
                userId: actorUserId, assignmentId,
            });
            if (!assignment) throw gateError('GOVERNED_ASSIGNMENT_REQUIRED', 403,
                'An active Platform Governance Administrator assignment is required.');

            const gate = await this.repository.findGateForUpdate(tx, gateId);
            if (!gate) throw gateError('RUNTIME_GATE_NOT_FOUND', 503, 'The authoritative runtime gate is missing.');
            if (Number(gate.version) !== expectedVersion) {
                throw gateError('RUNTIME_GATE_VERSION_CONFLICT', 409, 'The gate changed; refresh and retry with its current version.');
            }
            if (gate.state === nextState) {
                throw gateError('RUNTIME_GATE_ALREADY_IN_STATE', 409, 'The gate is already in the requested state.');
            }

            const metadata = {
                schemaVersion: 1,
                adminAssignmentId: assignmentId,
                prerequisiteEvidence: evidence,
            };
            const changed = await this.repository.transition(tx, {
                gateId, expectedVersion, nextState, actorUserId,
                reason: reason.trim(), evidenceReference: evidenceReference.trim(),
                auditMetadata: metadata,
            });
            if (!changed) throw gateError('RUNTIME_GATE_VERSION_CONFLICT', 409,
                'The gate changed concurrently; refresh and retry with its current version.');

            await this.repository.appendAudit(tx, {
                actorUserId, gateId, priorState: gate.state, resultingState: nextState,
                reason: reason.trim(), evidenceReference: evidenceReference.trim(),
                expectedVersion, resultingVersion: Number(changed.version), assignmentId, ip, userAgent,
            });
            return changed;
        });
    }
}

module.exports = { DeliveryRuntimeGateService, DELIVERY_COMPLETION_PREREQUISITES };
