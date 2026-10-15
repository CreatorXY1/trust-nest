import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const { EnrollmentService, EnrollmentServiceError } = require('../../../backend/src/services/EnrollmentService.cjs');
const { CANONICAL_MODULES, CANONICAL_POLICY } = require('../../../backend/middleware/adminPolicy.cjs');

/**
 * Job 2.6.2 Gate 5 — Tier A: enrollment domain unit/property tests.
 * Test matrix §I.2: T1–T8 (+ T52/T60 supersession + T13/T14 authority cases).
 * Runs against an in-memory fake repository/transaction (no DB required);
 * Tier B (scripts/test-admin-enrollment-integration.cjs) re-verifies the same
 * contracts over real HTTP against a disposable PostgreSQL clone.
 */

const TL = {
  functionalRole: 'TEAM_LEADER',
  team: 'TRUST_SAFETY_AND_RESOLUTION',
  userId: 'tl-0000-0000-0000-000000000001',
};
const PA = {
  functionalRole: 'PLATFORM_ADMINISTRATOR',
  team: 'PLATFORM_GOVERNANCE',
  userId: 'pa-0000-0000-0000-000000000001',
};
const TM = {
  functionalRole: 'TEAM_MEMBER',
  team: 'TRUST_SAFETY_AND_RESOLUTION',
  userId: 'tm-0000-0000-0000-000000000001',
};

function makeHarness({ conflictRows = [], insertError = null, findById = null, revokeResult = null } = {}) {
  const calls = { conflictSelects: 0, supersedeUpdates: [], inserts: [], revokes: [] };
  const client = {
    query: async (sql, params) => {
      if (sql.includes('FROM admin_enrollments') && sql.includes('FOR UPDATE')) {
        calls.conflictSelects += 1;
        return { rows: conflictRows };
      }
      if (sql.startsWith('UPDATE admin_enrollments')) {
        calls.supersedeUpdates.push(params);
        return { rows: [] };
      }
      return { rows: [] };
    },
  };
  const repo = {
    async withTransaction(work) {
      return work(client);
    },
    async provisionEnrollment(data) {
      if (insertError) throw insertError;
      calls.inserts.push(data);
      return {
        id: 'enr-0000-0000-0000-000000000001',
        employee_id: data.employeeId,
        target_team: data.targetTeam,
        target_functional_role: data.targetFunctionalRole,
        target_modules: data.targetModules,
        target_permissions: data.targetPermissions,
        created_by: data.createdBy,
        created_by_team: data.createdByTeam,
        created_by_role: data.createdByRole,
        status: 'REDEEMABLE',
        created_at: new Date().toISOString(),
        expires_at: data.expiresAt,
        consumed_at: null,
        revoked_at: null,
      };
    },
    async findById() { return findById; },
    async revokeEnrollment(id) {
      calls.revokes.push(id);
      return revokeResult;
    },
    async listByCreator() { return []; },
    async listAll() { return []; },
    async listByTeam() { return []; },
  };
  const svc = new EnrollmentService({ enrollmentRepository: repo, db: {}, uuid: () => 'u' });
  return { svc, calls };
}

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

function conflictRow(overrides = {}) {
  return {
    id: 'enr-conflict-0000-0000-000000000001',
    employee_id: '123456',
    expires_at: new Date(Date.now() + 3600_000),
    consumed_at: null,
    revoked_at: null,
    created_by: 'someone-else',
    created_by_role: 'TEAM_LEADER',
    target_team: 'TRUST_SAFETY_AND_RESOLUTION',
    status: 'REDEEMABLE',
    ...overrides,
  };
}

