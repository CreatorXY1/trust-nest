'use strict';

const crypto = require('node:crypto');

const DECISIONS = new Set(['KEEP_LEGACY','APPROVE_STORE_HUB_TRANSITION','REJECT_TRANSITION','BLOCKED_CONFLICT','UNRESOLVED']);
const DISPOSITIONS = new Set(['BLOCKED_CONFLICT','UNRESOLVED','ELIGIBLE_AT_CREATION','REVIEWED_INVITATION_REQUIRED','REVIEW_REQUIRED_NO_AUTOMATIC_TRANSITION']);
const RELATIONSHIPS = new Set(['MANAGER','SELLER','DELIVERY_WORKER']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SHA256 = /^[0-9a-f]{64}$/i;
const REFERENCE = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,199}$/;

class StoreHubAccountTransitionError extends Error {
    constructor(message,status=400,code='INVALID_TRANSITION_CASE') { super(message); this.status=status; this.code=code; }
}

function cleanString(value,max,label) {
    const clean=String(value??'').trim();
    if(!clean||clean.length>max) throw new StoreHubAccountTransitionError(`${label} is required and must be at most ${max} characters.`);
    return clean;
}

function evidenceReferences(value,{allowEmpty=true}={}) {
    if(!value||Array.isArray(value)||typeof value!=='object') throw new StoreHubAccountTransitionError('Evidence must contain named reference fields only.');
    const normalized={};
    const entries=Object.entries(value);
    if(!allowEmpty&&!entries.length) throw new StoreHubAccountTransitionError('At least one evidence reference is required.');
    if(entries.length>20) throw new StoreHubAccountTransitionError('Too many evidence reference fields.');
    for(const [key,raw] of entries) {
        if(!/^[a-z][a-z0-9_]{0,63}$/.test(key)||!Array.isArray(raw)||raw.length>20) throw new StoreHubAccountTransitionError('Evidence references must be arrays keyed by a supported evidence label.');
        if(!allowEmpty&&!raw.length) throw new StoreHubAccountTransitionError('Appeal evidence references cannot be empty.');
        normalized[key]=raw.map((item)=>{
            const reference=String(item??'').trim();
            if(!REFERENCE.test(reference)) throw new StoreHubAccountTransitionError('Evidence references must be restricted opaque IDs; raw evidence and credentials are not accepted.');
            return reference;
        });
    }
    return normalized;
}

class StoreHubAccountTransitionService {
    constructor({repository,uuid,now=()=>new Date()}) { this.repository=repository;this.uuid=uuid;this.now=now; }

    assertAuthorization(authorization,datasetId=null) {
        const hasReviewerAuthority=(ids,refs)=>Array.isArray(ids)&&ids.length>0
            &&refs&&typeof refs==='object'&&!Array.isArray(refs)
            &&new Set(ids).size===ids.length
            &&ids.every((id)=>UUID.test(String(id))&&REFERENCE.test(String(refs[id]??'')));
        if(!authorization||authorization.status!=='READY'||!authorization.reference||!authorization.datasetId
            ||authorization.provenance!=='AUTHORIZED_REAL_CASE'
            ||!REFERENCE.test(String(authorization.approvingAuthorityReference??''))
            ||!Number.isFinite(new Date(authorization.approvalTime).getTime())||!authorization.scopeReference
            ||!authorization.datasetOwnerId||!authorization.datasetSnapshotReference
            ||!authorization.datasetProvenanceReference||!authorization.inventoryRunId
            ||!SHA256.test(String(authorization.inventoryQuerySha256??''))
            ||!authorization.sourceRevision||!authorization.schemaRevision
            ||!authorization.secureHandlingReference||!authorization.retentionReference
            ||!authorization.caseProcessReference||!authorization.escalationReference
            ||!hasReviewerAuthority(authorization.primaryReviewerIds,authorization.primaryReviewerAuthorityReferences)
            ||!hasReviewerAuthority(authorization.coordinatorIds,authorization.coordinatorAuthorityReferences)
            ||!authorization.seniorAppealReviewerId
            ||!UUID.test(String(authorization.seniorAppealReviewerId))
            ||!REFERENCE.test(String(authorization.seniorAppealReviewerAuthorityReference??''))
            ||authorization.primaryReviewerIds.includes(authorization.seniorAppealReviewerId)
            ||authorization.seniorAppealReviewerIndependent!==true
            ||authorization.seniorAppealReviewerMoreSenior!==true
            ||authorization.conflictChecksComplete!==true
            ||!Number.isInteger(authorization.maxReviewVolume)||authorization.maxReviewVolume<1) {
            throw new StoreHubAccountTransitionError('Phase C is not authorized for human account-transition case work.',503,'PHASE_C_NOT_READY');
        }
        const now=this.now().getTime();
        const startsAt=new Date(authorization.startsAt).getTime();
        const stopsAt=new Date(authorization.stopsAt).getTime();
        if(!Number.isFinite(startsAt)||!Number.isFinite(stopsAt)||now<startsAt||now>stopsAt) {
            throw new StoreHubAccountTransitionError('The written Phase C authorization is outside its approved start/stop window.',503,'PHASE_C_NOT_READY');
        }
        if(datasetId&&authorization.datasetId!==datasetId) throw new StoreHubAccountTransitionError('This case does not belong to the authorized review dataset.',403,'DATASET_SCOPE_DENIED');
        return authorization;
    }

