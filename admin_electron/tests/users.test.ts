/**
 * Job 2.5 — Users IPC Handler & Schema Tests
 * Validates that updateUserVerification touches ONLY users.is_verified.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  ADMIN_CHANNELS,
  UsersVerifyRequestSchema,
  UsersListRequestSchema,
  ApiError,
} from '../shared/ipc-contracts';
import { registerIpcHandlers, unregisterIpcHandlers } from '../main/ipcHandlers';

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

const MOCK_USER = { id: 'u1', name: 'Alice', email: 'alice@test.com', role: 'buyer', adminRole: null, sellerType: null, isVerified: true, sellerCanSell: false, createdAt: new Date().toISOString(), deletedAt: null };

function makeDeps(overrides?: any) {
  const secureStore = {
    getSession: vi.fn().mockReturnValue({ token: 'tok.users.3' }),
    clearSession: vi.fn(),
    saveSession: vi.fn(),
    isAvailable: vi.fn().mockReturnValue(true),
  };
  const apiClient = {
    ping: vi.fn(), login: vi.fn(), verifyOtp: vi.fn(), getMe: vi.fn(),
    logout: vi.fn(), registerAdmin: vi.fn(),
    getAdminOverview: vi.fn().mockResolvedValue({}),
    listAdminOrders: vi.fn().mockResolvedValue({ orders: [] }),
    updateAdminOrderStatus: vi.fn().mockResolvedValue({ success: true }),
    listAdminDisputes: vi.fn().mockResolvedValue({ disputes: [] }),
    getAdminDisputeDetail: vi.fn().mockResolvedValue({ dispute: {}, evidence: [], messages: [], statusLogs: [], resolutions: [], appeals: [] }),
    updateAdminDisputeStatus: vi.fn().mockResolvedValue({ success: true }),
    listAdminUsers: vi.fn().mockResolvedValue({ users: [MOCK_USER] }),
    updateUserVerification: vi.fn().mockResolvedValue({ user: { ...MOCK_USER, isVerified: true } }),
    ...overrides,
  };
  return { secureStore, apiClient } as any;
}

describe('Users — Channel Registry', () => {
  it('USERS_LIST channel is correct',   () => expect(ADMIN_CHANNELS.USERS_LIST).toBe('admin:users:list'));
  it('USERS_VERIFY channel is correct', () => expect(ADMIN_CHANNELS.USERS_VERIFY).toBe('admin:users:verify'));
  it('no sellerApproval channel exists (deferred)', () => {
    const vals = Object.values(ADMIN_CHANNELS);
    expect(vals.some((v) => /sellerApproval|approve.*seller/i.test(String(v)))).toBe(false);
  });
});

describe('Users — Zod Schema: Verify', () => {
  it('accepts { userId, isVerified: true }', () => {
    const r = UsersVerifyRequestSchema.safeParse({ userId: 'u1', isVerified: true });
    expect(r.success).toBe(true);
  });
  it('accepts { userId, isVerified: false }', () => {
    const r = UsersVerifyRequestSchema.safeParse({ userId: 'u1', isVerified: false });
    expect(r.success).toBe(true);
  });
  it('rejects empty userId', () => {
    const r = UsersVerifyRequestSchema.safeParse({ userId: '', isVerified: true });
    expect(r.success).toBe(false);
  });
  it('rejects missing isVerified', () => {
    const r = UsersVerifyRequestSchema.safeParse({ userId: 'u1' });
    expect(r.success).toBe(false);
  });
  it('schema does NOT include sellerCanSell field', () => {
    // Ensure the schema shape does not accidentally expose seller operating permission
    const r = UsersVerifyRequestSchema.safeParse({ userId: 'u1', isVerified: true, sellerCanSell: true });
    if (r.success) {
      expect((r.data as any).sellerCanSell).toBeUndefined();
    }
  });
});

describe('Users — Zod Schema: List', () => {
  it('accepts role filter', () => {
    const r = UsersListRequestSchema.safeParse({ role: 'buyer' });
    expect(r.success).toBe(true);
  });
  it('accepts sellerType filter', () => {
    const r = UsersListRequestSchema.safeParse({ sellerType: 'business' });
    expect(r.success).toBe(true);
  });
  it('accepts includeDeleted: true', () => {
    const r = UsersListRequestSchema.safeParse({ includeDeleted: true });
    expect(r.success).toBe(true);
  });
  it('accepts undefined (all users)', () => {
    const r = UsersListRequestSchema.safeParse(undefined);
    expect(r.success).toBe(true);
  });
});

describe('Users — IPC Handler', () => {
  beforeEach(() => registeredHandlers.clear());
  afterEach(() => unregisterIpcHandlers());

  it('listUsers returns user list', async () => {
    const deps = makeDeps();
    registerIpcHandlers(deps);
    const h = registeredHandlers.get(ADMIN_CHANNELS.USERS_LIST);
    const result = await h!({}, { role: 'buyer' });
    expect(result.success).toBe(true);
    expect(result.data.users[0].name).toBe('Alice');
  });

  it('verifyUser calls updateUserVerification with correct args', async () => {
    const deps = makeDeps();
    registerIpcHandlers(deps);
    const h = registeredHandlers.get(ADMIN_CHANNELS.USERS_VERIFY);
    const result = await h!({}, { userId: 'u1', isVerified: true });
    expect(result.success).toBe(true);
    expect(deps.apiClient.updateUserVerification).toHaveBeenCalledWith('tok.users.3', 'u1', true);
  });

  it('verifyUser(false) can unverify a user', async () => {
    const deps = makeDeps({
      updateUserVerification: vi.fn().mockResolvedValue({ user: { ...MOCK_USER, isVerified: false } }),
    });
    registerIpcHandlers(deps);
    const h = registeredHandlers.get(ADMIN_CHANNELS.USERS_VERIFY);
    const result = await h!({}, { userId: 'u1', isVerified: false });
    expect(result.success).toBe(true);
    expect(deps.apiClient.updateUserVerification).toHaveBeenCalledWith('tok.users.3', 'u1', false);
  });

  it('verifyUser rejects invalid schema (missing isVerified)', async () => {
    const deps = makeDeps();
    registerIpcHandlers(deps);
    const h = registeredHandlers.get(ADMIN_CHANNELS.USERS_VERIFY);
    const result = await h!({}, { userId: 'u1' });
    expect(result.success).toBe(false);
    expect(result.error.code).toBe('VALIDATION_ERROR');
    expect(deps.apiClient.updateUserVerification).not.toHaveBeenCalled();
  });

  it('401 clears session on listUsers', async () => {
    const deps = makeDeps({
      listAdminUsers: vi.fn().mockRejectedValue(new ApiError('Unauthorized', 401)),
    });
    registerIpcHandlers(deps);
    const h = registeredHandlers.get(ADMIN_CHANNELS.USERS_LIST);
    const result = await h!({}, {});
    expect(result.success).toBe(false);
    expect(deps.secureStore.clearSession).toHaveBeenCalled();
  });

  it('403 preserves session on verifyUser', async () => {
    const deps = makeDeps({
      updateUserVerification: vi.fn().mockRejectedValue(new ApiError('Forbidden', 403)),
    });
    registerIpcHandlers(deps);
    const h = registeredHandlers.get(ADMIN_CHANNELS.USERS_VERIFY);
    const result = await h!({}, { userId: 'u1', isVerified: true });
    expect(result.success).toBe(false);
    expect(result.error.code).toBe('FORBIDDEN');
    expect(deps.secureStore.clearSession).not.toHaveBeenCalled();
  });
});
