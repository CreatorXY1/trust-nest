/**
 * Job 2.5 — Disputes IPC Handler & Schema Tests
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  ADMIN_CHANNELS,
  SAFE_DISPUTE_STATUSES,
  DisputesUpdateRequestSchema,
  DisputesGetRequestSchema,
  DisputesListRequestSchema,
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

const DETAIL_STUB = { dispute: { id: 'd1', status: 'OPEN' }, evidence: [], messages: [], statusLogs: [], resolutions: [], appeals: [] };

function makeDeps(overrides?: any) {
  const secureStore = {
    getSession: vi.fn().mockReturnValue({ token: 'tok.test.2' }),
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
    listAdminDisputes: vi.fn().mockResolvedValue({ disputes: [{ id: 'd1', status: 'OPEN' }] }),
    getAdminDisputeDetail: vi.fn().mockResolvedValue(DETAIL_STUB),
    updateAdminDisputeStatus: vi.fn().mockResolvedValue({ success: true, status: 'IN_REVIEW' }),
    listAdminUsers: vi.fn().mockResolvedValue({ users: [] }),
    updateUserVerification: vi.fn().mockResolvedValue({ user: {} }),
    ...overrides,
  };
  return { secureStore, apiClient } as any;
}

describe('Disputes — Channel Registry', () => {
  it('DISPUTES_LIST channel is correct', () => expect(ADMIN_CHANNELS.DISPUTES_LIST).toBe('admin:disputes:list'));
  it('DISPUTES_GET channel is correct',  () => expect(ADMIN_CHANNELS.DISPUTES_GET).toBe('admin:disputes:get'));
  it('DISPUTES_UPDATE channel is correct', () => expect(ADMIN_CHANNELS.DISPUTES_UPDATE).toBe('admin:disputes:update'));
  it('no resolve or appeal channel exists (deferred)', () => {
    const vals = Object.entries(ADMIN_CHANNELS)
      .filter(([key]) => !key.startsWith('COLLABORATION_'))
      .map(([, value]) => value);
    expect(vals.some((v) => /resolve|appeal/.test(String(v)))).toBe(false);
  });
});

describe('Disputes — SAFE_DISPUTE_STATUSES', () => {
  it('contains exactly 2 entries', () => expect(SAFE_DISPUTE_STATUSES).toHaveLength(2));
  it('contains OPEN', () => expect(SAFE_DISPUTE_STATUSES).toContain('OPEN'));
  it('contains IN_REVIEW', () => expect(SAFE_DISPUTE_STATUSES).toContain('IN_REVIEW'));
  it('does NOT contain RESOLVED', () => expect(SAFE_DISPUTE_STATUSES).not.toContain('RESOLVED'));
  it('does NOT contain CLOSED', () => expect(SAFE_DISPUTE_STATUSES).not.toContain('CLOSED'));
});

describe('Disputes — Zod Schema: Update', () => {
  it('accepts OPEN', () => {
    const r = DisputesUpdateRequestSchema.safeParse({ disputeId: 'd1', status: 'OPEN' });
    expect(r.success).toBe(true);
  });
  it('accepts IN_REVIEW', () => {
    const r = DisputesUpdateRequestSchema.safeParse({ disputeId: 'd1', status: 'IN_REVIEW' });
    expect(r.success).toBe(true);
  });
  it('rejects RESOLVED (requires Finance/Dispute Authorization)', () => {
    const r = DisputesUpdateRequestSchema.safeParse({ disputeId: 'd1', status: 'RESOLVED' });
    expect(r.success).toBe(false);
  });
  it('rejects CLOSED (requires Finance/Dispute Authorization)', () => {
    const r = DisputesUpdateRequestSchema.safeParse({ disputeId: 'd1', status: 'CLOSED' });
    expect(r.success).toBe(false);
  });
  it('rejects empty disputeId', () => {
    const r = DisputesUpdateRequestSchema.safeParse({ disputeId: '', status: 'OPEN' });
    expect(r.success).toBe(false);
  });
  it('schema does NOT contain an orderStatus field', () => {
    const r = DisputesUpdateRequestSchema.safeParse({ disputeId: 'd1', status: 'OPEN', orderStatus: 'REFUNDED' });
    // Should still pass (orderStatus stripped) or fail gracefully
    if (r.success) {
      expect((r.data as any).orderStatus).toBeUndefined();
    }
  });
});

describe('Disputes — IPC Handler', () => {
  beforeEach(() => registeredHandlers.clear());
  afterEach(() => unregisterIpcHandlers());

  it('listDisputes returns disputes', async () => {
    const deps = makeDeps();
    registerIpcHandlers(deps);
    const h = registeredHandlers.get(ADMIN_CHANNELS.DISPUTES_LIST);
    const result = await h!({}, { status: 'OPEN' });
    expect(result.success).toBe(true);
    expect(Array.isArray(result.data.disputes)).toBe(true);
  });

  it('getDisputeDetail returns detail', async () => {
    const deps = makeDeps();
    registerIpcHandlers(deps);
    const h = registeredHandlers.get(ADMIN_CHANNELS.DISPUTES_GET);
    const result = await h!({}, { disputeId: 'd1' });
    expect(result.success).toBe(true);
    expect(result.data.dispute).toBeDefined();
  });

  it('updateDisputeStatus does NOT send orderStatus to apiClient', async () => {
    const deps = makeDeps();
    registerIpcHandlers(deps);
    const h = registeredHandlers.get(ADMIN_CHANNELS.DISPUTES_UPDATE);
    await h!({}, { disputeId: 'd1', status: 'IN_REVIEW' });
    const [, , status] = deps.apiClient.updateAdminDisputeStatus.mock.calls[0];
    // Verify that the 4th arg (resolutionNote) has no orderStatus — by checking the API was called without 5th arg
    expect(deps.apiClient.updateAdminDisputeStatus.mock.calls[0]).toHaveLength(4);
  });

  it('updateDispute rejects RESOLVED schema at IPC layer', async () => {
    const deps = makeDeps();
    registerIpcHandlers(deps);
    const h = registeredHandlers.get(ADMIN_CHANNELS.DISPUTES_UPDATE);
    const result = await h!({}, { disputeId: 'd1', status: 'RESOLVED' });
    expect(result.success).toBe(false);
    expect(deps.apiClient.updateAdminDisputeStatus).not.toHaveBeenCalled();
  });

  it('401 clears session', async () => {
    const deps = makeDeps({ listAdminDisputes: vi.fn().mockRejectedValue(new ApiError('Unauthorized', 401)) });
    registerIpcHandlers(deps);
    const h = registeredHandlers.get(ADMIN_CHANNELS.DISPUTES_LIST);
    const result = await h!({}, {});
    expect(result.success).toBe(false);
    expect(deps.secureStore.clearSession).toHaveBeenCalled();
  });

  it('403 preserves session', async () => {
    const deps = makeDeps({ listAdminDisputes: vi.fn().mockRejectedValue(new ApiError('Forbidden', 403)) });
    registerIpcHandlers(deps);
    const h = registeredHandlers.get(ADMIN_CHANNELS.DISPUTES_LIST);
    const result = await h!({}, {});
    expect(result.success).toBe(false);
    expect(deps.secureStore.clearSession).not.toHaveBeenCalled();
  });
});