    reviewerAuthorityReference(authorization,userId,stage) {
        return stage==='appeal'
            ? authorization.seniorAppealReviewerAuthorityReference
            : authorization.primaryReviewerAuthorityReferences[userId];
    }

    assertReviewer(authorization,userId,stage) {
        if(stage==='primary'&&!authorization.primaryReviewerIds?.includes(userId)) throw new StoreHubAccountTransitionError('The current Admin is not a named primary reviewer for this Phase C authorization.',403,'REVIEWER_NOT_AUTHORIZED');
        if(stage==='appeal'&&authorization.seniorAppealReviewerId!==userId) throw new StoreHubAccountTransitionError('The current Admin is not the named senior appeal reviewer.',403,'REVIEWER_NOT_AUTHORIZED');
    }

    normalizeCase(body,authorization,createdBy) {
        const datasetId=cleanString(body.datasetId,160,'Dataset ID');
        this.assertAuthorization(authorization,datasetId);
        const inventoryRunId=cleanString(body.inventoryRunId,160,'Inventory run ID');
        const inventoryQuerySha256=String(body.inventoryQuerySha256??'').toLowerCase();
        const sourceRevision=cleanString(body.sourceRevision,160,'Source revision');
        const schemaRevision=cleanString(body.schemaRevision,160,'Schema revision');
        const scopeReference=cleanString(body.scopeReference,500,'Scope reference');
        if(inventoryRunId!==authorization.inventoryRunId||inventoryQuerySha256!==String(authorization.inventoryQuerySha256).toLowerCase()
            ||sourceRevision!==authorization.sourceRevision||schemaRevision!==authorization.schemaRevision
            ||scopeReference!==authorization.scopeReference) {
            throw new StoreHubAccountTransitionError('The case provenance does not match the authorized immutable inventory snapshot.',403,'DATASET_PROVENANCE_MISMATCH');
        }
        const disposition=String(body.inventoryDisposition??'').toUpperCase();
        const relationship=String(body.targetRelationshipType??'').toUpperCase();
        if(!DISPOSITIONS.has(disposition)||!RELATIONSHIPS.has(relationship)) throw new StoreHubAccountTransitionError('The inventory disposition or target relationship is unsupported.');
        if(!UUID.test(String(body.subjectUserId??''))||(body.businessId!=null&&!UUID.test(String(body.businessId)))) throw new StoreHubAccountTransitionError('A valid restricted user and optional business reference are required.');
        const reasonCodes=Array.isArray(body.inventoryReasonCodes)?body.inventoryReasonCodes.map((item)=>cleanString(item,80,'Reason code')):[];
        if(reasonCodes.length>30) throw new StoreHubAccountTransitionError('Too many inventory reason codes.');
        return {
            id:this.uuid(),datasetId,inventoryRunId,inventoryQuerySha256,
            sourceRevision,schemaRevision,
            provenance:'AUTHORIZED_REAL_CASE',scopeReference,
            inventoryCaseKey:cleanString(body.inventoryCaseKey,200,'Inventory case key'),subjectUserId:body.subjectUserId,
            businessId:body.businessId??null,targetRelationshipType:relationship,inventoryDisposition:disposition,
            inventoryReasonCodes:reasonCodes,evidenceReferences:evidenceReferences(body.evidenceReferences),
            createdBy,authorityReference:authorization.reference,
            coordinatorAuthorityReference:authorization.coordinatorAuthorityReferences[createdBy],
            datasetSnapshotReference:authorization.datasetSnapshotReference,
            datasetOwnerId:authorization.datasetOwnerId,
            datasetProvenanceReference:authorization.datasetProvenanceReference,
            approvalTime:authorization.approvalTime,
        };
    }

