'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
    CANONICAL_MODULES,
    CANONICAL_POLICY,
    computeEffectiveModules,
    computeEffectivePermissions,
} = require('../backend/middleware/adminPolicy.cjs');
assert.deepEqual(
    computeEffectivePermissions(
        ['admin.assignment.manage', 'orders.view', 'escrow.release', 'forged.permission'],
        'FULFILLMENT_AND_LOGISTICS',
        'TEAM_LEADER'
    ),
    ['orders.view']
);

assert.equal(
    computeEffectivePermissions(['admin.assignment.manage', 'admin.invite.generate'], 'PLATFORM_GOVERNANCE', 'TEAM_LEADER').includes('admin.assignment.manage'),
    false
);

assert.equal(
    computeEffectivePermissions(['admin.assignment.manage'], 'PLATFORM_GOVERNANCE', 'PLATFORM_ADMINISTRATOR').includes('admin.assignment.manage'),
    true
);
assert.deepEqual(
    computeEffectivePermissions([], 'PLATFORM_GOVERNANCE', 'PLATFORM_ADMINISTRATOR'),
    CANONICAL_POLICY.PLATFORM_GOVERNANCE.PLATFORM_ADMINISTRATOR
);
assert.equal(
    computeEffectivePermissions([], 'PLATFORM_GOVERNANCE', 'PLATFORM_ADMINISTRATOR').includes('admin.enrollment.provision'),
    true
);

assert.equal(
    computeEffectiveModules(['orders', 'payments', 'admin_team'], 'FULFILLMENT_AND_LOGISTICS', 'TEAM_LEADER').includes('payments'),
    false
);
assert.equal(
    computeEffectiveModules(['orders'], 'FULFILLMENT_AND_LOGISTICS', 'TEAM_LEADER').includes('admin_team'),
    true
);
assert.equal(
    computeEffectiveModules([], 'PLATFORM_GOVERNANCE', 'PLATFORM_ADMINISTRATOR').includes('dashboard'),
    true
);
assert.equal(
    computeEffectiveModules([], 'PLATFORM_GOVERNANCE', 'TEAM_MEMBER').includes('dashboard'),
    true
);
assert.equal(
    computeEffectivePermissions(['admin_team.view', 'admin.invite.generate'], 'FULFILLMENT_AND_LOGISTICS', 'TEAM_MEMBER').length,
    0
);

const analyticsRoutes = fs.readFileSync(
    path.join(__dirname, '..', 'backend/src/routes/analytics.routes.cjs'),
    'utf8'
);
assert.match(analyticsRoutes, /requireModuleAccess\('dashboard'\),\s*requirePermissionCheck\('dashboard\.view'\)/);
assert.match(
    analyticsRoutes,
    /['"]\/api\/admin\/sellers['"][\s\S]*?requireModuleAccess\('sellers'\),\s*requirePermissionCheck\('sellers\.view',\s*'MERCHANT_AND_CATALOG'\),\s*controller\.listAdminSellers/
);

const assignmentRoutes = fs.readFileSync(
    path.join(__dirname, '..', 'backend/src/routes/adminAssignment.routes.cjs'),
    'utf8'
);
assert.match(assignmentRoutes, /app\.patch\(\s*['"]\/api\/admin\/assignments\/:id\/status/);
assert.match(assignmentRoutes, /app\.get\(\s*['"]\/api\/admin\/assignment\/me/);

console.log('PASS: Job 2.7 static governance policy and route registration checks');
