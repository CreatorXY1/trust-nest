/**
 * Job 2.4 — Authentication Security Tests
 *
 * Tests enforced invariants:
 * INV-01: Renderer never receives a JWT
 * INV-02: Renderer never receives backend otpSessionId
 * INV-03: OTP session state exists only in main-process memory
 * INV-04: Stored JWT is only a credential candidate
 * INV-05: /api/auth/me validates before authenticated: true
 * INV-06: 401/403 clears stored credential
 * INV-07: Network failure does NOT clear stored credential
 * INV-08: Backend failure never unlocks AdminShell
 * INV-09: safeStorage failure fails closed
 * INV-10: Newly issued tokens validated via /api/auth/me before persistence
 * INV-11: No plaintext session fallback
 * INV-16: OTP challenges are single-use and time-limited
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  ADMIN_CHANNELS,
  containsForbiddenProperty,
  FORBIDDEN_RENDERER_PROPERTIES,
} from '../shared/ipc-contracts';
import { registerIpcHandlers, unregisterIpcHandlers } from '../main/ipcHandlers';
import { OtpChallengeStore } from '../main/challengeStore';

// ── Electron mock ────────────────────────────────────────────────────────────

const { registeredHandlers } = vi.hoisted(() => ({
  registeredHandlers: new Map<string, Function>(),
}));

vi.mock('electron', () => ({
  app: { getVersion: () => '1.0.0' },
  ipcMain: {
    handle: (ch: string, fn: Function) => registeredHandlers.set(ch, fn),
    removeHandler: (ch: string) => registeredHandlers.delete(ch),
  },
  shell: { openExternal: vi.fn().mockResolvedValue(true) },
}));

// ── Shared mock factory helpers ──────────────────────────────────────────────

const VALID_ADMIN_USER = {
  id: 'usr-1',
  name: 'Admin User',
  email: 'admin@trustnest.com',
  role: 'admin',
  admin_role: 'ADMIN',
  admin_department: null,
};

const DIRECT_LOGIN_RESPONSE = {
  token: 'eyJhbGciOiJIUzI1NiJ9.admin-token.sig',
  user: VALID_ADMIN_USER,
  onboarding: null,
  adminLogin: true,
};

const OTP_REQUIRED_RESPONSE = {
  otpRequired: true,
  otpSessionId: 'backend-session-uuid-1234',
  maskedEmail: 'a***@trustnest.com',
  expiresIn: 300,
  message: 'Enter verification code',
};

const OTP_VERIFY_RESPONSE = {
  token: 'eyJhbGciOiJIUzI1NiJ9.otp-token.sig',
  user: VALID_ADMIN_USER,
  onboarding: null,
};

const ME_RESPONSE = {
  user: VALID_ADMIN_USER,
  onboarding: null,
};

const REGISTER_RESPONSE = {
  token: 'eyJhbGciOiJIUzI1NiJ9.register-token.sig',
  user: VALID_ADMIN_USER,
  message: 'Admin account created',
};

function makeSecureStore(opts: { isReady?: boolean; hasSession?: boolean; token?: string | null } = {}) {
  const isReady = opts.isReady ?? true;
  const hasSession = opts.hasSession ?? false;
  const token = opts.token ?? null;
  return {
    isReady: vi.fn().mockReturnValue(isReady),
    hasStoredSession: vi.fn().mockReturnValue(hasSession),
    getSession: vi.fn().mockReturnValue(token ? { token, savedAt: new Date().toISOString() } : null),
    saveSession: vi.fn(),
    clearSession: vi.fn(),
  };
}

function makeApiClient(overrides: Partial<Record<string, Function>> = {}) {
  return {
    ping: vi.fn().mockResolvedValue({ ok: true, status: 200, latencyMs: 10, timestamp: 'now' }),
    login: vi.fn().mockResolvedValue(DIRECT_LOGIN_RESPONSE),
    verifyOtp: vi.fn().mockResolvedValue(OTP_VERIFY_RESPONSE),
    getMe: vi.fn().mockResolvedValue(ME_RESPONSE),
    logout: vi.fn().mockResolvedValue(undefined),
    registerAdmin: vi.fn().mockResolvedValue(REGISTER_RESPONSE),
    ...overrides,
  };
}

const VALID_REGISTER_FIELDS = {
  name: 'Juan dela Cruz',
  email: 'juan@trustnest.com',
  password: 'SecurePass123!',
  inviteCode: '1234567890',
  employeeId: '123456',
  birthdate: '1990-01-15',
  age: 36,
  sex: 'male',
  fullAddress: '123 Main Street, Davao City',
};

// ── Test suites ──────────────────────────────────────────────────────────────

describe('IPC Channels — Allowlist (backward-compatible with Job 2.2)', () => {
  let challengeStore: OtpChallengeStore;

  beforeEach(() => {
    registeredHandlers.clear();
    challengeStore = new OtpChallengeStore();
    registerIpcHandlers({
      secureStore: makeSecureStore() as any,
      apiClient: makeApiClient() as any,
      challengeStore,
    });
  });

  afterEach(() => unregisterIpcHandlers());

  it('registers exactly the expected channels (Job 2.2 through Job 2.7)', () => {
    const channels = Array.from(registeredHandlers.keys())
      .filter((channel) => !channel.startsWith('collaboration:'))
      .sort();
    const expected = [
      ADMIN_CHANNELS.SYSTEM_INFO,
      ADMIN_CHANNELS.SESSION_STATUS,
      ADMIN_CHANNELS.PING_BACKEND,
      ADMIN_CHANNELS.OPEN_EXTERNAL,
      ADMIN_CHANNELS.LOGIN,
      ADMIN_CHANNELS.VERIFY_OTP,
      ADMIN_CHANNELS.GET_SESSION,
      ADMIN_CHANNELS.LOGOUT,
      ADMIN_CHANNELS.REGISTER,
      // Job 2.5 operational channels
      ADMIN_CHANNELS.DASHBOARD_GET_OVERVIEW,
      ADMIN_CHANNELS.ORDERS_LIST,
      ADMIN_CHANNELS.ORDERS_UPDATE_STATUS,
      ADMIN_CHANNELS.DISPUTES_LIST,
      ADMIN_CHANNELS.DISPUTES_GET,
      ADMIN_CHANNELS.DISPUTES_UPDATE,
      ADMIN_CHANNELS.USERS_LIST,
      ADMIN_CHANNELS.USERS_VERIFY,
      // Job 2.6 assignment channels
      ADMIN_CHANNELS.ASSIGNMENT_GET,
      ADMIN_CHANNELS.ASSIGNMENT_ACCEPT,
      ADMIN_CHANNELS.ADMIN_TEAM_MEMBERS_LIST,
      ADMIN_CHANNELS.ADMIN_TEAM_INVITES_LIST,
      ADMIN_CHANNELS.ADMIN_TEAM_INVITE_CREATE,
      ADMIN_CHANNELS.ADMIN_TEAM_INVITE_REVOKE,
      ADMIN_CHANNELS.ADMIN_ASSIGNMENT_STATUS_UPDATE,
      // Wave-2 operational channels
      ADMIN_CHANNELS.SELLERS_LIST,
      ADMIN_CHANNELS.SELLERS_UPDATE_APPROVAL,
      ADMIN_CHANNELS.SELLERS_RECORD_ACTION,
      ADMIN_CHANNELS.PRODUCTS_SUMMARY,
      ADMIN_CHANNELS.PRODUCTS_LIST,
      ADMIN_CHANNELS.PRODUCTS_REVIEW,
      ADMIN_CHANNELS.LOGISTICS_SUMMARY,
      ADMIN_CHANNELS.LOGISTICS_UPDATE,
      ADMIN_CHANNELS.BUYER_SUPPORT_SUMMARY,
      ADMIN_CHANNELS.PAYMENTS_OVERVIEW,
      ADMIN_CHANNELS.PAYMENTS_LEDGER,
      ADMIN_CHANNELS.PAYMENTS_SETTLEMENTS,
      ADMIN_CHANNELS.PAYMENTS_MONITORING,
      ADMIN_CHANNELS.PAYMENTS_AUDIT,
      ADMIN_CHANNELS.PAYMENTS_REPORTS,
      ADMIN_CHANNELS.PAYMENTS_RELEASE,
      ADMIN_CHANNELS.PAYMENTS_REFUND,
      ADMIN_CHANNELS.PAYMENTS_PARTIAL_REFUND,
      ADMIN_CHANNELS.PAYMENTS_FREEZE,
      ADMIN_CHANNELS.PAYMENTS_ADJUSTMENT,
    ].sort();
    expect(channels).toEqual(expected);
  });

  it('strictly prohibits generic HTTP IPC channels', () => {
    expect(registeredHandlers.has('api-request')).toBe(false);
    expect(registeredHandlers.has('http-request')).toBe(false);
    expect(registeredHandlers.has('request')).toBe(false);
    expect(registeredHandlers.has('ipc-invoke')).toBe(false);
  });
});

// ── Login Tests ──────────────────────────────────────────────────────────────

describe('admin:login', () => {
  let challengeStore: OtpChallengeStore;
  let login: Function;

  beforeEach(() => {
    registeredHandlers.clear();
    challengeStore = new OtpChallengeStore();
  });

  afterEach(() => unregisterIpcHandlers());

  it('direct admin login — returns AUTHENTICATED status with user (no token)', async () => {
    const secureStore = makeSecureStore();
    const apiClient = makeApiClient();
    registerIpcHandlers({ secureStore: secureStore as any, apiClient: apiClient as any, challengeStore });
    login = registeredHandlers.get(ADMIN_CHANNELS.LOGIN)!;

    const res = await login({}, { email: 'admin@trustnest.com', password: 'pass' });

    expect(res.success).toBe(true);
    expect(res.data.status).toBe('AUTHENTICATED');
    expect(res.data.user.role).toBe('admin');
    expect(res.data.user.admin_role).toBe('ADMIN');
    expect(res.data.user.admin_department).toBeNull();
  });

  // INV-01: Token must never be in the IPC response
  it('INV-01 — token NEVER appears in login IPC response', async () => {
    const secureStore = makeSecureStore();
    const apiClient = makeApiClient();
    registerIpcHandlers({ secureStore: secureStore as any, apiClient: apiClient as any, challengeStore });
    login = registeredHandlers.get(ADMIN_CHANNELS.LOGIN)!;

    const res = await login({}, { email: 'admin@trustnest.com', password: 'pass' });

    const forbidden = containsForbiddenProperty(res);
    expect(forbidden).toBeNull();
    expect(JSON.stringify(res)).not.toContain('eyJ'); // no JWT fragments
  });

  // INV-10: Token validated via /api/auth/me before being stored
  it('INV-10 — calls /api/auth/me to validate token before saving session', async () => {
    const secureStore = makeSecureStore();
    const apiClient = makeApiClient();
    registerIpcHandlers({ secureStore: secureStore as any, apiClient: apiClient as any, challengeStore });
    login = registeredHandlers.get(ADMIN_CHANNELS.LOGIN)!;

    await login({}, { email: 'admin@trustnest.com', password: 'pass' });

    expect(apiClient.getMe).toHaveBeenCalledWith(DIRECT_LOGIN_RESPONSE.token);
    expect(secureStore.saveSession).toHaveBeenCalledWith(DIRECT_LOGIN_RESPONSE.token);
  });

  // INV-02: OTP login — challengeId returned, NOT the backend otpSessionId
  it('INV-02 — OTP login returns challengeId (opaque), never the backend otpSessionId', async () => {
    const secureStore = makeSecureStore();
    const apiClient = makeApiClient({ login: vi.fn().mockResolvedValue(OTP_REQUIRED_RESPONSE) });
    registerIpcHandlers({ secureStore: secureStore as any, apiClient: apiClient as any, challengeStore });
    login = registeredHandlers.get(ADMIN_CHANNELS.LOGIN)!;

    const res = await login({}, { email: 'admin@trustnest.com', password: 'pass' });

    expect(res.success).toBe(true);
    expect(res.data.status).toBe('OTP_REQUIRED');
    expect(res.data.challengeId).toBeDefined();
    expect(typeof res.data.challengeId).toBe('string');
    expect(res.data.challengeId).not.toBe(OTP_REQUIRED_RESPONSE.otpSessionId);
    expect(JSON.stringify(res)).not.toContain(OTP_REQUIRED_RESPONSE.otpSessionId);
  });

  it('OTP login — maskedEmail is safe to return to renderer', async () => {
    const secureStore = makeSecureStore();
    const apiClient = makeApiClient({ login: vi.fn().mockResolvedValue(OTP_REQUIRED_RESPONSE) });
    registerIpcHandlers({ secureStore: secureStore as any, apiClient: apiClient as any, challengeStore });
    login = registeredHandlers.get(ADMIN_CHANNELS.LOGIN)!;

    const res = await login({}, { email: 'admin@trustnest.com', password: 'pass' });

    expect(res.data.maskedEmail).toBe('a***@trustnest.com');
  });

  it('OTP login — session NOT saved before OTP verification', async () => {
    const secureStore = makeSecureStore();
    const apiClient = makeApiClient({ login: vi.fn().mockResolvedValue(OTP_REQUIRED_RESPONSE) });
    registerIpcHandlers({ secureStore: secureStore as any, apiClient: apiClient as any, challengeStore });
    login = registeredHandlers.get(ADMIN_CHANNELS.LOGIN)!;

    await login({}, { email: 'admin@trustnest.com', password: 'pass' });

    expect(secureStore.saveSession).not.toHaveBeenCalled();
  });

  it('invalid credentials — returns AUTH_ERROR code', async () => {
    const { ApiError } = await import('../shared/ipc-contracts');
    const secureStore = makeSecureStore();
    const apiClient = makeApiClient({
      login: vi.fn().mockRejectedValue(new ApiError('Invalid email or password', 401)),
    });
    registerIpcHandlers({ secureStore: secureStore as any, apiClient: apiClient as any, challengeStore });
    login = registeredHandlers.get(ADMIN_CHANNELS.LOGIN)!;

    const res = await login({}, { email: 'admin@trustnest.com', password: 'wrong' });

    expect(res.success).toBe(false);
    expect(res.error.code).toBe('AUTH_ERROR');
  });

  it('rate limit (429) — returns RATE_LIMITED code', async () => {
    const { ApiError } = await import('../shared/ipc-contracts');
    const secureStore = makeSecureStore();
    const apiClient = makeApiClient({
      login: vi.fn().mockRejectedValue(new ApiError('Too many attempts', 429)),
    });
    registerIpcHandlers({ secureStore: secureStore as any, apiClient: apiClient as any, challengeStore });
    login = registeredHandlers.get(ADMIN_CHANNELS.LOGIN)!;

    const res = await login({}, { email: 'admin@trustnest.com', password: 'pass' });

    expect(res.success).toBe(false);
    expect(res.error.code).toBe('RATE_LIMITED');
  });

  it('missing email/password — returns VALIDATION_ERROR', async () => {
    const secureStore = makeSecureStore();
    const apiClient = makeApiClient();
    registerIpcHandlers({ secureStore: secureStore as any, apiClient: apiClient as any, challengeStore });
    login = registeredHandlers.get(ADMIN_CHANNELS.LOGIN)!;

    const res = await login({}, { email: '', password: '' });

    expect(res.success).toBe(false);
    expect(res.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects login if /api/auth/me returns non-admin role and does NOT save session', async () => {
    const secureStore = makeSecureStore();
    const apiClient = makeApiClient({
      getMe: vi.fn().mockResolvedValue({
        user: { ...VALID_ADMIN_USER, role: 'buyer' },
        onboarding: null,
      }),
    });
    registerIpcHandlers({ secureStore: secureStore as any, apiClient: apiClient as any, challengeStore });
    login = registeredHandlers.get(ADMIN_CHANNELS.LOGIN)!;

    const res = await login({}, { email: 'buyer@trustnest.com', password: 'pass' });

    expect(res.success).toBe(false);
    // extractAdminUser throws ApiError(message, 403) → FORBIDDEN code
    // 403 means: authenticated but account role is not admin → session not cleared
    expect(res.error.code).toBe('FORBIDDEN');
    expect(res.error.message).toContain('not authorized as a TrustNest Admin');
    expect(secureStore.saveSession).not.toHaveBeenCalled();
  });

  it('INV-09 — safeStorage failure during login fails closed with STORAGE_ERROR (no plaintext fallback)', async () => {
    const { StorageError } = await import('../shared/ipc-contracts');
    const secureStore = makeSecureStore();
    secureStore.saveSession.mockImplementation(() => {
      throw new StorageError('OS safeStorage encryption is unavailable. Plaintext credential persistence is prohibited.');
    });
    const apiClient = makeApiClient();
    registerIpcHandlers({ secureStore: secureStore as any, apiClient: apiClient as any, challengeStore });
    login = registeredHandlers.get(ADMIN_CHANNELS.LOGIN)!;

    const res = await login({}, { email: 'admin@trustnest.com', password: 'pass' });

    expect(res.success).toBe(false);
    expect(res.error.code).toBe('STORAGE_ERROR');
  });
});

// ── OTP Verification Tests ───────────────────────────────────────────────────

describe('admin:verify-otp', () => {
  let challengeStore: OtpChallengeStore;
  let loginHandler: Function;
  let verifyHandler: Function;

  beforeEach(() => {
    registeredHandlers.clear();
    challengeStore = new OtpChallengeStore();
  });

  afterEach(() => unregisterIpcHandlers());

  async function setupAndGetChallenge(apiClient: any, secureStore: any) {
    registerIpcHandlers({ secureStore, apiClient, challengeStore });
    loginHandler = registeredHandlers.get(ADMIN_CHANNELS.LOGIN)!;
    verifyHandler = registeredHandlers.get(ADMIN_CHANNELS.VERIFY_OTP)!;

    const loginRes = await loginHandler({}, { email: 'admin@trustnest.com', password: 'pass' });
    return loginRes.data.challengeId as string;
  }

  it('valid challenge + correct OTP — returns user (no token)', async () => {
    const secureStore = makeSecureStore();
    const apiClient = makeApiClient({ login: vi.fn().mockResolvedValue(OTP_REQUIRED_RESPONSE) });
    const challengeId = await setupAndGetChallenge(apiClient as any, secureStore as any);

    const res = await verifyHandler({}, { challengeId, code: '123456' });

    expect(res.success).toBe(true);
    expect(res.data.user).toBeDefined();
    expect(res.data.user.role).toBe('admin');
    const forbidden = containsForbiddenProperty(res);
    expect(forbidden).toBeNull();
  });

  // INV-02: Backend otpSessionId must never appear in IPC response
  it('INV-02 — backend otpSessionId NEVER appears in verify-otp IPC response', async () => {
    const secureStore = makeSecureStore();
    const apiClient = makeApiClient({ login: vi.fn().mockResolvedValue(OTP_REQUIRED_RESPONSE) });
    const challengeId = await setupAndGetChallenge(apiClient as any, secureStore as any);

    const res = await verifyHandler({}, { challengeId, code: '123456' });
    const serialized = JSON.stringify(res);

    expect(serialized).not.toContain(OTP_REQUIRED_RESPONSE.otpSessionId);
    expect(serialized).not.toContain('otpSessionId');
    expect(serialized).not.toContain('eyJ'); // no JWT
  });

  // INV-16: Single-use challenge
  it('INV-16 — challenge is single-use: second verify with same challengeId fails', async () => {
    const secureStore = makeSecureStore();
    const apiClient = makeApiClient({ login: vi.fn().mockResolvedValue(OTP_REQUIRED_RESPONSE) });
    const challengeId = await setupAndGetChallenge(apiClient as any, secureStore as any);

    await verifyHandler({}, { challengeId, code: '123456' });
    const res2 = await verifyHandler({}, { challengeId, code: '123456' });

    expect(res2.success).toBe(false);
    expect(res2.error.code).toBe('OTP_UNKNOWN_CHALLENGE');
  });

  it('INV-03 — OTP challenge never written to disk (challengeStore is in-memory)', () => {
    // OtpChallengeStore only uses a Map — no fs operations
    const store = new OtpChallengeStore();
    const id = store.create('backend-session-id', 'a***@test.com', 300);
    expect(id).toBeTruthy();
    expect(store.has(id)).toBe(true);
    // No file I/O methods exist on the store
    expect((store as any).filePath).toBeUndefined();
    expect((store as any).writeFile).toBeUndefined();
  });

  it('unknown challengeId — returns OTP_UNKNOWN_CHALLENGE', async () => {
    const secureStore = makeSecureStore();
    const apiClient = makeApiClient({ login: vi.fn().mockResolvedValue(OTP_REQUIRED_RESPONSE) });
    registerIpcHandlers({ secureStore: secureStore as any, apiClient: apiClient as any, challengeStore });
    verifyHandler = registeredHandlers.get(ADMIN_CHANNELS.VERIFY_OTP)!;

    const res = await verifyHandler({}, { challengeId: 'does-not-exist', code: '123456' });

    expect(res.success).toBe(false);
    expect(res.error.code).toBe('OTP_UNKNOWN_CHALLENGE');
  });

  it('INV-16 — expired challenge returns OTP_EXPIRED', async () => {
    const shortTtlStore = new OtpChallengeStore(1); // 1ms TTL
    const secureStore = makeSecureStore();
    const apiClient = makeApiClient({ login: vi.fn().mockResolvedValue(OTP_REQUIRED_RESPONSE) });
    registerIpcHandlers({ secureStore: secureStore as any, apiClient: apiClient as any, challengeStore: shortTtlStore });
    loginHandler = registeredHandlers.get(ADMIN_CHANNELS.LOGIN)!;
    verifyHandler = registeredHandlers.get(ADMIN_CHANNELS.VERIFY_OTP)!;

    const loginRes = await loginHandler({}, { email: 'admin@trustnest.com', password: 'pass' });
    const challengeId = loginRes.data.challengeId;

    await new Promise((r) => setTimeout(r, 10)); // wait for expiry

    const res = await verifyHandler({}, { challengeId, code: '123456' });

    expect(res.success).toBe(false);
    expect(res.error.code).toBe('OTP_EXPIRED');
  });

  // INV-10: Token validated via /api/auth/me before session saved
  it('INV-10 — calls /api/auth/me before saving session after OTP', async () => {
    const secureStore = makeSecureStore();
    const apiClient = makeApiClient({ login: vi.fn().mockResolvedValue(OTP_REQUIRED_RESPONSE) });
    const challengeId = await setupAndGetChallenge(apiClient as any, secureStore as any);

    await verifyHandler({}, { challengeId, code: '123456' });

    expect(apiClient.getMe).toHaveBeenCalledWith(OTP_VERIFY_RESPONSE.token);
    expect(secureStore.saveSession).toHaveBeenCalledWith(OTP_VERIFY_RESPONSE.token);
  });
});

// ── Session Restoration Tests ────────────────────────────────────────────────

describe('admin:get-session', () => {
  let getSession: Function;

  beforeEach(() => { registeredHandlers.clear(); });
  afterEach(() => unregisterIpcHandlers());

  // INV-04 + INV-05: Stored token is candidate only; /api/auth/me required
  it('INV-04/INV-05 — valid stored token + successful /api/auth/me → authenticated: true', async () => {
    const secureStore = makeSecureStore({ isReady: true, hasSession: true, token: 'valid-token' });
    const apiClient = makeApiClient({ getMe: vi.fn().mockResolvedValue(ME_RESPONSE) });
    const cs = new OtpChallengeStore();
    registerIpcHandlers({ secureStore: secureStore as any, apiClient: apiClient as any, challengeStore: cs });
    getSession = registeredHandlers.get(ADMIN_CHANNELS.GET_SESSION)!;

    const res = await getSession({});

    expect(res.success).toBe(true);
    expect(res.data.authenticated).toBe(true);
    expect(res.data.user.role).toBe('admin');
    expect(apiClient.getMe).toHaveBeenCalledWith('valid-token');
    // INV-01: No token in response
    const forbidden = containsForbiddenProperty(res);
    expect(forbidden).toBeNull();
  });

  it('no stored session → authenticated: false, reason: NO_SESSION', async () => {
    const secureStore = makeSecureStore({ isReady: true, hasSession: false, token: null });
    const apiClient = makeApiClient();
    const cs = new OtpChallengeStore();
    registerIpcHandlers({ secureStore: secureStore as any, apiClient: apiClient as any, challengeStore: cs });
    getSession = registeredHandlers.get(ADMIN_CHANNELS.GET_SESSION)!;

    const res = await getSession({});

    expect(res.data.authenticated).toBe(false);
    expect(res.data.reason).toBe('NO_SESSION');
    expect(apiClient.getMe).not.toHaveBeenCalled();
  });

  // INV-06: 401 clears credential
  it('INV-06 — 401 from /api/auth/me → session cleared, authenticated: false', async () => {
    const { ApiError } = await import('../shared/ipc-contracts');
    const secureStore = makeSecureStore({ isReady: true, hasSession: true, token: 'expired-token' });
    const apiClient = makeApiClient({
      getMe: vi.fn().mockRejectedValue(new ApiError('Unauthorized', 401)),
    });
    const cs = new OtpChallengeStore();
    registerIpcHandlers({ secureStore: secureStore as any, apiClient: apiClient as any, challengeStore: cs });
    getSession = registeredHandlers.get(ADMIN_CHANNELS.GET_SESSION)!;

    const res = await getSession({});

    expect(res.data.authenticated).toBe(false);
    expect(res.data.reason).toBe('SESSION_INVALID');
    expect(secureStore.clearSession).toHaveBeenCalled();
  });

  // INV-06: 403 clears credential
  it('INV-06 — 403 from /api/auth/me → session cleared, authenticated: false', async () => {
    const { ApiError } = await import('../shared/ipc-contracts');
    const secureStore = makeSecureStore({ isReady: true, hasSession: true, token: 'forbidden-token' });
    const apiClient = makeApiClient({
      getMe: vi.fn().mockRejectedValue(new ApiError('Forbidden', 403)),
    });
    const cs = new OtpChallengeStore();
    registerIpcHandlers({ secureStore: secureStore as any, apiClient: apiClient as any, challengeStore: cs });
    getSession = registeredHandlers.get(ADMIN_CHANNELS.GET_SESSION)!;

    const res = await getSession({});

    expect(res.data.authenticated).toBe(false);
    expect(res.data.reason).toBe('SESSION_INVALID');
    expect(secureStore.clearSession).toHaveBeenCalled();
  });

  // INV-07: Network failure preserves credential
  it('INV-07 — network failure does NOT clear stored credential', async () => {
    const secureStore = makeSecureStore({ isReady: true, hasSession: true, token: 'good-token' });
    const apiClient = makeApiClient({
      getMe: vi.fn().mockRejectedValue(new Error('fetch failed: ECONNREFUSED')),
    });
    const cs = new OtpChallengeStore();
    registerIpcHandlers({ secureStore: secureStore as any, apiClient: apiClient as any, challengeStore: cs });
    getSession = registeredHandlers.get(ADMIN_CHANNELS.GET_SESSION)!;

    const res = await getSession({});

    expect(res.data.authenticated).toBe(false);
    expect(res.data.reason).toBe('BACKEND_UNAVAILABLE');
    expect(secureStore.clearSession).not.toHaveBeenCalled(); // credential preserved
  });

  // INV-09: safeStorage unavailable fails closed
  it('INV-09 — safeStorage unavailable → authenticated: false, STORAGE_UNAVAILABLE', async () => {
    const secureStore = makeSecureStore({ isReady: false });
    const apiClient = makeApiClient();
    const cs = new OtpChallengeStore();
    registerIpcHandlers({ secureStore: secureStore as any, apiClient: apiClient as any, challengeStore: cs });
    getSession = registeredHandlers.get(ADMIN_CHANNELS.GET_SESSION)!;

    const res = await getSession({});

    expect(res.data.authenticated).toBe(false);
    expect(res.data.reason).toBe('STORAGE_UNAVAILABLE');
    expect(apiClient.getMe).not.toHaveBeenCalled();
  });

  // INV-08: Backend failure must not unlock AdminShell
  it('INV-08 — backend unavailable → authenticated: false (AdminShell not unlocked)', async () => {
    const secureStore = makeSecureStore({ isReady: true, hasSession: true, token: 'token' });
    const apiClient = makeApiClient({ getMe: vi.fn().mockRejectedValue(new Error('timeout')) });
    const cs = new OtpChallengeStore();
    registerIpcHandlers({ secureStore: secureStore as any, apiClient: apiClient as any, challengeStore: cs });
    getSession = registeredHandlers.get(ADMIN_CHANNELS.GET_SESSION)!;

    const res = await getSession({});

    expect(res.data.authenticated).toBe(false);
    // Application must not provide a user object when not authenticated
    expect((res.data as { user?: unknown }).user).toBeUndefined();
  });

  it('non-admin user returned by /api/auth/me → session cleared, authenticated: false', async () => {
    const secureStore = makeSecureStore({ isReady: true, hasSession: true, token: 'buyer-token' });
    const apiClient = makeApiClient({
      getMe: vi.fn().mockResolvedValue({ user: { ...VALID_ADMIN_USER, role: 'buyer' }, onboarding: null }),
    });
    const cs = new OtpChallengeStore();
    registerIpcHandlers({ secureStore: secureStore as any, apiClient: apiClient as any, challengeStore: cs });
    getSession = registeredHandlers.get(ADMIN_CHANNELS.GET_SESSION)!;

    const res = await getSession({});

    expect(res.data.authenticated).toBe(false);
    expect(secureStore.clearSession).toHaveBeenCalled();
  });
});

// ── Logout Tests ─────────────────────────────────────────────────────────────

describe('admin:logout', () => {
  let logoutHandler: Function;

  beforeEach(() => { registeredHandlers.clear(); });
  afterEach(() => unregisterIpcHandlers());

  it('successful logout — session cleared locally', async () => {
    const secureStore = makeSecureStore({ hasSession: true, token: 'token-123' });
    const apiClient = makeApiClient();
    const cs = new OtpChallengeStore();
    registerIpcHandlers({ secureStore: secureStore as any, apiClient: apiClient as any, challengeStore: cs });
    logoutHandler = registeredHandlers.get(ADMIN_CHANNELS.LOGOUT)!;

    const res = await logoutHandler({});

    expect(res.success).toBe(true);
    expect(secureStore.clearSession).toHaveBeenCalled();
    expect(apiClient.logout).toHaveBeenCalledWith('token-123');
  });

  it('backend logout failure — local session still cleared', async () => {
    const secureStore = makeSecureStore({ hasSession: true, token: 'token-abc' });
    const apiClient = makeApiClient({ logout: vi.fn().mockRejectedValue(new Error('network error')) });
    const cs = new OtpChallengeStore();
    registerIpcHandlers({ secureStore: secureStore as any, apiClient: apiClient as any, challengeStore: cs });
    logoutHandler = registeredHandlers.get(ADMIN_CHANNELS.LOGOUT)!;

    const res = await logoutHandler({});

    expect(res.success).toBe(true);
    expect(secureStore.clearSession).toHaveBeenCalled();
  });

  it('logout clears OTP challenges', async () => {
    const secureStore = makeSecureStore();
    const apiClient = makeApiClient();
    const cs = new OtpChallengeStore();
    cs.create('backend-session', 'a@b.com', 300);
    expect(cs.activeCount()).toBe(1);

    registerIpcHandlers({ secureStore: secureStore as any, apiClient: apiClient as any, challengeStore: cs });
    logoutHandler = registeredHandlers.get(ADMIN_CHANNELS.LOGOUT)!;

    await logoutHandler({});

    expect(cs.activeCount()).toBe(0);
  });
});

// ── Registration Tests ────────────────────────────────────────────────────────

describe('admin:register', () => {
  let registerHandler: Function;

  beforeEach(() => { registeredHandlers.clear(); });
  afterEach(() => unregisterIpcHandlers());

  it('valid registration — returns user (no token)', async () => {
    const secureStore = makeSecureStore();
    const apiClient = makeApiClient();
    const cs = new OtpChallengeStore();
    registerIpcHandlers({ secureStore: secureStore as any, apiClient: apiClient as any, challengeStore: cs });
    registerHandler = registeredHandlers.get(ADMIN_CHANNELS.REGISTER)!;

    const res = await registerHandler({}, VALID_REGISTER_FIELDS);

    expect(res.success).toBe(true);
    expect(res.data.user.role).toBe('admin');
    expect(res.data.user.admin_role).toBe('ADMIN');
    expect(res.data.user.admin_department).toBeNull();
    const forbidden = containsForbiddenProperty(res);
    expect(forbidden).toBeNull();
  });

  // INV-01: Token never in response
  it('INV-01 — registration response never contains token', async () => {
    const secureStore = makeSecureStore();
    const apiClient = makeApiClient();
    const cs = new OtpChallengeStore();
    registerIpcHandlers({ secureStore: secureStore as any, apiClient: apiClient as any, challengeStore: cs });
    registerHandler = registeredHandlers.get(ADMIN_CHANNELS.REGISTER)!;

    const res = await registerHandler({}, VALID_REGISTER_FIELDS);

    expect(JSON.stringify(res)).not.toContain('eyJ');
    expect(JSON.stringify(res)).not.toContain(REGISTER_RESPONSE.token);
  });

  // INV-10: Token validated before persistence
  it('INV-10 — calls /api/auth/me before saving registration token', async () => {
    const secureStore = makeSecureStore();
    const apiClient = makeApiClient();
    const cs = new OtpChallengeStore();
    registerIpcHandlers({ secureStore: secureStore as any, apiClient: apiClient as any, challengeStore: cs });
    registerHandler = registeredHandlers.get(ADMIN_CHANNELS.REGISTER)!;

    await registerHandler({}, VALID_REGISTER_FIELDS);

    expect(apiClient.getMe).toHaveBeenCalledWith(REGISTER_RESPONSE.token);
    expect(secureStore.saveSession).toHaveBeenCalledWith(REGISTER_RESPONSE.token);
  });

  it('invalid access code — returns error (no session saved)', async () => {
    const { ApiError } = await import('../shared/ipc-contracts');
    const secureStore = makeSecureStore();
    const apiClient = makeApiClient({
      registerAdmin: vi.fn().mockRejectedValue(new ApiError('Invalid or expired access code', 400)),
    });
    const cs = new OtpChallengeStore();
    registerIpcHandlers({ secureStore: secureStore as any, apiClient: apiClient as any, challengeStore: cs });
    registerHandler = registeredHandlers.get(ADMIN_CHANNELS.REGISTER)!;

    const res = await registerHandler({}, VALID_REGISTER_FIELDS);

    expect(res.success).toBe(false);
    expect(secureStore.saveSession).not.toHaveBeenCalled();
  });

  it('validation error — missing required field returns VALIDATION_ERROR', async () => {
    const secureStore = makeSecureStore();
    const apiClient = makeApiClient();
    const cs = new OtpChallengeStore();
    registerIpcHandlers({ secureStore: secureStore as any, apiClient: apiClient as any, challengeStore: cs });
    registerHandler = registeredHandlers.get(ADMIN_CHANNELS.REGISTER)!;

    const res = await registerHandler({}, { ...VALID_REGISTER_FIELDS, inviteCode: 'short' });

    expect(res.success).toBe(false);
    expect(res.error.code).toBe('VALIDATION_ERROR');
  });

  // INV-14: No department or role fields accepted by backend
  it('INV-14 — registration payload does not contain department or role', async () => {
    const secureStore = makeSecureStore();
    const apiClient = makeApiClient();
    const cs = new OtpChallengeStore();
    registerIpcHandlers({ secureStore: secureStore as any, apiClient: apiClient as any, challengeStore: cs });
    registerHandler = registeredHandlers.get(ADMIN_CHANNELS.REGISTER)!;

    await registerHandler({}, VALID_REGISTER_FIELDS);

    const callArgs = (apiClient.registerAdmin as any).mock.calls[0][0];
    expect(callArgs.department).toBeUndefined();
    expect(callArgs.role).toBeUndefined();
    expect(callArgs.adminRole).toBeUndefined();
  });
});

// ── Boundary Tests ────────────────────────────────────────────────────────────

describe('Security Boundary — Forbidden Properties', () => {
  it('FORBIDDEN_RENDERER_PROPERTIES list covers all sensitive properties', () => {
    const required = ['token', 'accessToken', 'refreshToken', 'otpSessionId', 'encryptionKey'];
    for (const prop of required) {
      expect(FORBIDDEN_RENDERER_PROPERTIES).toContain(prop);
    }
  });

  it('containsForbiddenProperty detects nested token', () => {
    const obj = { success: true, data: { nested: { token: 'jwt-here' } } };
    expect(containsForbiddenProperty(obj)).toBe('token');
  });

  it('containsForbiddenProperty returns null for safe objects', () => {
    const obj = { success: true, data: { user: { id: '1', role: 'admin', name: 'Test' } } };
    expect(containsForbiddenProperty(obj)).toBeNull();
  });

  it('no generic HTTP IPC channel exists', () => {
    registeredHandlers.clear();
    const cs = new OtpChallengeStore();
    registerIpcHandlers({
      secureStore: makeSecureStore() as any,
      apiClient: makeApiClient() as any,
      challengeStore: cs,
    });
    const channels = Array.from(registeredHandlers.keys());
    const genericNames = ['api-request', 'http-request', 'fetch', 'ipc-invoke', 'generic-api'];
    for (const g of genericNames) {
      expect(channels).not.toContain(g);
    }
    unregisterIpcHandlers();
  });
});

// ── OtpChallengeStore Unit Tests ─────────────────────────────────────────────

describe('OtpChallengeStore', () => {
  it('generates different challengeIds for each create call', () => {
    const store = new OtpChallengeStore();
    const id1 = store.create('session-1');
    const id2 = store.create('session-2');
    // create() clears previous, but IDs must be unique
    expect(id1).not.toBe(id2);
  });

  it('superseded login clears previous challenge', () => {
    const store = new OtpChallengeStore();
    const id1 = store.create('session-1');
    store.create('session-2'); // supersedes
    expect(store.has(id1)).toBe(false);
  });

  it('consume returns backendOtpSessionId and removes challenge', () => {
    const store = new OtpChallengeStore();
    const id = store.create('backend-id-xyz');
    const backendId = store.consume(id);
    expect(backendId).toBe('backend-id-xyz');
    expect(store.has(id)).toBe(false);
  });

  it('consume unknown id returns null', () => {
    const store = new OtpChallengeStore();
    expect(store.consume('nonexistent')).toBeNull();
  });

  it('clearAll removes all challenges', () => {
    const store = new OtpChallengeStore(99999);
    store.create('s1');
    store.create('s2');
    store.clearAll();
    expect(store.activeCount()).toBe(0);
  });
});
