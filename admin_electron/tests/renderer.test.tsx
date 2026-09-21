import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { App } from '../renderer/src/App';
import type { AdminApi } from '../preload/index';

/**
 * Renderer tests for the Job 2.4 App state machine.
 *
 * The App starts in CHECKING_SESSION (SplashScreen), calls api.getSession(),
 * then transitions to LOGIN or ADMIN_SHELL based on the result.
 *
 * The Job 2.2 tests for the static header/ping UI are superseded by this
 * state-machine-based test suite.
 */
describe('React Admin Shell Component (Renderer Process)', () => {
  const MOCK_ADMIN_USER = {
    id: 'usr-1',
    name: 'Test Admin',
    email: 'admin@trustnest.com',
    role: 'admin' as const,
    admin_role: 'ADMIN' as const,
    admin_department: null,
  };

  function makeMockApi(overrides: Partial<AdminApi> = {}): AdminApi {
    return {
      getSystemInfo: vi.fn().mockResolvedValue({
        appVersion: '1.0.0',
        electronVersion: '44.2.0',
        nodeVersion: '22.0.0',
        platform: 'win32',
        arch: 'x64',
      }),
      getSessionStatus: vi.fn().mockResolvedValue({
        storageReady: true,
        hasStoredSession: false,
      }),
      pingBackend: vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        latencyMs: 38,
        timestamp: '2026-09-08T00:00:00.000Z',
      }),
      openExternal: vi.fn().mockResolvedValue({ success: true }),
      // Job 2.4 auth
      getSession: vi.fn().mockResolvedValue({ authenticated: false, reason: 'NO_SESSION' }),
      login: vi.fn().mockResolvedValue({ status: 'AUTHENTICATED', user: MOCK_ADMIN_USER }),
      verifyOtp: vi.fn().mockResolvedValue({ user: MOCK_ADMIN_USER }),
      logout: vi.fn().mockResolvedValue({ success: true }),
      register: vi.fn().mockResolvedValue({ user: MOCK_ADMIN_USER }),
      listAdminTeamMembers: vi.fn().mockResolvedValue({ members: [] }),
      listAdminTeamInvites: vi.fn().mockResolvedValue({ invites: [] }),
      createAdminTeamInvite: vi.fn(),
      revokeAdminTeamInvite: vi.fn(),
      updateAdminAssignmentStatus: vi.fn(),
      ...overrides,
    };
  }

  beforeEach(() => {
    window.adminApi = makeMockApi();
  });

  it('renders SplashScreen while checking session, then transitions to LoginView', async () => {
    // getSession resolves to NO_SESSION → transitions to LOGIN
    window.adminApi = makeMockApi({
      getSession: vi.fn().mockResolvedValue({ authenticated: false, reason: 'NO_SESSION' }),
    });

    render(<App />);

    // During CHECKING_SESSION, splash is shown
    expect(screen.getByRole('status', { name: /loading/i })).toBeDefined();

    // After getSession resolves, LoginView should appear
    await waitFor(() => {
      expect(screen.getByText('TrustNest')).toBeDefined();
      expect(screen.getByLabelText(/company email/i)).toBeDefined();
    });

    expect(window.adminApi!.getSession).toHaveBeenCalled();
  });

  it('transitions to AdminShell when session is already authenticated', async () => {
    window.adminApi = makeMockApi({
      getSession: vi.fn().mockResolvedValue({
        authenticated: true,
        user: MOCK_ADMIN_USER,
      }),
    });

    render(<App />);

    await waitFor(() => {
      // AdminShell renders the wordmark and user name
      expect(screen.getByText('TrustNest')).toBeDefined();
      expect(screen.getByText('Test Admin')).toBeDefined();
    });
  });

  it('shows login with connectivity warning when backend is unavailable', async () => {
    window.adminApi = makeMockApi({
      getSession: vi.fn().mockResolvedValue({
        authenticated: false,
        reason: 'BACKEND_UNAVAILABLE',
      }),
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText(/backend is currently unreachable/i)).toBeDefined();
    });
  });

  it('login submit calls api.login and transitions to AdminShell on success', async () => {
    window.adminApi = makeMockApi({
      getSession: vi.fn().mockResolvedValue({ authenticated: false, reason: 'NO_SESSION' }),
      login: vi.fn().mockResolvedValue({ status: 'AUTHENTICATED', user: MOCK_ADMIN_USER }),
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByLabelText(/company email/i)).toBeDefined();
    });

    fireEvent.change(screen.getByLabelText(/company email/i), {
      target: { value: 'admin@trustnest.com' },
    });
    // Use the input's explicit label text to avoid matching the 'Show password' button
    const passwordInput = document.getElementById('login-password') as HTMLInputElement;
    fireEvent.change(passwordInput, {
      target: { value: 'securepassword' },
    });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    await waitFor(() => {
      expect(window.adminApi!.login).toHaveBeenCalledWith('admin@trustnest.com', 'securepassword');
      expect(screen.getByText('Test Admin')).toBeDefined();
    });
  });

  it('confirms renderer lacks direct access to Node.js require or electron internals', () => {
    expect((window as any).require).toBeUndefined();
    expect((window as any).ipcRenderer).toBeUndefined();
    expect((window as any).process?.env?.SECRET).toBeUndefined();
  });
});
