/**
 * Cross-Portal Authorization: Store Hub identities are never Buyers
 *
 * Regression coverage for the cross-portal authentication bug where a
 * Store Hub Manager / Seller / Delivery session could use Buyer Portal
 * functionality simply because `users.role` still held the `buyer` value
 * from the person's original buyer account.
 *
 * Invariants verified here (server-side — no frontend involved):
 *   1. `auth` resolves Store Hub ownership from the database relationship
 *      (business_memberships / delivery_worker_memberships), not the URL,
 *      localStorage, or the role column.
 *   2. `requireBuyerAccount` fails closed for any Store Hub identity, even
 *      when the account's role column says `buyer`.
 *   3. `requireRoles('buyer')` never grants access to a Store Hub identity.
 *   4. A legitimate Buyer account is unaffected by the isolation checks.
 */

import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const {
    auth,
    requireBuyerAccount,
    requireRoles,
    signToken,
} = require('../../../backend/middleware/auth.cjs');
const { db } = require('../../../backend/db.cjs');

function responseDouble() {
    const res = {
        statusCode: 200,
        body: null,
        status(code) {
            res.statusCode = code;
            return res;
        },
        json(payload) {
            res.body = payload;
            return res;
        },
    };
    return res;
}

function accountRow(overrides = {}) {
    return {
        id: 'staff-1',
        name: 'Store Staff',
        email: 'staff@biz.example',
        // The screenshot scenario: a business Manager who registered the
        // business from an existing buyer account keeps role = 'buyer'.
        role: 'buyer',
        admin_role: null,
        admin_employee_id: null,
        admin_department: null,
        seller_type: null,
        seller_can_sell: false,
        deletion_scheduled_for: null,
        deleted_at: null,
        ...overrides,
    };
}

/**
 * Mock the two queries the `auth` middleware performs:
 *   1. account lookup               → `FROM users`
 *   2. Store Hub relationship probe → `business_memberships` EXISTS query
 */
function spyAuthDb({ account = accountRow(), storeHubRelationship = false, relationshipError = null } = {}) {
    const capturedSql = [];
    const spy = vi.spyOn(db, 'query').mockImplementation(async (sql) => {
        const text = String(sql);
        capturedSql.push(text);
        if (text.includes('FROM users')) {
            return { rows: account ? [account] : [] };
        }
        if (text.includes('business_memberships')) {
            if (relationshipError) throw relationshipError;
            return { rows: [{ has_store_hub_relationship: storeHubRelationship }] };
        }
        return { rows: [] };
    });
    return { spy, capturedSql };
}

function authRequest(token) {
    return {
        headers: { authorization: `Bearer ${token}` },
        method: 'GET',
        originalUrl: '/api/addresses',
    };
}

