'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createRequireLegacySellerOnly, createRequireStoreHubRole } = require('../storeHubAccess.cjs');

function response() {
    return {
        statusCode: 200,
        body: null,
        status(code) { this.statusCode = code; return this; },
        json(body) { this.body = body; return this; },
    };
}

test('legacy-only access rejects a Store Hub token before reaching the route', async () => {
    let nextCalled = false;
    const res = response();
    const guard = createRequireLegacySellerOnly({ businessRepository: { hasStoreHubRelationshipForUser: async () => false } });

    await guard({ authTokenPayload: { storeHub: true }, user: { id: 'seller-1' } }, res, () => { nextCalled = true; });

    assert.equal(res.statusCode, 403);
    assert.equal(nextCalled, false);
});

test('legacy-only access rejects a server-resolved Store Hub relationship without a Store Hub token claim', async () => {
    let nextCalled = false;
    const res = response();
    const guard = createRequireLegacySellerOnly({ businessRepository: { hasStoreHubRelationshipForUser: async () => true } });

    await guard({ authTokenPayload: {}, user: { id: 'seller-1' } }, res, () => { nextCalled = true; });

    assert.equal(res.statusCode, 403);
    assert.equal(nextCalled, false);
});

test('legacy-only access preserves pre-migration legacy behavior when Store Hub tables are absent', async () => {
    let nextCalled = false;
    const res = response();
    const error = Object.assign(new Error('table missing'), { code: '42P01' });
    const guard = createRequireLegacySellerOnly({ businessRepository: { hasStoreHubRelationshipForUser: async () => { throw error; } } });

    await guard({ authTokenPayload: {}, user: { id: 'legacy-seller-1' } }, res, () => { nextCalled = true; });

    assert.equal(nextCalled, true);
    assert.equal(res.statusCode, 200);
});

test('legacy-only access fails closed on unexpected relationship lookup errors', async () => {
    let nextCalled = false;
    const res = response();
    const error = Object.assign(new Error('database unavailable'), { code: '08006' });
    const guard = createRequireLegacySellerOnly({ businessRepository: { hasStoreHubRelationshipForUser: async () => { throw error; } } });

    await guard({ authTokenPayload: {}, user: { id: 'seller-1' } }, res, () => { nextCalled = true; });

    assert.equal(res.statusCode, 500);
    assert.equal(nextCalled, false);
});

test('seller route predicate allows only the active operational Store Hub Seller relationship', async () => {
    let nextCalled = false;
    const res = response();
    const context = {
        relationshipId: 'seller-link-1', businessId: 'business-1', businessName: 'Green Market',
        relationshipType: 'SELLER', businessStatus: 'ACTIVE', businessVerificationStatus: 'VERIFIED',
        accessMode: 'OPERATIONAL', sellerAccountId: null,
    };
    const guard = createRequireStoreHubRole({
        resolveStoreHubRelationship: async (userId) => {
            assert.equal(userId, 'seller-1');
            return context;
        },
        getUserById: async () => ({ id: 'seller-1', deleted_at: null }),
    })('SELLER');
    const req = { user: { id: 'seller-1' }, authTokenPayload: { storeHub: true, businessId: 'attacker-business' } };

    await guard(req, res, () => { nextCalled = true; });

    assert.equal(nextCalled, true);
    assert.equal(req.currentBusiness.business_id, 'business-1');
    assert.equal(req.currentBusiness.membership_role, 'SELLER');
});

for (const role of ['MANAGER', 'DELIVERY_WORKER']) {
    test(`seller route predicate denies the ${role} relationship`, async () => {
        let nextCalled = false;
        const res = response();
        const guard = createRequireStoreHubRole({
            resolveStoreHubRelationship: async () => ({ relationshipType: role, accessMode: 'OPERATIONAL' }),
            getUserById: async () => ({ id: 'user-1', deleted_at: null }),
        })('SELLER');

        await guard({ user: { id: 'user-1' }, authTokenPayload: { storeHub: true } }, res, () => { nextCalled = true; });

        assert.equal(res.statusCode, 403);
        assert.equal(nextCalled, false);
    });
}

test('seller route predicate denies non-operational business contexts', async () => {
    let nextCalled = false;
    const res = response();
    const guard = createRequireStoreHubRole({
        resolveStoreHubRelationship: async () => ({ relationshipType: 'SELLER', accessMode: 'SETUP_ONLY' }),
        getUserById: async () => ({ id: 'seller-1', deleted_at: null }),
    })('SELLER');

    await guard({ user: { id: 'seller-1' }, authTokenPayload: { storeHub: true } }, res, () => { nextCalled = true; });

    assert.equal(res.statusCode, 403);
    assert.equal(nextCalled, false);
});
