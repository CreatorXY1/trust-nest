'use strict';

// Canonical administrative policy is intentionally database-independent. The
// request middleware resolves assignment state; effective permissions are
// bounded by this policy, with canonical grants for the singleton PA role.
const CANONICAL_MODULES = {
    // Admin Team is a governed workforce surface available only to roles that
    // also carry the explicit admin_team.* permission in CANONICAL_POLICY.
    FULFILLMENT_AND_LOGISTICS: ['orders', 'logistics', 'dashboard', 'admin_team', 'cases'],
    TRUST_SAFETY_AND_RESOLUTION: ['disputes', 'buyer_support', 'store_hub_recovery', 'dashboard', 'admin_team', 'cases'],
    MARKETPLACE_AND_CATALOG: ['sellers', 'products', 'dashboard', 'admin_team', 'cases'],
    STORE_HUB_AND_ACCOUNT_OPERATIONS: ['store_hub', 'users', 'dashboard', 'admin_team', 'cases'],
    FINANCE_AND_ESCROW: ['payments', 'dashboard', 'admin_team', 'cases'],
    PLATFORM_GOVERNANCE: [
        'admin_team',
        'dashboard',
        'platform_governance',
        'risk_review',
        'cases',
    ],
};

const CANONICAL_POLICY = {
    FULFILLMENT_AND_LOGISTICS: {
        TEAM_MEMBER: [
            'dashboard.view',
            'orders.view',
            'orders.update_status',
            'logistics.view',
            'logistics.update',
            'cases.docket.view',
            'cases.rfi.create',
            'cases.rfi.view',
            'cases.rfi.respond',
            'cases.rfi.resolve',
        ],
        TEAM_LEADER: [
            'dashboard.view',
            'orders.view',
            'orders.update_status',
            'logistics.view',
            'logistics.update',
            'admin_team.view',
            'admin.invite.generate',
            'admin.invite.revoke',
            'admin.enrollment.provision',
            'admin.enrollment.revoke',
            'cases.docket.view',
            'cases.rfi.create',
            'cases.rfi.view',
            'cases.rfi.respond',
            'cases.rfi.resolve',
            'cases.grant.manage',
        ],
    },
    TRUST_SAFETY_AND_RESOLUTION: {
        TEAM_MEMBER: [
            'dashboard.view',
            'disputes.view',
            'disputes.update_status',
            'buyer_support.view',
            'storehub.manager_recovery.view',
            'storehub.manager_recovery.decide',
            'cases.docket.view',
            'cases.rfi.create',
            'cases.rfi.view',
            'cases.rfi.respond',
            'cases.rfi.resolve',
        ],
        TEAM_LEADER: [
            'dashboard.view',
            'disputes.view',
            'disputes.update_status',
            'buyer_support.view',
            'storehub.manager_recovery.view',
            'storehub.manager_recovery.decide',
            'disputes.resolve',
            'disputes.resolve_appeal',
            'admin_team.view',
            'admin.invite.generate',
            'admin.invite.revoke',
            'admin.enrollment.provision',
            'admin.enrollment.revoke',
            'cases.docket.view',
            'cases.rfi.create',
            'cases.rfi.view',
            'cases.rfi.respond',
            'cases.rfi.resolve',
            'cases.grant.manage',
        ],
    },
    MARKETPLACE_AND_CATALOG: {
        TEAM_MEMBER: [
            'dashboard.view',
            'sellers.view',
            'sellers.review_verification',
            'sellers.record_action',
            'products.view',
            'products.review',
            'cases.docket.view',
            'cases.rfi.create',
            'cases.rfi.view',
            'cases.rfi.respond',
            'cases.rfi.resolve',
        ],
        TEAM_LEADER: [
            'dashboard.view',
            'sellers.view',
            'sellers.review_verification',
            'sellers.record_action',
            'products.view',
            'products.review',
            'sellers.suspend_verification',
            'sellers.reinstate_verification',
            'sellers.update_approval',
            'admin_team.view',
            'admin.invite.generate',
            'admin.invite.revoke',
            'admin.enrollment.provision',
            'admin.enrollment.revoke',
            'cases.docket.view',
            'cases.rfi.create',
            'cases.rfi.view',
            'cases.rfi.respond',
            'cases.rfi.resolve',
            'cases.grant.manage',
        ],
    },
    STORE_HUB_AND_ACCOUNT_OPERATIONS: {
        TEAM_MEMBER: [
            'dashboard.view', 'users.view', 'users.verify',
            'store_hub.business_verification.view', 'store_hub.business_verification.review',
            'store_hub.account_transitions.view', 'store_hub.account_transitions.intake',
            'store_hub.account_transitions.decide',
            'cases.docket.view', 'cases.rfi.create', 'cases.rfi.view', 'cases.rfi.respond', 'cases.rfi.resolve',
        ],
        TEAM_LEADER: [
            'dashboard.view', 'users.view', 'users.verify', 'users.manage_accounts',
            'store_hub.business_verification.view', 'store_hub.business_verification.review',
            'store_hub.account_transitions.view', 'store_hub.account_transitions.intake',
            'store_hub.account_transitions.decide', 'store_hub.account_transitions.appeal',
            'admin_team.view', 'admin.invite.generate', 'admin.invite.revoke',
            'admin.enrollment.provision', 'admin.enrollment.revoke',
            'cases.docket.view', 'cases.rfi.create', 'cases.rfi.view', 'cases.rfi.respond',
            'cases.rfi.resolve', 'cases.grant.manage',
        ],
    },
    FINANCE_AND_ESCROW: {
        TEAM_MEMBER: [
            'dashboard.view',
            'payments.view',
            'store_hub.payout_destinations.view',
            'store_hub.payout_destinations.review',
            'escrow.freeze',
            'escrow.release',
            'cases.docket.view',
            'cases.rfi.create',
            'cases.rfi.view',
            'cases.rfi.respond',
            'cases.rfi.resolve',
        ],
        TEAM_LEADER: [
            'dashboard.view',
            'payments.view',
            'store_hub.payout_destinations.view',
            'store_hub.payout_destinations.review',
            'escrow.freeze',
            'escrow.release',
            'escrow.refund',
            'escrow.partial_refund',
            'escrow.adjustment',
            'escrow.settings.update',
            'cases.docket.view',
            'cases.rfi.create',
            'cases.rfi.view',
            'cases.rfi.respond',
            'cases.rfi.resolve',
            'cases.grant.manage',
            'admin_team.view',
            'admin.invite.generate',
            'admin.invite.revoke',
            'admin.enrollment.provision',
            'admin.enrollment.revoke',
        ],
    },
    PLATFORM_GOVERNANCE: {
        TEAM_MEMBER: [
            'dashboard.view',
            'cases.docket.view',
            'cases.rfi.view',
        ],
        TEAM_LEADER: [
            'dashboard.view',
            'admin_team.view',
            'admin.invite.generate',
            'admin.invite.revoke',
            'admin.enrollment.provision',
            'admin.enrollment.revoke',
            'cases.docket.view',
            'cases.rfi.view',
        ],
        PLATFORM_ADMINISTRATOR: [
            'dashboard.view',
            'admin_team.view',
            'admin.invite.generate',
            'admin.invite.revoke',
            'admin.enrollment.provision',
            'admin.enrollment.revoke',
            'admin.assignment.manage',
            'cases.docket.view',
            'cases.rfi.view',
            'cases.grant.manage',
        ],
    },
};

