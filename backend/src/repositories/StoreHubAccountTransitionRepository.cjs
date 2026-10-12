'use strict';

class StoreHubAccountTransitionRepository {
    constructor({ db }) { this.db = db; }

    async withTransaction(work) {
        const client = await this.db.connect();
        try {
            await client.query('BEGIN');
            const value = await work(client);
            await client.query('COMMIT');
            return value;
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally { client.release(); }
    }

    async createCase(record, client) {
        const result = await client.query(`INSERT INTO store_hub_account_transition_cases (
                id,dataset_id,inventory_run_id,inventory_query_sha256,source_revision,schema_revision,
                provenance,scope_reference,inventory_case_key,subject_user_id,business_id,
                target_relationship_type,inventory_disposition,inventory_reason_codes,evidence_references,created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb,$16)
            RETURNING *`, [record.id,record.datasetId,record.inventoryRunId,record.inventoryQuerySha256,
            record.sourceRevision,record.schemaRevision,record.provenance,record.scopeReference,
            record.inventoryCaseKey,record.subjectUserId,record.businessId,record.targetRelationshipType,
            record.inventoryDisposition,record.inventoryReasonCodes,JSON.stringify(record.evidenceReferences),record.createdBy]);
        await this.insertEvent(client,record.id,record.createdBy,'CASE_CREATED',record.coordinatorAuthorityReference,{
            authorizationReference:record.authorityReference,datasetSnapshotReference:record.datasetSnapshotReference,
            datasetOwnerId:record.datasetOwnerId,datasetProvenanceReference:record.datasetProvenanceReference,
            approvalTime:record.approvalTime,inventoryRunId:record.inventoryRunId,
            inventoryQuerySha256:record.inventoryQuerySha256,sourceRevision:record.sourceRevision,
            schemaRevision:record.schemaRevision,scopeReference:record.scopeReference,
        });
        return result.rows[0];
    }

    async countCasesForDataset(datasetId,client) {
        await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[datasetId]);
        const result=await client.query('SELECT COUNT(*)::int AS count FROM store_hub_account_transition_cases WHERE dataset_id=$1',[datasetId]);
        return Number(result.rows[0]?.count??0);
    }

    async listCases({ status, datasetId }) {
        const result = await this.db.query(`SELECT id,dataset_id,inventory_run_id,inventory_case_key,
                subject_user_id,business_id,target_relationship_type,inventory_disposition,
                primary_outcome,primary_reviewer_id,primary_decided_at,appeal_requested,
                appeal_reviewer_id,appeal_outcome,appeal_decided_at,status,created_at,updated_at
            FROM store_hub_account_transition_cases
            WHERE ($1::text IS NULL OR status=$1) AND ($2::text IS NULL OR dataset_id=$2)
            ORDER BY created_at,id LIMIT 1000`,[status??null,datasetId??null]);
        return result.rows;
    }

    async listCasesForSubject({ subjectUserId, datasetId }) {
        const result=await this.db.query(`SELECT id,inventory_case_key,target_relationship_type,
                inventory_disposition,primary_outcome,primary_rationale,primary_decided_at,
                appeal_requested,appeal_reason,appeal_evidence_references,appeal_outcome,
                appeal_rationale,appeal_decided_at,status,created_at,updated_at
            FROM store_hub_account_transition_cases
            WHERE subject_user_id=$1 AND dataset_id=$2
            ORDER BY created_at DESC,id DESC LIMIT 100`,[subjectUserId,datasetId]);
        return result.rows;
    }

    async listCasesForCloseout({ datasetId, inventoryRunId }) {
        const result=await this.db.query(`SELECT id,inventory_case_key,inventory_disposition,status,
                primary_outcome,appeal_requested,appeal_outcome
            FROM store_hub_account_transition_cases
            WHERE dataset_id=$1 AND inventory_run_id=$2
            ORDER BY inventory_case_key,id`,[datasetId,inventoryRunId]);
        return result.rows;
    }

