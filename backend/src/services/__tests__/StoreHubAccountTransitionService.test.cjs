'use strict';

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const {
    StoreHubAccountTransitionService,
    StoreHubAccountTransitionError,
} = require('../StoreHubAccountTransitionService.cjs');

function generateValidAuthorization(overrides = {}) {
    const primaryReviewer1 = '00000000-0000-4000-8000-000000000001';
    const primaryReviewer2 = '00000000-0000-4000-8000-000000000002';
    const seniorAppealReviewer = '00000000-0000-4000-8000-000000000009';
    const coordinator = '00000000-0000-4000-8000-000000000010';

    return {
        status: 'READY',
        reference: 'AUTH-PHASE-C-2026-10-12',
        datasetId: 'dataset-20261012-001',
        provenance: 'AUTHORIZED_REAL_CASE',
        approvingAuthorityReference: 'EXEC-ORDER-2026-09',
        approvalTime: new Date('2026-10-12T00:00:00Z').toISOString(),
        startsAt: new Date(Date.now() - 3600_000).toISOString(),
        stopsAt: new Date(Date.now() + 86400_000).toISOString(),
        scopeReference: 'SCOPE-STORE-HUB-TRANSITION-CASES-PHASE-C',
        datasetOwnerId: '00000000-0000-4000-8000-000000000088',
        datasetSnapshotReference: 'SNAP-20261012-V1',
        datasetProvenanceReference: 'PROV-INVENTORY-RUN-20261012-01',
        inventoryRunId: 'INV-RUN-20261012-01',
        inventoryQuerySha256: crypto.createHash('sha256').update('SELECT inventory').digest('hex'),
        sourceRevision: 'GIT-REV-ABC1234',
        schemaRevision: 'SCHEMA-V2-20261012',
        secureHandlingReference: 'SEC-POLICY-D-01',
        retentionReference: 'RETENTION-SCHEDULE-14D',
        caseProcessReference: 'SOP-ACCOUNT-TRANSITION-C',
        escalationReference: 'SOP-ESCALATION-CHAIN',
        primaryReviewerIds: [primaryReviewer1, primaryReviewer2],
        primaryReviewerAuthorityReferences: {
            [primaryReviewer1]: 'AUTH-REV-PRIMARY-01',
            [primaryReviewer2]: 'AUTH-REV-PRIMARY-02',
        },
        coordinatorIds: [coordinator],
        coordinatorAuthorityReferences: {
            [coordinator]: 'AUTH-COORD-01',
        },
        seniorAppealReviewerId: seniorAppealReviewer,
        seniorAppealReviewerAuthorityReference: 'AUTH-REV-SENIOR-APPEAL-01',
        seniorAppealReviewerIndependent: true,
        seniorAppealReviewerMoreSenior: true,
        conflictChecksComplete: true,
        maxReviewVolume: 50,
        ...overrides,
    };
}

