'use strict';

class DeliveryRuntimeGateRepository {
    async findAuthorizedAssignment(tx, { userId, assignmentId }) {
        const result = await tx.query(
            `SELECT aa.id
               FROM admin_assignments aa
               JOIN users u ON u.id = aa.user_id
              WHERE aa.id = $1 AND aa.user_id = $2 AND aa.status = 'ACTIVE'
                AND aa.team = 'PLATFORM_GOVERNANCE'
                AND aa.functional_role = 'PLATFORM_ADMINISTRATOR'
                AND u.role = 'admin' AND u.deleted_at IS NULL
                AND COALESCE(u.account_status, 'ACTIVE') <> 'SUSPENDED'
                AND (u.deletion_scheduled_for IS NULL OR u.deletion_scheduled_for > NOW())
              FOR SHARE OF aa, u`,
            [assignmentId, userId]
        );
        return result.rows[0] ?? null;
    }

    async findGateForUpdate(tx, gateId) {
        const result = await tx.query(
            `SELECT gate_id, state, version FROM delivery_runtime_gates
              WHERE gate_id = $1 FOR UPDATE`,
            [gateId]
        );
        return result.rows[0] ?? null;
    }

    async transition(tx, { gateId, expectedVersion, nextState, actorUserId,
        reason, evidenceReference, auditMetadata }) {
        const result = await tx.query(
            `UPDATE delivery_runtime_gates
                SET state = $3, version = version + 1,
                    owner_subject_type = CASE WHEN $3 = 'OPEN' THEN 'INTERNAL_USER' ELSE NULL END,
                    owner_subject_id = CASE WHEN $3 = 'OPEN' THEN $4::uuid ELSE NULL END,
                    change_reason = $5, evidence_reference = $6,
                    audit_metadata = $7::jsonb, changed_by = $4, changed_at = NOW()
              WHERE gate_id = $1 AND version = $2
              RETURNING gate_id, state, version, owner_subject_type,
                        owner_subject_id, change_reason, evidence_reference,
                        audit_metadata, changed_by, changed_at`,
            [gateId, expectedVersion, nextState, actorUserId, reason, evidenceReference,
                JSON.stringify(auditMetadata)]
        );
        return result.rows[0] ?? null;
    }

    async appendAudit(tx, { actorUserId, gateId, priorState, resultingState,
        reason, evidenceReference, expectedVersion, resultingVersion, assignmentId, ip, userAgent }) {
        await tx.query(
            `INSERT INTO delivery_operational_audit (
                event_type, actor_subject_type, actor_user_id, command_type,
                prior_state, resulting_state, reason, governance_context
             ) VALUES ('RUNTIME_GATE_CHANGED', 'GOVERNED_ADMIN', $1, 'GATE_CHANGE',
                       $2, $3, $4, $5::jsonb)`,
            [actorUserId, priorState, resultingState, reason,
                JSON.stringify({ schemaVersion: 1, gateId, evidenceReference,
                    expectedVersion, resultingVersion, adminAssignmentId: assignmentId,
                    ip: ip ?? null, userAgent: String(userAgent ?? '').slice(0, 512) || null })]
        );
    }
}

module.exports = { DeliveryRuntimeGateRepository };
