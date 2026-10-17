import { BrowserWindow, shell, session } from 'electron';
import { AppError } from '../shared/ipc-contracts';

/**
 * Correction 1: Minimal allowlist strictly maintained in Main Process.
 * Wildcards, arbitrary subdomains, and broad domains (like github.com) are prohibited.
 */
export const ALLOWED_EXTERNAL_HOSTS = new Set<string>([
  'trustnest.com',
]);

/**
 * Minimal CSP baseline with the catalog CDN as the only remote image source.
 */
export const CSP_HEADER_VALUE =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' https://d3p3zgauwny08l.cloudfront.net;";

/**
 * Validates an external URL against strict HTTPS protocol and the minimal Main-controlled allowlist.
 */
export function isAllowedExternalUrl(rawUrl: string): boolean {
  if (typeof rawUrl !== 'string' || rawUrl.trim() === '') {
    return false;
  }

  try {
    const parsed = new URL(rawUrl);

    // Strictly enforce HTTPS
    if (parsed.protocol !== 'https:') {
      return false;
    }

    // Prohibit credentials in URL
    if (parsed.username || parsed.password) {
      return false;
    }

    // Exact host match only; no subdomains unless explicitly allowlisted
    const hostname = parsed.hostname.toLowerCase();
    return ALLOWED_EXTERNAL_HOSTS.has(hostname);
  } catch {
    // Malformed URL
    return false;
  }
}

/**
 * Safe external URL opener. Throws sanitized AppError if rejected.
 */
export async function openExternalSafe(rawUrl: string): Promise<boolean> {
  if (!isAllowedExternalUrl(rawUrl)) {
    throw new AppError(
      'FORBIDDEN_URL',
      'The requested external destination is prohibited or not allowlisted.'
    );
  }

  await shell.openExternal(rawUrl);
  return true;
}

/**
 * Applies security policies to a BrowserWindow instance.
 */
export function configureWindowSecurity(
  win: BrowserWindow,
  authorizedOrigin: string
): void {
  // 1. Prevent in-window navigation away from authorized origin
  win.webContents.on('will-navigate', (event, navigationUrl) => {
    try {
      const targetUrl = new URL(navigationUrl);
      const authUrl = new URL(authorizedOrigin);

      // In file:// protocol, allow local file navigation within app
      if (authUrl.protocol === 'file:' && targetUrl.protocol === 'file:') {
        return;
      }

      if (targetUrl.origin !== authUrl.origin) {
        event.preventDefault();
      }
    } catch {
      event.preventDefault();
    }
  });

  // 2. Deny all arbitrary popups and child windows
  win.webContents.setWindowOpenHandler(() => {
    return { action: 'deny' };
  });

  // 3. Fallback for older event pattern (safe cast for modern Electron types)
  const webContentsAny = win.webContents as unknown as { on?: (event: string, handler: (e: any) => void) => void };
  if (typeof webContentsAny.on === 'function') {
    webContentsAny.on('new-window', (event: any) => {
      event.preventDefault();
    });
  }
}

/**
 * Development CSP Header allowing Vite inline scripts (preamble) and HMR WebSockets.
 */
export const DEV_CSP_HEADER_VALUE =
  "default-src 'self' http://localhost:5174; script-src 'self' 'unsafe-inline' 'unsafe-eval' http://localhost:5174; style-src 'self' 'unsafe-inline' http://localhost:5174; connect-src 'self' ws://localhost:5174 http://localhost:5174 ws://127.0.0.1:5174 http://127.0.0.1:5174; img-src 'self' https://d3p3zgauwny08l.cloudfront.net;";

/**
 * Configures session-wide security headers including CSP.
 */
export function configureSessionSecurity(targetSession = session.defaultSession, isDev = false): void {
  targetSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [isDev ? DEV_CSP_HEADER_VALUE : CSP_HEADER_VALUE],
        'X-Content-Type-Options': ['nosniff'],
        'X-Frame-Options': ['DENY'],
      },
    });
  });
}

/**
 * Returns the secure webPreferences dictionary required for Electron BrowserWindow.
 */
export function getSecureWebPreferences(preloadPath: string) {
  return {
    preload: preloadPath,
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    webSecurity: true,
    allowRunningInsecureContent: false,
    navigateOnDragDrop: false,
  };
}
