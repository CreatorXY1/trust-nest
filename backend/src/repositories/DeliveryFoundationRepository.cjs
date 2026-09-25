'use strict';

// Transaction-scoped persistence primitives for later Delivery jobs. This module
// never begins, commits, or releases a transaction and is not wired to an HTTP route.
class DeliveryFoundationRepository {
    requireClient(client) {
        if (!client) throw new TypeError('A caller transaction client is required.');
        return client;
    }

    async findCurrentCapability(client, businessId, userId) {
        const result = await this.requireClient(client).query(
            `SELECT id, business_id, user_id, status, effective_at, version
               FROM delivery_capabilities
              WHERE business_id = $1 AND user_id = $2 AND status <> 'REVOKED'
              ORDER BY effective_at DESC, id
              LIMIT 1`,
            [businessId, userId]
        );
        return result.rows[0] ?? null;
    }

    async findProfileBySubject(client, { businessId, subjectType, userId = null, providerSubjectId = null }) {
        const result = await this.requireClient(client).query(
            `SELECT id, business_id, subject_type, user_id, provider_subject_id,
                    display_name, dispatch_identifier, version
               FROM delivery_profiles
              WHERE business_id = $1 AND subject_type = $2
                AND (($3::uuid IS NOT NULL AND user_id = $3)
                  OR ($4::uuid IS NOT NULL AND provider_subject_id = $4))
              LIMIT 1`,
            [businessId, subjectType, userId, providerSubjectId]
        );
        return result.rows[0] ?? null;
    }

    async findProviderRelationship(client, businessId, providerId) {
        const result = await this.requireClient(client).query(
            `SELECT id, business_id, provider_id, status, effective_at, version
               FROM delivery_provider_relationships
              WHERE business_id = $1 AND provider_id = $2 AND status <> 'REVOKED'
              ORDER BY effective_at DESC, id
              LIMIT 1`,
            [businessId, providerId]
        );
        return result.rows[0] ?? null;
    }

    async findProvider(client, providerId) {
        const result = await this.requireClient(client).query(
            `SELECT id, display_name, status, created_at, updated_at
               FROM delivery_providers WHERE id = $1`,
            [providerId]
        );
        return result.rows[0] ?? null;
    }

    async findProviderSubject(client, providerId, providerSubjectId) {
        const result = await this.requireClient(client).query(
            `SELECT id, provider_id, provider_subject_key, display_name, status,
                    created_at, updated_at
               FROM delivery_provider_subjects
              WHERE provider_id = $1 AND id = $2`,
            [providerId, providerSubjectId]
        );
        return result.rows[0] ?? null;
    }

    async findProviderAuthorization(client, relationshipId, providerSubjectId) {
        const result = await this.requireClient(client).query(
            `SELECT id, relationship_id, provider_id, provider_subject_id,
                    status, valid_from, valid_until, version
               FROM delivery_provider_authorizations
              WHERE relationship_id = $1 AND provider_subject_id = $2 AND status <> 'REVOKED'
              ORDER BY valid_from DESC, id
              LIMIT 1`,
            [relationshipId, providerSubjectId]
        );
        return result.rows[0] ?? null;
    }

    async findProviderSessionByTokenHash(client, tokenHash) {
        const result = await this.requireClient(client).query(
            `SELECT id, authorization_id, relationship_id, provider_subject_id,
                    provider_id, issued_at, expires_at, revoked_at, last_used_at
               FROM delivery_provider_sessions
              WHERE session_token_hash = $1`,
            [tokenHash]
        );
        return result.rows[0] ?? null;
    }

    async findAssignmentForTask(client, taskId, assignmentId) {
        const result = await this.requireClient(client).query(
            `SELECT id, task_id, business_id, actor_subject_type, actor_user_id,
                    provider_id, provider_subject_id, status, is_primary, version,
                    accepted_at, closed_at, predecessor_assignment_id
               FROM delivery_assignments
              WHERE task_id = $1 AND id = $2`,
            [taskId, assignmentId]
        );
        return result.rows[0] ?? null;
    }

