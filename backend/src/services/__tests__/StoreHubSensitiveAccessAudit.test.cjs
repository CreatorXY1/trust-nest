'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { StoreHubRegistrationService } = require('../StoreHubRegistrationService.cjs');
const { StoreHubRegistrationRepository } = require('../../repositories/StoreHubRegistrationRepository.cjs');

test('Admin document download is audited before bytes are read and after retrieval', async () => {
    const calls = [];
    const businessId = '00000000-0000-4000-8000-000000000010';
    const documentId = '00000000-0000-4000-8000-000000000011';
    const repository = {
        findAdminDocument: async () => ({
            id: documentId, business_id: businessId, document_type: 'GOVERNMENT_ID_FRONT',
            storage_key: 'private/path/secret-key', file_name: 'owner-id.pdf',
            file_size: 32, mime_type: 'application/pdf', status: 'SUBMITTED',
        }),
        writeAudit: async (event) => { calls.push({ type: 'audit', event }); },
    };
    const service = new StoreHubRegistrationService({
        repository,
        downloadSensitiveFile: async (key) => {
            calls.push({ type: 'download', key });
            return { Body: Buffer.from('private evidence') };
        },
    });

    const result = await service.getAdminDocument(businessId, documentId, { adminId: '00000000-0000-4000-8000-000000000012', requestId: 'req-1' });

    assert.deepEqual(calls.map((call) => call.type), ['audit', 'download', 'audit']);
    assert.equal(calls[0].event.action, 'BUSINESS_VERIFICATION_DOCUMENT_DOWNLOAD_REQUESTED');
    assert.equal(calls[2].event.action, 'BUSINESS_VERIFICATION_DOCUMENT_DOWNLOADED');
    for (const { event } of [calls[0], calls[2]]) {
        assert.equal(event.requestId, 'req-1');
        assert.deepEqual(event.metadata, {
            documentType: 'GOVERNMENT_ID_FRONT', mimeType: 'application/pdf', fileSize: 32,
        });
        assert.doesNotMatch(JSON.stringify(event), /owner-id\.pdf|private\/path|secret-key/);
    }
    assert.equal(Object.hasOwn(result, 'storage_key'), false);
    assert.equal(result.content.Body.toString(), 'private evidence');
});

test('Admin document bytes are not read when the access audit cannot be written', async () => {
    let downloaded = false;
    const service = new StoreHubRegistrationService({
        repository: {
            findAdminDocument: async () => ({
                id: '00000000-0000-4000-8000-000000000011', business_id: '00000000-0000-4000-8000-000000000010', document_type: 'GOVERNMENT_ID_FRONT',
                storage_key: 'private/path/key', file_name: 'owner-id.pdf', file_size: 32,
                mime_type: 'application/pdf', status: 'SUBMITTED',
            }),
            writeAudit: async () => { throw new Error('audit store unavailable'); },
        },
        downloadSensitiveFile: async () => { downloaded = true; return Buffer.from('private evidence'); },
    });

    await assert.rejects(
        () => service.getAdminDocument('00000000-0000-4000-8000-000000000010', '00000000-0000-4000-8000-000000000011', { adminId: '00000000-0000-4000-8000-000000000012' }),
        /audit store unavailable/
    );
    assert.equal(downloaded, false);
});

test('Admin registration queue access audits each business record before returning it', async () => {
    const auditEvents = [];
    const service = new StoreHubRegistrationService({
        repository: {
            db: {},
            withTransaction: async (work) => work({}),
            listRegistrationsForAdmin: async () => [
                { id: 'registration-1', business_id: 'business-1', status: 'SUBMITTED', legal_owner_email: 'owner@example.test' },
                { id: 'registration-2', business_id: 'business-2', status: 'UNDER_REVIEW', legal_owner_email: 'other@example.test' },
            ],
            writeAudit: async (event) => { auditEvents.push(event); },
        },
    });

    const result = await service.listAdminRegistrations('SUBMITTED', { adminId: 'admin-1', requestId: 'req-3' });

    assert.equal(result.length, 2);
    assert.equal(auditEvents.length, 2);
    assert.deepEqual(auditEvents.map(({ action, targetId }) => [action, targetId]), [
        ['BUSINESS_REGISTRATION_LISTED', 'registration-1'],
        ['BUSINESS_REGISTRATION_LISTED', 'registration-2'],
    ]);
    for (const event of auditEvents) {
        assert.equal(event.requestId, 'req-3');
        assert.deepEqual(event.metadata, { status: expectStatus(event.targetId) });
        assert.doesNotMatch(JSON.stringify(event), /owner@example\.test|other@example\.test/);
    }
});

