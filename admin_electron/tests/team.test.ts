import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  ADMIN_CHANNELS,
  TeamInviteCreateRequestSchema,
  TeamInviteRevokeRequestSchema,
  AssignmentStatusUpdateRequestSchema,
  ApiError,
  containsForbiddenProperty,
} from '../shared/ipc-contracts';
import { registerIpcHandlers, unregisterIpcHandlers } from '../main/ipcHandlers';

const { registeredHandlers } = vi.hoisted(() => ({
  registeredHandlers: new Map<string, Function>(),
}));

vi.mock('electron', () => ({
  app: { getVersion: () => '1.0.0' },
  ipcMain: {
    handle: (channel: string, handler: Function) => registeredHandlers.set(channel, handler),
    removeHandler: (channel: string) => registeredHandlers.delete(channel),
  },
  shell: { openExternal: vi.fn().mockResolvedValue(true) },
}));

function makeDeps(overrides: Record<string, unknown> = {}) {
  const secureStore = {
    getSession: vi.fn().mockReturnValue({ token: 'team-session-token' }),
    clearSession: vi.fn(),
    isReady: vi.fn().mockReturnValue(true),
    hasStoredSession: vi.fn().mockReturnValue(true),
    saveSession: vi.fn(),
  };
  const apiClient = {
    ping: vi.fn(), login: vi.fn(), verifyOtp: vi.fn(), getMe: vi.fn(), logout: vi.fn(), registerAdmin: vi.fn(),
    getAdminOverview: vi.fn(), listAdminOrders: vi.fn(), updateAdminOrderStatus: vi.fn(),
    listAdminDisputes: vi.fn(), getAdminDisputeDetail: vi.fn(), updateAdminDisputeStatus: vi.fn(),
    listAdminUsers: vi.fn(), updateUserVerification: vi.fn(), getAssignment: vi.fn(), acceptAssignment: vi.fn(),
    listAdminTeamMembers: vi.fn().mockResolvedValue({ members: [] }),
    listAdminTeamInvites: vi.fn().mockResolvedValue({ invites: [] }),
    createAdminTeamInvite: vi.fn().mockResolvedValue({ invite: {}, inviteCode: '1234567890', accessCode: '1234567890', assignedEmployeeId: null, message: 'created' }),
    revokeAdminTeamInvite: vi.fn().mockResolvedValue({ invite: {} }),
    updateAdminAssignmentStatus: vi.fn().mockResolvedValue({ success: true, assignment: {} }),
    ...overrides,
  };
  return { secureStore, apiClient } as any;
}