    async listAttemptsForTask(client, taskId) {
        const result = await this.requireClient(client).query(
            `SELECT id, task_id, assignment_id, business_id, attempt_number,
                    actor_subject_type, actor_user_id, provider_subject_id,
                    outcome, failure_reason, started_at, finalized_at
               FROM delivery_attempts
              WHERE task_id = $1
              ORDER BY attempt_number`,
            [taskId]
        );
        return result.rows;
    }

    async findIdempotencyReservation(client, { subjectType, userId = null, providerSubjectId = null, commandType, keyHash }) {
        if (subjectType === 'INTERNAL_USER' && !userId) throw new TypeError('Internal idempotency scope requires userId.');
        if (subjectType === 'EXTERNAL_PROVIDER_SUBJECT' && !providerSubjectId) throw new TypeError('Provider idempotency scope requires providerSubjectId.');
        if (!['INTERNAL_USER', 'EXTERNAL_PROVIDER_SUBJECT'].includes(subjectType)) throw new TypeError('Unsupported idempotency subject type.');
        const result = await this.requireClient(client).query(
            `SELECT id, actor_subject_type, actor_user_id, provider_subject_id,
                    command_type, idempotency_key_hash, request_fingerprint,
                    reservation_owner_token_hash, reservation_version, lease_expires_at,
                    status, result_reference, result_payload, created_at, completed_at, expires_at
               FROM delivery_command_idempotency
              WHERE actor_subject_type = $1 AND command_type = $2 AND idempotency_key_hash = $3
                AND (($1 = 'INTERNAL_USER' AND actor_user_id = $4::uuid)
                  OR ($1 = 'EXTERNAL_PROVIDER_SUBJECT' AND provider_subject_id = $5::uuid))
              LIMIT 1`,
            [subjectType, commandType, keyHash, userId, providerSubjectId]
        );
        return result.rows[0] ?? null;
    }

    async listEvidenceMetadataForAttempt(client, attemptId) {
        const result = await this.requireClient(client).query(
            `SELECT id, attempt_id, task_id, business_id, kind, content_type,
                    size_bytes, sha256, note, captured_at, created_at
               FROM delivery_evidence
              WHERE attempt_id = $1
              ORDER BY captured_at, id`,
            [attemptId]
        );
        return result.rows;
    }

    async insertEvidence(client, evidence) {
        const result = await this.requireClient(client).query(
            `INSERT INTO delivery_evidence (
                attempt_id, task_id, business_id, kind, content_type,
                size_bytes, sha256, object_key, note, captured_at
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
             RETURNING id, attempt_id, task_id, business_id, kind,
                       content_type, size_bytes, sha256, note, captured_at, created_at`,
            [evidence.attemptId, evidence.taskId, evidence.businessId, evidence.kind,
                evidence.contentType ?? null, evidence.sizeBytes ?? null, evidence.sha256 ?? null,
                evidence.objectKey ?? null, evidence.note ?? null, evidence.capturedAt]
        );
        return result.rows[0];
    }

    async findEvidenceAccessContext(client, evidenceId) {
        const result = await this.requireClient(client).query(
            `SELECT e.id, e.attempt_id, e.task_id, e.business_id, e.kind,
                    e.content_type, e.size_bytes, e.sha256, e.object_key, e.note,
                    e.captured_at, a.assignment_id, a.attempt_number, a.outcome,
                    t.order_id, t.status AS task_status,
                    d.actor_subject_type, d.actor_user_id, d.provider_subject_id,
                    d.status AS assignment_status
               FROM delivery_evidence e
               JOIN delivery_attempts a ON a.id = e.attempt_id
               JOIN delivery_tasks t ON t.id = e.task_id AND t.business_id = e.business_id
               JOIN delivery_assignments d ON d.id = a.assignment_id
                    AND d.task_id = a.task_id AND d.business_id = a.business_id
              WHERE e.id = $1`,
            [evidenceId]
        );
        return result.rows[0] ?? null;
    }

    async findGovernedAdminAssignment(client, userId) {
        const result = await this.requireClient(client).query(
            `SELECT id, user_id, team, functional_role, modules, permissions, status
               FROM admin_assignments
              WHERE user_id = $1 AND status = 'ACTIVE'
              FOR SHARE`,
            [userId]
        );
        return result.rows[0] ?? null;
    }