function createMockRepository() {
    return {
        cases: new Map(),
        events: [],
        async withTransaction(work) {
            return work(this);
        },
        async countCasesForDataset(datasetId) {
            let count = 0;
            for (const c of this.cases.values()) {
                if (c.dataset_id === datasetId) count++;
            }
            return count;
        },
        async createCase(record) {
            const row = {
                id: record.id,
                dataset_id: record.datasetId,
                inventory_run_id: record.inventoryRunId,
                inventory_query_sha256: record.inventoryQuerySha256,
                source_revision: record.sourceRevision,
                schema_revision: record.schemaRevision,
                provenance: record.provenance,
                scope_reference: record.scopeReference,
                inventory_case_key: record.inventoryCaseKey,
                subject_user_id: record.subjectUserId,
                business_id: record.businessId,
                target_relationship_type: record.targetRelationshipType,
                inventory_disposition: record.inventoryDisposition,
                inventory_reason_codes: record.inventoryReasonCodes,
                evidence_references: record.evidenceReferences,
                primary_outcome: null,
                primary_rationale: null,
                primary_reviewer_id: null,
                primary_authority_reference: null,
                primary_conflict_check: null,
                primary_decided_at: null,
                appeal_requested: false,
                appeal_reason: null,
                appeal_evidence_references: [],
                appeal_reviewer_id: null,
                appeal_authority_reference: null,
                appeal_conflict_check: null,
                appeal_outcome: null,
                appeal_rationale: null,
                appeal_decided_at: null,
                status: 'OPEN',
                account_unchanged: true,
                created_by: record.createdBy,
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
            };
            this.cases.set(record.id, row);
            return row;
        },
        async listCases({ status, datasetId }) {
            return Array.from(this.cases.values()).filter((c) => {
                if (status && c.status !== status) return false;
                if (datasetId && c.dataset_id !== datasetId) return false;
                return true;
            });
        },
        async listCasesForSubject({ subjectUserId, datasetId }) {
            return Array.from(this.cases.values()).filter(
                (c) => c.subject_user_id === subjectUserId && c.dataset_id === datasetId
            );
        },
        async getCase(caseId) {
            return this.cases.get(caseId) ?? null;
        },
        async listEvents(caseId) {
            return this.events.filter((e) => e.case_id === caseId);
        },
        async reviewerHasRecused(caseId, actorId, stage) {
            return this.events.some(
                (e) =>
                    e.case_id === caseId &&
                    e.actor_user_id === actorId &&
                    e.event_type === 'REVIEWER_RECUSED' &&
                    e.stage === stage
            );
        },
        async decidePrimary({ caseId, reviewerId, authorityReference, outcome, rationale }) {
            const row = this.cases.get(caseId);
            if (!row || row.status !== 'OPEN' || row.primary_outcome !== null) return null;
            row.primary_outcome = outcome;
            row.primary_rationale = rationale;
            row.primary_reviewer_id = reviewerId;
            row.primary_authority_reference = authorityReference;
            row.primary_conflict_check = 'CLEAR';
            row.primary_decided_at = new Date().toISOString();
            row.status = 'DECIDED';
            this.events.push({ case_id: caseId, actor_user_id: reviewerId, event_type: 'PRIMARY_DECIDED', outcome });
            return row;
        },
        async requestAppeal({ caseId, subjectUserId, reason, evidenceReferences }) {
            const row = this.cases.get(caseId);
            if (
                !row ||
                row.subject_user_id !== subjectUserId ||
                row.primary_outcome === null ||
                row.status !== 'DECIDED' ||
                row.appeal_requested === true
            ) {
                return null;
            }
            row.appeal_requested = true;
            row.appeal_reason = reason;
            row.appeal_evidence_references = evidenceReferences;
            row.status = 'APPEAL_OPEN';
            this.events.push({ case_id: caseId, actor_user_id: subjectUserId, event_type: 'APPEAL_OPENED' });
            return row;
        },
        async decideAppeal({ caseId, reviewerId, authorityReference, outcome, rationale }) {
            const row = this.cases.get(caseId);
            if (
                !row ||
                row.status !== 'APPEAL_OPEN' ||
                row.appeal_requested !== true ||
                row.appeal_outcome !== null ||
                row.primary_reviewer_id === reviewerId
            ) {
                return null;
            }
            row.appeal_reviewer_id = reviewerId;
            row.appeal_authority_reference = authorityReference;
            row.appeal_conflict_check = 'CLEAR';
            row.appeal_outcome = outcome;
            row.appeal_rationale = rationale;
            row.appeal_decided_at = new Date().toISOString();
            row.status = 'APPEALED';
            this.events.push({ case_id: caseId, actor_user_id: reviewerId, event_type: 'APPEAL_DECIDED', outcome });
            return row;
        },
        async recuse({ caseId, actorId, authorityReference, stage }) {
            this.events.push({
                case_id: caseId,
                actor_user_id: actorId,
                event_type: 'REVIEWER_RECUSED',
                authorityReference,
                stage,
            });
            return true;
        },
    };
}

