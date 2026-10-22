'use strict';

class StoreHubPayoutRepository {
    constructor({ db }) { this.db = db; }

    async withTransaction(work) {
        const client = await this.db.connect();
        try { await client.query('BEGIN'); const value = await work(client); await client.query('COMMIT'); return value; }
        catch (error) { await client.query('ROLLBACK'); throw error; }
        finally { client.release(); }
    }

    async findActiveManagerUserId(businessId, client = this.db) {
        const result = await client.query(`SELECT user_id FROM business_memberships
            WHERE business_id=$1 AND authority_model='STORE_HUB'
              AND business_role='MANAGER' AND status='ACTIVE'
            ORDER BY created_at ASC LIMIT 1`, [businessId]);
        return result.rows[0]?.user_id ?? null;
    }

    async getOverview(businessId) {
        const [currentDestination, latestDestination, events, balance, requests] = await Promise.all([
            this.db.query(`SELECT id,version,method,account_holder_name,provider,account_identifier_last4,currency,status,verification_reason,verified_at,created_at
                FROM store_hub_payout_destinations WHERE business_id=$1 AND is_current=TRUE LIMIT 1`, [businessId]),
            this.db.query(`SELECT id,version,method,account_holder_name,provider,account_identifier_last4,currency,status,verification_reason,verified_at,created_at
                FROM store_hub_payout_destinations WHERE business_id=$1 ORDER BY version DESC LIMIT 1`, [businessId]),
            this.db.query(`SELECT id,event_type,target_id,reason,created_at FROM store_hub_payout_events
                WHERE business_id=$1 ORDER BY created_at DESC LIMIT 50`, [businessId]),
            this.db.query(`SELECT
                COALESCE((SELECT SUM(sr.amount)
                    FROM settlement_releases sr
                   WHERE sr.status='COMPLETED' AND EXISTS (
                     SELECT 1 FROM order_items oi
                      WHERE oi.order_id=sr.order_id AND oi.seller_id=sr.seller_id AND oi.business_id=$1
                   )),0)::numeric(14,2) AS released_balance,
                COALESCE((SELECT SUM(pr.reserved_amount)
                    FROM store_hub_payout_requests pr
                   WHERE pr.business_id=$1 AND pr.status IN ('SUBMITTED','UNDER_REVIEW','APPROVED','PROCESSING')),0)::numeric(14,2) AS reserved_balance`, [businessId]),
            this.db.query(`SELECT id,business_id,destination_id,amount,eligible_balance_snapshot,reserved_amount,status,
                manager_note,review_reason,reviewed_by,reviewed_at,executed_by,executed_at,execution_note,external_reference,created_at,updated_at
                FROM store_hub_payout_requests WHERE business_id=$1 ORDER BY created_at DESC LIMIT 100`, [businessId]),
        ]);
        const released = Number(balance.rows[0]?.released_balance ?? 0);
        const reserved = Number(balance.rows[0]?.reserved_balance ?? 0);
        return {
            ready: currentDestination.rowCount > 0,
            currentDestination: currentDestination.rows[0] ?? null,
            latestDestination: latestDestination.rows[0] ?? null,
            events: events.rows,
            releasedBalance: released.toFixed(2),
            reservedBalance: reserved.toFixed(2),
            availableBalance: Math.max(0, released - reserved).toFixed(2),
            payoutRequests: requests.rows,
        };
    }

    async listAdminSubmittedDestinations() {
        const result = await this.db.query(`SELECT d.id,d.business_id,d.version,d.method,d.account_holder_name,
                d.provider,d.account_identifier_last4,d.currency,d.status,d.created_at,b.display_name AS business_name
            FROM store_hub_payout_destinations d
            JOIN businesses b ON b.id=d.business_id
            WHERE d.status='SUBMITTED'
            ORDER BY d.created_at ASC,d.id ASC`);
        return result.rows;
    }

    async createChangeRequest({ id, businessId, actorId, reason, requestId }, client) {
        const result = await client.query(`INSERT INTO store_hub_payout_change_requests
            (id,business_id,requested_by,reason) VALUES ($1,$2,$3,$4)
            RETURNING id,business_id,reason,status,created_at`, [id,businessId,actorId,reason]);
        await this.writeEvent({ businessId, actorId, eventType: 'CHANGE_REQUESTED', targetId: id, reason, requestId }, client);
        return result.rows[0];
    }