describe('Store Hub → Buyer Portal authorization isolation (backend)', () => {
    describe('auth middleware: Store Hub relationship resolution', () => {
        it('flags a business relationship (Manager/Seller) from the database, not the role column', async () => {
            const token = signToken({ id: 'staff-1', email: 'staff@biz.example', role: 'buyer' });
            const { spy, capturedSql } = spyAuthDb({ storeHubRelationship: true });
            const req = authRequest(token);
            const res = responseDouble();
            const next = vi.fn();

            try {
                await auth(req, res, next);
            } finally {
                spy.mockRestore();
            }

            expect(next).toHaveBeenCalledOnce();
            expect(req.hasStoreHubRelationship).toBe(true);
            // The probe covers BOTH Store Hub relationship tables.
            const probe = capturedSql.find((text) => text.includes('business_memberships'));
            expect(probe).toBeDefined();
            expect(probe).toContain('delivery_worker_memberships');
            expect(probe).toContain('authority_model');
        });

        it('leaves the flag false for a legitimate Buyer with no Store Hub relationship', async () => {
            const token = signToken({ id: 'buyer-1', email: 'buyer@example.test', role: 'buyer' });
            const { spy } = spyAuthDb({ account: accountRow({ id: 'buyer-1', email: 'buyer@example.test' }), storeHubRelationship: false });
            const req = authRequest(token);
            const res = responseDouble();
            const next = vi.fn();

            try {
                await auth(req, res, next);
            } finally {
                spy.mockRestore();
            }

            expect(next).toHaveBeenCalledOnce();
            expect(req.hasStoreHubRelationship).toBe(false);
        });

        it('flags the session from the storeHub JWT claim even when the relationship probe fails closed', async () => {
            const token = signToken(
                { id: 'staff-1', email: 'staff@biz.example', role: 'seller' },
                { storeHub: true, storeHubRelationshipId: 'rel-1', storeHubBusinessId: 'biz-1', storeHubRelationshipType: 'MANAGER' }
            );
            const { spy } = spyAuthDb({ relationshipError: Object.assign(new Error('relation does not exist'), { code: '42P01' }) });
            const req = authRequest(token);
            const res = responseDouble();
            const next = vi.fn();

            try {
                await auth(req, res, next);
            } finally {
                spy.mockRestore();
            }

            expect(next).toHaveBeenCalledOnce();
            expect(req.hasStoreHubRelationship).toBe(true);
        });
    });

    describe('requireBuyerAccount: fails closed for Store Hub identities', () => {
        it('rejects a Manager whose users.role column still says "buyer" (403 STORE_HUB_ACCOUNT_BLOCKED)', () => {
            const req = {
                user: accountRow({ role: 'buyer' }),
                hasStoreHubRelationship: true,
            };
            const res = responseDouble();
            const next = vi.fn();

            requireBuyerAccount(req, res, next);

            expect(next).not.toHaveBeenCalled();
            expect(res.statusCode).toBe(403);
            expect(res.body.code).toBe('STORE_HUB_ACCOUNT_BLOCKED');
        });

        it('rejects on the storeHub JWT claim alone when the relationship lookup was unavailable', () => {
            const req = {
                user: accountRow({ role: 'seller' }),
                authTokenPayload: { id: 'staff-1', storeHub: true },
                // hasStoreHubRelationship intentionally undefined
            };
            const res = responseDouble();
            const next = vi.fn();

            requireBuyerAccount(req, res, next);

            expect(next).not.toHaveBeenCalled();
            expect(res.statusCode).toBe(403);
            expect(res.body.code).toBe('STORE_HUB_ACCOUNT_BLOCKED');
        });

        it('rejects a Delivery worker relationship as well', () => {
            const req = {
                user: accountRow({ role: 'buyer' }),
                hasStoreHubRelationship: true,
                authTokenPayload: { id: 'staff-1', storeHub: true, storeHubRelationshipType: 'DELIVERY_WORKER' },
            };
            const res = responseDouble();
            const next = vi.fn();

            requireBuyerAccount(req, res, next);

            expect(next).not.toHaveBeenCalled();
            expect(res.statusCode).toBe(403);
        });

        it('still allows a legitimate Buyer account with no Store Hub relationship', () => {
            const req = {
                user: accountRow({ id: 'buyer-1', email: 'buyer@example.test', role: 'buyer' }),
                hasStoreHubRelationship: false,
            };
            const res = responseDouble();
            const next = vi.fn();

            requireBuyerAccount(req, res, next);

            expect(next).toHaveBeenCalledOnce();
            expect(res.statusCode).toBe(200);
        });

        it('still requires authentication', () => {
            const req = {};
            const res = responseDouble();
            const next = vi.fn();

            requireBuyerAccount(req, res, next);

            expect(next).not.toHaveBeenCalled();
            expect(res.statusCode).toBe(401);
        });
    });

    describe('requireRoles: buyer role never applies to Store Hub identities', () => {
        it('rejects requireRoles("buyer") for a relationship-backed Store Hub account with role "buyer"', () => {
            const req = {
                user: accountRow({ role: 'buyer' }),
                hasStoreHubRelationship: true,
            };
            const res = responseDouble();
            const next = vi.fn();

            requireRoles('buyer')(req, res, next);

            expect(next).not.toHaveBeenCalled();
            expect(res.statusCode).toBe(403);
        });

        it('rejects requireRoles("buyer") for a storeHub-claimed session', () => {
            const req = {
                user: accountRow({ role: 'buyer' }),
                authTokenPayload: { id: 'staff-1', storeHub: true },
            };
            const res = responseDouble();
            const next = vi.fn();

            requireRoles('buyer')(req, res, next);

            expect(next).not.toHaveBeenCalled();
            expect(res.statusCode).toBe(403);
        });

        it('still grants requireRoles("buyer") to a genuine Buyer', () => {
            const req = {
                user: accountRow({ id: 'buyer-1', role: 'buyer' }),
                hasStoreHubRelationship: false,
            };
            const res = responseDouble();
            const next = vi.fn();

            requireRoles('buyer')(req, res, next);

            expect(next).toHaveBeenCalledOnce();
            expect(res.statusCode).toBe(200);
        });
    });

    describe('Test 5 — direct API access with Store Hub sessions (auth → requireBuyerAccount chain)', () => {
        it.each([
            ['Manager (business_memberships)', 'MANAGER'],
            ['Seller (business_memberships)', 'SELLER'],
            ['Delivery (delivery_worker_memberships)', 'DELIVERY_WORKER'],
        ])('%s session is rejected end-to-end on a Buyer-only endpoint', async (_label, relationshipType) => {
            const token = signToken(
                { id: 'staff-1', email: 'staff@biz.example', role: 'buyer' },
                {
                    storeHub: true,
                    storeHubRelationshipId: 'rel-1',
                    storeHubBusinessId: 'biz-1',
                    storeHubRelationshipType: relationshipType,
                }
            );
            const { spy } = spyAuthDb({ storeHubRelationship: true });
            const req = authRequest(token);
            const res = responseDouble();
            const next = vi.fn();

            try {
                await auth(req, res, next);
                expect(next).toHaveBeenCalledOnce();
                expect(req.hasStoreHubRelationship).toBe(true);

                // Second stage: the Buyer-only authorization gate that
                // protects /api/addresses, /api/orders, /api/cart,
                // /api/feedback, /api/messages, payments, and disputes.
                const buyerRes = responseDouble();
                const buyerNext = vi.fn();
                requireBuyerAccount(req, buyerRes, buyerNext);

                expect(buyerNext).not.toHaveBeenCalled();
                expect(buyerRes.statusCode).toBe(403);
                expect(buyerRes.body.code).toBe('STORE_HUB_ACCOUNT_BLOCKED');
            } finally {
                spy.mockRestore();
            }
        });
    });
});
