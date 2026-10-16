import { app, BrowserWindow } from 'electron';
import { configureSessionSecurity } from './security';
import { SecureSessionStore } from './secureStore';
import { AdminApiClient } from './apiClient';
import { registerIpcHandlers } from './ipcHandlers';
import { createAdminWindow } from './window';

let mainWindow: BrowserWindow | null = null;
let secureStore: SecureSessionStore | null = null;
let apiClient: AdminApiClient | null = null;

// A development client may reuse the installed app's already-encrypted session
// only when the caller explicitly supplies that app-data directory. Packaged
// builds ignore this override and retain Electron's normal userData location.
if (process.env.NODE_ENV === 'development' && process.env.TRUSTNEST_ADMIN_USER_DATA) {
  app.setPath('userData', process.env.TRUSTNEST_ADMIN_USER_DATA);
}

const gotTheLock = app.requestSingleInstanceLock();

if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged;

    // 1. Session security & CSP headers
    configureSessionSecurity(undefined, isDev);

    // 2. Initialize subsystems
    secureStore = new SecureSessionStore();
    apiClient = new AdminApiClient();

    // 3. Register allowlisted IPC handlers
    registerIpcHandlers({
      secureStore,
      apiClient,
    });

    // 4. Create secure application window
    const rendererUrl = process.env.ELECTRON_RENDERER_URL;

    mainWindow = createAdminWindow({
      isDev,
      rendererUrl,
    });

    mainWindow.on('closed', () => {
      mainWindow = null;
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged;
      mainWindow = createAdminWindow({ isDev });
    }
  });
}
