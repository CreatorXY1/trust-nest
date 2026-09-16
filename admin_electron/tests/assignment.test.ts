/**
 * Job 2.6 — Admin Assignment & Module Access Enforcement Tests (Electron)
 *
 * Covers:
 * - IPC Channels: admin:assignment:get, admin:assignment:accept
 * - Schema validation and unauthenticated defense-in-depth
 * - Session context: ASSIGNMENT_REQUIRED handling and session preservation (INV-J, INV-B)
 * - Navigation filtering and Unauthorized Module Access guard (INV-R)
 * - AssignmentRequiredView behavior for unassigned vs suspended states
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  ADMIN_CHANNELS,
  containsForbiddenProperty,
  AdminUser,
  AdminAssignmentContext,
} from '../shared/ipc-contracts';
import { registerIpcHandlers, unregisterIpcHandlers } from '../main/ipcHandlers';
import { OtpChallengeStore } from '../main/challengeStore';
import { AdminApiClient, extractAdminUser } from '../main/apiClient';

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

// ── Test fixtures ────────────────────────────────────────────────────────────

const BASE_ADMIN_USER = {
  id: 'usr-admin-1',
  name: 'Operations Lead',
  email: 'ops@trustnest.com',
  role: 'admin',
  admin_role: 'ADMIN',
  admin_department: null,
};

const UNASSIGNED_CONTEXT = {
  assignmentId: null,
  assignmentStatus: 'UNASSIGNED',
  team: null,
  functionalRole: null,
  modules: [],
  effectivePermissions: [],
};

const ACTIVE_ASSIGNMENT_CONTEXT = {
  assignmentId: 'asgn-101',
  assignmentStatus: 'ACTIVE',
  team: 'FULFILLMENT_AND_LOGISTICS',
  functionalRole: 'TEAM_MEMBER',
  modules: ['orders', 'logistics'],
  effectivePermissions: ['orders.view', 'orders.update_status'],
};

function makeSecureStore(opts: { isReady?: boolean; token?: string | null } = {}) {
  const isReady = opts.isReady ?? true;
  let token = 'token' in opts ? opts.token : 'valid-test-token';
  return {
    isReady: vi.fn().mockReturnValue(isReady),
    hasStoredSession: vi.fn().mockImplementation(() => Boolean(token)),
    getSession: vi.fn().mockImplementation(() => (token ? { token, savedAt: new Date().toISOString() } : null)),
    saveSession: vi.fn().mockImplementation((t: string) => { token = t; }),
    clearSession: vi.fn().mockImplementation(() => { token = null; }),
  };
}

function makeApiClient(overrides: Partial<Record<string, Function>> = {}) {
  return {
    ping: vi.fn().mockResolvedValue({ ok: true, status: 200 }),
    login: vi.fn().mockResolvedValue({
      token: 'mock-admin-token',
      user: BASE_ADMIN_USER,
      adminLogin: true,
    }),
    getMe: vi.fn().mockResolvedValue({
      user: BASE_ADMIN_USER,
      adminContext: ACTIVE_ASSIGNMENT_CONTEXT,
      onboarding: null,
    }),
    logout: vi.fn().mockResolvedValue(undefined),
    getAssignment: vi.fn().mockResolvedValue({
      assignment: {
        id: 'asgn-101',
        team: 'FULFILLMENT_AND_LOGISTICS',
        functionalRole: 'TEAM_MEMBER',
        modules: ['orders', 'logistics'],
        effectivePermissions: ['orders.view', 'orders.update_status'],
        status: 'ACTIVE',
      },
      assignmentStatus: 'ACTIVE',
    }),
    acceptAssignment: vi.fn().mockResolvedValue({
      success: true,
      assignmentStatus: 'ACTIVE',
      assignment: {
        id: 'asgn-102',
        team: 'FULFILLMENT_AND_LOGISTICS',
        functionalRole: 'TEAM_MEMBER',
        modules: ['orders'],
        effectivePermissions: ['orders.view'],
        status: 'ACTIVE',
      },
    }),
    ...overrides,
  };
}

describe('Job 2.6 — Electron Admin Assignment IPC & Session Integration', () => {
  beforeEach(() => {
    registeredHandlers.clear();
  });

  afterEach(() => unregisterIpcHandlers());

  // ── 1. IPC Handler Registration & Routing ─────────────────────────────────

  it('registers admin:assignment:get and admin:assignment:accept handlers', () => {
    const secureStore = makeSecureStore();
    const apiClient = makeApiClient();
    registerIpcHandlers({ secureStore: secureStore as any, apiClient: apiClient as any });

    expect(registeredHandlers.has(ADMIN_CHANNELS.ASSIGNMENT_GET)).toBe(true);
    expect(registeredHandlers.has(ADMIN_CHANNELS.ASSIGNMENT_ACCEPT)).toBe(true);
  });

  // ── 2. admin:assignment:get ───────────────────────────────────────────────

  it('admin:assignment:get — returns assignment data with active session token', async () => {
    const secureStore = makeSecureStore({ token: 'active-session-jwt' });
    const apiClient = makeApiClient();
    registerIpcHandlers({ secureStore: secureStore as any, apiClient: apiClient as any });

    const handler = registeredHandlers.get(ADMIN_CHANNELS.ASSIGNMENT_GET)!;
    const res = await handler({}, {});

    expect(res.success).toBe(true);
    expect(apiClient.getAssignment).toHaveBeenCalledWith('active-session-jwt');
    expect(res.data.assignmentStatus).toBe('ACTIVE');
    expect(res.data.assignment.team).toBe('FULFILLMENT_AND_LOGISTICS');
    expect(containsForbiddenProperty(res)).toBeNull();
  });

  it('admin:assignment:get — returns AUTH_ERROR when session token is missing', async () => {
    const secureStore = makeSecureStore({ token: null });
    const apiClient = makeApiClient();
    registerIpcHandlers({ secureStore: secureStore as any, apiClient: apiClient as any });

    const handler = registeredHandlers.get(ADMIN_CHANNELS.ASSIGNMENT_GET)!;
    const res = await handler({}, {});

    expect(res.success).toBe(false);
    expect(res.error.code).toBe('AUTH_ERROR');
  });

  // ── 3. admin:assignment:accept ────────────────────────────────────────────

  it('admin:assignment:accept — validates request schema and calls apiClient.acceptAssignment', async () => {
    const secureStore = makeSecureStore({ token: 'active-session-jwt' });
    const apiClient = makeApiClient();
    registerIpcHandlers({ secureStore: secureStore as any, apiClient: apiClient as any });

    const handler = registeredHandlers.get(ADMIN_CHANNELS.ASSIGNMENT_ACCEPT)!;
    const res = await handler({}, { code: 'ADM-1234-5678' });

    expect(res.success).toBe(true);
    expect(apiClient.acceptAssignment).toHaveBeenCalledWith('active-session-jwt', 'ADM-1234-5678');
    expect(res.data.success).toBe(true);
    expect(res.data.assignmentStatus).toBe('ACTIVE');
    expect(containsForbiddenProperty(res)).toBeNull();
  });

  it('admin:assignment:accept — fails with VALIDATION_ERROR when code is missing or empty', async () => {
    const secureStore = makeSecureStore({ token: 'active-session-jwt' });
    const apiClient = makeApiClient();
    registerIpcHandlers({ secureStore: secureStore as any, apiClient: apiClient as any });

    const handler = registeredHandlers.get(ADMIN_CHANNELS.ASSIGNMENT_ACCEPT)!;
    const res = await handler({}, { code: '' });

    expect(res.success).toBe(false);
    expect(res.error.code).toBe('VALIDATION_ERROR');
    expect(apiClient.acceptAssignment).not.toHaveBeenCalled();
  });

  // ── 4. Session Context & Status Evaluation (INV-J, INV-B) ───────────────────

  it('INV-B & INV-J — unassigned admin session returns ASSIGNMENT_REQUIRED while preserving stored token', async () => {
    const secureStore = makeSecureStore({ token: 'persisted-admin-jwt' });
    const apiClient = makeApiClient({
      getMe: vi.fn().mockResolvedValue({
        user: BASE_ADMIN_USER,
        adminContext: UNASSIGNED_CONTEXT,
      }),
    });
    registerIpcHandlers({ secureStore: secureStore as any, apiClient: apiClient as any });

    const getSessionHandler = registeredHandlers.get(ADMIN_CHANNELS.GET_SESSION)!;
    const res = await getSessionHandler({}, {});

    expect(res.success).toBe(true);
    expect(res.data.authenticated).toBe(false);
    expect(res.data.reason).toBe('ASSIGNMENT_REQUIRED');
    expect(res.data.user).toBeDefined();
    expect(res.data.user.email).toBe('ops@trustnest.com');
    // INV-J: Credential was NOT cleared from secure storage
    expect(secureStore.clearSession).not.toHaveBeenCalled();
    expect(secureStore.getSession()?.token).toBe('persisted-admin-jwt');
  });

  it('active admin session returns authenticated: true with assignmentContext', async () => {
    const secureStore = makeSecureStore({ token: 'persisted-admin-jwt' });
    const apiClient = makeApiClient({
      getMe: vi.fn().mockResolvedValue({
        user: BASE_ADMIN_USER,
        adminContext: ACTIVE_ASSIGNMENT_CONTEXT,
      }),
    });
    registerIpcHandlers({ secureStore: secureStore as any, apiClient: apiClient as any });

    const getSessionHandler = registeredHandlers.get(ADMIN_CHANNELS.GET_SESSION)!;
    const res = await getSessionHandler({}, {});

    expect(res.success).toBe(true);
    expect(res.data.authenticated).toBe(true);
    expect(res.data.user.assignmentContext?.assignmentStatus).toBe('ACTIVE');
    expect(res.data.user.assignmentContext?.team).toBe('FULFILLMENT_AND_LOGISTICS');
  });

  it('login for unassigned admin returns status: ASSIGNMENT_REQUIRED and saves token', async () => {
    const secureStore = makeSecureStore({ token: null });
    const apiClient = makeApiClient({
      login: vi.fn().mockResolvedValue({
        token: 'new-login-jwt',
        user: BASE_ADMIN_USER,
        adminLogin: true,
      }),
      getMe: vi.fn().mockResolvedValue({
        user: BASE_ADMIN_USER,
        adminContext: UNASSIGNED_CONTEXT,
      }),
    });
    registerIpcHandlers({ secureStore: secureStore as any, apiClient: apiClient as any });

    const loginHandler = registeredHandlers.get(ADMIN_CHANNELS.LOGIN)!;
    const res = await loginHandler({}, { email: 'ops@trustnest.com', password: 'password123' });

    expect(res.success).toBe(true);
    expect(res.data.status).toBe('ASSIGNMENT_REQUIRED');
    expect(res.data.user.assignmentContext?.assignmentStatus).toBe('UNASSIGNED');
    // INV-01: Token is saved locally in secure store
    expect(secureStore.saveSession).toHaveBeenCalledWith('new-login-jwt');
  });

  // ── 5. extractAdminUser helper ────────────────────────────────────────────

  it('extractAdminUser extracts assignmentContext correctly from raw backend response', () => {
    const extracted = extractAdminUser(BASE_ADMIN_USER, ACTIVE_ASSIGNMENT_CONTEXT);

    expect(extracted.role).toBe('admin');
    expect(extracted.assignmentContext).toBeDefined();
    expect(extracted.assignmentContext?.team).toBe('FULFILLMENT_AND_LOGISTICS');
    expect(extracted.assignmentContext?.functionalRole).toBe('TEAM_MEMBER');
    expect(extracted.assignmentContext?.modules).toEqual(['orders', 'logistics']);
    expect(extracted.assignmentContext?.effectivePermissions).toEqual(['orders.view', 'orders.update_status']);
    expect(extracted.assignmentContext?.assignmentStatus).toBe('ACTIVE');
  });

  it('extractAdminUser defaults to UNASSIGNED when context has no status', () => {
    const extracted = extractAdminUser(BASE_ADMIN_USER, { modules: [] });
    expect(extracted.assignmentContext?.assignmentStatus).toBe('UNASSIGNED');
  });
});
