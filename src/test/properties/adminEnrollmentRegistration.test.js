import { describe, expect, it, vi } from 'vitest';
import crypto from 'node:crypto';

const { AuthService } = require('../../../backend/src/services/AuthService.cjs');

/**
 * Job 2.6.2 Gate 5 — Tier A: enrollment registration service tests.
 * Test matrix §I.2: T20–T27 at the service level (T27 = forced COMMIT
 * failure, which cannot be forced over HTTP). Tier B re-verifies the same
 * contracts end-to-end against a disposable PostgreSQL clone.
 */

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const CORRECT_CREDENTIAL = '1234567890';

function enrollmentRow(overrides = {}) {
  return {
    id: 'enr-0000-0000-0000-000000000001',
    credential_hash: sha256(CORRECT_CREDENTIAL),
    expires_at: new Date(Date.now() + 3600_000),
    consumed_at: null,
    revoked_at: null,
    status: 'REDEEMABLE',
    target_team: 'TRUST_SAFETY_AND_RESOLUTION',
    target_functional_role: 'TEAM_MEMBER',
    target_modules: ['disputes'],
    target_permissions: ['disputes.view'],
    ...overrides,
  };
}

function makeClient({ rows = [], boundRows = [], assignmentError = null } = {}) {
  const log = [];
  return {
    log,
    query: async (sql) => {
      if (sql.includes('FROM admin_enrollments') && sql.includes('FOR UPDATE')) {
        log.push('classify');
        return { rows };
      }
      if (sql.includes('WHERE admin_employee_id')) {
        log.push('employee-id-bound-check');
        return { rows: boundRows };
      }
      if (sql.includes('INSERT INTO admin_assignments')) {
        log.push('insert-assignment');
        if (assignmentError) throw assignmentError;
        return { rows: [{ id: 'asgn-0000-0000-0000-000000000001' }] };
      }
      if (sql.startsWith('UPDATE admin_enrollments')) {
        log.push('consume');
        return { rows: [] };
      }
      log.push('other');
      return { rows: [] };
    },
  };
}

function makeService({ rows, boundRows, withTransaction, assignmentError } = {}) {
  const signToken = vi.fn(() => 'signed.jwt');
  const events = [];
  const createAdminUser = vi.fn(async (data) => ({
    id: data.id,
    email: data.email,
    role: 'admin',
    admin_role: 'ADMIN',
    admin_employee_id: data.employeeId,
  }));
  const userRepository = {
    withTransaction: withTransaction ?? (async (work) => {
      events.push('commit');
      return work(makeClient({ rows, boundRows, assignmentError }));
    }),
    emailExistsInTransaction: vi.fn(async () => false),
    createAdminUser,
  };
  const service = new AuthService({
    db: { query: async () => ({ rows: [] }) },
    userRepository,
    bcrypt: { hash: vi.fn(async () => 'hashed-pw') },
    crypto,
    uuid: () => 'user-uuid-0000-0000-0000-000000000001',
    signToken: vi.fn((user) => { events.push('sign'); signToken(user); return 'signed.jwt'; }),
    normalizeEmail: (e) => String(e ?? '').trim().toLowerCase(),
    sanitizeText: (s) => s,
    USER_PUBLIC_SELECT: 'id, email, role, admin_role',
    SALT_ROUNDS: 4,
  });
  return { service, signToken, createAdminUser, userRepository, events };
}

function computedAgeFor(birthdate) {
  const bd = new Date(birthdate);
  const today = new Date();
  let age = today.getFullYear() - bd.getFullYear();
  if (today.getMonth() < bd.getMonth() || (today.getMonth() === bd.getMonth() && today.getDate() < bd.getDate())) age -= 1;
  return age;
}

function payload(overrides = {}) {
  const birthdate = '1990-01-01';
  return {
    employeeId: '123456',
    credential: CORRECT_CREDENTIAL,
    name: 'Test Admin',
    password: 'SuperSecret1!',
    confirmPassword: 'SuperSecret1!',
    birthdate,
    age: computedAgeFor(birthdate),
    sex: 'female',
    fullAddress: '123 Sample Street, Davao City',
    ...overrides,
  };
}

