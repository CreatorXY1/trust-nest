'use strict';

class DeliveryTaskRepository {
    async findTasksByOrder(client, orderId) {
        if (!client) throw new TypeError('A caller transaction client is required.');
        const result = await client.query(
            `SELECT id, order_id, obligation_key, status, business_id, version
               FROM delivery_tasks
              WHERE order_id = $1
              ORDER BY obligation_key, id`,
            [orderId]
        );
        return result.rows;
    }

    async hasTaskForOrder(client, orderId) {
        return (await this.findTasksByOrder(client, orderId)).length > 0;
    }

    async findTask(client, taskId, { forUpdate = false } = {}) {
        if (!client) throw new TypeError('A caller transaction client is required.');
        const result = await client.query(
            `SELECT id, order_id, obligation_key, status, business_id, version,
                    created_by, started_at, completed_at, terminal_at, terminal_reason,
                    created_at, updated_at
               FROM delivery_tasks WHERE id = $1 ${forUpdate ? 'FOR UPDATE' : ''}`,
            [taskId]
        );
        return result.rows[0] ?? null;
    }

    async lockTask(client, taskId) {
        return this.findTask(client, taskId, { forUpdate: true });
    }

    async findTaskForObligation(client, orderId, obligationKey, { forUpdate = false } = {}) {
        if (!client) throw new TypeError('A caller transaction client is required.');
        const result = await client.query(
            `SELECT id, order_id, obligation_key, status, business_id, version,
                    created_by, started_at, completed_at, terminal_at, terminal_reason,
                    created_at, updated_at
               FROM delivery_tasks
              WHERE order_id = $1 AND obligation_key = $2
              ${forUpdate ? 'FOR UPDATE' : ''}`,
            [orderId, obligationKey]
        );
        return result.rows[0] ?? null;
    }

    async listTasksByBusiness(client, businessId) {
        const result = await client.query(
            `SELECT id, order_id, obligation_key, status, business_id, version,
                    started_at, completed_at, terminal_at, created_at, updated_at
               FROM delivery_tasks WHERE business_id = $1
              ORDER BY created_at DESC, id LIMIT 100`,
            [businessId]
        );
        return result.rows;
    }

    async listEligibleInternalActors(client, businessId) {
        const result = await client.query(
            `SELECT dwm.user_id, u.name
               FROM delivery_worker_memberships dwm
               JOIN businesses b ON b.id = dwm.business_id
               JOIN users u ON u.id = dwm.user_id
               JOIN delivery_capabilities c ON c.business_id = dwm.business_id AND c.user_id = dwm.user_id
              WHERE dwm.business_id = $1 AND dwm.status = 'ACTIVE'
                AND b.status = 'ACTIVE' AND b.verification_status = 'VERIFIED'
                AND u.deleted_at IS NULL
                AND LOWER(u.email) = LOWER(dwm.email) AND c.status = 'ACTIVE'
              ORDER BY LOWER(u.name), u.id
              FOR SHARE OF dwm, b, u, c`,
            [businessId]
        );
        return result.rows;
    }

    async lockOrderItemBusinessIdentities(client, orderId) {
        if (!client) throw new TypeError('A caller transaction client is required.');
        const result = await client.query(
            `SELECT id, business_id FROM order_items
              WHERE order_id = $1 ORDER BY id FOR SHARE`,
            [orderId]
        );
        return result.rows;
    }

    async findEligibleBusiness(client, businessId) {
        const result = await client.query(
            `SELECT id, status, verification_status
               FROM businesses WHERE id = $1 FOR SHARE`,
            [businessId]
        );
        return result.rows[0] ?? null;
    }

    async findTaskCreationAudit(client, taskId) {
        const result = await client.query(
            `SELECT governance_context->>'sourceTransitionVersion' AS source_transition_version
               FROM delivery_operational_audit
              WHERE task_id = $1 AND event_type = 'TASK_CREATED'
              ORDER BY created_at LIMIT 1`,
            [taskId]
        );
        return result.rows[0] ?? null;
    }