    async listChangeRequests(businessId, requesterId = null) {
        const result = await this.db.query(`SELECT r.id,r.reason,r.status,r.review_reason,r.created_at,r.reviewed_at,
                r.requested_by,u.name AS requested_by_name,r.reviewed_by,reviewer.name AS reviewed_by_name
            FROM store_hub_payout_change_requests r
            JOIN users u ON u.id=r.requested_by
            LEFT JOIN users reviewer ON reviewer.id=r.reviewed_by
            WHERE r.business_id=$1 AND ($2::uuid IS NULL OR r.requested_by=$2)
            ORDER BY r.created_at DESC LIMIT 100`, [businessId, requesterId]);
        return result.rows;
    }

    async reviewChangeRequest({ businessId, requestId, actorId, decision, reason, traceId }, client) {
        const result = await client.query(`UPDATE store_hub_payout_change_requests
            SET status=$1,reviewed_by=$2,review_reason=$3,reviewed_at=NOW()
            WHERE id=$4 AND business_id=$5 AND status='OPEN'
            RETURNING id,business_id,status,reason,review_reason,reviewed_at`,
        [decision,actorId,reason,requestId,businessId]);
        const row = result.rows[0] ?? null;
        if (row) await this.writeEvent({ businessId, actorId, eventType: 'CHANGE_REQUEST_REVIEWED', targetId: requestId,
            reason: reason || row.reason, requestId: traceId }, client);
        return row;
    }

    async submitDestination({ id,businessId,actorId,requestId,method,holder,provider,encrypted,last4,traceId }, client) {
        await client.query('SELECT id FROM businesses WHERE id=$1 FOR UPDATE', [businessId]);
        const request = await client.query(`SELECT id,status FROM store_hub_payout_change_requests
            WHERE id=$1 AND business_id=$2 AND requested_by=$3 AND status IN ('OPEN','APPROVED') FOR UPDATE`, [requestId,businessId,actorId]);
        if (!request.rowCount) return null;
        const versionResult = await client.query(`SELECT COALESCE(MAX(version),0)::int AS version
            FROM store_hub_payout_destinations WHERE business_id=$1`, [businessId]);
        const version = versionResult.rows[0].version + 1;
        const inserted = await client.query(`INSERT INTO store_hub_payout_destinations
            (id,business_id,version,method,account_holder_name,provider,account_identifier_encrypted,
             account_identifier_last4,submitted_by,request_id)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
            RETURNING id,version,method,account_holder_name,provider,account_identifier_last4,currency,status,created_at`,
        [id,businessId,version,method,holder,provider,encrypted,last4,actorId,requestId]);
        await client.query(`UPDATE store_hub_payout_change_requests SET status='COMPLETED',reviewed_by=COALESCE(reviewed_by,$1),
            reviewed_at=COALESCE(reviewed_at,NOW()),completed_destination_id=$2 WHERE id=$3 AND business_id=$4 AND status IN ('OPEN','APPROVED')`,
        [actorId,id,requestId,businessId]);
        await this.writeEvent({ businessId, actorId, eventType: 'DESTINATION_SUBMITTED', targetId: id,
            reason: 'Manager submitted a business payout destination version.', requestId: traceId }, client);
        return inserted.rows[0] ?? null;
    }