async function expectError(promise) {
  try {
    await promise;
    throw new Error('expected rejection, but the call resolved');
  } catch (err) {
    return err;
  }
}

describe('T22/T60f — lifecycle classification (lookup has no status filter, D-15/C-02)', () => {
  it('state NONE → 400 ENROLLMENT_NOT_FOUND', async () => {
    const { service } = makeService({ rows: [] });
    const err = await expectError(service.registerAdminEnrollment(payload()));
    expect(err.status).toBe(400);
    expect(err.code).toBe('ENROLLMENT_NOT_FOUND');
  });

  it('state REVOKED (latest row) → 400 ENROLLMENT_REVOKED — never collapses into NOT_FOUND', async () => {
    const revoked = enrollmentRow({
      status: 'REVOKED',
      revoked_at: new Date(),
      // still present in the lookup despite the terminal state:
      consumed_at: null,
    });
    const { service } = makeService({ rows: [revoked] });
    const err = await expectError(service.registerAdminEnrollment(payload()));
    expect(err.status).toBe(400);
    expect(err.code).toBe('ENROLLMENT_REVOKED');
  });

  it('state CONSUMED (latest row) → 400 ENROLLMENT_CONSUMED', async () => {
    const consumed = enrollmentRow({
      status: 'CONSUMED',
      consumed_at: new Date(),
      revoked_at: null,
    });
    const { service } = makeService({ rows: [consumed] });
    const err = await expectError(service.registerAdminEnrollment(payload()));
    expect(err.status).toBe(400);
    expect(err.code).toBe('ENROLLMENT_CONSUMED');
  });

  it('T60c — expired candidate with the CORRECT credential → 400 ENROLLMENT_EXPIRED (expiry precedes compare; row not consumed)', async () => {
    const expired = enrollmentRow({
      status: 'EXPIRED',
      expires_at: new Date(Date.now() - 1000),
    });
    const { service, createAdminUser } = makeService({ rows: [expired] });
    const err = await expectError(service.registerAdminEnrollment(payload()));
    expect(err.status).toBe(400);
    expect(err.code).toBe('ENROLLMENT_EXPIRED');
    expect(createAdminUser).not.toHaveBeenCalled();
  });
});

describe('T21 — wrong credential on a REDEEMABLE enrollment', () => {
  it('400 INVALID_ENROLLMENT_CREDENTIAL with one constant message for every wrong guess', async () => {
    const redeemable = enrollmentRow();
    const first = makeService({ rows: [redeemable] });
    const e1 = await expectError(first.service.registerAdminEnrollment(
      payload({ credential: '0000000001' })
    ));
    const second = makeService({ rows: [redeemable] });
    const e2 = await expectError(second.service.registerAdminEnrollment(
      payload({ credential: '9999999998' })
    ));

    expect(e1.status).toBe(400);
    expect(e1.code).toBe('INVALID_ENROLLMENT_CREDENTIAL');
    expect(e2.code).toBe('INVALID_ENROLLMENT_CREDENTIAL');
    // constant message — no partial/proximity feedback
    expect(e1.message).toBe(e2.message);
    expect(e1.message).toBe('The enrollment credential is invalid.');
    // intentionally distinct from ENROLLMENT_NOT_FOUND (C-02)
    expect(e1.message).not.toMatch(/No enrollment exists/);
    expect(first.createAdminUser).not.toHaveBeenCalled();
  });
});

describe('T23/T59a — Employee ID already bound', () => {
  it('409 EMPLOYEE_ID_IN_USE; no second users row is created and no token is issued', async () => {
    const { service, signToken, createAdminUser } = makeService({
      rows: [enrollmentRow()],
      boundRows: [{ id: 'existing-user-id' }],
    });
    const err = await expectError(service.registerAdminEnrollment(payload()));
    expect(err.status).toBe(409);
    expect(err.code).toBe('EMPLOYEE_ID_IN_USE');
    expect(createAdminUser).not.toHaveBeenCalled();
    expect(signToken).not.toHaveBeenCalled();
  });

  it('T26 — INV-M violation (23505 on the TL-per-team index) → clean 409 with no token', async () => {
    const invM = Object.assign(
      new Error('duplicate key value violates unique constraint "idx_one_active_team_leader_per_team"'),
      { code: '23505', constraint: 'idx_one_active_team_leader_per_team' }
    );
    const { service, signToken } = makeService({
      rows: [enrollmentRow({
        target_team: 'MERCHANT_AND_CATALOG',
        target_functional_role: 'TEAM_LEADER',
        target_modules: ['sellers'],
        target_permissions: [],
      })],
      assignmentError: invM,
    });
    const err = await expectError(service.registerAdminEnrollment(payload()));
    expect(err.status).toBe(409);
    expect(err.code).toBe('ASSIGNMENT_CONFLICT');
    expect(signToken).not.toHaveBeenCalled();
  });
});