test('recovery case detail access is audited before returning case evidence', async () => {
    const auditEvents = [];
    const service = new StoreHubRegistrationService({
        repository: {
            db: {},
            withTransaction: async (work) => work({}),
            getRecoveryCase: async () => ({
                id: 'case-1', business_id: 'biz-1', status: 'OPEN',
                opened_by_user_id: 'admin-other', requested_manager_user_id: 'manager-2',
                registration_reviewed_by: 'admin-reviewer', proof_reference: 'docket-ref',
            }),
            writeAudit: async (event) => { auditEvents.push(event); },
        },
    });

    const result = await service.getRecoveryCase({ caseId: '00000000-0000-4000-8000-000000000001', adminId: 'admin-1', requestId: 'req-2' });

    assert.equal(result.case.proof_reference, 'docket-ref');
    assert.equal(result.conflict.canDecide, true);
    assert.equal(auditEvents.length, 1);
    assert.equal(auditEvents[0].action, 'MANAGER_RECOVERY_CASE_VIEWED');
    assert.equal(auditEvents[0].targetId, '00000000-0000-4000-8000-000000000001');
    assert.equal(auditEvents[0].requestId, 'req-2');
    assert.deepEqual(auditEvents[0].metadata, { status: 'OPEN' });
});

test('recovery case docket returns only events for that case and its credential', async () => {
    const statements = [];
    const repository = new StoreHubRegistrationRepository({ db: {
        query: async (sql, params) => {
            statements.push({ sql, params });
            if (sql.includes('FROM store_hub_manager_recovery_cases c')) {
                return { rows: [{ id: 'case-1', business_id: 'biz-1', recovery_credential_id: 'credential-1' }] };
            }
            return { rows: [] };
        },
    } });

    await repository.getRecoveryCase('case-1');

    const eventQuery = statements[1];
    assert.match(eventQuery.sql, /target_type = 'MANAGER_RECOVERY_CASE' AND target_id = \$2/);
    assert.match(eventQuery.sql, /target_type = 'MANAGER_RECOVERY_CREDENTIAL'/);
    assert.doesNotMatch(eventQuery.sql, /action LIKE/);
    assert.deepEqual(eventQuery.params, ['biz-1', 'case-1', 'credential-1']);
});

test('recovery decision blocks the case opener server-side', async () => {
    const adminId = '00000000-0000-4000-8000-000000000020';
    const caseId = '00000000-0000-4000-8000-000000000021';
    let transferred = false;
    const service = new StoreHubRegistrationService({
        repository: {
            withTransaction: async (work) => work({ query: async () => { throw new Error('should not mutate'); } }),
            findRecoveryCaseForUpdate: async () => ({
                id: caseId,
                business_id: '00000000-0000-4000-8000-000000000022',
                status: 'OPEN',
                requested_manager_user_id: '00000000-0000-4000-8000-000000000023',
                opened_by_user_id: adminId,
                registration_reviewed_by: '00000000-0000-4000-8000-000000000024',
                registration_status: 'VERIFIED',
                verification_status: 'VERIFIED',
                business_status: 'ACTIVE',
            }),
            transferManager: async () => { transferred = true; },
            writeAudit: async () => { throw new Error('should not audit a rejected decision'); },
        },
    });

    await assert.rejects(
        () => service.decideRecoveryCase({ caseId, adminId, status: 'APPROVED', reason: 'reviewed evidence' }),
        (error) => error.status === 403 && /cannot adjudicate/.test(error.message)
    );
    assert.equal(transferred, false);
});

function expectStatus(registrationId) {
    return registrationId === 'registration-1' ? 'SUBMITTED' : 'UNDER_REVIEW';
}
