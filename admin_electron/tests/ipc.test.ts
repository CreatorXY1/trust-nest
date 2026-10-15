import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ADMIN_CHANNELS } from '../shared/ipc-contracts';
import { registerIpcHandlers, unregisterIpcHandlers } from '../main/ipcHandlers';

const { registeredHandlers } = vi.hoisted(() => ({
  registeredHandlers: new Map<string, Function>(),
}));

vi.mock('electron', () => ({
  app: {
    getVersion: () => '1.0.0',
  },
  ipcMain: {
    handle: (channel: string, handler: Function) => {
      registeredHandlers.set(channel, handler);
    },
    removeHandler: (channel: string) => {
      registeredHandlers.delete(channel);
    },
  },
  shell: {
    openExternal: vi.fn().mockResolvedValue(true),
  },
}));

describe('IPC Channels, Allowlisting & Runtime Schema Validation', () => {
  const mockSecureStore = {
    isReady: vi.fn().mockReturnValue(true),
    hasStoredSession: vi.fn().mockReturnValue(false),
    getSession: vi.fn().mockReturnValue(null),
    clearSession: vi.fn(),
    saveSession: vi.fn(),
    isAvailable: vi.fn().mockReturnValue(true),
  } as any;

  const mockApiClient = {
    ping: vi.fn().mockResolvedValue({ ok: true, status: 200, latencyMs: 42, timestamp: '2026-09-08T00:00:00.000Z' }),
    login: vi.fn(), verifyOtp: vi.fn(), getMe: vi.fn(), logout: vi.fn(), registerAdmin: vi.fn(),
    getAdminOverview: vi.fn().mockResolvedValue({}),
    listAdminOrders: vi.fn().mockResolvedValue({ orders: [] }),
    updateAdminOrderStatus: vi.fn().mockResolvedValue({ success: true }),
    listAdminDisputes: vi.fn().mockResolvedValue({ disputes: [] }),
    getAdminDisputeDetail: vi.fn().mockResolvedValue({ dispute: {}, evidence: [], messages: [], statusLogs: [], resolutions: [], appeals: [] }),
    updateAdminDisputeStatus: vi.fn().mockResolvedValue({ success: true }),
    listAdminUsers: vi.fn().mockResolvedValue({ users: [] }),
    updateUserVerification: vi.fn().mockResolvedValue({ user: {} }),
    getAssignment: vi.fn().mockResolvedValue({ assignment: null, assignmentStatus: 'UNASSIGNED' }),
    acceptAssignment: vi.fn().mockResolvedValue({ success: true, assignmentStatus: 'ACTIVE', assignment: {} }),
  } as any;

  beforeEach(() => {
    registeredHandlers.clear();
    registerIpcHandlers({
      secureStore: mockSecureStore,
      apiClient: mockApiClient,
    });
  });

  it('registers only strictly allowlisted channels (Job 2.2 through Job 2.7)', () => {
    const channels = Array.from(registeredHandlers.keys())
      .filter((channel) => !channel.startsWith('collaboration:'))
      .sort();
    const expectedChannels = [
      ADMIN_CHANNELS.SYSTEM_INFO,
      ADMIN_CHANNELS.SESSION_STATUS,
      ADMIN_CHANNELS.PING_BACKEND,
      ADMIN_CHANNELS.OPEN_EXTERNAL,
      ADMIN_CHANNELS.LOGIN,
      ADMIN_CHANNELS.VERIFY_OTP,
      ADMIN_CHANNELS.GET_SESSION,
      ADMIN_CHANNELS.LOGOUT,
      ADMIN_CHANNELS.REGISTER,
      // Job 2.5
      ADMIN_CHANNELS.DASHBOARD_GET_OVERVIEW,
      ADMIN_CHANNELS.ORDERS_LIST,
      ADMIN_CHANNELS.ORDERS_UPDATE_STATUS,
      ADMIN_CHANNELS.DISPUTES_LIST,
      ADMIN_CHANNELS.DISPUTES_GET,
      ADMIN_CHANNELS.DISPUTES_UPDATE,
      ADMIN_CHANNELS.USERS_LIST,
      ADMIN_CHANNELS.USERS_VERIFY,
      // Job 2.6
      ADMIN_CHANNELS.ASSIGNMENT_GET,
      ADMIN_CHANNELS.ASSIGNMENT_ACCEPT,
      ADMIN_CHANNELS.ADMIN_TEAM_MEMBERS_LIST,
      ADMIN_CHANNELS.ADMIN_TEAM_INVITES_LIST,
      ADMIN_CHANNELS.ADMIN_TEAM_INVITE_CREATE,
      ADMIN_CHANNELS.ADMIN_TEAM_INVITE_REVOKE,
      ADMIN_CHANNELS.ADMIN_ASSIGNMENT_STATUS_UPDATE,
      ADMIN_CHANNELS.ENROLLMENT_PROVISION,
      ADMIN_CHANNELS.ENROLLMENT_LIST,
      ADMIN_CHANNELS.ENROLLMENT_GET,
      ADMIN_CHANNELS.ENROLLMENT_REVOKE,
      ADMIN_CHANNELS.REGISTER_ENROLLMENT,
      // Wave-2 operational channels
      ADMIN_CHANNELS.SELLERS_LIST,
      ADMIN_CHANNELS.SELLERS_UPDATE_APPROVAL,
      ADMIN_CHANNELS.SELLERS_RECORD_ACTION,
      ADMIN_CHANNELS.PRODUCTS_SUMMARY,
      ADMIN_CHANNELS.PRODUCTS_LIST,
      ADMIN_CHANNELS.PRODUCTS_REVIEW,
      ADMIN_CHANNELS.PRODUCTS_ESCROW_FEE_POLICY_GET,
      ADMIN_CHANNELS.PRODUCTS_ESCROW_FEE_POLICY_UPDATE,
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
      ADMIN_CHANNELS.USERS_ACCOUNT_STATUS,
      ADMIN_CHANNELS.STORE_HUB_REGISTRATIONS_LIST,
      ADMIN_CHANNELS.STORE_HUB_REGISTRATION_GET,
      ADMIN_CHANNELS.STORE_HUB_REGISTRATION_REVIEW,
      ADMIN_CHANNELS.STORE_HUB_REGISTRATION_PROVISION_MANAGER,
      ADMIN_CHANNELS.STORE_HUB_REGISTRATION_DOCUMENT,
      ADMIN_CHANNELS.STORE_HUB_DOCUMENT_REVIEW,
      ADMIN_CHANNELS.STORE_HUB_DOCUMENT_DELETE,
      ADMIN_CHANNELS.STORE_HUB_DOCUMENT_PURGE,
      ADMIN_CHANNELS.STORE_HUB_RECOVERY_CASES_LIST,
      ADMIN_CHANNELS.STORE_HUB_RECOVERY_CASE_GET,
      ADMIN_CHANNELS.STORE_HUB_RECOVERY_CASE_DECIDE,
      ADMIN_CHANNELS.STORE_HUB_RECOVERY_CASE_OPEN_ADMIN,
      ADMIN_CHANNELS.STORE_HUB_PAYOUTS_LIST,
      ADMIN_CHANNELS.STORE_HUB_PAYOUT_REVIEW,
      ADMIN_CHANNELS.STORE_HUB_TRANSITION_CASES_LIST,
      ADMIN_CHANNELS.STORE_HUB_TRANSITION_CASE_GET,
      ADMIN_CHANNELS.STORE_HUB_TRANSITION_CASE_CREATE,
      ADMIN_CHANNELS.STORE_HUB_TRANSITION_PRIMARY_DECIDE,
      ADMIN_CHANNELS.STORE_HUB_TRANSITION_RECUSAL,
      ADMIN_CHANNELS.STORE_HUB_TRANSITION_APPEAL_DECIDE,
      ADMIN_CHANNELS.STORE_HUB_TRANSITION_CLOSEOUT,
    ].sort();

    expect(channels).toEqual(expectedChannels);
  });

  it('strictly prohibits generic API IPC channels', () => {
    expect(registeredHandlers.has('api-request')).toBe(false);
    expect(registeredHandlers.has('request')).toBe(false);
    expect(registeredHandlers.has('http-request')).toBe(false);
    expect(registeredHandlers.has('generic-api')).toBe(false);
    expect(registeredHandlers.has('ipc-invoke')).toBe(false);
  });

  it('handles admin:system-info correctly and returns sanitized info', async () => {
    const handler = registeredHandlers.get(ADMIN_CHANNELS.SYSTEM_INFO)!;
    const response = await handler({}, {});

    expect(response.success).toBe(true);
    expect(response.data.appVersion).toBe('1.0.0');
    expect(response.data.platform).toBe(process.platform);
  });

  it('handles admin:session-status without leaking filesystem paths', async () => {
    const handler = registeredHandlers.get(ADMIN_CHANNELS.SESSION_STATUS)!;
    const response = await handler({}, {});

    expect(response.success).toBe(true);
    expect(response.data.storageReady).toBe(true);
    expect(response.data.hasStoredSession).toBe(false);
    expect(response.data.filePath).toBeUndefined();
    expect(response.data.key).toBeUndefined();
  });

  it('validates open-external payload and rejects malformed inputs via Zod', async () => {
    const handler = registeredHandlers.get(ADMIN_CHANNELS.OPEN_EXTERNAL)!;

    // Missing url property
    const res1 = await handler({}, {});
    expect(res1.success).toBe(false);
    expect(res1.error.code).toBe('VALIDATION_ERROR');

    // Empty url string
    const res2 = await handler({}, { url: '' });
    expect(res2.success).toBe(false);
    expect(res2.error.code).toBe('VALIDATION_ERROR');

    // Non-string url
    const res3 = await handler({}, { url: 12345 });
    expect(res3.success).toBe(false);
    expect(res3.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects unauthorized external URLs with FORBIDDEN_URL error', async () => {
    const handler = registeredHandlers.get(ADMIN_CHANNELS.OPEN_EXTERNAL)!;

    const res = await handler({}, { url: 'https://evil.com' });
    expect(res.success).toBe(false);
    expect(res.error.code).toBe('FORBIDDEN_URL');
  });

  it('cleans up handlers when unregistered', () => {
    unregisterIpcHandlers();
    expect(registeredHandlers.size).toBe(0);
  });
});