    async listBuyerEvidenceSummary(client, orderId, buyerUserId) {
        const result = await this.requireClient(client).query(
            `SELECT e.id, e.task_id, e.business_id, e.kind, e.content_type, e.size_bytes,
                    e.captured_at, a.attempt_number, a.outcome
               FROM delivery_evidence e
               JOIN delivery_attempts a ON a.id = e.attempt_id
               JOIN delivery_tasks t ON t.id = e.task_id AND t.business_id = e.business_id
               JOIN orders o ON o.id = t.order_id
              WHERE o.id = $1 AND o.buyer_id = $2
              ORDER BY a.attempt_number, e.captured_at, e.id`,
            [orderId, buyerUserId]
        );
        return result.rows;
    }

    async insertEvidenceRetention(client, { evidenceId, retainUntil }) {
        await this.requireClient(client).query(
            `INSERT INTO delivery_evidence_retention (evidence_id, state, retain_until)
             VALUES ($1,'RETAINED',$2)
             ON CONFLICT (evidence_id) DO NOTHING`,
            [evidenceId, retainUntil]
        );
    }

    async hasActiveEvidenceLegalHold(client, evidenceId) {
        const result = await this.requireClient(client).query(
            `SELECT EXISTS (
                SELECT 1 FROM delivery_evidence_legal_holds
                 WHERE evidence_id = $1 AND status = 'ACTIVE'
             ) AS held`,
            [evidenceId]
        );
        return result.rows[0]?.held === true;
    }

    async findEvidenceRetention(client, evidenceId) {
        const result = await this.requireClient(client).query(
            `SELECT evidence_id, state, retain_until, attempt_count,
                    next_attempt_at, last_error_class, disposed_at, updated_at
               FROM delivery_evidence_retention WHERE evidence_id = $1`,
            [evidenceId]
        );
        return result.rows[0] ?? null;
    }

    async listDueEvidenceRetention(client, limit) {
        const result = await this.requireClient(client).query(
            `SELECT evidence_id, state, retain_until, attempt_count, next_attempt_at
               FROM delivery_evidence_retention
              WHERE state IN ('RETAINED', 'DISPOSITION_FAILED')
                AND retain_until <= NOW()
                AND (next_attempt_at IS NULL OR next_attempt_at <= NOW())
              ORDER BY retain_until, evidence_id
              LIMIT $1`,
            [limit]
        );
        return result.rows;
    }

    async insertEvidenceAccessAudit(client, entry) {
        await this.requireClient(client).query(
            `INSERT INTO delivery_evidence_access_audit (
                evidence_id, business_id, actor_subject_type, actor_user_id,
                provider_subject_id, action, outcome, request_id, correlation_id,
                ip_address, user_agent
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
            [entry.evidenceId, entry.businessId, entry.actorSubjectType, entry.actorUserId ?? null,
                entry.providerSubjectId ?? null, entry.action, entry.outcome, entry.requestId ?? null,
                entry.correlationId ?? null, entry.ip ?? null, entry.userAgent ?? null]
        );
    }

    async insertOperationalAudit(client, entry) {
        await this.requireClient(client).query(
            `INSERT INTO delivery_operational_audit (
                event_type, actor_subject_type, actor_user_id, provider_subject_id,
                business_id, task_id, assignment_id, attempt_id, order_id,
                command_type, idempotency_key_hash, fingerprint_hash, prior_state,
                resulting_state, reason, correlation_id, governance_context
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17::jsonb)`,
            [entry.eventType, entry.actorSubjectType, entry.actorUserId ?? null,
                entry.providerSubjectId ?? null, entry.businessId ?? null, entry.taskId ?? null,
                entry.assignmentId ?? null, entry.attemptId ?? null, entry.orderId ?? null,
                entry.commandType ?? null, entry.idempotencyKeyHash ?? null,
                entry.fingerprintHash ?? null, entry.priorState ?? null,
                entry.resultingState ?? null, entry.reason ?? null, entry.correlationId ?? null,
                JSON.stringify(entry.governanceContext ?? {})]
        );
    }
}

module.exports = { DeliveryFoundationRepository };