    async insertTask(client, { orderId, businessId, obligationKey, createdBy }) {
        const result = await client.query(
            `INSERT INTO delivery_tasks (order_id, business_id, obligation_key, created_by)
             VALUES ($1, $2, $3, $4)
             ON CONFLICT (order_id, obligation_key) DO NOTHING
             RETURNING id, order_id, obligation_key, status, business_id, version, created_by`,
            [orderId, businessId, obligationKey, createdBy ?? null]
        );
        return result.rows[0] ?? null;
    }

    async listTaskAssignments(client, taskId, { forUpdate = false } = {}) {
        const result = await client.query(
            `SELECT id, task_id, business_id, actor_subject_type, actor_user_id,
                    provider_id, provider_subject_id, provider_relationship_id,
                    provider_authorization_id, is_primary, status, created_by,
                    assigned_at, accepted_at, closed_at, reason, decline_contact_phone,
                    predecessor_assignment_id, version, created_at, updated_at
               FROM delivery_assignments WHERE task_id = $1
              ORDER BY created_at, id ${forUpdate ? 'FOR UPDATE' : ''}`,
            [taskId]
        );
        return result.rows;
    }

    async lockAssignment(client, taskId, assignmentId) {
        const result = await client.query(
            `SELECT id, task_id, business_id, actor_subject_type, actor_user_id,
                    provider_id, provider_subject_id, provider_relationship_id,
                    provider_authorization_id, is_primary, status, created_by,
                    assigned_at, accepted_at, closed_at, reason, decline_contact_phone,
                    predecessor_assignment_id, version, created_at, updated_at
               FROM delivery_assignments
              WHERE task_id = $1 AND id = $2 FOR UPDATE`,
            [taskId, assignmentId]
        );
        return result.rows[0] ?? null;
    }

    async findAssignment(client, assignmentId) {
        const result = await client.query(
            `SELECT id, task_id, business_id, actor_subject_type, actor_user_id,
                    provider_id, provider_subject_id, provider_relationship_id,
                    provider_authorization_id, is_primary, status, created_by,
                    assigned_at, accepted_at, closed_at, reason, decline_contact_phone,
                    predecessor_assignment_id, version, created_at, updated_at
               FROM delivery_assignments WHERE id = $1`,
            [assignmentId]
        );
        return result.rows[0] ?? null;
    }

    async findAcceptedAssignmentForActor(client, taskId, actorUserId) {
        const result = await client.query(
            `SELECT id, task_id, business_id, actor_subject_type, actor_user_id,
                    provider_id, provider_subject_id, provider_relationship_id,
                    provider_authorization_id, is_primary, status, created_by,
                    assigned_at, accepted_at, closed_at, reason,
                    predecessor_assignment_id, version, created_at, updated_at
               FROM delivery_assignments
              WHERE task_id = $1 AND actor_subject_type = 'INTERNAL_USER'
                AND actor_user_id = $2 AND status = 'ACCEPTED'`,
            [taskId, actorUserId]
        );
        return result.rows[0] ?? null;
    }

    async insertInternalAssignment(client, { taskId, businessId, actorUserId, createdBy, predecessorAssignmentId = null }) {
        const result = await client.query(
            `INSERT INTO delivery_assignments (
                task_id, business_id, actor_subject_type, actor_user_id,
                is_primary, status, created_by, predecessor_assignment_id
             ) VALUES ($1,$2,'INTERNAL_USER',$3,TRUE,'PROPOSED',$4,$5)
             RETURNING id, task_id, business_id, actor_subject_type, actor_user_id,
                       status, is_primary, created_by, predecessor_assignment_id,
                       version, created_at, updated_at`,
            [taskId, businessId, actorUserId, createdBy, predecessorAssignmentId]
        );
        return result.rows[0];
    }