function computeEffectivePermissions(grantedPermissions = [], team, functionalRole) {
    const policy = CANONICAL_POLICY[team]?.[functionalRole] || [];
    // Platform Administrator is the singleton governance role. Older
    // assignments may predate the canonical permission set, so keep this
    // role's effective access aligned with its canonical policy at runtime.
    if (team === 'PLATFORM_GOVERNANCE' && functionalRole === 'PLATFORM_ADMINISTRATOR') {
        return [...policy];
    }

    let granted = grantedPermissions;
    if (typeof granted === 'string') {
        try {
            granted = JSON.parse(granted);
        } catch {
            granted = [];
        }
    }
    if (!Array.isArray(granted)) {
        granted = [];
    }
    const grantedSet = new Set(granted);
    return policy.filter((permission) => grantedSet.has(permission));
}

function computeEffectiveModules(assignedModules = [], team, functionalRole) {
    const canonical = CANONICAL_MODULES[team] || [];
    const canonicalSet = new Set(canonical);
    const assigned = Array.isArray(assignedModules) ? assignedModules : [];
    const effective = assigned.filter((moduleId) => canonicalSet.has(moduleId));
    const rolePermissions = CANONICAL_POLICY[team]?.[functionalRole] || [];

    if (canonicalSet.has('dashboard') && rolePermissions.includes('dashboard.view') && !effective.includes('dashboard')) {
        effective.push('dashboard');
    }

    // Existing Job 2.6 assignments may store admin_team.view without the
    // derived module value. Preserve that governed capability while keeping
    // TEAM_MEMBER denied by the permission gate.
    if (
        canonicalSet.has('admin_team') &&
        CANONICAL_POLICY[team]?.[functionalRole]?.includes('admin_team.view') &&
        !effective.includes('admin_team')
    ) {
        effective.push('admin_team');
    }

    return effective;
}

module.exports = {
    CANONICAL_MODULES,
    CANONICAL_POLICY,
    computeEffectivePermissions,
    computeEffectiveModules,
};
