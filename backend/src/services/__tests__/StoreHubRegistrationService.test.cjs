'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { StoreHubRegistrationService } = require('../StoreHubRegistrationService.cjs');

const validBody = {
    storeBrandName: 'Green Market',
    legalBusinessName: 'Green Market Davao Inc.',
    businessType: 'CORPORATION',
    businessAddress: '123 Market Road',
    barangay: 'Poblacion',
    latitude: '7.0731',
    longitude: '125.6128',
    city: 'Davao City',
    region: 'Davao del Sur',
    postalCode: '8000',
    country: 'Philippines',
    businessContactNumber: '+63821234567',
    businessEmail: 'hello@greenmarket.example',
    websiteSocial: '',
    designatedManagerName: 'Designated Manager',
    designatedManagerEmail: 'manager@greenmarket.example',
    designatedManagerPhone: '+639171234567',
    legalOwnerName: 'Legal Owner',
    legalOwnerEmail: 'owner@greenmarket.example',
    legalOwnerPhone: '+639181234567',
    governmentIdType: 'PASSPORT',
    governmentIdNumber: 'TEST-ID-123',
    registrationType: 'SEC',
    registrationNumber: 'TEST-SEC-123',
    taxNotApplicable: true,
    proofOfAddressType: 'UTILITY_BILL',
};

const validFiles = ['GOVERNMENT_ID_FRONT', 'PROOF_OF_ADDRESS', 'BUSINESS_REGISTRATION'].map((type) => ({
    fieldname: `document_${type}`,
    originalname: `${type.toLowerCase()}.pdf`,
    mimetype: 'application/pdf',
    size: 9,
    buffer: Buffer.from('%PDF-1.7'),
}));