describe('T25 — field validation (pre-transaction, 400 with field errors)', () => {
  it('rejects without opening a transaction for every invalid field', async () => {
    const cases = [
      [{ confirmPassword: 'DifferentPass1!' }, /Passwords do not match/],
      [{ age: 20 }, /Age must match birthdate/],
      [{ sex: 'nope' }, /Sex must be/],
      [{ fullAddress: 'short' }, /Full address/],
      [{ employeeId: '12345' }, /exactly 6 ASCII digits/],
      [{ credential: '123' }, /10-digit numeric code/],
      [{ password: 'short' }, /at least 10 characters/],
      [{ birthdate: '01-01-1990' }, /YYYY-MM-DD/],
      [{ email: 'not-an-email' }, /valid email address/],
    ];
    for (const [overrides, pattern] of cases) {
      const { service, signToken } = makeService({ rows: [enrollmentRow()] });
      const err = await expectError(service.registerAdminEnrollment(payload(overrides)));
      expect(err.status).toBe(400);
      expect(err.message).toMatch(pattern);
      expect(signToken).not.toHaveBeenCalled();
    }
  });

  it('age below 18 is rejected (derived-age mismatch or minor)', async () => {
    const birthdate = `${new Date().getFullYear() - 15}-01-01`;
    const { service } = makeService({ rows: [enrollmentRow()] });
    const err = await expectError(service.registerAdminEnrollment(payload({
      birthdate,
      age: computedAgeFor(birthdate),
    })));
    expect(err.status).toBe(400);
    expect(err.message).toMatch(/at least 18/);
  });

  it('D.2 step 1 — a legacy payload (inviteCode) on the enrollment contract → 400 LEGACY_REGISTRATION_CONTRACT', async () => {
    const { service } = makeService({ rows: [enrollmentRow()] });
    const err = await expectError(service.registerAdminEnrollment(
      payload({ inviteCode: '0123456789' })
    ));
    expect(err.status).toBe(400);
    expect(err.code).toBe('LEGACY_REGISTRATION_CONTRACT');
  });
});

describe('T20 — happy path: user + ACTIVE assignment + consumption in one tx', () => {
  it('REDEEMABLE enrollment + correct credential → token, adminContext, and in-tx write order', async () => {
    const { service, signToken, events } = makeService({ rows: [enrollmentRow()] });
    const result = await service.registerAdminEnrollment(payload());

    expect(result.token).toBe('signed.jwt');
    expect(result.user.role).toBe('admin');
    expect(result.adminContext).toEqual({
      assignmentId: 'asgn-0000-0000-0000-000000000001',
      assignmentStatus: 'ACTIVE',
      team: 'TRUST_SAFETY_AND_RESOLUTION',
      functionalRole: 'TEAM_MEMBER',
      modules: ['disputes', 'dashboard', 'cases'],
      effectivePermissions: ['disputes.view'],
    });
    expect(signToken).toHaveBeenCalledTimes(1);
    // token signed strictly AFTER the transaction resolved (T27 ordering)
    expect(events).toEqual(['commit', 'sign']);
  });

  it('T27 — a forced COMMIT failure yields no token (sign-after-commit regression)', async () => {
    const { service, signToken } = makeService({
      rows: [enrollmentRow()],
      withTransaction: async (work) => {
        await work(makeClient({ rows: [enrollmentRow()] }));
        // simulate the COMMIT itself failing AFTER the callback completed
        throw new Error('COMMIT failed');
      },
    });
    const err = await expectError(service.registerAdminEnrollment(payload()));
    expect(err.message).toBe('COMMIT failed');
    expect(signToken).not.toHaveBeenCalled();
  });
});