describe('T1 — provision with canonical target, TL creator, own team', () => {
  it('creates the enrollment, returns a one-time 10-digit credential, and persists only its hash', async () => {
    const { svc, calls } = makeHarness();
    const { enrollment, plainCredential } = await svc.provisionEnrollment(TL, TL.userId, {
      employeeId: '123456',
      targetTeam: 'TRUST_SAFETY_AND_RESOLUTION',
      targetFunctionalRole: 'TEAM_MEMBER',
      targetModules: ['disputes', 'not-a-canonical-module'],
      targetPermissions: ['disputes.view', 'admin.enrollment.provision', 'bogus.permission'],
    });

    expect(plainCredential).toMatch(/^\d{10}$/);
    expect(enrollment.status).toBe('REDEEMABLE');

    expect(calls.inserts).toHaveLength(1);
    const persisted = calls.inserts[0];
    // hash persisted; plaintext never reaches the repository (C-18/D-8)
    expect(persisted.credentialHash).toBe(sha256(plainCredential));
    expect(persisted.credentialHash).not.toBe(plainCredential);
    expect(persisted.credentialHash).not.toContain(plainCredential);

    // INV-W canonical intersection (over-grant values never persist)
    expect(persisted.targetModules).toEqual(['disputes']);
    expect(persisted.targetPermissions).toEqual(['disputes.view']);

    // camelCase actor provenance (Gate 5 conformance — created_by_role was NULL before the fix)
    expect(persisted.createdBy).toBe(TL.userId);
    expect(persisted.createdByTeam).toBe('TRUST_SAFETY_AND_RESOLUTION');
    expect(persisted.createdByRole).toBe('TEAM_LEADER');

    // single transaction: exactly one conflict SELECT, no re-checks
    expect(calls.conflictSelects).toBe(1);
  });
});

describe('T2 — provision TL by non-PA creator', () => {
  it('rejects a Team Leader provisioning a TEAM_LEADER target with 403 FORBIDDEN_DELEGATION', async () => {
    const { svc, calls } = makeHarness();
    const err = await svc.provisionEnrollment(TL, TL.userId, {
      employeeId: '222222',
      targetTeam: 'TRUST_SAFETY_AND_RESOLUTION',
      targetFunctionalRole: 'TEAM_LEADER',
    }).catch((e) => e);
    expect(err).toBeInstanceOf(EnrollmentServiceError);
    expect(err.status).toBe(403);
    expect(err.code).toBe('FORBIDDEN_DELEGATION');
    expect(calls.inserts).toHaveLength(0);
  });

  it('control: a PA may provision a TEAM_LEADER target', async () => {
    const { svc, calls } = makeHarness();
    const { plainCredential } = await svc.provisionEnrollment(PA, PA.userId, {
      employeeId: '222223',
      targetTeam: 'TRUST_SAFETY_AND_RESOLUTION',
      targetFunctionalRole: 'TEAM_LEADER',
    });
    expect(plainCredential).toMatch(/^\d{10}$/);
    expect(calls.inserts).toHaveLength(1);
    expect(calls.inserts[0].createdByRole).toBe('PLATFORM_ADMINISTRATOR');
    expect(calls.inserts[0].targetModules).toEqual(CANONICAL_MODULES.TRUST_SAFETY_AND_RESOLUTION);
    expect(calls.inserts[0].targetPermissions).toEqual(CANONICAL_POLICY.TRUST_SAFETY_AND_RESOLUTION.TEAM_LEADER);
  });

  it('does not assign Admin Team visibility to an enrolled team member', async () => {
    const { svc, calls } = makeHarness();
    const { enrollment } = await svc.provisionEnrollment(PA, PA.userId, {
      employeeId: '123456',
      targetTeam: 'TRUST_SAFETY_AND_RESOLUTION',
      targetFunctionalRole: 'TEAM_MEMBER',
    });

    expect(calls.inserts[0].targetModules).not.toContain('admin_team');
    expect(calls.inserts[0].targetPermissions).toEqual(CANONICAL_POLICY.TRUST_SAFETY_AND_RESOLUTION.TEAM_MEMBER);
    expect(enrollment.target_modules).not.toContain('admin_team');
  });
});