    async findWorkerContact(client, businessId, actorUserId) {
        const result = await client.query(
            `SELECT contact_phone
               FROM delivery_worker_memberships
              WHERE business_id = $1 AND user_id = $2 AND status = 'ACTIVE'
              FOR SHARE`,
            [businessId, actorUserId]
        );
        return result.rows[0]?.contact_phone ?? null;
    }

    async transitionAssignment(client, assignment, { status, reason = null, declineContactPhone = null }) {
        const result = await client.query(
            `UPDATE delivery_assignments
                SET status = $4,
                    assigned_at = CASE WHEN $4 = 'ASSIGNED' THEN COALESCE(assigned_at, NOW()) ELSE assigned_at END,
                    accepted_at = CASE WHEN $4 = 'ACCEPTED' THEN NOW() ELSE accepted_at END,
                    closed_at = CASE WHEN $4 IN ('DECLINED','REVOKED','REASSIGNED','CANCELLED','CLOSED') THEN NOW() ELSE closed_at END,
                    reason = COALESCE($5, reason),
                    decline_contact_phone = CASE WHEN $4 = 'DECLINED' THEN $7 ELSE decline_contact_phone END,
                    version = version + 1, updated_at = NOW()
              WHERE id = $1 AND task_id = $2 AND version = $3 AND status = $6
              RETURNING id, task_id, business_id, actor_subject_type, actor_user_id,
                        provider_id, provider_subject_id, status, is_primary, reason, decline_contact_phone,
                        accepted_at, closed_at, predecessor_assignment_id, version`,
            [assignment.id, assignment.task_id, assignment.version, status, reason, assignment.status, declineContactPhone]
        );
        return result.rows[0] ?? null;
    }

    async startTask(client, task) {
        const result = await client.query(
            `UPDATE delivery_tasks
                SET status = 'IN_PROGRESS', started_at = COALESCE(started_at, NOW()),
                    version = version + 1, updated_at = NOW()
              WHERE id = $1 AND version = $2 AND status = 'NOT_STARTED'
             RETURNING id, order_id, obligation_key, status, business_id, version, started_at`,
            [task.id, task.version]
        );
        return result.rows[0] ?? null;
    }

    async transitionFailedTaskForRetry(client, task) {
        const result = await client.query(
            `UPDATE delivery_tasks
                SET status = 'IN_PROGRESS', started_at = NOW(),
                    version = version + 1, updated_at = NOW()
              WHERE id = $1 AND version = $2 AND status = 'FAILED'
             RETURNING id, order_id, obligation_key, status, business_id, version, started_at` ,
            [task.id, task.version]
        );
        return result.rows[0] ?? null;
    }

    async finalizeTaskDisposition(client, { task, status, reason }) {
        const result = await client.query(
            `UPDATE delivery_tasks
                SET status = $3, terminal_at = NOW(), terminal_reason = $4,
                    version = version + 1, updated_at = NOW()
              WHERE id = $1 AND version = $2 AND status = ANY($5::text[])
             RETURNING id, order_id, obligation_key, status, business_id, version,
                       started_at, completed_at, terminal_at, terminal_reason`,
            [task.id, task.version, status, reason, status === 'RETURNED' ? ['FAILED'] : ['NOT_STARTED','IN_PROGRESS','FAILED']]
        );
        return result.rows[0] ?? null;
    }

    async insertDispositionRetention(client, taskId, retainUntil) {
        await client.query(
            `INSERT INTO delivery_evidence_retention (evidence_id, retain_until)
             SELECT id, $2 FROM delivery_evidence WHERE task_id = $1
             ON CONFLICT (evidence_id) DO NOTHING`,
            [taskId, retainUntil]
        );
    }