function createHarness({ prior = null } = {}) {
    const calls = [];
    const repository = {
        db: {},
        withTransaction: async (work) => work({ query: async () => ({ rows: [] }) }),
        findByIdempotency: async () => prior,
        createPendingBusiness: async (data) => { calls.push(['business', data]); return { id: data.businessId, display_name: data.displayName, verification_status: 'PENDING' }; },
        createRegistration: async (data) => { calls.push(['registration', data]); return { id: data.registrationId, status: 'PENDING' }; },
        insertVerificationDocument: async (data) => { calls.push(['document', data]); return data; },
        insertOwnerVerificationToken: async (data) => { calls.push(['owner-token', data]); },
        writeAudit: async (data) => { calls.push(['audit', data]); },
    };
    const service = new StoreHubRegistrationService({
        repository,
        uploadSensitiveFile: async (_buffer, _mimeType, key) => { calls.push(['upload', key]); },
        deleteSensitiveFile: async (key) => { calls.push(['delete-upload', key]); },
        uuid: (() => { let n = 0; return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`; })(),
    });
    return { service, calls };
}

test('Owner registration stores Manager designation and required evidence and audits it', async () => {
    const { service, calls } = createHarness();
    const result = await service.register({ body: validBody, files: validFiles, idempotencyKey: 'register-0001' });

    assert.equal(result.businessName, 'Green Market');
    assert.equal(result.businessVerificationStatus, 'PENDING');
    assert.deepEqual(calls.map(([type]) => type), ['business', 'registration', 'upload', 'document', 'upload', 'document', 'upload', 'document', 'owner-token', 'audit']);
    assert.equal(calls[1][1].designatedManagerEmail, 'manager@greenmarket.example');
    assert.notEqual(calls[1][1].governmentIdNumberEncrypted, 'TEST-ID-123');
    assert.equal(calls.at(-1)[1].action, 'BUSINESS_REGISTRATION_CREATED');
});

test('identical retry reuses the existing owner registration without uploading evidence again', async () => {
    const first = createHarness();
    await first.service.register({ body: validBody, files: validFiles, idempotencyKey: 'register-0001' });
    const registration = first.calls.find(([type]) => type === 'registration')[1];
    const replayHarness = createHarness({ prior: {
        id: registration.registrationId, business_id: registration.businessId, request_hash: registration.requestHash,
        status: 'PENDING', display_name: 'Green Market', verification_status: 'PENDING',
        designated_manager_name: 'Designated Manager', designated_manager_email: 'manager@greenmarket.example',
    } });
    const result = await replayHarness.service.register({ body: validBody, files: validFiles, idempotencyKey: 'register-0001' });

    assert.equal(result.replayed, true);
    assert.equal(result.businessId, registration.businessId);
    assert.equal(replayHarness.calls.length, 0);
});

test('same idempotency key with changed registration details is rejected', async () => {
    const first = createHarness();
    await first.service.register({ body: validBody, files: validFiles, idempotencyKey: 'register-0001' });
    const registration = first.calls.find(([type]) => type === 'registration')[1];
    const { service, calls } = createHarness({ prior: { request_hash: registration.requestHash } });
    await assert.rejects(
        () => service.register({ body: { ...validBody, storeBrandName: 'Changed Market' }, files: validFiles, idempotencyKey: 'register-0001' }),
        (error) => error.status === 409
    );
    assert.equal(calls.length, 0);
});

test('registration requires Owner-designated Manager information and the required evidence files', async () => {
    const missingManager = createHarness();
    await assert.rejects(
        () => missingManager.service.register({ body: { ...validBody, designatedManagerPhone: '' }, files: validFiles, idempotencyKey: 'register-0001' }),
        (error) => error.status === 400
    );

    const missingEvidence = createHarness();
    await assert.rejects(
        () => missingEvidence.service.register({ body: validBody, files: [], idempotencyKey: 'register-0001' }),
        (error) => error.status === 400
    );
});

test('registration rejects a business outside the current Davao City service area', async () => {
    const { service, calls } = createHarness();
    await assert.rejects(
        () => service.register({ body: { ...validBody, city: 'Tagum City' }, files: validFiles, idempotencyKey: 'register-0001' }),
        (error) => error.status === 400
    );
    assert.equal(calls.length, 0);
});

function createDbHarness() {
    const queries = [];
    const db = {
        query: async (sql, params) => {
            queries.push(sql);
            if (sql.includes('FROM store_hub_business_registrations') && sql.includes('bm.id AS manager_relationship_id')) {
                return { rows: [{ id: 'reg-1', business_id: 'biz-1', status: 'PENDING', display_name: 'Green Market' }] };
            }
            if (sql.includes('FROM store_hub_business_verification_documents')) return { rows: [{ id: 'doc-1', document_type: 'GOVERNMENT_ID_FRONT' }] };
            if (sql.includes('u.name AS registrant_name')) {
                return { rows: [{ id: 'reg-1', business_id: 'biz-1', status: 'PENDING', display_name: 'Green Market', registrant_name: 'Manager' }] };
            }
            return { rows: [] };
        },
    };
    const { StoreHubRegistrationRepository } = require('../../repositories/StoreHubRegistrationRepository.cjs');
    const repository = new StoreHubRegistrationRepository({ db, uuid: () => 'unused' });
    const service = new StoreHubRegistrationService({ repository, uuid: () => 'unused' });
    return { service, queries };
}

test('getManagerRegistration loads registration and documents without an explicit client', async () => {
    const { service, queries } = createDbHarness();
    const result = await service.getManagerRegistration({ businessId: 'biz-1', userId: 'user-1' });
    assert.equal(result.registration.business_id, 'biz-1');
    assert.equal(result.documents.length, 1);
    assert.ok(queries.some((sql) => sql.includes('store_hub_business_verification_documents')));
});

test('getAdminRegistration loads registration and documents without an explicit client', async () => {
    const { service } = createDbHarness();
    const result = await service.getAdminRegistration('biz-1');
    assert.equal(result.registration.business_id, 'biz-1');
    assert.equal(result.documents.length, 1);
});
