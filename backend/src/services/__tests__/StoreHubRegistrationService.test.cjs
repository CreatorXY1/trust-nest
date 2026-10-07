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
    city: 'Davao City',
    region: 'Davao del Sur',
    postalCode: '8000',
    country: 'Philippines',
    businessContactNumber: '+63821234567',
    businessEmail: 'hello@greenmarket.example',
    websiteSocial: '',
};

function createHarness({ user, prior = null, active = false } = {}) {
    const calls = [];
    let userRow = user ?? {
        id: 'manager-user', email: 'manager@example.test',
        email_verification_status: 'VERIFIED', email_verified_at: new Date(), deleted_at: null,
    };
    const repository = {
        withTransaction: async (work) => work({}),
        lockRegistrantsIdentity: async () => userRow,
        findByIdempotency: async () => prior,
        hasActiveRelationship: async () => active,
        createPendingBusiness: async (data) => { calls.push(['business', data]); return { id: data.businessId, display_name: data.displayName, verification_status: 'PENDING' }; },
        createInitialManager: async (data) => { calls.push(['manager', data]); return { id: data.relationshipId, ...data }; },
        createRegistration: async (data) => { calls.push(['registration', data]); return { id: data.registrationId, status: 'PENDING' }; },
        writeAudit: async (data) => { calls.push(['audit', data]); },
    };
    const service = new StoreHubRegistrationService({ repository, uuid: (() => { let n = 0; return () => `id-${++n}`; })() });
    return { service, calls };
}

test('registration creates one pending business and initial Manager in the transaction and audits it', async () => {
    const { service, calls } = createHarness();
    const result = await service.register({ userId: 'manager-user', body: validBody, idempotencyKey: 'register-0001' });

    assert.equal(result.businessName, 'Green Market');
    assert.equal(result.businessVerificationStatus, 'PENDING');
    assert.equal(result.accessMode, 'SETUP_ONLY');
    assert.deepEqual(calls.map(([type]) => type), ['business', 'manager', 'registration', 'audit']);
    assert.equal(calls[1][1].businessId, calls[0][1].businessId);
    assert.equal(calls[1][1].userId, 'manager-user');
    assert.equal(calls[3][1].action, 'BUSINESS_REGISTRATION_CREATED');
});

test('identical retry returns the existing registration without a second business or Manager', async () => {
    const { service, calls } = createHarness();
    const requestHash = require('node:crypto').createHash('sha256').update(JSON.stringify({
        displayName: 'Green Market', legalName: 'Green Market Davao Inc.', businessType: 'CORPORATION',
        address: '123 Market Road', barangay: 'Poblacion', city: 'Davao City', region: 'Davao del Sur',
        postalCode: '8000', country: 'Philippines', contactNumber: '+63821234567',
        businessEmail: 'hello@greenmarket.example', website: null,
    })).digest('hex');
    const replayHarness = createHarness({ prior: {
        id: 'registration-existing', business_id: 'business-existing', request_hash: requestHash,
        status: 'PENDING', display_name: 'Green Market', verification_status: 'PENDING',
        manager_relationship_id: 'manager-existing',
    } });
    const result = await replayHarness.service.register({ userId: 'manager-user', body: validBody, idempotencyKey: 'register-0001' });

    assert.equal(result.replayed, true);
    assert.equal(result.businessId, 'business-existing');
    assert.equal(replayHarness.calls.length, 0);
    assert.equal(calls.length, 0);
});

test('same idempotency key with changed registration details is rejected', async () => {
    const requestHash = require('node:crypto').createHash('sha256').update(JSON.stringify({ different: true })).digest('hex');
    const { service, calls } = createHarness({ prior: { request_hash: requestHash } });
    await assert.rejects(
        () => service.register({ userId: 'manager-user', body: validBody, idempotencyKey: 'register-0001' }),
        (error) => error.status === 409
    );
    assert.equal(calls.length, 0);
});

test('unverified identity and active Store Hub relationships cannot register another shop', async () => {
    const unverified = createHarness({ user: {
        id: 'manager-user', email: 'manager@example.test', email_verification_status: 'PENDING',
    } });
    await assert.rejects(
        () => unverified.service.register({ userId: 'manager-user', body: validBody, idempotencyKey: 'register-0001' }),
        (error) => error.status === 403
    );

    const active = createHarness({ active: true });
    await assert.rejects(
        () => active.service.register({ userId: 'manager-user', body: validBody, idempotencyKey: 'register-0001' }),
        (error) => error.status === 409
    );
});

test('registration rejects a business outside the current Davao City service area', async () => {
    const { service, calls } = createHarness();
    await assert.rejects(
        () => service.register({ userId: 'manager-user', body: { ...validBody, city: 'Tagum City' }, idempotencyKey: 'register-0001' }),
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
