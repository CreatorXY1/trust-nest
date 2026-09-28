'use strict';

function denied(code = 'DELIVERY_AUTHORIZATION_DENIED', status = 403) {
    const error = new Error(code);
    error.code = code;
    error.status = status;
    return error;
}

class DeliveryAuthorizationService {
    async assignmentOfferResponse(tx, { task, assignment, actorUserId, action }) {
        if (!task || !assignment || !actorUserId || assignment.task_id !== task.id
            || assignment.business_id !== task.business_id
            || assignment.actor_subject_type !== 'INTERNAL_USER'
            || assignment.actor_user_id !== actorUserId
            || assignment.status !== 'ASSIGNED'
            || !['NOT_STARTED', 'IN_PROGRESS'].includes(task.status)
            || !['ACCEPT', 'DECLINE'].includes(action)) throw denied('INVALID_ASSIGNMENT_STATE', 409);

        const result = await tx.query(
            `SELECT dwm.status AS membership_status, b.status AS business_status,
                    b.verification_status, u.role, u.deleted_at
               FROM delivery_worker_memberships dwm
               JOIN businesses b ON b.id = dwm.business_id
               JOIN users u ON u.id = dwm.user_id
              WHERE dwm.business_id = $1 AND dwm.user_id = $2
                AND LOWER(dwm.email) = LOWER(u.email)
              FOR SHARE OF dwm, b, u`,
            [task.business_id, actorUserId]
        );
        const authority = result.rows[0];
        const identityIsLive = authority?.membership_status === 'ACTIVE'
            && authority.business_status === 'ACTIVE'
            && authority.verification_status === 'VERIFIED'
            && authority.deleted_at == null;
        if (!identityIsLive) throw denied();
        // A revoked/suspended capability blocks acceptance immediately, while
        // decline remains available to release an outstanding offer.
        if (action === 'ACCEPT') {
            const capability = await tx.query(
                `SELECT id FROM delivery_capabilities
                  WHERE business_id = $1 AND user_id = $2 AND status = 'ACTIVE'
                  FOR SHARE`,
                [task.business_id, actorUserId]
            );
            if (!capability.rows[0]) throw denied('AUTHORIZATION_REVOKED');
        }
        return { predicate: 'ASSIGNMENT_RESPONSE', businessId: task.business_id };
    }

    async assignedActorTaskExecution(tx, { task, assignment, actor, now = new Date(), allowFailedTask = false }) {
        const expectedAssignmentSubject = actor?.type === 'EXTERNAL_PROVIDER_SUBJECT' ? 'EXTERNAL_PROVIDER' : actor?.type;
        if (!task || !assignment || !actor || assignment.task_id !== task.id
            || assignment.business_id !== task.business_id
            || assignment.status !== 'ACCEPTED'
            || !['NOT_STARTED', 'IN_PROGRESS', ...(allowFailedTask ? ['FAILED'] : [])].includes(task.status)
            || assignment.actor_subject_type !== expectedAssignmentSubject) throw denied();

        if (actor.type === 'INTERNAL_USER') {
            if (!actor.userId || assignment.actor_user_id !== actor.userId || assignment.provider_subject_id) throw denied();
            const result = await tx.query(
                `SELECT 1
                   FROM delivery_tasks d
                   JOIN delivery_assignments a ON a.task_id = d.id AND a.business_id = d.business_id
                   JOIN delivery_worker_memberships dwm ON dwm.business_id = d.business_id AND dwm.user_id = $4
                   JOIN businesses b ON b.id = dwm.business_id
                   JOIN users u ON u.id = dwm.user_id
                   JOIN delivery_capabilities c ON c.business_id = dwm.business_id AND c.user_id = dwm.user_id
                  WHERE a.id = $1 AND d.id = $2 AND d.business_id = $3
                    AND a.actor_subject_type = 'INTERNAL_USER' AND a.actor_user_id = $4
                    AND a.status = 'ACCEPTED'
                    AND (d.status IN ('NOT_STARTED', 'IN_PROGRESS') OR ($5::boolean AND d.status = 'FAILED'))
                    AND dwm.status = 'ACTIVE' AND b.status = 'ACTIVE'
                    AND COALESCE(b.verification_status, 'UNVERIFIED') = 'VERIFIED'
                    AND u.deleted_at IS NULL
                    AND LOWER(u.email) = LOWER(dwm.email)
                    AND c.status = 'ACTIVE'
                  FOR SHARE OF dwm, b, u, c`,
                [assignment.id, task.id, task.business_id, actor.userId, allowFailedTask]
            );
            if (!result.rows[0]) throw denied();
            return { predicate: 'ASSIGNED_ACTOR_TASK_EXECUTION', businessId: task.business_id };
        }

        if (actor.type === 'EXTERNAL_PROVIDER_SUBJECT') {
            if (!actor.providerSubjectId || assignment.provider_subject_id !== actor.providerSubjectId
                || assignment.actor_user_id) throw denied();
            if (!actor.sessionTokenHash) throw denied('PROVIDER_SESSION_REQUIRED');
            const result = await tx.query(
                `SELECT 1
                   FROM delivery_assignments a
                   JOIN delivery_tasks d ON d.id = a.task_id AND d.business_id = a.business_id
                   JOIN delivery_provider_relationships r ON r.business_id = a.business_id
                    AND r.provider_id = a.provider_id AND r.status = 'ACTIVE'
                   JOIN delivery_providers p ON p.id = r.provider_id AND p.status = 'ACTIVE'
                   JOIN delivery_provider_subjects s ON s.id = a.provider_subject_id
                    AND s.provider_id = p.id AND s.status = 'ACTIVE'
                   JOIN delivery_provider_authorizations z ON z.relationship_id = r.id
                    AND z.provider_subject_id = s.id AND z.provider_id = p.id AND z.status = 'ACTIVE'
                   JOIN delivery_provider_sessions ps ON ps.authorization_id = z.id
                    AND ps.provider_subject_id = s.id AND ps.provider_id = p.id
                  WHERE a.id = $1 AND a.task_id = $2 AND a.business_id = $3
                    AND a.actor_subject_type = 'EXTERNAL_PROVIDER' AND a.status = 'ACCEPTED'
                    AND a.provider_subject_id = $4
                    AND d.id = a.task_id AND d.status IN ('NOT_STARTED', 'IN_PROGRESS')
                    AND ps.session_token_hash = $5 AND ps.revoked_at IS NULL
                    AND ps.expires_at > $6 AND z.valid_from <= $6
                    AND (z.valid_until IS NULL OR z.valid_until > $6)
                  FOR SHARE OF r, p, s, z, ps`,
                [assignment.id, task.id, task.business_id, actor.providerSubjectId, actor.sessionTokenHash, now]
            );
            if (!result.rows[0]) throw denied();
            const gate = await tx.query(
                "SELECT state FROM delivery_runtime_gates WHERE gate_id = 'EXTERNAL_PROVIDER_AUTHENTICATION'"
            );
            if (gate.rows[0]?.state !== 'OPEN') throw denied('EXTERNAL_PROVIDER_AUTHENTICATION_GATE_CLOSED', 503);
            return { predicate: 'ASSIGNED_ACTOR_TASK_EXECUTION', businessId: task.business_id };
        }
        throw denied();
    }