describe('T3 — provision TM cross-team by TL', () => {
  it('rejects a Team Leader provisioning another team with 403 FORBIDDEN_TEAM_BOUNDARY', async () => {
    const { svc, calls } = makeHarness();
    const err = await svc.provisionEnrollment(TL, TL.userId, {
      employeeId: '333333',
      targetTeam: 'FINANCE_AND_ESCROW',
      targetFunctionalRole: 'TEAM_MEMBER',
    }).catch((e) => e);
    expect(err).toBeInstanceOf(EnrollmentServiceError);
    expect(err.status).toBe(403);
    expect(err.code).toBe('FORBIDDEN_TEAM_BOUNDARY');
    expect(calls.inserts).toHaveLength(0);
  });
});

describe('T4 — over-grant attempts never persist (property)', () => {
  it('200 seeded-random over-grant payloads are always bounded to CANONICAL_MODULES/CANONICAL_POLICY', async () => {
    // deterministic PRNG (mulberry32) so a failure is reproducible
    let seed = 0xC0FFEE;
    const rand = () => {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const teams = Object.keys(CANONICAL_MODULES);
    const junk = ['root', '*.users', "'; DROP TABLE users;--", 'admin.enrollment.provision', 'users.delete', 'payments.release', 'self_grant'];

    let executed = 0;
    for (let i = 0; i < 200; i++) {
      const team = teams[Math.floor(rand() * teams.length)];
      const role = ['TEAM_MEMBER', 'TEAM_LEADER', 'PLATFORM_ADMINISTRATOR'][Math.floor(rand() * 3)];
      // skip the invalid PA-role-outside-governance combination (covered by _validateTargetAssignment)
      if (role === 'PLATFORM_ADMINISTRATOR' && team !== 'PLATFORM_GOVERNANCE') continue;
      const nMod = 1 + Math.floor(rand() * 6);
      const nPerm = 1 + Math.floor(rand() * 8);
      const targetModules = Array.from({ length: nMod }, () => junk[Math.floor(rand() * junk.length)]);
      const targetPermissions = Array.from({ length: nPerm }, () => junk[Math.floor(rand() * junk.length)]);

      const { svc, calls } = makeHarness();
      const { enrollment } = await svc.provisionEnrollment(PA, PA.userId, {
        employeeId: String(100000 + i),
        targetTeam: team,
        targetFunctionalRole: role,
        targetModules,
        targetPermissions,
      });
      expect(calls.inserts).toHaveLength(1);
      const persisted = calls.inserts[0];
      const allowedModules = CANONICAL_MODULES[team];
      const allowedPermissions = CANONICAL_POLICY[team]?.[role] ?? [];
      for (const m of persisted.targetModules) expect(allowedModules).toContain(m);
      for (const p of persisted.targetPermissions) expect(allowedPermissions).toContain(p);
      expect(enrollment.target_modules).toEqual(persisted.targetModules);
      expect(enrollment.target_permissions).toEqual(persisted.targetPermissions);
      executed += 1;
    }
    expect(executed).toBeGreaterThan(100); // the property actually ran
  });
});

describe('T5 — duplicate provisioning default rule (C-03)', () => {
  it('409 ENROLLMENT_ALREADY_EXISTS; the existing row is untouched and no new row is inserted', async () => {
    const existing = conflictRow();
    const { svc, calls } = makeHarness({ conflictRows: [existing] });
    const err = await svc.provisionEnrollment(TL, TL.userId, {
      employeeId: '123456',
      targetTeam: 'TRUST_SAFETY_AND_RESOLUTION',
      targetFunctionalRole: 'TEAM_MEMBER',
    }).catch((e) => e);
    expect(err).toBeInstanceOf(EnrollmentServiceError);
    expect(err.status).toBe(409);
    expect(err.code).toBe('ENROLLMENT_ALREADY_EXISTS');
    expect(err.details.existingEnrollmentId).toBe(existing.id);
    expect(calls.inserts).toHaveLength(0);
    expect(calls.supersedeUpdates).toHaveLength(0); // never implicitly revoked
  });

  it('T60a — an expired-but-unrevoked row is still a PROVISIONING_CONFLICT (409)', async () => {
    const expired = conflictRow({
      expires_at: new Date(Date.now() - 3600_000),
      status: 'EXPIRED',
    });
    const { svc, calls } = makeHarness({ conflictRows: [expired] });
    const err = await svc.provisionEnrollment(PA, PA.userId, {
      employeeId: '123456',
      targetTeam: 'TRUST_SAFETY_AND_RESOLUTION',
      targetFunctionalRole: 'TEAM_MEMBER',
    }).catch((e) => e);
    expect(err.status).toBe(409);
    expect(err.code).toBe('ENROLLMENT_ALREADY_EXISTS');
    expect(calls.inserts).toHaveLength(0);
  });

  it('T60d/e — consumed-or-revoked-only employeeIds are not conflicts: provisioning succeeds', async () => {
    const { svc, calls } = makeHarness({ conflictRows: [] });
    const { plainCredential } = await svc.provisionEnrollment(TL, TL.userId, {
      employeeId: '654321',
      targetTeam: 'TRUST_SAFETY_AND_RESOLUTION',
      targetFunctionalRole: 'TEAM_MEMBER',
    });
    expect(plainCredential).toMatch(/^\d{10}$/);
    expect(calls.inserts).toHaveLength(1);
  });
});

describe('T52 — supersession authority matrix (D-16)', () => {
  it('(a) TL cannot supersede a PA-created enrollment — 403, row untouched', async () => {
    const paRow = conflictRow({ created_by: PA.userId, created_by_role: 'PLATFORM_ADMINISTRATOR' });
    const { svc, calls } = makeHarness({ conflictRows: [paRow] });
    const err = await svc.provisionEnrollment(TL, TL.userId, {
      employeeId: '123456',
      targetTeam: 'TRUST_SAFETY_AND_RESOLUTION',
      targetFunctionalRole: 'TEAM_MEMBER',
      supersedeEnrollmentId: paRow.id,
    }).catch((e) => e);
    expect(err.status).toBe(403);
    expect(err.code).toBe('FORBIDDEN_DELEGATION');
    expect(calls.supersedeUpdates).toHaveLength(0);
    expect(calls.inserts).toHaveLength(0);
  });

  it('(b) the creator supersedes their own conflict — old row revoked, new row created', async () => {
    const ownRow = conflictRow({ created_by: TL.userId, created_by_role: 'TEAM_LEADER' });
    const { svc, calls } = makeHarness({ conflictRows: [ownRow] });
    const { enrollment } = await svc.provisionEnrollment(TL, TL.userId, {
      employeeId: '123456',
      targetTeam: 'TRUST_SAFETY_AND_RESOLUTION',
      targetFunctionalRole: 'TEAM_MEMBER',
      supersedeEnrollmentId: ownRow.id,
    });
    expect(calls.supersedeUpdates).toHaveLength(1);
    expect(calls.supersedeUpdates[0]).toEqual([ownRow.id, TL.userId]);
    expect(calls.inserts).toHaveLength(1);
    expect(enrollment.status).toBe('REDEEMABLE');
  });

  it('(c) PA supersedes a TL-created enrollment — allowed', async () => {
    const tlRow = conflictRow({ created_by: TL.userId, created_by_role: 'TEAM_LEADER' });
    const { svc, calls } = makeHarness({ conflictRows: [tlRow] });
    await svc.provisionEnrollment(PA, PA.userId, {
      employeeId: '123456',
      targetTeam: 'TRUST_SAFETY_AND_RESOLUTION',
      targetFunctionalRole: 'TEAM_MEMBER',
      supersedeEnrollmentId: tlRow.id,
    });
    expect(calls.supersedeUpdates).toHaveLength(1);
    expect(calls.supersedeUpdates[0]).toEqual([tlRow.id, PA.userId]);
    expect(calls.inserts).toHaveLength(1);
  });

  it('(d) operator-originated row (created_by IS NULL) — HTTP supersession rejected, CLI-only', async () => {
    const operatorRow = conflictRow({ created_by: null, created_by_role: null });
    const { svc, calls } = makeHarness({ conflictRows: [operatorRow] });
    const err = await svc.provisionEnrollment(PA, PA.userId, {
      employeeId: '123456',
      targetTeam: 'PLATFORM_GOVERNANCE',
      targetFunctionalRole: 'TEAM_MEMBER',
      supersedeEnrollmentId: operatorRow.id,
    }).catch((e) => e);
    expect(err.status).toBe(403);
    expect(err.code).toBe('AUTHORITY_DENIED');
    expect(calls.supersedeUpdates).toHaveLength(0);
    expect(calls.inserts).toHaveLength(0);
  });

  it('T60b — an expired conflict can only be replaced through authorized supersession', async () => {
    const expiredOwn = conflictRow({
      created_by: TL.userId,
      created_by_role: 'TEAM_LEADER',
      expires_at: new Date(Date.now() - 1000),
      status: 'EXPIRED',
    });
    // authorized (creator) → replacement succeeds
    const ok = makeHarness({ conflictRows: [expiredOwn] });
    await ok.svc.provisionEnrollment(TL, TL.userId, {
      employeeId: '123456',
      targetTeam: 'TRUST_SAFETY_AND_RESOLUTION',
      targetFunctionalRole: 'TEAM_MEMBER',
      supersedeEnrollmentId: expiredOwn.id,
    });
    expect(ok.calls.inserts).toHaveLength(1);
    // supersedeEnrollmentId pointing at a different row → default rule stands
    const bad = makeHarness({ conflictRows: [expiredOwn] });
    const err = await bad.svc.provisionEnrollment(TL, TL.userId, {
      employeeId: '123456',
      targetTeam: 'TRUST_SAFETY_AND_RESOLUTION',
      targetFunctionalRole: 'TEAM_MEMBER',
      supersedeEnrollmentId: 'enr-different-0000-0000-000000000009',
    }).catch((e) => e);
    expect(err.status).toBe(409);
    expect(err.code).toBe('ENROLLMENT_ALREADY_EXISTS');
    expect(bad.calls.inserts).toHaveLength(0);
  });

  it('T15-race — partial unique index race (23505) maps to 409 ENROLLMENT_ALREADY_EXISTS', async () => {
    const raceError = Object.assign(new Error('duplicate key value violates unique constraint "idx_admin_enrollments_one_active_per_employee"'), {
      code: '23505',
      constraint: 'idx_admin_enrollments_one_active_per_employee',
    });
    const { svc } = makeHarness({ insertError: raceError });
    const err = await svc.provisionEnrollment(TL, TL.userId, {
      employeeId: '123456',
      targetTeam: 'TRUST_SAFETY_AND_RESOLUTION',
      targetFunctionalRole: 'TEAM_MEMBER',
    }).catch((e) => e);
    expect(err.status).toBe(409);
    expect(err.code).toBe('ENROLLMENT_ALREADY_EXISTS');
  });
});

describe('T13/T6 — revoke authority (D-16) and terminal states', () => {
  it('T6 — revoking a consumed enrollment is rejected with 409 ENROLLMENT_CONSUMED', async () => {
    const consumed = {
      id: 'e-1', status: 'CONSUMED', created_by: TL.userId, created_by_role: 'TEAM_LEADER',
      target_team: 'TRUST_SAFETY_AND_RESOLUTION', consumed_at: new Date(), revoked_at: null,
    };
    const { svc } = makeHarness({ findById: consumed });
    const err = await svc.revokeEnrollment(TL, TL.userId, 'e-1').catch((e) => e);
    expect(err.status).toBe(409);
    expect(err.code).toBe('ENROLLMENT_CONSUMED');
  });

  it('TL revokes their own provision — allowed', async () => {
    const own = {
      id: 'e-2', status: 'REDEEMABLE', created_by: TL.userId, created_by_role: 'TEAM_LEADER',
      target_team: 'TRUST_SAFETY_AND_RESOLUTION', consumed_at: null, revoked_at: null,
    };
    const revoked = { ...own, status: 'REVOKED', revoked_at: new Date() };
    const { svc, calls } = makeHarness({ findById: own, revokeResult: revoked });
    const result = await svc.revokeEnrollment(TL, TL.userId, 'e-2');
    expect(result.status).toBe('REVOKED');
    expect(calls.revokes).toEqual(['e-2']);
  });

  it('TL cannot revoke a PA-created enrollment in their own team (authority never laundered)', async () => {
    const paRow = {
      id: 'e-3', status: 'REDEEMABLE', created_by: PA.userId, created_by_role: 'PLATFORM_ADMINISTRATOR',
      target_team: 'TRUST_SAFETY_AND_RESOLUTION', consumed_at: null, revoked_at: null,
    };
    const { svc, calls } = makeHarness({ findById: paRow });
    const err = await svc.revokeEnrollment(TL, TL.userId, 'e-3').catch((e) => e);
    expect(err.status).toBe(403);
    expect(err.code).toBe('FORBIDDEN_DELEGATION');
    expect(calls.revokes).toHaveLength(0);
  });

  it("TL cannot revoke another team's enrollment (403 FORBIDDEN_TEAM_BOUNDARY)", async () => {
    const otherTeamRow = {
      id: 'e-4', status: 'REDEEMABLE', created_by: 'other-tl', created_by_role: 'TEAM_LEADER',
      target_team: 'FINANCE_AND_ESCROW', consumed_at: null, revoked_at: null,
    };
    const { svc, calls } = makeHarness({ findById: otherTeamRow });
    const err = await svc.revokeEnrollment(TL, TL.userId, 'e-4').catch((e) => e);
    expect(err.status).toBe(403);
    expect(err.code).toBe('FORBIDDEN_TEAM_BOUNDARY');
    expect(calls.revokes).toHaveLength(0);
  });

  it('PA revokes a TL-created enrollment — allowed', async () => {
    const tlRow = {
      id: 'e-5', status: 'REDEEMABLE', created_by: TL.userId, created_by_role: 'TEAM_LEADER',
      target_team: 'TRUST_SAFETY_AND_RESOLUTION', consumed_at: null, revoked_at: null,
    };
    const { svc } = makeHarness({ findById: tlRow, revokeResult: { ...tlRow, status: 'REVOKED' } });
    const result = await svc.revokeEnrollment(PA, PA.userId, 'e-5');
    expect(result.status).toBe('REVOKED');
  });

  it('operator-originated row cannot be revoked over HTTP (CLI-only)', async () => {
    const operatorRow = {
      id: 'e-6', status: 'REDEEMABLE', created_by: null, created_by_role: null,
      target_team: 'TRUST_SAFETY_AND_RESOLUTION', consumed_at: null, revoked_at: null,
    };
    const { svc, calls } = makeHarness({ findById: operatorRow });
    const err = await svc.revokeEnrollment(PA, PA.userId, 'e-6').catch((e) => e);
    expect(err.status).toBe(403);
    expect(err.code).toBe('AUTHORITY_DENIED');
    expect(calls.revokes).toHaveLength(0);
  });

  it('T11 — a TEAM_MEMBER actor is rejected with 403 PERMISSION_DENIED (defense in depth)', async () => {
    const { svc, calls } = makeHarness();
    const err = await svc.provisionEnrollment(TM, TM.userId, {
      employeeId: '999999',
      targetTeam: 'TRUST_SAFETY_AND_RESOLUTION',
      targetFunctionalRole: 'TEAM_MEMBER',
    }).catch((e) => e);
    expect(err.status).toBe(403);
    expect(err.code).toBe('PERMISSION_DENIED');
    expect(calls.inserts).toHaveLength(0);
  });
});

describe('T7 — credential generation (100k samples)', () => {
  it('every credential is exactly 10 digits, the set is unique, and the source is crypto.randomInt (never Math.random)', { timeout: 60000 }, async () => {
    const { svc } = makeHarness();

    // source check: non-Math.random
    const srcPath = path.resolve(__dirname, '../../../backend/src/services/EnrollmentService.cjs');
    const src = readFileSync(srcPath, 'utf8');
    expect(src).toContain('crypto.randomInt');
    // no executable Math.random call (a prose mention in a doc comment is fine)
    expect(src).not.toMatch(/Math\.random\s*\(/);

    // 100k unique samples. A 10^10 space with 10^5 draws has an expected
    // ~0.5 birthday collision, so duplicates are re-drawn with a bounded
    // budget — an exhausted budget means a degenerate/biased generator.
    const seen = new Set();
    let draws = 0;
    const budget = 110_000;
    while (seen.size < 100_000 && draws < budget) {
      const cred = svc._generateCredential();
      draws += 1;
      expect(cred).toMatch(/^\d{10}$/);
      seen.add(cred);
    }
    expect(seen.size).toBe(100_000);
    expect(draws).toBeLessThan(budget);

    // hash helper shape used by provisioning
    const cred = seen.values().next().value;
    expect(svc._hashCredential(cred)).toMatch(/^[0-9a-f]{64}$/);
    expect(svc._hashCredential(cred)).not.toContain(cred);
  });
});

describe('T8 — employeeId normalization (exact-match, no silent zero-stripping)', () => {
  it('trims surrounding whitespace but preserves leading zeros exactly', async () => {
    const { svc, calls } = makeHarness();
    await svc.provisionEnrollment(TL, TL.userId, {
      employeeId: ' 012345 ',
      targetTeam: 'TRUST_SAFETY_AND_RESOLUTION',
      targetFunctionalRole: 'TEAM_MEMBER',
    });
    expect(calls.inserts[0].employeeId).toBe('012345');
    expect(calls.inserts[0].employeeId).toHaveLength(6);
  });

  it('rejects numeric-typed employeeId (no coercion) and malformed strings', async () => {
    const { svc, calls } = makeHarness();
    const numeric = await svc.provisionEnrollment(TL, TL.userId, {
      employeeId: 123456,
      targetTeam: 'TRUST_SAFETY_AND_RESOLUTION',
      targetFunctionalRole: 'TEAM_MEMBER',
    }).catch((e) => e);
    expect(numeric.status).toBe(400);
    expect(numeric.code).toBe('INVALID_EMPLOYEE_ID');

    const malformed = await svc.provisionEnrollment(TL, TL.userId, {
      employeeId: '1234567',
      targetTeam: 'TRUST_SAFETY_AND_RESOLUTION',
      targetFunctionalRole: 'TEAM_MEMBER',
    }).catch((e) => e);
    expect(malformed.status).toBe(400);
    expect(calls.inserts).toHaveLength(0);
  });
});

describe('T14 — list scoping', () => {
  it('TL sees own-created rows; PA sees all (or by-team); TM denied', async () => {
    const createdBySeen = [];
    const repo = {
      withTransaction: async (w) => w({ query: async () => ({ rows: [] }) }),
      provisionEnrollment: async () => ({}),
      listByCreator: async (creator) => { createdBySeen.push(creator); return [{ id: 'own' }]; },
      listAll: async () => [{ id: 'a' }, { id: 'b' }],
      listByTeam: async () => [{ id: 't' }],
      findById: async () => null,
      revokeEnrollment: async () => null,
    };
    const svc = new EnrollmentService({ enrollmentRepository: repo, db: {}, uuid: () => 'u' });
    expect(await svc.listEnrollments(TL)).toEqual([{ id: 'own' }]);
    expect(createdBySeen).toEqual([TL.userId]);
    expect(await svc.listEnrollments(PA)).toHaveLength(2);
    expect(await svc.listEnrollments(PA, 'FINANCE_AND_ESCROW')).toEqual([{ id: 't' }]);
    const err = await svc.listEnrollments(TM).catch((e) => e);
    expect(err.status).toBe(403);
    expect(err.code).toBe('PERMISSION_DENIED');
  });
});