    async createCase({body,actorId,authorization}) {
        const auth=this.assertAuthorization(authorization);
        if(!auth.coordinatorIds?.includes(actorId)) throw new StoreHubAccountTransitionError('Only a named Phase C coordinator may intake a case.',403,'COORDINATOR_NOT_AUTHORIZED');
        const record=this.normalizeCase(body,auth,actorId);
        if(!SHA256.test(record.inventoryQuerySha256)) throw new StoreHubAccountTransitionError('Inventory query SHA-256 must be 64 hexadecimal characters.');
        try { return await this.repository.withTransaction(async(client)=>{
            const currentCount=await this.repository.countCasesForDataset(record.datasetId,client);
            if(currentCount>=auth.maxReviewVolume) throw new StoreHubAccountTransitionError('The Phase C authorized case-volume limit has been reached.',409,'REVIEW_VOLUME_LIMIT');
            return this.repository.createCase(record,client);
        }); }
        catch(error) {
            if(error?.code==='23505') throw new StoreHubAccountTransitionError('This inventory row already has a case record.',409,'CASE_ALREADY_EXISTS');
            if(error?.code==='23503') throw new StoreHubAccountTransitionError('The restricted account or business reference is unavailable.',409,'CASE_REFERENCE_INVALID');
            throw error;
        }
    }

    async listCases({actorId,authorization,status}) {
        const auth=this.assertAuthorization(authorization);
        const capabilities=this.reviewCapabilities({actorId,authorization:auth});
        if(!capabilities.canView) {
            throw new StoreHubAccountTransitionError('The current Admin is not assigned to this Phase C review.',403,'REVIEWER_NOT_AUTHORIZED');
        }
        const cases=await this.repository.listCases({status,datasetId:auth.datasetId});
        return {cases,capabilities};
    }

    async listSubjectCases({actorId,authorization}) {
        const auth=this.assertAuthorization(authorization);
        const cases=await this.repository.listCasesForSubject({subjectUserId:actorId,datasetId:auth.datasetId});
        return {cases:cases.map((row)=>({
            caseId:row.id,caseReference:row.inventory_case_key,targetRelationshipType:row.target_relationship_type,
            inventoryDisposition:row.inventory_disposition,primaryOutcome:row.primary_outcome,
            primaryRationale:row.primary_rationale,primaryDecidedAt:row.primary_decided_at,
            appealRequested:row.appeal_requested,appealReason:row.appeal_reason,
            appealEvidenceReferences:row.appeal_evidence_references,appealOutcome:row.appeal_outcome,
            appealRationale:row.appeal_rationale,appealDecidedAt:row.appeal_decided_at,
            status:row.status,createdAt:row.created_at,updatedAt:row.updated_at,
            canAppeal:row.status==='DECIDED'&&row.appeal_requested===false,
            accountUnchanged:true,
        }))};
    }