    async getCase(caseId, client = this.db, forUpdate = false) {
        const result = await client.query(`SELECT * FROM store_hub_account_transition_cases WHERE id=$1 ${forUpdate ? 'FOR UPDATE' : ''}`,[caseId]);
        return result.rows[0] ?? null;
    }

    async listEvents(caseId) {
        const result=await this.db.query(`SELECT event_type,actor_user_id,authority_reference,event_metadata,created_at
            FROM store_hub_account_transition_case_events WHERE case_id=$1 ORDER BY created_at,id`,[caseId]);
        return result.rows;
    }

    async reviewerHasRecused(caseId,actorId,stage,client=this.db) {
        const result=await client.query(`SELECT EXISTS (
                SELECT 1 FROM store_hub_account_transition_case_events
                WHERE case_id=$1 AND actor_user_id=$2 AND event_type='REVIEWER_RECUSED'
                  AND event_metadata->>'stage'=$3
            ) AS recused`,[caseId,actorId,stage]);
        return result.rows[0]?.recused===true;
    }

    async decidePrimary({ caseId, reviewerId, authorityReference, outcome, rationale }, client) {
        const result = await client.query(`UPDATE store_hub_account_transition_cases
            SET primary_outcome=$2,primary_rationale=$3,primary_reviewer_id=$4,
                primary_authority_reference=$5,primary_conflict_check='CLEAR',primary_decided_at=NOW(),status='DECIDED'
            WHERE id=$1 AND status='OPEN' AND primary_outcome IS NULL
            RETURNING *`,[caseId,outcome,rationale,reviewerId,authorityReference]);
        if (result.rows[0]) await this.insertEvent(client,caseId,reviewerId,'PRIMARY_DECIDED',authorityReference,{outcome});
        return result.rows[0] ?? null;
    }

    async requestAppeal({ caseId, subjectUserId, reason, evidenceReferences }, client) {
        const result = await client.query(`UPDATE store_hub_account_transition_cases
            SET appeal_requested=TRUE,appeal_reason=$3,appeal_evidence_references=$4::jsonb,status='APPEAL_OPEN'
            WHERE id=$1 AND subject_user_id=$2 AND primary_outcome IS NOT NULL
              AND status='DECIDED' AND appeal_requested=FALSE
            RETURNING *`,[caseId,subjectUserId,reason,JSON.stringify(evidenceReferences)]);
        if (result.rows[0]) await this.insertEvent(client,caseId,subjectUserId,'APPEAL_OPENED',null,{evidenceReferenceCount:evidenceReferences.length});
        return result.rows[0] ?? null;
    }

    async decideAppeal({ caseId, reviewerId, authorityReference, outcome, rationale }, client) {
        const result = await client.query(`UPDATE store_hub_account_transition_cases
            SET appeal_reviewer_id=$2,appeal_authority_reference=$3,appeal_conflict_check='CLEAR',
                appeal_outcome=$4,appeal_rationale=$5,appeal_decided_at=NOW(),status='APPEALED'
            WHERE id=$1 AND status='APPEAL_OPEN' AND appeal_requested=TRUE
              AND appeal_outcome IS NULL AND primary_reviewer_id<>$2
            RETURNING *`,[caseId,reviewerId,authorityReference,outcome,rationale]);
        if (result.rows[0]) await this.insertEvent(client,caseId,reviewerId,'APPEAL_DECIDED',authorityReference,{outcome});
        return result.rows[0] ?? null;
    }

    async recuse({ caseId, actorId, authorityReference, stage }, client) {
        await this.insertEvent(client,caseId,actorId,'REVIEWER_RECUSED',authorityReference,{stage});
        return true;
    }

    async insertEvent(client,caseId,actorId,eventType,authorityReference,metadata) {
        await client.query(`INSERT INTO store_hub_account_transition_case_events
            (id,case_id,actor_user_id,event_type,authority_reference,event_metadata)
            VALUES (gen_random_uuid(),$1,$2,$3,$4,$5::jsonb)`,[caseId,actorId,eventType,authorityReference,JSON.stringify(metadata)]);
    }
}

module.exports = { StoreHubAccountTransitionRepository };