    async finalizeTaskWithAttempt(client, { task, assignment, actorUserId, actorSubjectType = 'INTERNAL_USER',
        providerSubjectId = null, outcome, reason, correlationId, boundedEvidenceReference = null }) {
        const taskStatus = outcome === 'SUCCEEDED' ? 'COMPLETED' : outcome;
        const next = await client.query(
            `SELECT COALESCE(MAX(attempt_number), 0) + 1 AS attempt_number
               FROM delivery_attempts WHERE task_id = $1`,
            [task.id]
        );
        const attemptNumber = Number(next.rows[0]?.attempt_number);
        const changed = await client.query(
            `UPDATE delivery_tasks
                SET status = $3,
                    completed_at = CASE WHEN $3 = 'COMPLETED' THEN NOW() ELSE completed_at END,
                    terminal_at = CASE WHEN $3 IN ('COMPLETED','RETURNED','CANCELLED') THEN NOW() ELSE terminal_at END,
                    terminal_reason = CASE WHEN $3 IN ('RETURNED','CANCELLED') THEN $4 ELSE terminal_reason END,
                    version = version + 1, updated_at = NOW()
              WHERE id = $1 AND version = $2 AND status = 'IN_PROGRESS'
             RETURNING id, order_id, obligation_key, status, business_id, version,
                       started_at, completed_at, terminal_at, terminal_reason`,
            [task.id, task.version, taskStatus, reason]
        );
        if (!changed.rows[0]) {
            const error = new Error('VERSION_CONFLICT');
            error.code = 'VERSION_CONFLICT';
            error.status = 409;
            throw error;
        }
        // DELIVERY_ATTEMPTED is an in-transaction handoff, not a task status
        // stored outside this command. A later failure rolls the task update
        // and immutable attempt insertion back together.
        const deliveryAttempted = { taskId: task.id, nextAttemptNumber: attemptNumber };
        const attempt = await client.query(
            `INSERT INTO delivery_attempts (
                task_id, assignment_id, business_id, attempt_number,
                actor_subject_type, actor_user_id, provider_subject_id, actor_snapshot,
                outcome, failure_reason, bounded_evidence_reference, correlation_id, started_at, finalized_at
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12,$13,NOW())
             RETURNING id, task_id, assignment_id, business_id, attempt_number, outcome, finalized_at`,
            [task.id, assignment.id, task.business_id, attemptNumber, actorSubjectType,
                actorUserId ?? null, providerSubjectId, JSON.stringify({
                    subjectType: actorSubjectType,
                    ...(actorUserId ? { userId: actorUserId } : {}),
                    ...(providerSubjectId ? { providerSubjectId } : {}),
                }), outcome, reason, boundedEvidenceReference, correlationId ?? null, task.started_at]
        );
        let changedAssignment = assignment;
        if (outcome === 'SUCCEEDED' || outcome === 'RETURNED' || outcome === 'CANCELLED') {
            changedAssignment = await this.transitionAssignment(client, assignment, {
                status: 'CLOSED', reason,
            });
            if (!changedAssignment) {
                const error = new Error('VERSION_CONFLICT');
                error.code = 'VERSION_CONFLICT';
                error.status = 409;
                throw error;
            }
        }
        return { attempt: attempt.rows[0], task: changed.rows[0], assignment: changedAssignment, deliveryAttempted };
    }

    async failTaskWithAttempt(client, values) {
        return this.finalizeTaskWithAttempt(client, { ...values, outcome: 'FAILED' });
    }

    async listOffersForActor(client, actorUserId) {
        const result = await client.query(
            `SELECT a.id, a.task_id, a.business_id, a.actor_subject_type,
                    a.status, a.version, a.created_at, a.assigned_at,
                    d.obligation_key, d.status AS task_status, d.version AS task_version
               FROM delivery_assignments a
               JOIN delivery_tasks d ON d.id = a.task_id AND d.business_id = a.business_id
              WHERE a.actor_subject_type = 'INTERNAL_USER' AND a.actor_user_id = $1
                AND a.status IN ('PROPOSED','ASSIGNED')
                AND d.status IN ('NOT_STARTED','IN_PROGRESS')
              ORDER BY a.created_at, a.id LIMIT 100`,
            [actorUserId]
        );
        return result.rows;
    }