    async sellerManagementIntervention(tx, { businessId, userId, task, allowedRoles = ['OWNER', 'MANAGER'] }) {
        if (!businessId || !userId || !task || task.business_id !== businessId) throw denied();
        const membership = await this.sellerBusinessManagement(tx, { businessId, userId, allowedRoles });
        if (!membership) throw denied();
        const taskRow = await tx.query(
            'SELECT 1 FROM delivery_tasks WHERE id = $1 AND business_id = $2',
            [task.id, businessId]
        );
        if (!taskRow.rows[0]) throw denied();
        return { predicate: 'SELLER_MANAGEMENT_GOVERNED_INTERVENTION', businessId, role: membership.business_role };
    }

    async governedModelAIntervention(tx, { businessId, userId, task }) {
        if (!businessId || !userId || !task || task.business_id !== businessId) throw denied();
        const taskRow = await tx.query(
            'SELECT 1 FROM delivery_tasks WHERE id = $1 AND business_id = $2', [task.id, businessId]
        );
        if (!taskRow.rows[0]) throw denied();
        const assignment = await tx.query(
            `SELECT aa.id
               FROM admin_assignments aa
               JOIN users u ON u.id = aa.user_id
              WHERE aa.user_id = $1 AND aa.status = 'ACTIVE'
                AND aa.team = 'FULFILLMENT_AND_LOGISTICS'
                AND aa.modules @> ARRAY['logistics']::text[]
                AND aa.permissions @> '["logistics.update"]'::jsonb
                AND u.deleted_at IS NULL
              FOR SHARE OF aa, u`,
            [userId]
        );
        if (!assignment.rows[0]) throw denied();
        return { predicate: 'SELLER_MANAGEMENT_GOVERNED_INTERVENTION', businessId,
            authority: 'GOVERNED_MODEL_A', adminAssignmentId: assignment.rows[0].id };
    }

    async sellerBusinessManagement(tx, { businessId, userId, allowedRoles = ['OWNER', 'MANAGER'] }) {
        if (!businessId || !userId) throw denied();
        const membership = await tx.query(
            `SELECT bm.business_role, bm.authority_model
               FROM business_memberships bm
               JOIN businesses b ON b.id = bm.business_id
               JOIN users u ON u.id = bm.user_id
              WHERE bm.business_id = $1 AND bm.user_id = $2
                AND bm.status = 'ACTIVE' AND b.status = 'ACTIVE'
                AND u.deleted_at IS NULL
                AND LOWER(u.email) = LOWER(bm.company_email)
                AND COALESCE(b.verification_status, 'UNVERIFIED') = 'VERIFIED'
                AND (
                    (bm.authority_model = 'STORE_HUB' AND bm.business_role = 'SELLER'
                     AND 'SELLER' = ANY($3::text[]))
                    OR (bm.authority_model = 'LEGACY' AND bm.business_role = ANY($3::text[])
                        AND u.role = 'seller')
                )
              FOR SHARE OF bm, b, u`,
            [businessId, userId, allowedRoles]
        );
        const role = membership.rows[0]?.business_role;
        if (!role) return null;
        return { businessId, business_role: role, authority_model: membership.rows[0].authority_model };
    }
}

module.exports = { DeliveryAuthorizationService, deliveryAuthorizationDenied: denied };
