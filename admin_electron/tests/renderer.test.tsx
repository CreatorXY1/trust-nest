import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { App } from '../renderer/src/App';
import type { AdminApi } from '../preload/index';

describe('React Admin Shell Component (Renderer Process)', () => {
  let mockAdminApi: AdminApi;

  beforeEach(() => {
    mockAdminApi = {
      getSystemInfo: vi.fn().mockResolvedValue({
        appVersion: '1.0.0',
        electronVersion: '35.0.0',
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
      openExternal: vi.fn().mockResolvedValue({
        success: true,
      }),
    };

    window.adminApi = mockAdminApi;
  });

  it('renders the header with wordmark and Model A authoritative status badge', async () => {
    render(<App />);

    expect(screen.getByText('TrustNest Admin Control Center')).toBeDefined();

    // Verify exact Model A informational text per requirement
    expect(
      screen.getByText(
        'Authorization Model: Model A — Unified Admin / Server authority: users.role = admin'
      )
    ).toBeDefined();

    await waitFor(() => {
      expect(mockAdminApi.getSystemInfo).toHaveBeenCalled();
      expect(mockAdminApi.getSessionStatus).toHaveBeenCalled();
    });
  });

  it('displays safeStorage OS encryption readiness status', async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Hardware/OS Encrypted')).toBeDefined();
      expect(screen.getByText('Stored Session: None')).toBeDefined();
    });
  });

  it('triggers pingBackend and updates latency display on user action', async () => {
    render(<App />);

    const pingButton = screen.getByRole('button', { name: /Ping Backend/i });
    expect(pingButton).toBeDefined();

    fireEvent.click(pingButton);

    await waitFor(() => {
      expect(mockAdminApi.pingBackend).toHaveBeenCalled();
      expect(screen.getByText('38 ms')).toBeDefined();
      expect(screen.getByText('HTTP 200')).toBeDefined();
    });
  });

  it('triggers allowlisted external URL check via adminApi', async () => {
    render(<App />);

    const extButton = screen.getByRole('button', {
      name: /Verify Allowlisted Destination/i,
    });
    expect(extButton).toBeDefined();

    fireEvent.click(extButton);

    await waitFor(() => {
      expect(mockAdminApi.openExternal).toHaveBeenCalledWith('https://trustnest.com');
      expect(screen.getByText('Allowlisted external destination opened.')).toBeDefined();
    });
  });

  it('confirms renderer lacks direct access to Node.js require or electron internals', () => {
    expect((window as any).require).toBeUndefined();
    expect((window as any).ipcRenderer).toBeUndefined();
    expect((window as any).process?.env?.SECRET).toBeUndefined();
  });
});