describe('Job 2.7 — Admin Team IPC governance boundary', () => {
  beforeEach(() => registeredHandlers.clear());
  afterEach(() => unregisterIpcHandlers());

  it('registers only typed, purpose-built Admin Team channels', () => {
    registerIpcHandlers(makeDeps());
    expect(registeredHandlers.has(ADMIN_CHANNELS.ADMIN_TEAM_MEMBERS_LIST)).toBe(true);
    expect(registeredHandlers.has(ADMIN_CHANNELS.ADMIN_TEAM_INVITES_LIST)).toBe(true);
    expect(registeredHandlers.has(ADMIN_CHANNELS.ADMIN_TEAM_INVITE_CREATE)).toBe(true);
    expect(registeredHandlers.has(ADMIN_CHANNELS.ADMIN_TEAM_INVITE_REVOKE)).toBe(true);
    expect(registeredHandlers.has(ADMIN_CHANNELS.ADMIN_ASSIGNMENT_STATUS_UPDATE)).toBe(true);
    expect(registeredHandlers.has('generic-api')).toBe(false);
  });

  it('validates email-bound invite creation before backend invocation', async () => {
    const deps = makeDeps();
    registerIpcHandlers(deps);
    const handler = registeredHandlers.get(ADMIN_CHANNELS.ADMIN_TEAM_INVITE_CREATE)!;
    const result = await handler({}, { email: 'not-an-email' });
    expect(result.success).toBe(false);
    expect(result.error.code).toBe('VALIDATION_ERROR');
    expect(deps.apiClient.createAdminTeamInvite).not.toHaveBeenCalled();
  });

  it('passes governed invite creation through main-process auth only', async () => {
    const deps = makeDeps();
    registerIpcHandlers(deps);
    const handler = registeredHandlers.get(ADMIN_CHANNELS.ADMIN_TEAM_INVITE_CREATE)!;
    const result = await handler({}, {
      email: 'member@trustnest.com',
      targetTeam: 'FULFILLMENT_AND_LOGISTICS',
      targetFunctionalRole: 'TEAM_MEMBER',
    });
    expect(result.success).toBe(true);
    expect(deps.apiClient.createAdminTeamInvite).toHaveBeenCalledWith('team-session-token', {
      email: 'member@trustnest.com',
      targetTeam: 'FULFILLMENT_AND_LOGISTICS',
      targetFunctionalRole: 'TEAM_MEMBER',
    });
    expect(containsForbiddenProperty({
      success: result.success,
      data: result.success ? { invite: result.data.invite } : null,
    })).toBeNull();
  });

  it('preserves the authenticated session on a backend 403', async () => {
    const deps = makeDeps({
      revokeAdminTeamInvite: vi.fn().mockRejectedValue(new ApiError('Team Member is not permitted', 403, 'PERMISSION_DENIED')),
    });
    registerIpcHandlers(deps);
    const handler = registeredHandlers.get(ADMIN_CHANNELS.ADMIN_TEAM_INVITE_REVOKE)!;
    const result = await handler({}, { inviteId: '8f8f8d2a-7b21-4fd8-a3d2-42e9d9102b7a' });
    expect(result.success).toBe(false);
    expect(result.error.code).toBe('FORBIDDEN');
    expect(deps.secureStore.clearSession).not.toHaveBeenCalled();
  });

  it('clears the session on a backend 401 for assignment lifecycle mutation', async () => {
    const deps = makeDeps({
      updateAdminAssignmentStatus: vi.fn().mockRejectedValue(new ApiError('expired', 401)),
    });
    registerIpcHandlers(deps);
    const handler = registeredHandlers.get(ADMIN_CHANNELS.ADMIN_ASSIGNMENT_STATUS_UPDATE)!;
    const result = await handler({}, { assignmentId: '8f8f8d2a-7b21-4fd8-a3d2-42e9d9102b7a', status: 'SUSPENDED' });
    expect(result.success).toBe(false);
    expect(result.error.code).toBe('AUTH_ERROR');
    expect(deps.secureStore.clearSession).toHaveBeenCalled();
  });

  it('distinguishes suspended and revoked assignments without destroying the JWT session', async () => {
    for (const [status, expectedReason] of [['SUSPENDED', 'ASSIGNMENT_SUSPENDED'], ['REVOKED', 'ASSIGNMENT_REVOKED']] as const) {
      const deps = makeDeps({
        getMe: vi.fn().mockResolvedValue({
          user: { id: 'admin-1', name: 'Admin', email: 'admin@trustnest.com', role: 'admin' },
          adminContext: { assignmentStatus: status, team: 'PLATFORM_GOVERNANCE', functionalRole: 'TEAM_MEMBER', modules: [], effectivePermissions: [] },
        }),
      });
      registerIpcHandlers(deps);
      const handler = registeredHandlers.get(ADMIN_CHANNELS.GET_SESSION)!;
      const result = await handler({}, {});
      expect(result.success).toBe(true);
      expect(result.data.reason).toBe(expectedReason);
      expect(deps.secureStore.clearSession).not.toHaveBeenCalled();
      unregisterIpcHandlers();
      registeredHandlers.clear();
    }
  });

  it('keeps request schemas narrow and rejects arbitrary status values', () => {
    expect(TeamInviteCreateRequestSchema.safeParse({ email: 'a@trustnest.com', targetPermissions: ['orders.view'] }).success).toBe(true);
    expect(TeamInviteRevokeRequestSchema.safeParse({ inviteId: 'not-a-uuid' }).success).toBe(false);
    expect(AssignmentStatusUpdateRequestSchema.safeParse({ assignmentId: '8f8f8d2a-7b21-4fd8-a3d2-42e9d9102b7a', status: 'PAUSED' }).success).toBe(false);
  });
});