    async createPayoutRequest({ id, businessId, actorId, destinationId, amount, note, idempotencyKey, traceId }, client) {
        await client.query('SELECT id FROM businesses WHERE id=$1 FOR UPDATE', [businessId]);
        const existing = await client.query(`SELECT id,business_id,destination_id,amount,eligible_balance_snapshot,reserved_amount,status,
                manager_note,review_reason,reviewed_by,reviewed_at,executed_by,executed_at,execution_note,external_reference,created_at,updated_at
             FROM store_hub_payout_requests WHERE business_id=$1 AND idempotency_key=$2`, [businessId,idempotencyKey]);
        if (existing.rows[0]) {
            const prior = existing.rows[0];
            if (prior.destination_id !== destinationId || Number(prior.amount) !== Number(amount)) return { idempotencyConflict: true };
            return prior;
        }
        const destination = await client.query(`SELECT id FROM store_hub_payout_destinations
            WHERE id=$1 AND business_id=$2 AND status='VERIFIED' AND is_current=TRUE FOR SHARE`, [destinationId,businessId]);
        if (!destination.rowCount) return null;
        const releasedResult = await client.query(`SELECT COALESCE(SUM(sr.amount),0)::numeric(14,2) AS released_balance
            FROM settlement_releases sr
            WHERE sr.status='COMPLETED' AND EXISTS (
              SELECT 1 FROM order_items oi
               WHERE oi.order_id=sr.order_id AND oi.seller_id=sr.seller_id AND oi.business_id=$1
            )`, [businessId]);
        const reservedResult = await client.query(`SELECT COALESCE(SUM(reserved_amount),0)::numeric(14,2) AS reserved_balance
            FROM store_hub_payout_requests WHERE business_id=$1 AND status IN ('SUBMITTED','UNDER_REVIEW','APPROVED','PROCESSING')`, [businessId]);
        const released = Number(releasedResult.rows[0]?.released_balance ?? 0);
        const reserved = Number(reservedResult.rows[0]?.reserved_balance ?? 0);
        const eligible = Math.max(0, released - reserved);
        if (Number(amount) > eligible) return { insufficient: true, eligibleBalance: eligible.toFixed(2) };
        const inserted = await client.query(`INSERT INTO store_hub_payout_requests
            (id,business_id,requested_by,destination_id,amount,eligible_balance_snapshot,reserved_amount,manager_note,idempotency_key)
            VALUES ($1,$2,$3,$4,$5::numeric,$6::numeric,$5::numeric,$7,$8)
            RETURNING id,business_id,destination_id,amount,eligible_balance_snapshot,reserved_amount,status,manager_note,
                review_reason,reviewed_by,reviewed_at,executed_by,executed_at,execution_note,external_reference,created_at,updated_at`,
            [id,businessId,actorId,destinationId,String(amount),eligible.toFixed(2),note ?? null,idempotencyKey]);
        await this.writeEvent({ businessId, actorId, eventType: 'PAYOUT_REQUEST_SUBMITTED', targetId: id, reason: note || 'Manager submitted a business payout request.', requestId: traceId }, client);
        return inserted.rows[0] ?? null;
    }

    async listPayoutRequests(businessId) {
        const result = await this.db.query(`SELECT pr.id,pr.business_id,pr.destination_id,pr.amount,pr.eligible_balance_snapshot,
                pr.reserved_amount,pr.status,pr.manager_note,pr.review_reason,pr.reviewed_at,pr.executed_at,pr.execution_note,pr.external_reference,
                pr.created_at,pr.updated_at,d.provider,d.method,d.account_identifier_last4
            FROM store_hub_payout_requests pr
            JOIN store_hub_payout_destinations d ON d.id=pr.destination_id
            WHERE pr.business_id=$1 ORDER BY pr.created_at DESC LIMIT 100`, [businessId]);
        return result.rows;
    }

    async listAdminPayoutRequests(status = null) {
        const result = await this.db.query(`SELECT pr.id,pr.business_id,pr.destination_id,pr.amount,pr.eligible_balance_snapshot,
                pr.reserved_amount,pr.status,pr.manager_note,pr.review_reason,pr.reviewed_by,pr.reviewed_at,pr.executed_by,
                pr.executed_at,pr.execution_note,pr.external_reference,pr.created_at,pr.updated_at,b.display_name AS business_name,
                d.provider,d.method,d.account_identifier_last4,d.account_holder_name
            FROM store_hub_payout_requests pr JOIN businesses b ON b.id=pr.business_id
            JOIN store_hub_payout_destinations d ON d.id=pr.destination_id
            WHERE ($1::text IS NULL OR pr.status=$1) ORDER BY pr.created_at ASC,pr.id ASC LIMIT 200`, [status || null]);
        return result.rows;
    }

    async reviewPayoutRequest({ businessId, payoutRequestId, actorId, decision, reason, traceId }, client) {
        const locked = await client.query(`SELECT * FROM store_hub_payout_requests WHERE id=$1${businessId ? ' AND business_id=$2' : ''} FOR UPDATE`, businessId ? [payoutRequestId,businessId] : [payoutRequestId]);
        const request = locked.rows[0];
        if (!request || !['SUBMITTED','UNDER_REVIEW'].includes(request.status)) return null;
        if (decision === 'APPROVED') {
            const destination = await client.query(`SELECT id FROM store_hub_payout_destinations WHERE id=$1 AND business_id=$2 AND status='VERIFIED' AND is_current=TRUE`, [request.destination_id,request.business_id]);
            if (!destination.rowCount) return { staleDestination: true };
        }
        const updated = await client.query(`UPDATE store_hub_payout_requests SET status=$1,review_reason=$2,reviewed_by=$3,reviewed_at=NOW()
            WHERE id=$4 AND status IN ('SUBMITTED','UNDER_REVIEW')
            RETURNING id,business_id,destination_id,amount,eligible_balance_snapshot,reserved_amount,status,manager_note,review_reason,reviewed_at,created_at,updated_at`,
            [decision,reason ?? null,actorId,payoutRequestId]);
        const row = updated.rows[0] ?? null;
        if (row) await this.writeEvent({ businessId: request.business_id, actorId, eventType: 'PAYOUT_REQUEST_REVIEWED', targetId: payoutRequestId, reason: reason || `Finance ${decision.toLowerCase()} payout request.`, requestId: traceId }, client);
        return row;
    }