describe('Priority 5 Step 2: StoreHubAccountTransitionService', () => {
    let repository;
    let service;
    let auth;
    let uuidCounter;

    beforeEach(() => {
        repository = createMockRepository();
        uuidCounter = 100;
        service = new StoreHubAccountTransitionService({
            repository,
            uuid: () => `00000000-0000-4000-8000-${String(++uuidCounter).padStart(12, '0')}`,
            now: () => new Date('2026-10-12T12:00:00Z'),
        });
        auth = generateValidAuthorization({
            startsAt: '2026-10-12T00:00:00Z',
            stopsAt: '2026-10-13T00:00:00Z',
        });
    });

    describe('assertAuthorization & Fail-Closed Guardrails', () => {
        it('passes with fully conforming Phase C authorization manifest', () => {
            const result = service.assertAuthorization(auth);
            assert.equal(result.status, 'READY');
            assert.equal(result.seniorAppealReviewerIndependent, true);
        });

        it('fails closed (503 PHASE_C_NOT_READY) when authorization is null or missing', () => {
            assert.throws(() => service.assertAuthorization(null), {
                status: 503,
                code: 'PHASE_C_NOT_READY',
            });
        });

        it('fails closed (503) if senior appeal reviewer is not designated independent', () => {
            const invalidAuth = { ...auth, seniorAppealReviewerIndependent: false };
            assert.throws(() => service.assertAuthorization(invalidAuth), {
                status: 503,
                code: 'PHASE_C_NOT_READY',
            });
        });

        it('fails closed (503) if senior appeal reviewer is also listed as a primary reviewer', () => {
            const invalidAuth = {
                ...auth,
                primaryReviewerIds: [...auth.primaryReviewerIds, auth.seniorAppealReviewerId],
            };
            assert.throws(() => service.assertAuthorization(invalidAuth), {
                status: 503,
                code: 'PHASE_C_NOT_READY',
            });
        });

        it('fails closed (503) if current time is outside startsAt / stopsAt window', () => {
            const expiredAuth = {
                ...auth,
                startsAt: '2026-10-10T00:00:00Z',
                stopsAt: '2026-10-11T00:00:00Z', // Past window
            };
            assert.throws(() => service.assertAuthorization(expiredAuth), {
                status: 503,
                code: 'PHASE_C_NOT_READY',
            });
        });

        it('rejects dataset scope mismatch with 403 DATASET_SCOPE_DENIED', () => {
            assert.throws(() => service.assertAuthorization(auth, 'wrong-dataset-id'), {
                status: 403,
                code: 'DATASET_SCOPE_DENIED',
            });
        });
    });

    describe('reviewCapabilities', () => {
        it('computes correct role boundaries for primary reviewer, appeal reviewer, and coordinator', () => {
            const primaryCap = service.reviewCapabilities({
                actorId: auth.primaryReviewerIds[0],
                authorization: auth,
            });
            assert.equal(primaryCap.canView, true);
            assert.equal(primaryCap.canDecidePrimary, true);
            assert.equal(primaryCap.canDecideAppeal, false);
            assert.equal(primaryCap.canIntake, false);

            const appealCap = service.reviewCapabilities({
                actorId: auth.seniorAppealReviewerId,
                authorization: auth,
            });
            assert.equal(appealCap.canView, true);
            assert.equal(appealCap.canDecidePrimary, false);
            assert.equal(appealCap.canDecideAppeal, true);
            assert.equal(appealCap.canIntake, false);

            const coordCap = service.reviewCapabilities({
                actorId: auth.coordinatorIds[0],
                authorization: auth,
            });
            assert.equal(coordCap.canView, true);
            assert.equal(coordCap.canDecidePrimary, false);
            assert.equal(coordCap.canDecideAppeal, false);
            assert.equal(coordCap.canIntake, true);
        });
    });

    describe('Case Intake & Normalization', () => {
        it('coordinator can intake a valid case', async () => {
            const body = {
                datasetId: auth.datasetId,
                inventoryRunId: auth.inventoryRunId,
                inventoryQuerySha256: auth.inventoryQuerySha256,
                sourceRevision: auth.sourceRevision,
                schemaRevision: auth.schemaRevision,
                scopeReference: auth.scopeReference,
                inventoryCaseKey: 'CASE-INV-001',
                subjectUserId: '00000000-0000-4000-8000-000000000500',
                businessId: '00000000-0000-4000-8000-000000000600',
                targetRelationshipType: 'SELLER',
                inventoryDisposition: 'REVIEW_REQUIRED_NO_AUTOMATIC_TRANSITION',
                inventoryReasonCodes: ['MULTIPLE_STORE_ASSOCIATIONS'],
                evidenceReferences: { legacy_contract: ['DOC-LEGACY-001'] },
            };
            const created = await service.createCase({
                body,
                actorId: auth.coordinatorIds[0],
                authorization: auth,
            });
            assert.ok(created.id);
            assert.equal(created.status, 'OPEN');
            assert.equal(created.account_unchanged, true);
        });

        it('non-coordinator cannot intake a case (403 COORDINATOR_NOT_AUTHORIZED)', async () => {
            const body = {
                datasetId: auth.datasetId,
                inventoryRunId: auth.inventoryRunId,
                inventoryQuerySha256: auth.inventoryQuerySha256,
                sourceRevision: auth.sourceRevision,
                schemaRevision: auth.schemaRevision,
                scopeReference: auth.scopeReference,
                inventoryCaseKey: 'CASE-INV-002',
                subjectUserId: '00000000-0000-4000-8000-000000000500',
                targetRelationshipType: 'SELLER',
                inventoryDisposition: 'ELIGIBLE_AT_CREATION',
                evidenceReferences: { ref: ['EVID-01'] },
            };
            await assert.rejects(
                () =>
                    service.createCase({
                        body,
                        actorId: auth.primaryReviewerIds[0], // Primary reviewer, not coordinator
                        authorization: auth,
                    }),
                { status: 403, code: 'COORDINATOR_NOT_AUTHORIZED' }
            );
        });
    });

    describe('Primary Review & Separation of Duties', () => {
        let testCaseId;
        const subjectId = '00000000-0000-4000-8000-000000000500';

        beforeEach(async () => {
            const body = {
                datasetId: auth.datasetId,
                inventoryRunId: auth.inventoryRunId,
                inventoryQuerySha256: auth.inventoryQuerySha256,
                sourceRevision: auth.sourceRevision,
                schemaRevision: auth.schemaRevision,
                scopeReference: auth.scopeReference,
                inventoryCaseKey: 'CASE-INV-TEST-01',
                subjectUserId: subjectId,
                businessId: '00000000-0000-4000-8000-000000000600',
                targetRelationshipType: 'SELLER',
                inventoryDisposition: 'REVIEW_REQUIRED_NO_AUTOMATIC_TRANSITION',
                inventoryReasonCodes: ['CONFLICT'],
                evidenceReferences: { ref: ['REF-100'] },
            };
            const created = await service.createCase({
                body,
                actorId: auth.coordinatorIds[0],
                authorization: auth,
            });
            testCaseId = created.id;
        });

        it('named primary reviewer can adjudicate primary decision and account remains unchanged', async () => {
            const decision = await service.decidePrimary({
                caseId: testCaseId,
                actorId: auth.primaryReviewerIds[0],
                body: {
                    outcome: 'KEEP_LEGACY',
                    conflictCheck: 'CLEAR',
                    rationale: 'Seller chooses to remain on legacy contract.',
                },
                authorization: auth,
            });

            assert.equal(decision.accountUnchanged, true);
            assert.equal(decision.transitionApplied, false);
            assert.equal(decision.case.primary_outcome, 'KEEP_LEGACY');
            assert.equal(decision.case.status, 'DECIDED');
        });

        it('non-named primary reviewer is rejected with 403 REVIEWER_NOT_AUTHORIZED', async () => {
            await assert.rejects(
                () =>
                    service.decidePrimary({
                        caseId: testCaseId,
                        actorId: '00000000-0000-4000-8000-000000000999', // Unknown admin
                        body: {
                            outcome: 'KEEP_LEGACY',
                            conflictCheck: 'CLEAR',
                            rationale: 'Rationale',
                        },
                        authorization: auth,
                    }),
                { status: 403, code: 'REVIEWER_NOT_AUTHORIZED' }
            );
        });

        it('conflict check not CLEAR is rejected with 403 REVIEWER_CONFLICT', async () => {
            await assert.rejects(
                () =>
                    service.decidePrimary({
                        caseId: testCaseId,
                        actorId: auth.primaryReviewerIds[0],
                        body: {
                            outcome: 'KEEP_LEGACY',
                            conflictCheck: 'RECUSAL', // Must recuse instead of deciding
                            rationale: 'Rationale',
                        },
                        authorization: auth,
                    }),
                { status: 403, code: 'REVIEWER_CONFLICT' }
            );
        });

        it('subject user cannot decide their own case (403 REVIEWER_CONFLICT)', async () => {
            // Even if subject somehow got on the primary reviewer list
            const tamperedAuth = {
                ...auth,
                primaryReviewerIds: [subjectId],
                primaryReviewerAuthorityReferences: { [subjectId]: 'AUTH-TAMPER' },
            };
            await assert.rejects(
                () =>
                    service.decidePrimary({
                        caseId: testCaseId,
                        actorId: subjectId,
                        body: {
                            outcome: 'APPROVE_STORE_HUB_TRANSITION',
                            conflictCheck: 'CLEAR',
                            rationale: 'Self approval',
                        },
                        authorization: tamperedAuth,
                    }),
                { status: 403, code: 'REVIEWER_CONFLICT' }
            );
        });

        it('reviewer who recused cannot later decide (403 REVIEWER_RECUSED)', async () => {
            await service.recuse({
                caseId: testCaseId,
                actorId: auth.primaryReviewerIds[0],
                body: { stage: 'primary' },
                authorization: auth,
            });

            await assert.rejects(
                () =>
                    service.decidePrimary({
                        caseId: testCaseId,
                        actorId: auth.primaryReviewerIds[0],
                        body: {
                            outcome: 'KEEP_LEGACY',
                            conflictCheck: 'CLEAR',
                            rationale: 'Rationale',
                        },
                        authorization: auth,
                    }),
                { status: 403, code: 'REVIEWER_RECUSED' }
            );
        });
    });

    describe('Appeal Request & Senior Appeal Adjudication', () => {
        let testCaseId;
        const subjectId = '00000000-0000-4000-8000-000000000500';

        beforeEach(async () => {
            const body = {
                datasetId: auth.datasetId,
                inventoryRunId: auth.inventoryRunId,
                inventoryQuerySha256: auth.inventoryQuerySha256,
                sourceRevision: auth.sourceRevision,
                schemaRevision: auth.schemaRevision,
                scopeReference: auth.scopeReference,
                inventoryCaseKey: 'CASE-INV-APPEAL-01',
                subjectUserId: subjectId,
                businessId: '00000000-0000-4000-8000-000000000600',
                targetRelationshipType: 'SELLER',
                inventoryDisposition: 'REVIEW_REQUIRED_NO_AUTOMATIC_TRANSITION',
                inventoryReasonCodes: ['CONFLICT'],
                evidenceReferences: { ref: ['REF-100'] },
            };
            const created = await service.createCase({
                body,
                actorId: auth.coordinatorIds[0],
                authorization: auth,
            });
            testCaseId = created.id;

            // Decided by primary reviewer 1
            await service.decidePrimary({
                caseId: testCaseId,
                actorId: auth.primaryReviewerIds[0],
                body: {
                    outcome: 'REJECT_TRANSITION',
                    conflictCheck: 'CLEAR',
                    rationale: 'Initial rejection.',
                },
                authorization: auth,
            });
        });

        it('subject user can submit an appeal with valid evidence reference', async () => {
            const res = await service.requestAppeal({
                caseId: testCaseId,
                actorId: subjectId,
                body: {
                    reason: 'I submitted business tax permits proving compliance.',
                    evidenceReferences: ['DOC-TAX-2026-999'],
                },
                authorization: auth,
            });
            assert.equal(res.accountUnchanged, true);
            assert.equal(res.transitionApplied, false);
            assert.equal(res.case.status, 'APPEAL_OPEN');
            assert.equal(res.case.appealRequested, true);
        });

        it('non-subject user cannot submit an appeal (404 CASE_NOT_FOUND)', async () => {
            await assert.rejects(
                () =>
                    service.requestAppeal({
                        caseId: testCaseId,
                        actorId: '00000000-0000-4000-8000-000000000999', // Imposter
                        body: {
                            reason: 'Imposter appeal',
                            evidenceReferences: ['REF-1'],
                        },
                        authorization: auth,
                    }),
                { status: 404, code: 'CASE_NOT_FOUND' }
            );
        });

        it('independent senior appeal reviewer can decide appeal', async () => {
            // First submit appeal
            await service.requestAppeal({
                caseId: testCaseId,
                actorId: subjectId,
                body: {
                    reason: 'Appeal argument',
                    evidenceReferences: ['REF-APPEAL-1'],
                },
                authorization: auth,
            });

            // Decide appeal by senior appeal reviewer
            const decision = await service.decideAppeal({
                caseId: testCaseId,
                actorId: auth.seniorAppealReviewerId,
                body: {
                    outcome: 'APPROVE_STORE_HUB_TRANSITION',
                    conflictCheck: 'CLEAR',
                    rationale: 'Senior review confirms evidence satisfies requirements.',
                },
                authorization: auth,
            });

            assert.equal(decision.accountUnchanged, true);
            assert.equal(decision.transitionApplied, false);
            assert.equal(decision.case.appeal_outcome, 'APPROVE_STORE_HUB_TRANSITION');
            assert.equal(decision.case.status, 'APPEALED');
        });

        it('primary reviewer is STRICTLY BARRED from deciding appeal (403 REVIEWER_NOT_AUTHORIZED / CONFLICT)', async () => {
            await service.requestAppeal({
                caseId: testCaseId,
                actorId: subjectId,
                body: {
                    reason: 'Appeal argument',
                    evidenceReferences: ['REF-APPEAL-1'],
                },
                authorization: auth,
            });

            // Primary reviewer attempts to decide appeal
            await assert.rejects(
                () =>
                    service.decideAppeal({
                        caseId: testCaseId,
                        actorId: auth.primaryReviewerIds[0], // The original decider
                        body: {
                            outcome: 'REJECT_TRANSITION',
                            conflictCheck: 'CLEAR',
                            rationale: 'Reaffirming my decision',
                        },
                        authorization: auth,
                    }),
                { status: 403, code: 'REVIEWER_NOT_AUTHORIZED' }
            );
        });
    });

    describe('Recusal Workflows', () => {
        let testCaseId;
        const subjectId = '00000000-0000-4000-8000-000000000500';

        beforeEach(async () => {
            const body = {
                datasetId: auth.datasetId,
                inventoryRunId: auth.inventoryRunId,
                inventoryQuerySha256: auth.inventoryQuerySha256,
                sourceRevision: auth.sourceRevision,
                schemaRevision: auth.schemaRevision,
                scopeReference: auth.scopeReference,
                inventoryCaseKey: 'CASE-INV-RECUSE-01',
                subjectUserId: subjectId,
                businessId: '00000000-0000-4000-8000-000000000600',
                targetRelationshipType: 'SELLER',
                inventoryDisposition: 'REVIEW_REQUIRED_NO_AUTOMATIC_TRANSITION',
                inventoryReasonCodes: ['CONFLICT'],
                evidenceReferences: { ref: ['REF-100'] },
            };
            const created = await service.createCase({
                body,
                actorId: auth.coordinatorIds[0],
                authorization: auth,
            });
            testCaseId = created.id;
        });

        it('primary reviewer can recuse from primary stage', async () => {
            const result = await service.recuse({
                caseId: testCaseId,
                actorId: auth.primaryReviewerIds[0],
                body: { stage: 'primary' },
                authorization: auth,
            });
            assert.equal(result.caseId, testCaseId);
            assert.equal(result.stage, 'primary');
            assert.equal(result.accountUnchanged, true);
        });

        it('senior appeal reviewer can recuse from appeal stage when appeal is open', async () => {
            // Decide primary by primary reviewer 1
            await service.decidePrimary({
                caseId: testCaseId,
                actorId: auth.primaryReviewerIds[0],
                body: {
                    outcome: 'REJECT_TRANSITION',
                    conflictCheck: 'CLEAR',
                    rationale: 'Initial rejection',
                },
                authorization: auth,
            });
            // Open appeal
            await service.requestAppeal({
                caseId: testCaseId,
                actorId: subjectId,
                body: {
                    reason: 'Appeal argument',
                    evidenceReferences: ['REF-1'],
                },
                authorization: auth,
            });

            const result = await service.recuse({
                caseId: testCaseId,
                actorId: auth.seniorAppealReviewerId,
                body: { stage: 'appeal' },
                authorization: auth,
            });
            assert.equal(result.stage, 'appeal');
            assert.equal(result.accountUnchanged, true);
        });

        it('subject user cannot recuse (403 REVIEWER_CONFLICT)', async () => {
            // Even if subject somehow attempts recusal
            const tamperedAuth = {
                ...auth,
                primaryReviewerIds: [subjectId],
                primaryReviewerAuthorityReferences: { [subjectId]: 'AUTH-TAMPER' },
            };
            await assert.rejects(
                () =>
                    service.recuse({
                        caseId: testCaseId,
                        actorId: subjectId,
                        body: { stage: 'primary' },
                        authorization: tamperedAuth,
                    }),
                { status: 403, code: 'REVIEWER_CONFLICT' }
            );
        });
    });

    describe('Closeout Report & Audit Reconciliation', () => {
        it('coordinator can generate closeout report when manifest and cases match', async () => {
            // Add case
            const caseKey = 'CASE-INV-CLOSEOUT-01';
            const subjectId = '00000000-0000-4000-8000-000000000500';
            const body = {
                datasetId: auth.datasetId,
                inventoryRunId: auth.inventoryRunId,
                inventoryQuerySha256: auth.inventoryQuerySha256,
                sourceRevision: auth.sourceRevision,
                schemaRevision: auth.schemaRevision,
                scopeReference: auth.scopeReference,
                inventoryCaseKey: caseKey,
                subjectUserId: subjectId,
                businessId: '00000000-0000-4000-8000-000000000600',
                targetRelationshipType: 'SELLER',
                inventoryDisposition: 'REVIEW_REQUIRED_NO_AUTOMATIC_TRANSITION',
                inventoryReasonCodes: ['CONFLICT'],
                evidenceReferences: { ref: ['REF-100'] },
            };
            const created = await service.createCase({
                body,
                actorId: auth.coordinatorIds[0],
                authorization: auth,
            });

            await service.decidePrimary({
                caseId: created.id,
                actorId: auth.primaryReviewerIds[0],
                body: {
                    outcome: 'KEEP_LEGACY',
                    conflictCheck: 'CLEAR',
                    rationale: 'Retain legacy seller model.',
                },
                authorization: auth,
            });

            // Prepare matching manifest
            const entries = [
                {
                    inventoryCaseKey: caseKey,
                    inScope: true,
                    disposition: 'REVIEW_REQUIRED_NO_AUTOMATIC_TRANSITION',
                    exclusionReason: null,
                },
            ];
            const canonical = JSON.stringify(entries.slice().sort((a, b) => a.inventoryCaseKey.localeCompare(b.inventoryCaseKey)));
            const manifestSha256 = crypto.createHash('sha256').update(canonical).digest('hex');

            const authWithManifest = {
                ...auth,
                appealWindowClosed: true,
                appealCloseoutReference: 'EVID-APPEAL-WINDOW-CLOSED-REF',
                inventoryManifest: {
                    datasetId: auth.datasetId,
                    inventoryRunId: auth.inventoryRunId,
                    inventoryQuerySha256: auth.inventoryQuerySha256,
                    entries,
                    sha256: manifestSha256,
                },
            };

            // Mock repository listCasesForCloseout
            repository.listCasesForCloseout = async () => [
                {
                    id: created.id,
                    inventory_case_key: caseKey,
                    inventory_disposition: 'REVIEW_REQUIRED_NO_AUTOMATIC_TRANSITION',
                    status: 'DECIDED',
                    primary_outcome: 'KEEP_LEGACY',
                    appeal_requested: false,
                    appeal_outcome: null,
                },
            ];

            const report = await service.getCloseoutReport({
                actorId: auth.coordinatorIds[0],
                authorization: authWithManifest,
            });

            assert.equal(report.status, 'COMPLETE');
            assert.equal(report.accountUnchanged, true);
            assert.equal(report.transitionApplied, false);
            assert.equal(report.issues.length, 0);
            assert.equal(report.summary.cases, 1);
        });

        it('non-coordinator cannot generate closeout report (403 COORDINATOR_NOT_AUTHORIZED)', async () => {
            await assert.rejects(
                () =>
                    service.getCloseoutReport({
                        actorId: auth.primaryReviewerIds[0], // Reviewer, not coordinator
                        authorization: auth,
                    }),
                { status: 403, code: 'COORDINATOR_NOT_AUTHORIZED' }
            );
        });
    });
});

