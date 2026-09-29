import { BrowserWindow } from 'electron';
import path from 'path';
import { configureWindowSecurity, getSecureWebPreferences } from './security';

export interface WindowOptions {
  isDev: boolean;
  rendererUrl?: string;
  preloadPath?: string;
}

export function createAdminWindow(options: WindowOptions): BrowserWindow {
  const preloadPath =
    options.preloadPath ||
    path.join(__dirname, '../preload/index.cjs');

  const win = new BrowserWindow({
    width: 1200,
    height: 780,
    minWidth: 1100,
    minHeight: 680,
    backgroundColor: '#0d1117',
    title: 'TrustNest Admin System — Model A Unified Admin',
    show: false,
    autoHideMenuBar: true,
    webPreferences: getSecureWebPreferences(preloadPath),
  });

  const authorizedOrigin = options.isDev
    ? options.rendererUrl || 'http://localhost:5174'
    : 'file://';

  configureWindowSecurity(win, authorizedOrigin);

  if (options.isDev && options.rendererUrl) {
    win.loadURL(options.rendererUrl);
  } else {
    win.loadFile(path.join(__dirname, '../renderer/index.html'));
  }

  win.once('ready-to-show', () => {
    win.show();
  });

  if (options.isDev) {
    win.webContents.on('console-message', (_event, level, message, line, sourceId) => {
      console.log(`[Renderer Console] (level ${level}) ${message} [${sourceId}:${line}]`);
    });
    win.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
      console.error(`[Renderer Load Failed] code=${errorCode} desc=${errorDescription} url=${validatedURL}`);
    });
  } else {
    // Disallow opening dev tools in production
    win.webContents.on('devtools-opened', () => {
      win.webContents.closeDevTools();
    });
  }

  return win;
}