    async listActorTasks(client, actorUserId) {
        if (!client) throw new TypeError('A caller transaction client is required.');
        const result = await client.query(
            `SELECT d.id AS task_id, d.order_id, d.business_id, d.obligation_key,
                    d.status AS task_status, d.version AS task_version,
                    d.started_at, d.created_at AS task_created_at,
                    a.id AS assignment_id, a.status AS assignment_status,
                    a.version AS assignment_version, a.assigned_at, a.accepted_at,
                     dwm.contact_phone AS worker_contact_phone,
                    o.status AS order_status, o.version AS order_version,
                    o.shipping_address->>'fullName' AS recipient_name,
                    CASE
                        WHEN length(regexp_replace(COALESCE(o.shipping_address->>'phone', ''), '[^0-9]', '', 'g')) >= 7
                        THEN right(regexp_replace(COALESCE(o.shipping_address->>'phone', ''), '[^0-9]', '', 'g'), 4)
                        ELSE NULL
                    END AS recipient_phone_last_four,
                    o.shipping_address->>'line1' AS address_line1,
                    o.shipping_address->>'line2' AS address_line2,
                    o.shipping_address->>'city' AS address_city,
                    o.shipping_address->>'province' AS address_province,
                    o.shipping_address->>'zip' AS address_postal_code,
                    o.shipping_address->>'country' AS address_country,
                    b.display_name AS business_name,
                    COALESCE(
                        jsonb_agg(jsonb_build_object('name', p.name, 'quantity', oi.quantity)
                            ORDER BY oi.id) FILTER (WHERE oi.id IS NOT NULL),
                        '[]'::jsonb
                    ) AS items
                FROM delivery_assignments a
                JOIN delivery_tasks d ON d.id = a.task_id AND d.business_id = a.business_id
               JOIN delivery_worker_memberships dwm
                  ON dwm.business_id = d.business_id AND dwm.user_id = a.actor_user_id
                JOIN orders o ON o.id = d.order_id
               JOIN businesses b ON b.id = d.business_id
               LEFT JOIN order_items oi ON oi.order_id = o.id AND oi.business_id = d.business_id
               LEFT JOIN products p ON p.id = oi.product_id
              WHERE a.actor_subject_type = 'INTERNAL_USER' AND a.actor_user_id = $1
                AND (
                    (a.status = 'ASSIGNED' AND d.status IN ('NOT_STARTED', 'IN_PROGRESS'))
                    OR (a.status = 'ACCEPTED' AND d.status IN ('NOT_STARTED', 'IN_PROGRESS', 'FAILED'))
                )
              GROUP BY d.id, a.id, o.id, b.id, dwm.contact_phone
              ORDER BY a.assigned_at NULLS LAST, d.created_at DESC, d.id
              LIMIT 100`,
            [actorUserId]
        );
        return result.rows;
    }

    async findOfferForActor(client, assignmentId, actorUserId) {
        const result = await client.query(
            `SELECT a.id, a.task_id, a.business_id, a.actor_subject_type,
                    a.status, a.version, a.created_at, a.assigned_at,
                    d.obligation_key, d.status AS task_status, d.version AS task_version
               FROM delivery_assignments a
               JOIN delivery_tasks d ON d.id = a.task_id AND d.business_id = a.business_id
              WHERE a.id = $1 AND a.actor_subject_type = 'INTERNAL_USER'
                AND a.actor_user_id = $2 AND a.status IN ('PROPOSED','ASSIGNED')
                AND d.status IN ('NOT_STARTED','IN_PROGRESS')`,
            [assignmentId, actorUserId]
        );
        return result.rows[0] ?? null;
    }
}

module.exports = { DeliveryTaskRepository };
