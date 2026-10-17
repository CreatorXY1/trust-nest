import { describe, it, expect, vi } from 'vitest';
import {
  isAllowedExternalUrl,
  openExternalSafe,
  getSecureWebPreferences,
  configureWindowSecurity,
  CSP_HEADER_VALUE,
  ALLOWED_EXTERNAL_HOSTS,
} from '../main/security';
import { shell } from 'electron';

vi.mock('electron', () => ({
  shell: {
    openExternal: vi.fn().mockResolvedValue(true),
  },
  BrowserWindow: vi.fn(),
  session: {
    defaultSession: {
      webRequest: {
        onHeadersReceived: vi.fn(),
      },
    },
  },
}));

describe('Security Configuration & Window Policies', () => {
  describe('Secure WebPreferences', () => {
    it('enforces all required Electron isolation flags', () => {
      const prefs = getSecureWebPreferences('/path/to/preload.cjs');

      expect(prefs.contextIsolation).toBe(true);
      expect(prefs.nodeIntegration).toBe(false);
      expect(prefs.sandbox).toBe(true);
      expect(prefs.webSecurity).toBe(true);
      expect(prefs.allowRunningInsecureContent).toBe(false);
      expect(prefs.navigateOnDragDrop).toBe(false);
      expect(prefs.preload).toBe('/path/to/preload.cjs');
    });
  });

  describe('Correction 1: External URL Allowlisting & Protocol Restrictions', () => {
    it('accepts exact allowlisted HTTPS destination', () => {
      expect(isAllowedExternalUrl('https://trustnest.com')).toBe(true);
      expect(isAllowedExternalUrl('https://trustnest.com/terms')).toBe(true);
      expect(isAllowedExternalUrl('https://trustnest.com/contact?ref=admin')).toBe(true);
    });

    it('rejects broad domains like github.com per Correction 1', () => {
      expect(isAllowedExternalUrl('https://github.com')).toBe(false);
      expect(isAllowedExternalUrl('https://github.com/St-John-Paul-II-College-of-Davao')).toBe(false);
    });

    it('rejects arbitrary external domains', () => {
      expect(isAllowedExternalUrl('https://google.com')).toBe(false);
      expect(isAllowedExternalUrl('https://evil-hacker.com')).toBe(false);
      expect(isAllowedExternalUrl('https://trustnest.org')).toBe(false);
    });

    it('rejects subdomains of allowlisted host unless explicitly required', () => {
      expect(isAllowedExternalUrl('https://api.trustnest.com')).toBe(false);
      expect(isAllowedExternalUrl('https://staging.trustnest.com')).toBe(false);
    });

    it('rejects non-HTTPS protocols (HTTP, javascript, data, file)', () => {
      expect(isAllowedExternalUrl('http://trustnest.com')).toBe(false);
      expect(isAllowedExternalUrl('javascript:alert(1)')).toBe(false);
      expect(isAllowedExternalUrl('data:text/html,<h1>Hello</h1>')).toBe(false);
      expect(isAllowedExternalUrl('file:///C:/Windows/System32/cmd.exe')).toBe(false);
    });

    it('rejects URLs with embedded credentials', () => {
      expect(isAllowedExternalUrl('https://admin:secret@trustnest.com')).toBe(false);
    });

    it('rejects empty, null, or malformed URLs', () => {
      expect(isAllowedExternalUrl('')).toBe(false);
      expect(isAllowedExternalUrl('not-a-valid-url')).toBe(false);
      expect(isAllowedExternalUrl('https://')).toBe(false);
    });

    it('openExternalSafe executes shell.openExternal only for valid destinations', async () => {
      vi.clearAllMocks();
      await openExternalSafe('https://trustnest.com');
      expect(shell.openExternal).toHaveBeenCalledWith('https://trustnest.com');

      await expect(openExternalSafe('https://github.com')).rejects.toThrow(
        'The requested external destination is prohibited or not allowlisted.'
      );
    });

    it('Main Process strictly maintains the allowlist', () => {
      expect(ALLOWED_EXTERNAL_HOSTS.has('trustnest.com')).toBe(true);
      expect(ALLOWED_EXTERNAL_HOSTS.has('github.com')).toBe(false);
    });
  });

  describe('Correction 2: Consistent CSP Baseline', () => {
    it('allows catalog images from the exact CDN host', () => {
      expect(CSP_HEADER_VALUE).toBe(
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' https://d3p3zgauwny08l.cloudfront.net;"
      );
    });

    it('does not contain invalid "inline" directive value without "unsafe-"', () => {
      expect(CSP_HEADER_VALUE).not.toContain("'inline'");
    });
  });

  describe('Window Navigation & Popup Policies', () => {
    it('configures navigation guards and popup denials', () => {
      const willNavigateListeners: Function[] = [];
      let windowOpenHandler: Function | null = null;
      const newWindowListeners: Function[] = [];

      const mockWin = {
        webContents: {
          on: vi.fn((event, handler) => {
            if (event === 'will-navigate') willNavigateListeners.push(handler);
            if (event === 'new-window') newWindowListeners.push(handler);
          }),
          setWindowOpenHandler: vi.fn((handler) => {
            windowOpenHandler = handler;
          }),
        },
      } as any;

      configureWindowSecurity(mockWin, 'http://localhost:5174');

      // Test popup handler denies popups
      expect(mockWin.webContents.setWindowOpenHandler).toHaveBeenCalled();
      expect(windowOpenHandler!({ url: 'https://evil.com' })).toEqual({ action: 'deny' });

      // Test navigation handler blocks untrusted origin
      const mockEvent = { preventDefault: vi.fn() };
      willNavigateListeners[0](mockEvent, 'https://evil.com');
      expect(mockEvent.preventDefault).toHaveBeenCalled();

      // Test navigation handler allows trusted origin
      const mockEventAllowed = { preventDefault: vi.fn() };
      willNavigateListeners[0](mockEventAllowed, 'http://localhost:5174/dashboard');
      expect(mockEventAllowed.preventDefault).not.toHaveBeenCalled();
    });
  });
});