    async getCloseoutReport({actorId,authorization}) {
        const auth=this.assertAuthorization(authorization);
        if(!auth.coordinatorIds?.includes(actorId)) throw new StoreHubAccountTransitionError('Only a named Phase C coordinator may request reconciliation closeout.',403,'COORDINATOR_NOT_AUTHORIZED');
        const manifest=auth.inventoryManifest;
        const issues=[];
        if(!manifest||manifest.datasetId!==auth.datasetId||manifest.inventoryRunId!==auth.inventoryRunId
            ||String(manifest.inventoryQuerySha256??'').toLowerCase()!==String(auth.inventoryQuerySha256).toLowerCase()
            ||!Array.isArray(manifest.entries)||manifest.entries.length===0
            ||!SHA256.test(String(manifest.sha256??''))) {
            issues.push({code:'AUTHORIZED_INVENTORY_MANIFEST_MISSING_OR_INVALID'});
        }
        const entries=Array.isArray(manifest?.entries)?manifest.entries:[];
        const normalized=[];
        const seen=new Set();
        for(const entry of entries) {
            const key=String(entry?.inventoryCaseKey??'');
            if(!REFERENCE.test(key)||typeof entry?.inScope!=='boolean'
                ||(entry.inScope&&(!DISPOSITIONS.has(String(entry.disposition??'').toUpperCase())||entry.exclusionReason!=null))
                ||(!entry.inScope&&(!REFERENCE.test(String(entry.exclusionReason??''))
                    ||!DISPOSITIONS.has(String(entry.disposition??'').toUpperCase())))) {
                issues.push({code:'INVALID_INVENTORY_MANIFEST_ENTRY'}); continue;
            }
            if(seen.has(key)) { issues.push({code:'DUPLICATE_INVENTORY_MANIFEST_KEY',keyHash:crypto.createHash('sha256').update(key).digest('hex')}); continue; }
            seen.add(key);
            normalized.push({inventoryCaseKey:key,inScope:entry.inScope,disposition:String(entry.disposition).toUpperCase(),exclusionReason:entry.inScope?null:String(entry.exclusionReason)});
        }
        const canonical=JSON.stringify(normalized.slice().sort((a,b)=>a.inventoryCaseKey.localeCompare(b.inventoryCaseKey)));
        const calculatedManifestSha256=crypto.createHash('sha256').update(canonical).digest('hex');
        if(!SHA256.test(String(manifest?.sha256??''))||calculatedManifestSha256!==String(manifest?.sha256??'').toLowerCase()) {
            issues.push({code:'INVENTORY_MANIFEST_CHECKSUM_MISMATCH'});
        }
        if(auth.appealWindowClosed!==true||!REFERENCE.test(String(auth.appealCloseoutReference??''))) {
            issues.push({code:'APPEAL_WINDOW_CLOSEOUT_EVIDENCE_MISSING'});
        }

        const rows=await this.repository.listCasesForCloseout({datasetId:auth.datasetId,inventoryRunId:auth.inventoryRunId});
        const manifestByKey=new Map(normalized.map((entry)=>[entry.inventoryCaseKey,entry]));
        const casesByKey=new Map();
        for(const row of rows) {
            const bucket=casesByKey.get(row.inventory_case_key)??[];
            bucket.push(row); casesByKey.set(row.inventory_case_key,bucket);
            if(!manifestByKey.has(row.inventory_case_key)||!manifestByKey.get(row.inventory_case_key).inScope) {
                issues.push({code:'CASE_WITHOUT_IN_SCOPE_INVENTORY_ROW',caseKeyHash:crypto.createHash('sha256').update(row.inventory_case_key).digest('hex')});
            } else if(manifestByKey.get(row.inventory_case_key).disposition!==row.inventory_disposition) {
                issues.push({code:'CASE_DISPOSITION_DIFFERS_FROM_INVENTORY',caseKeyHash:crypto.createHash('sha256').update(row.inventory_case_key).digest('hex')});
            }
            if(!['DECIDED','APPEALED','CLOSED'].includes(row.status)
                ||(row.appeal_requested===true&&row.status!=='APPEALED'&&row.status!=='CLOSED')
                ||!row.primary_outcome||(row.appeal_requested===true&&!row.appeal_outcome)) {
                issues.push({code:'CASE_REVIEW_OR_APPEAL_NOT_SETTLED',caseKeyHash:crypto.createHash('sha256').update(row.inventory_case_key).digest('hex')});
            }
        }
        for(const entry of normalized) {
            const matching=casesByKey.get(entry.inventoryCaseKey)??[];
            if(entry.inScope&&matching.length===0) issues.push({code:'IN_SCOPE_INVENTORY_ROW_WITHOUT_CASE',caseKeyHash:crypto.createHash('sha256').update(entry.inventoryCaseKey).digest('hex')});
            if(matching.length>1) issues.push({code:'MULTIPLE_CASES_FOR_INVENTORY_ROW',caseKeyHash:crypto.createHash('sha256').update(entry.inventoryCaseKey).digest('hex')});
        }
        const excluded=normalized.filter((entry)=>!entry.inScope);
        if(excluded.some((entry)=>!entry.exclusionReason)) issues.push({code:'EXCLUDED_ROW_WITHOUT_REASON'});
        const generatedAt=this.now().toISOString();
        const summary={
            inventoryRows:normalized.length,inScopeRows:normalized.filter((entry)=>entry.inScope).length,
            excludedRows:excluded.length,cases:rows.length,settledAppeals:rows.filter((row)=>row.appeal_requested&&['APPEALED','CLOSED'].includes(row.status)).length,
            pendingAppeals:rows.filter((row)=>row.status==='APPEAL_OPEN').length,
        };
        const report={
            status:issues.length===0?'COMPLETE':'INCOMPLETE',generatedAt,
            authorizationReference:auth.reference,datasetId:auth.datasetId,inventoryRunId:auth.inventoryRunId,
            inventoryQuerySha256:auth.inventoryQuerySha256,manifestSha256:calculatedManifestSha256,
            appealCloseoutReference:auth.appealCloseoutReference??null,summary,issues,
            accountUnchanged:true,transitionApplied:false,
        };
        report.reportSha256=crypto.createHash('sha256').update(JSON.stringify(report)).digest('hex');
        return report;
    }