    async executePayoutRequest({ payoutRequestId, actorId, status, reason, externalReference, traceId }, client) {
        const locked = await client.query(`SELECT * FROM store_hub_payout_requests WHERE id=$1 FOR UPDATE`, [payoutRequestId]);
        const request = locked.rows[0];
        if (!request || !['APPROVED','PROCESSING'].includes(request.status)) return null;
        if (status === 'PAID' && !externalReference) return { missingReference: true };
        const nextStatus = status === 'PROCESSING' ? 'PROCESSING' : (status === 'PAID' ? 'PAID' : 'FAILED');
        const updated = await client.query(`UPDATE store_hub_payout_requests SET status=$1,execution_note=$2,executed_by=$3,executed_at=NOW(),external_reference=$4
            WHERE id=$5 AND status IN ('APPROVED','PROCESSING')
            RETURNING id,business_id,destination_id,amount,status,review_reason,executed_by,executed_at,execution_note,external_reference,created_at,updated_at`,
            [nextStatus,reason ?? null,actorId,externalReference ?? null,payoutRequestId]);
        const row = updated.rows[0] ?? null;
        if (row) await this.writeEvent({ businessId: request.business_id, actorId, eventType: nextStatus === 'PROCESSING' ? 'PAYOUT_REQUEST_PROCESSING' : (nextStatus === 'PAID' ? 'PAYOUT_REQUEST_PAID' : 'PAYOUT_REQUEST_FAILED'), targetId: payoutRequestId, reason: reason || `Finance marked payout ${nextStatus.toLowerCase()}.`, requestId: traceId }, client);
        return row;
    }

    async reviewDestination({ destinationId, actorId, status, reason, traceId }, client) {
        const locked = await client.query(`SELECT * FROM store_hub_payout_destinations WHERE id=$1 FOR UPDATE`, [destinationId]);
        const destination = locked.rows[0];
        if (!destination || destination.status !== 'SUBMITTED') return null;
        if (status === 'VERIFIED') {
            const prior = await client.query(`UPDATE store_hub_payout_destinations SET status='SUPERSEDED',is_current=FALSE
                WHERE business_id=$1 AND is_current=TRUE RETURNING id`, [destination.business_id]);
            for (const old of prior.rows) await this.writeEvent({ businessId: destination.business_id, actorId,
                eventType: 'DESTINATION_SUPERSEDED', targetId: old.id, reason: 'Replaced by verified payout destination.', requestId: traceId }, client);
        }
        const updated = await client.query(`UPDATE store_hub_payout_destinations SET status=$1,
            verification_reason=$2,verified_by=$3,verified_at=NOW(),is_current=$4
            WHERE id=$5 AND status='SUBMITTED'
            RETURNING id,business_id,version,method,account_holder_name,provider,account_identifier_last4,currency,status,verification_reason,verified_at`,
        [status,reason,actorId,status === 'VERIFIED',destinationId]);
        if (updated.rows[0]) await this.writeEvent({ businessId: destination.business_id, actorId,
            eventType: status === 'VERIFIED' ? 'DESTINATION_VERIFIED' : 'DESTINATION_REJECTED',
            targetId: destinationId, reason, requestId: traceId }, client);
        return updated.rows[0] ?? null;
    }

    async writeEvent({ businessId, actorId, eventType, targetId, reason, requestId }, client) {
        await client.query(`INSERT INTO store_hub_payout_events (business_id,actor_id,event_type,target_id,reason,request_id)
            VALUES ($1,$2,$3,$4,$5,$6)`, [businessId,actorId,eventType,targetId,reason ?? null,requestId ?? null]);
    }
}

module.exports = { StoreHubPayoutRepository };
