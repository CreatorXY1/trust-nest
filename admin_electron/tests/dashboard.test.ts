/**
 * Job 2.5 — Dashboard IPC Handler Tests
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ADMIN_CHANNELS, ApiError } from '../shared/ipc-contracts';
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

const VALID_SESSION = { token: 'eyJtest.valid.token' };
const MOCK_OVERVIEW = {
  metrics: { buyers: 100, businessSellers: 20, admins: 5, totalOrders: 500, activeOrders: 42, openDisputes: 3, pendingAccountDeletions: 1 },
  recentOrders: [],
  recentDisputes: [],
};

function makeDeps(overrides?: Partial<{
  sessionToken: string | null;
  overviewResult: unknown;
  overviewError: Error | null;
}>) {
  const opts = { sessionToken: VALID_SESSION.token, overviewResult: MOCK_OVERVIEW, overviewError: null, ...overrides };
  const secureStore = {
    getSession: vi.fn().mockReturnValue(opts.sessionToken ? { token: opts.sessionToken } : null),
    clearSession: vi.fn(),
    saveSession: vi.fn(),
    isAvailable: vi.fn().mockReturnValue(true),
  };
  const apiClient = {
    ping: vi.fn(),
    login: vi.fn(),
    verifyOtp: vi.fn(),
    getMe: vi.fn(),
    logout: vi.fn(),
    registerAdmin: vi.fn(),
    getAdminOverview: vi.fn().mockImplementation(async () => {
      if (opts.overviewError) throw opts.overviewError;
      return opts.overviewResult;
    }),
    listAdminOrders: vi.fn().mockResolvedValue({ orders: [] }),
    updateAdminOrderStatus: vi.fn().mockResolvedValue({ success: true, status: 'PROCESSING' }),
    listAdminDisputes: vi.fn().mockResolvedValue({ disputes: [] }),
    getAdminDisputeDetail: vi.fn().mockResolvedValue({ dispute: {}, evidence: [], messages: [], statusLogs: [], resolutions: [], appeals: [] }),
    updateAdminDisputeStatus: vi.fn().mockResolvedValue({ success: true, status: 'IN_REVIEW' }),
    listAdminUsers: vi.fn().mockResolvedValue({ users: [] }),
    updateUserVerification: vi.fn().mockResolvedValue({ user: { id: 'u1', name: 'Test', email: 't@t.com', role: 'buyer', adminRole: null, sellerType: null, isVerified: true } }),
  };
  return { secureStore, apiClient } as any;
}

describe('Dashboard IPC Handler', () => {
  beforeEach(() => {
    registeredHandlers.clear();
  });
  afterEach(() => {
    unregisterIpcHandlers();
  });

  it('returns overview data on success', async () => {
    const deps = makeDeps();
    registerIpcHandlers(deps);
    const handler = registeredHandlers.get(ADMIN_CHANNELS.DASHBOARD_GET_OVERVIEW);
    expect(handler).toBeDefined();
    const result = await handler!({}, undefined);
    expect(result.success).toBe(true);
    expect(result.data).toEqual(MOCK_OVERVIEW);
    expect(deps.apiClient.getAdminOverview).toHaveBeenCalledWith(VALID_SESSION.token);
  });

  it('returns AUTH_ERROR and clears session on 401', async () => {
    const err = new ApiError('Unauthorized', 401);
    const deps = makeDeps({ overviewError: err });
    registerIpcHandlers(deps);
    const handler = registeredHandlers.get(ADMIN_CHANNELS.DASHBOARD_GET_OVERVIEW);
    const result = await handler!({}, undefined);
    expect(result.success).toBe(false);
    expect(result.error.code).toBe('AUTH_ERROR');
    expect(deps.secureStore.clearSession).toHaveBeenCalled();
  });

  it('returns FORBIDDEN and does NOT clear session on 403', async () => {
    const err = new ApiError('Forbidden', 403);
    const deps = makeDeps({ overviewError: err });
    registerIpcHandlers(deps);
    const handler = registeredHandlers.get(ADMIN_CHANNELS.DASHBOARD_GET_OVERVIEW);
    const result = await handler!({}, undefined);
    expect(result.success).toBe(false);
    expect(result.error.code).toBe('FORBIDDEN');
    expect(deps.secureStore.clearSession).not.toHaveBeenCalled();
  });

  it('returns AUTH_ERROR when no session token exists', async () => {
    const deps = makeDeps({ sessionToken: null });
    registerIpcHandlers(deps);
    const handler = registeredHandlers.get(ADMIN_CHANNELS.DASHBOARD_GET_OVERVIEW);
    const result = await handler!({}, undefined);
    expect(result.success).toBe(false);
    expect(result.error.code).toBe('AUTH_ERROR');
  });

  it('channel is registered in ADMIN_CHANNELS', () => {
    expect(ADMIN_CHANNELS.DASHBOARD_GET_OVERVIEW).toBe('admin:dashboard:getOverview');
  });
});