    reviewCapabilities({actorId,authorization}) {
        const auth=this.assertAuthorization(authorization);
        const isCoordinator=auth.coordinatorIds.includes(actorId);
        const isPrimaryReviewer=auth.primaryReviewerIds.includes(actorId);
        const isAppealReviewer=auth.seniorAppealReviewerId===actorId;
        return {
            canView:isCoordinator||isPrimaryReviewer||isAppealReviewer,
            canIntake:isCoordinator,
            canDecidePrimary:isPrimaryReviewer,
            canDecideAppeal:isAppealReviewer,
        };
    }

    async getCase({caseId,actorId,authorization}) {
        const auth=this.assertAuthorization(authorization);
        if(!auth.coordinatorIds?.includes(actorId)&&!auth.primaryReviewerIds?.includes(actorId)&&auth.seniorAppealReviewerId!==actorId) {
            throw new StoreHubAccountTransitionError('The current Admin is not assigned to this Phase C review.',403,'REVIEWER_NOT_AUTHORIZED');
        }
        const row=await this.repository.getCase(caseId);
        if(!row||row.dataset_id!==auth.datasetId) throw new StoreHubAccountTransitionError('Transition case not found.',404,'CASE_NOT_FOUND');
        const events=await this.repository.listEvents(caseId);
        return {case:row,events,accountUnchanged:true};
    }

    async decidePrimary({caseId,actorId,body,authorization}) {
        const auth=this.assertAuthorization(authorization);
        this.assertReviewer(auth,actorId,'primary');
        const outcome=String(body.outcome??'').toUpperCase();
        if(!DECISIONS.has(outcome)) throw new StoreHubAccountTransitionError('Choose one of the five approved case outcomes.');
        if(body.conflictCheck!=='CLEAR') throw new StoreHubAccountTransitionError('Record a clear conflict-of-interest check or recuse; conflicted reviewers cannot decide.',403,'REVIEWER_CONFLICT');
        const rationale=cleanString(body.rationale,2000,'Fact-based rationale');
        if(!UUID.test(caseId)) throw new StoreHubAccountTransitionError('Invalid transition case ID.');
        const result=await this.repository.withTransaction(async(client)=>{
            const row=await this.repository.getCase(caseId,client,true);
            if(!row||row.dataset_id!==auth.datasetId) throw new StoreHubAccountTransitionError('Transition case not found.',404,'CASE_NOT_FOUND');
            if(row.subject_user_id===actorId) {
                throw new StoreHubAccountTransitionError('A reviewer cannot decide their own account transition case.',403,'REVIEWER_CONFLICT');
            }
            if(await this.repository.reviewerHasRecused(caseId,actorId,'primary',client)) {
                throw new StoreHubAccountTransitionError('A reviewer who recused from this case cannot later decide it.',403,'REVIEWER_RECUSED');
            }
            if(row.provenance!=='AUTHORIZED_REAL_CASE') throw new StoreHubAccountTransitionError('Synthetic or local evidence cannot be adjudicated as a real account case.',403,'PROVENANCE_NOT_AUTHORIZED');
            const decided=await this.repository.decidePrimary({caseId,reviewerId:actorId,authorityReference:this.reviewerAuthorityReference(auth,actorId,'primary'),outcome,rationale},client);
            if(!decided) throw new StoreHubAccountTransitionError('This case is no longer open for a primary decision.',409,'CASE_ALREADY_DECIDED');
            return decided;
        });
        return {case:result,accountUnchanged:true,transitionApplied:false};
    }

    async requestAppeal({caseId,actorId,body,authorization}) {
        const auth=this.assertAuthorization(authorization);
        if(!UUID.test(caseId)) throw new StoreHubAccountTransitionError('Invalid transition case ID.');
        const reason=cleanString(body.reason,2000,'Appeal reason');
        const refs=body.evidenceReferences;
        if(!Array.isArray(refs)||refs.length===0||refs.length>30||refs.some((ref)=>!REFERENCE.test(String(ref??'').trim()))) {
            throw new StoreHubAccountTransitionError('Appeals must include at least one opaque reference to supporting evidence.');
        }
        const result=await this.repository.withTransaction(async(client)=>{
            const row=await this.repository.getCase(caseId,client,true);
            if(!row||row.dataset_id!==auth.datasetId||row.subject_user_id!==actorId) throw new StoreHubAccountTransitionError('Transition case not found.',404,'CASE_NOT_FOUND');
            const appealed=await this.repository.requestAppeal({caseId,subjectUserId:actorId,reason,evidenceReferences:refs},client);
            if(!appealed) throw new StoreHubAccountTransitionError('The case is not eligible for an appeal or its one appeal has already been used.',409,'APPEAL_UNAVAILABLE');
            return appealed;
        });
        return {case:{caseId:result.id,status:result.status,appealRequested:result.appeal_requested,appealReason:result.appeal_reason},accountUnchanged:true,transitionApplied:false};
    }

