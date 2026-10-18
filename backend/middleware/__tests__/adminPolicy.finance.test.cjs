'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
    CANONICAL_MODULES,
    CANONICAL_POLICY,
    computeEffectivePermissions,
    computeEffectiveModules,
} = require('../adminPolicy.cjs');
const { requirePermissionCheck } = require('../auth.cjs');

describe('Priority 6: Finance Payout Reviewer & Escrow Release Scope', () => {
    describe('Canonical Policy for FINANCE_AND_ESCROW', () => {
        it('assigns payments module to FINANCE_AND_ESCROW', () => {
            assert.ok(CANONICAL_MODULES.FINANCE_AND_ESCROW.includes('payments'));
            assert.ok(!CANONICAL_MODULES.STORE_HUB_AND_ACCOUNT_OPERATIONS.includes('payments'));
            assert.ok(!CANONICAL_MODULES.TRUST_SAFETY_AND_RESOLUTION.includes('payments'));
        });

        it('grants escrow.release AND store_hub.payout_destinations.review to TEAM_MEMBER in FINANCE_AND_ESCROW', () => {
            const memberPerms = CANONICAL_POLICY.FINANCE_AND_ESCROW.TEAM_MEMBER;
            assert.ok(
                memberPerms.includes('escrow.release'),
                'TEAM_MEMBER in FINANCE_AND_ESCROW must possess authority to release funds (escrow.release)'
            );
            assert.ok(
                memberPerms.includes('store_hub.payout_destinations.view'),
                'TEAM_MEMBER must possess store_hub.payout_destinations.view'
            );
            assert.ok(
                memberPerms.includes('store_hub.payout_destinations.review'),
                'TEAM_MEMBER must possess store_hub.payout_destinations.review'
            );
            assert.ok(
                memberPerms.includes('escrow.freeze'),
                'TEAM_MEMBER must possess escrow.freeze'
            );
        });

        it('does NOT grant higher-tier refund or adjustment actions to TEAM_MEMBER', () => {
            const memberPerms = CANONICAL_POLICY.FINANCE_AND_ESCROW.TEAM_MEMBER;
            assert.strictEqual(memberPerms.includes('escrow.refund'), false);
            assert.strictEqual(memberPerms.includes('escrow.partial_refund'), false);
            assert.strictEqual(memberPerms.includes('escrow.adjustment'), false);
            assert.strictEqual(memberPerms.includes('admin.enrollment.provision'), false);
        });

        it('grants full escrow suite and team management to TEAM_LEADER in FINANCE_AND_ESCROW', () => {
            const leaderPerms = CANONICAL_POLICY.FINANCE_AND_ESCROW.TEAM_LEADER;
            assert.ok(leaderPerms.includes('escrow.release'));
            assert.ok(leaderPerms.includes('escrow.freeze'));
            assert.ok(leaderPerms.includes('escrow.refund'));
            assert.ok(leaderPerms.includes('escrow.partial_refund'));
            assert.ok(leaderPerms.includes('escrow.adjustment'));
            assert.ok(leaderPerms.includes('store_hub.payout_destinations.view'));
            assert.ok(leaderPerms.includes('store_hub.payout_destinations.review'));
            assert.ok(leaderPerms.includes('admin_team.view'));
            assert.ok(leaderPerms.includes('admin.enrollment.provision'));
        });

        it('strictly denies escrow.release to all non-FINANCE_AND_ESCROW teams', () => {
            const allTeams = Object.keys(CANONICAL_POLICY);
            for (const team of allTeams) {
                if (team === 'FINANCE_AND_ESCROW') continue;
                for (const role of Object.keys(CANONICAL_POLICY[team])) {
                    const permissions = CANONICAL_POLICY[team][role];
                    assert.strictEqual(
                        permissions.includes('escrow.release'),
                        false,
                        `Team ${team} role ${role} must NOT hold escrow.release`
                    );
                }
            }
        });
    });

    describe('Canonical Policy for STORE_HUB_AND_ACCOUNT_OPERATIONS', () => {
        it('grants SHAO governed case docket and RFI access without case grant management', () => {
            const memberPerms = CANONICAL_POLICY.STORE_HUB_AND_ACCOUNT_OPERATIONS.TEAM_MEMBER;
            const leaderPerms = CANONICAL_POLICY.STORE_HUB_AND_ACCOUNT_OPERATIONS.TEAM_LEADER;
            assert.ok(CANONICAL_MODULES.STORE_HUB_AND_ACCOUNT_OPERATIONS.includes('cases'));
            for (const permission of ['cases.docket.view', 'cases.rfi.create', 'cases.rfi.view', 'cases.rfi.respond', 'cases.rfi.resolve']) {
                assert.ok(memberPerms.includes(permission), `SHAO TEAM_MEMBER must possess ${permission}`);
                assert.ok(leaderPerms.includes(permission), `SHAO TEAM_LEADER must possess ${permission}`);
            }
            assert.ok(!leaderPerms.includes('cases.grant.manage'), 'SHAO does not own cases or manage cross-team grants');
            assert.ok(leaderPerms.includes('store_hub.business_incident.manage'));
            assert.ok(computeEffectiveModules([], 'STORE_HUB_AND_ACCOUNT_OPERATIONS', 'TEAM_MEMBER').includes('cases'));
        });
    });

    describe('computeEffectivePermissions for Finance & Escrow', () => {
        it('preserves escrow.release for FINANCE_AND_ESCROW TEAM_MEMBER when granted', () => {
            const granted = [
                'dashboard.view',
                'payments.view',
                'escrow.freeze',
                'escrow.release',
                'store_hub.payout_destinations.view',
                'store_hub.payout_destinations.review',
            ];
            const effective = computeEffectivePermissions(granted, 'FINANCE_AND_ESCROW', 'TEAM_MEMBER');
            assert.ok(effective.includes('escrow.release'));
            assert.ok(effective.includes('store_hub.payout_destinations.review'));
            assert.ok(effective.includes('escrow.freeze'));
        });

        it('strips escrow.refund from FINANCE_AND_ESCROW TEAM_MEMBER even if present in raw assignment row', () => {
            const grantedWithIllegalRefund = [
                'dashboard.view',
                'payments.view',
                'escrow.release',
                'escrow.refund', // Forged / unauthorized for TEAM_MEMBER
            ];
            const effective = computeEffectivePermissions(grantedWithIllegalRefund, 'FINANCE_AND_ESCROW', 'TEAM_MEMBER');
            assert.ok(effective.includes('escrow.release'));
            assert.strictEqual(effective.includes('escrow.refund'), false, 'escrow.refund must be stripped for TEAM_MEMBER');
        });

        it('rejects permissions for the retired Fulfillment & Logistics team', () => {
            const injected = ['orders.view', 'orders.update_status', 'escrow.release'];
            const effective = computeEffectivePermissions(injected, 'FULFILLMENT_AND_LOGISTICS', 'TEAM_LEADER');
            assert.deepEqual(effective, []);
        });
    });

    describe('Admin Catalog & Workforce Scope Guardrails (C-11 & C-07)', () => {
        it('confirms no Admin team possesses Store Hub catalog moderation authority', () => {
            const allTeams = Object.keys(CANONICAL_POLICY);
            for (const team of allTeams) {
                for (const role of Object.keys(CANONICAL_POLICY[team])) {
                    const perms = CANONICAL_POLICY[team][role];
                    const catalogModeration = perms.filter((p) => p.startsWith('store_hub.catalog.'));
                    assert.deepEqual(
                        catalogModeration,
                        [],
                        `No admin team should hold store_hub.catalog.* permissions, but ${team} ${role} has ${catalogModeration.join(', ')}`
                    );
                }
            }
        });

        it('confirms no Admin team possesses Store Hub employee workforce override authority', () => {
            const allTeams = Object.keys(CANONICAL_POLICY);
            for (const team of allTeams) {
                for (const role of Object.keys(CANONICAL_POLICY[team])) {
                    const perms = CANONICAL_POLICY[team][role];
                    const workforceOverrides = perms.filter((p) => p.startsWith('store_hub.workforce.'));
                    assert.deepEqual(
                        workforceOverrides,
                        [],
                        `No admin team should hold store_hub.workforce.* permissions, but ${team} ${role} has ${workforceOverrides.join(', ')}`
                    );
                }
            }
        });
    });
});
