'use strict';

class DeliveryIdempotencyRepository {
    async findByScope(tx, subject, commandType, keyHash, { forUpdate = false } = {}) {
        const result = await tx.query(
            `SELECT * FROM delivery_command_idempotency
              WHERE actor_subject_type = $1 AND command_type = $2 AND idempotency_key_hash = $3
                AND (($1 = 'INTERNAL_USER' AND actor_user_id = $4::uuid)
                  OR ($1 = 'EXTERNAL_PROVIDER_SUBJECT' AND provider_subject_id = $5::uuid))
              ${forUpdate ? 'FOR UPDATE' : ''}`,
            [subject.type, commandType, keyHash, subject.userId ?? null, subject.providerSubjectId ?? null]
        );
        return result.rows[0] ?? null;
    }

    async insertReservation(tx, values) {
        const result = await tx.query(
            `INSERT INTO delivery_command_idempotency (
                actor_subject_type, actor_user_id, provider_subject_id, command_type,
                task_id, assignment_id, business_id,
                idempotency_key_hash, request_fingerprint, replay_command_data,
                reservation_owner_token_hash, reservation_version, lease_expires_at,
                status, expires_at
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,1,NOW() + ($12 * INTERVAL '1 second'),'PROCESSING',NOW() + ($13 * INTERVAL '1 second'))
             ON CONFLICT DO NOTHING RETURNING *`,
            [values.subject.type, values.subject.userId ?? null, values.subject.providerSubjectId ?? null,
                values.commandType, values.taskId ?? null, values.assignmentId ?? null, values.businessId ?? null,
                values.keyHash, values.fingerprint, JSON.stringify(values.replayData),
                values.ownerTokenHash, values.leaseSeconds, values.expirySeconds]
        );
        return result.rows[0] ?? null;
    }

    async hasRecoveryLock(tx, reservationId) {
        const result = await tx.query(
            'SELECT pg_try_advisory_xact_lock(hashtextextended($1::text, 21213)) AS acquired',
            [reservationId]
        );
        return result.rows[0]?.acquired === true;
    }

    async transferOwner(tx, row, ownerTokenHash, leaseSeconds, recoverySeconds) {
        const result = await tx.query(
            `UPDATE delivery_command_idempotency
                SET status = 'PROCESSING', reservation_owner_token_hash = $3,
                    reservation_version = reservation_version + 1,
                    lease_expires_at = NOW() + ($4 * INTERVAL '1 second'), updated_at = NOW(),
                    completed_at = NULL, result_reference = NULL, result_payload = NULL
              WHERE id = $1 AND reservation_version = $2
                AND status IN ('PROCESSING', 'FAILED_RETRYABLE')
                AND lease_expires_at <= NOW()
                AND updated_at <= NOW() - ($5 * INTERVAL '1 second')
              RETURNING *`,
            [row.id, row.reservation_version, ownerTokenHash, leaseSeconds, recoverySeconds]
        );
        return result.rows[0] ?? null;
    }

    async assertOwner(tx, reservation) {
        const result = await tx.query(
            `SELECT id FROM delivery_command_idempotency
              WHERE id = $1 AND status = 'PROCESSING'
                AND reservation_version = $2 AND reservation_owner_token_hash = $3
              FOR UPDATE`,
            [reservation.id, reservation.version, reservation.ownerTokenHash]
        );
        return Boolean(result.rows[0]);
    }

    async finalize(tx, reservation, { status, resultReference = null, resultPayload = null }) {
        const result = await tx.query(
            `UPDATE delivery_command_idempotency
                SET status = $4, result_reference = $5::jsonb, result_payload = $6::jsonb,
                    completed_at = NOW(), updated_at = NOW()
              WHERE id = $1 AND status = 'PROCESSING'
                AND reservation_version = $2 AND reservation_owner_token_hash = $3
              RETURNING id`,
            [reservation.id, reservation.version, reservation.ownerTokenHash, status,
                resultReference == null ? null : JSON.stringify(resultReference),
                resultPayload == null ? null : JSON.stringify(resultPayload)]
        );
        return Boolean(result.rows[0]);
    }
}

module.exports = { DeliveryIdempotencyRepository };