    async decideAppeal({caseId,actorId,body,authorization}) {
        const auth=this.assertAuthorization(authorization);
        this.assertReviewer(auth,actorId,'appeal');
        const outcome=String(body.outcome??'').toUpperCase();
        if(!DECISIONS.has(outcome)) throw new StoreHubAccountTransitionError('Choose one of the five approved appeal outcomes.');
        if(body.conflictCheck!=='CLEAR') throw new StoreHubAccountTransitionError('Record a clear conflict-of-interest check or recuse; conflicted reviewers cannot decide the appeal.',403,'REVIEWER_CONFLICT');
        const rationale=cleanString(body.rationale,2000,'Fact-based appeal rationale');
        const result=await this.repository.withTransaction(async(client)=>{
            const row=await this.repository.getCase(caseId,client,true);
            if(!row||row.dataset_id!==auth.datasetId) throw new StoreHubAccountTransitionError('Transition case not found.',404,'CASE_NOT_FOUND');
            if(row.primary_reviewer_id===actorId||row.subject_user_id===actorId) {
                throw new StoreHubAccountTransitionError('The primary reviewer and account subject cannot decide the appeal.',403,'REVIEWER_CONFLICT');
            }
            if(await this.repository.reviewerHasRecused(caseId,actorId,'appeal',client)) {
                throw new StoreHubAccountTransitionError('A reviewer who recused from this appeal cannot later decide it.',403,'REVIEWER_RECUSED');
            }
            const decided=await this.repository.decideAppeal({caseId,reviewerId:actorId,authorityReference:this.reviewerAuthorityReference(auth,actorId,'appeal'),outcome,rationale},client);
            if(!decided) throw new StoreHubAccountTransitionError('This case is not open for its senior appeal decision.',409,'APPEAL_UNAVAILABLE');
            return decided;
        });
        return {case:result,accountUnchanged:true,transitionApplied:false};
    }

    async recuse({caseId,actorId,body,authorization}) {
        const auth=this.assertAuthorization(authorization);
        if(!UUID.test(caseId)) throw new StoreHubAccountTransitionError('Invalid transition case ID.');
        const stage=String(body.stage??'').toLowerCase();
        if(stage!=='primary'&&stage!=='appeal') throw new StoreHubAccountTransitionError('Recusal stage must be primary or appeal.');
        this.assertReviewer(auth,actorId,stage);
        const result=await this.repository.withTransaction(async(client)=>{
            const row=await this.repository.getCase(caseId,client,true);
            if(!row||row.dataset_id!==auth.datasetId) throw new StoreHubAccountTransitionError('Transition case not found.',404,'CASE_NOT_FOUND');
            if(row.subject_user_id===actorId) throw new StoreHubAccountTransitionError('The account subject cannot submit a reviewer recusal.',403,'REVIEWER_CONFLICT');
            if(stage==='primary'&&row.status!=='OPEN') throw new StoreHubAccountTransitionError('Primary review is no longer open.',409,'CASE_NOT_OPEN');
            if(stage==='appeal'&&(row.status!=='APPEAL_OPEN'||row.primary_reviewer_id===actorId)) {
                throw new StoreHubAccountTransitionError('Appeal review is not open for this reviewer.',409,'APPEAL_UNAVAILABLE');
            }
            if(await this.repository.reviewerHasRecused(caseId,actorId,stage,client)) {
                throw new StoreHubAccountTransitionError('This reviewer has already recused from this stage.',409,'REVIEWER_ALREADY_RECUSED');
            }
            await this.repository.recuse({caseId,actorId,authorityReference:this.reviewerAuthorityReference(auth,actorId,stage),stage},client);
            return {caseId,stage};
        });
        return {...result,accountUnchanged:true,transitionApplied:false};
    }
}

module.exports={StoreHubAccountTransitionError,StoreHubAccountTransitionService};
