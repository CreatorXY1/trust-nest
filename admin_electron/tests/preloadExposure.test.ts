import { describe, it, expect, vi, beforeEach } from 'vitest';

describe('Preload API Surface & Renderer Isolation', () => {
  let exposedApi: Record<string, any> = {};

  beforeEach(async () => {
    vi.resetModules();
    exposedApi = {};

    // Mock Electron contextBridge & ipcRenderer
    vi.doMock('electron', () => ({
      contextBridge: {
        exposeInMainWorld: (key: string, api: any) => {
          if (key === 'adminApi') {
            exposedApi = api;
          }
        },
      },
      ipcRenderer: {
        invoke: vi.fn(),
      },
    }));

    // Import preload module to trigger exposeInMainWorld
    await import('../preload/index');
  });

  it('exposes exactly the 4 approved, typed methods on window.adminApi', () => {
    const exposedKeys = Object.keys(exposedApi).sort();
    const expectedKeys = ['getSessionStatus', 'getSystemInfo', 'openExternal', 'pingBackend'].sort();

    expect(exposedKeys).toEqual(expectedKeys);
    expect(typeof exposedApi.getSystemInfo).toBe('function');
    expect(typeof exposedApi.getSessionStatus).toBe('function');
    expect(typeof exposedApi.pingBackend).toBe('function');
    expect(typeof exposedApi.openExternal).toBe('function');
  });

  it('does NOT expose raw ipcRenderer or event emitters', () => {
    expect(exposedApi.ipcRenderer).toBeUndefined();
    expect(exposedApi.send).toBeUndefined();
    expect(exposedApi.sendSync).toBeUndefined();
    expect(exposedApi.invoke).toBeUndefined();
    expect(exposedApi.on).toBeUndefined();
    expect(exposedApi.once).toBeUndefined();
    expect(exposedApi.addListener).toBeUndefined();
    expect(exposedApi.removeListener).toBeUndefined();
    expect(exposedApi.emit).toBeUndefined();
  });

  it('does NOT expose generic HTTP or API request methods', () => {
    expect(exposedApi.request).toBeUndefined();
    expect(exposedApi.apiRequest).toBeUndefined();
    expect(exposedApi.fetch).toBeUndefined();
    expect(exposedApi.callApi).toBeUndefined();
    expect(exposedApi.sendRequest).toBeUndefined();
  });

  it('does NOT expose Node.js internal modules or globals', () => {
    expect(exposedApi.require).toBeUndefined();
    expect(exposedApi.process).toBeUndefined();
    expect(exposedApi.fs).toBeUndefined();
    expect(exposedApi.path).toBeUndefined();
    expect(exposedApi.child_process).toBeUndefined();
    expect(exposedApi.shell).toBeUndefined();
    expect(exposedApi.BrowserWindow).toBeUndefined();
  });
});
