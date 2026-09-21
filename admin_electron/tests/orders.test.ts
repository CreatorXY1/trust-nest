/**
 * Job 2.5 — Orders IPC Handler & Schema Tests
 * Validates the Order Financial Safety Rule at all three enforcement layers.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  ADMIN_CHANNELS,
  SAFE_ORDER_STATUSES,
  OrdersUpdateStatusRequestSchema,
  OrdersListRequestSchema,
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

function makeDeps() {
  const secureStore = {
    getSession: vi.fn().mockReturnValue({ token: 'tok.valid.1' }),
    clearSession: vi.fn(),
    saveSession: vi.fn(),
    isAvailable: vi.fn().mockReturnValue(true),
  };
  const apiClient = {
    ping: vi.fn(), login: vi.fn(), verifyOtp: vi.fn(), getMe: vi.fn(),
    logout: vi.fn(), registerAdmin: vi.fn(),
    getAdminOverview: vi.fn().mockResolvedValue({}),
    listAdminOrders: vi.fn().mockResolvedValue({ orders: [{ id: 'ord-1', status: 'PROCESSING' }] }),
    updateAdminOrderStatus: vi.fn().mockResolvedValue({ success: true, status: 'SHIPPED' }),
    listAdminDisputes: vi.fn().mockResolvedValue({ disputes: [] }),
    getAdminDisputeDetail: vi.fn().mockResolvedValue({ dispute: {}, evidence: [], messages: [], statusLogs: [], resolutions: [], appeals: [] }),
    updateAdminDisputeStatus: vi.fn().mockResolvedValue({ success: true, status: 'IN_REVIEW' }),
    listAdminUsers: vi.fn().mockResolvedValue({ users: [] }),
    updateUserVerification: vi.fn().mockResolvedValue({ user: {} }),
  };
  return { secureStore, apiClient } as any;
}

describe('Orders — Channel Registry', () => {
  it('ORDERS_LIST channel is correct', () => {
    expect(ADMIN_CHANNELS.ORDERS_LIST).toBe('admin:orders:list');
  });
  it('ORDERS_UPDATE_STATUS channel is correct', () => {
    expect(ADMIN_CHANNELS.ORDERS_UPDATE_STATUS).toBe('admin:orders:updateStatus');
  });
  it('has no resolve channel (deferred)', () => {
    const values = Object.entries(ADMIN_CHANNELS)
      .filter(([key]) => !key.startsWith('COLLABORATION_'))
      .map(([, value]) => value);
    expect(values.some((v) => v.includes('resolve'))).toBe(false);
  });
});

describe('Orders — Zod Schema: Safe Mutation Statuses', () => {
  it('accepts PROCESSING', () => {
    const r = OrdersUpdateStatusRequestSchema.safeParse({ orderId: 'o1', status: 'PROCESSING' });
    expect(r.success).toBe(true);
  });
  it('accepts SHIPPED', () => {
    const r = OrdersUpdateStatusRequestSchema.safeParse({ orderId: 'o1', status: 'SHIPPED' });
    expect(r.success).toBe(true);
  });
  it('accepts OUT_FOR_DELIVERY', () => {
    const r = OrdersUpdateStatusRequestSchema.safeParse({ orderId: 'o1', status: 'OUT_FOR_DELIVERY' });
    expect(r.success).toBe(true);
  });
  it('accepts DELIVERED', () => {
    const r = OrdersUpdateStatusRequestSchema.safeParse({ orderId: 'o1', status: 'DELIVERED' });
    expect(r.success).toBe(true);
  });
  it('rejects COMPLETED (triggers escrow release)', () => {
    const r = OrdersUpdateStatusRequestSchema.safeParse({ orderId: 'o1', status: 'COMPLETED' });
    expect(r.success).toBe(false);
  });
  it('rejects REFUNDED (triggers escrow refund)', () => {
    const r = OrdersUpdateStatusRequestSchema.safeParse({ orderId: 'o1', status: 'REFUNDED' });
    expect(r.success).toBe(false);
  });
  it('rejects DISPUTED (triggers escrow freeze)', () => {
    const r = OrdersUpdateStatusRequestSchema.safeParse({ orderId: 'o1', status: 'DISPUTED' });
    expect(r.success).toBe(false);
  });
  it('rejects HANDOVER_VERIFIED (triggers escrow release)', () => {
    const r = OrdersUpdateStatusRequestSchema.safeParse({ orderId: 'o1', status: 'HANDOVER_VERIFIED' });
    expect(r.success).toBe(false);
  });
  it('rejects CANCELLED', () => {
    const r = OrdersUpdateStatusRequestSchema.safeParse({ orderId: 'o1', status: 'CANCELLED' });
    expect(r.success).toBe(false);
  });
  it('rejects empty orderId', () => {
    const r = OrdersUpdateStatusRequestSchema.safeParse({ orderId: '', status: 'PROCESSING' });
    expect(r.success).toBe(false);
  });
  it('rejects note > 500 chars', () => {
    const r = OrdersUpdateStatusRequestSchema.safeParse({ orderId: 'o1', status: 'PROCESSING', note: 'x'.repeat(501) });
    expect(r.success).toBe(false);
  });
  it('SAFE_ORDER_STATUSES contains exactly 4 entries', () => {
    expect(SAFE_ORDER_STATUSES).toHaveLength(4);
    expect(SAFE_ORDER_STATUSES).toEqual(['PROCESSING', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED']);
  });
});

describe('Orders — List Schema', () => {
  it('accepts any status string for read filtering', () => {
    const r = OrdersListRequestSchema.safeParse({ status: 'COMPLETED' });
    expect(r.success).toBe(true);
  });
  it('accepts REFUNDED status for read filtering', () => {
    const r = OrdersListRequestSchema.safeParse({ status: 'REFUNDED' });
    expect(r.success).toBe(true);
  });
  it('accepts optional undefined', () => {
    const r = OrdersListRequestSchema.safeParse(undefined);
    expect(r.success).toBe(true);
  });
});

describe('Orders — IPC Handler', () => {
  beforeEach(() => registeredHandlers.clear());
  afterEach(() => unregisterIpcHandlers());

  it('listOrders returns orders on success', async () => {
    const deps = makeDeps();
    registerIpcHandlers(deps);
    const handler = registeredHandlers.get(ADMIN_CHANNELS.ORDERS_LIST);
    const result = await handler!({}, { status: 'PROCESSING' });
    expect(result.success).toBe(true);
    expect(result.data.orders).toBeDefined();
  });

  it('updateOrderStatus calls apiClient with safe status', async () => {
    const deps = makeDeps();
    registerIpcHandlers(deps);
    const handler = registeredHandlers.get(ADMIN_CHANNELS.ORDERS_UPDATE_STATUS);
    const result = await handler!({}, { orderId: 'ord-1', status: 'SHIPPED' });
    expect(result.success).toBe(true);
    expect(deps.apiClient.updateAdminOrderStatus).toHaveBeenCalledWith('tok.valid.1', 'ord-1', 'SHIPPED', undefined);
  });

  it('updateOrderStatus rejects COMPLETED before API call', async () => {
    const deps = makeDeps();
    registerIpcHandlers(deps);
    const handler = registeredHandlers.get(ADMIN_CHANNELS.ORDERS_UPDATE_STATUS);
    const result = await handler!({}, { orderId: 'ord-1', status: 'COMPLETED' });
    expect(result.success).toBe(false);
    expect(result.error.code).toBe('VALIDATION_ERROR');
    expect(deps.apiClient.updateAdminOrderStatus).not.toHaveBeenCalled();
  });

  it('401 clears session and returns AUTH_ERROR', async () => {
    const deps = makeDeps();
    deps.apiClient.listAdminOrders.mockRejectedValue(new ApiError('Unauthorized', 401));
    registerIpcHandlers(deps);
    const handler = registeredHandlers.get(ADMIN_CHANNELS.ORDERS_LIST);
    const result = await handler!({}, {});
    expect(result.success).toBe(false);
    expect(result.error.code).toBe('AUTH_ERROR');
    expect(deps.secureStore.clearSession).toHaveBeenCalled();
  });

  it('403 preserves session and returns FORBIDDEN', async () => {
    const deps = makeDeps();
    deps.apiClient.listAdminOrders.mockRejectedValue(new ApiError('Forbidden', 403));
    registerIpcHandlers(deps);
    const handler = registeredHandlers.get(ADMIN_CHANNELS.ORDERS_LIST);
    const result = await handler!({}, {});
    expect(result.success).toBe(false);
    expect(result.error.code).toBe('FORBIDDEN');
    expect(deps.secureStore.clearSession).not.toHaveBeenCalled();
  });
});
