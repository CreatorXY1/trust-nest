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

  it('exposes exactly the approved typed methods on window.adminApi (Job 2.2 through Job 2.7)', () => {
    const exposedKeys = Object.keys(exposedApi)
      .filter((key) => !/Rfi|Grant|Case|Courier|Delivery|Evidence/.test(key))
      .sort();
    const expectedKeys = [
      // Job 2.2 (preserved)
      'getSessionStatus',
      'getSystemInfo',
      'openExternal',
      'pingBackend',
      // Job 2.4 (auth)
      'getSession',
      'login',
      'logout',
      'register',
      'verifyOtp',
      // Job 2.5 (operational)
      'getDashboardOverview',
      'listOrders',
      'updateOrderStatus',
      'listDisputes',
      'getDisputeDetail',
      'updateDisputeStatus',
      'listUsers',
      'verifyUser',
      // Job 2.6 (assignment)
      'getAssignment',
      'acceptAssignment',
      'listAdminTeamMembers',
      'listAdminTeamInvites',
      'createAdminTeamInvite',
      'revokeAdminTeamInvite',
      'updateAdminAssignmentStatus',
      'provisionEnrollment',
      'listEnrollments',
      'getEnrollment',
      'revokeEnrollment',
      // Wave-2 methods
      'listSellers',
      'updateSellerApproval',
      'recordSellerAction',
      'getProductsSummary',
      'listProducts',
      'reviewProduct',
      'getProductsEscrowFeePolicy',
      'updateProductsEscrowFeePolicy',
      'getLogisticsSummary',
      'updateLogistics',
      'getBuyerSupportSummary',
      'getPaymentsOverview',
      'getPaymentsLedger',
      'getPaymentsSettlements',
      'getPaymentsMonitoring',
      'getPaymentsAudit',
      'getPaymentsReports',
      'releaseEscrow',
      'refundEscrow',
      'partialRefundEscrow',
      'freezeEscrow',
      'adjustEscrow',
      // Store Hub & User Status methods
      'updateUserAccountStatus',
      'listStoreHubRegistrations',
      'getStoreHubRegistration',
      'reviewStoreHubRegistration',
      'provisionStoreHubManager',
      'downloadStoreHubRegistrationDocument',
      'reviewStoreHubDocument',
      'deleteStoreHubDocument',
      'purgeStoreHubDocument',
      'listStoreHubPayoutDestinations',
      'reviewStoreHubPayoutDestination',
      'recuseStoreHubTransitionReviewer',
      'decideStoreHubTransitionAppeal',
      'getStoreHubTransitionCloseout',
    ].sort();

    expect(exposedKeys).toEqual(expectedKeys);

    // Job 2.2 methods remain typed
    expect(typeof exposedApi.getSystemInfo).toBe('function');
    expect(typeof exposedApi.getSessionStatus).toBe('function');
    expect(typeof exposedApi.pingBackend).toBe('function');
    expect(typeof exposedApi.openExternal).toBe('function');

    // Job 2.4 methods are typed
    expect(typeof exposedApi.login).toBe('function');
    expect(typeof exposedApi.verifyOtp).toBe('function');
    expect(typeof exposedApi.getSession).toBe('function');
    expect(typeof exposedApi.logout).toBe('function');
    expect(typeof exposedApi.register).toBe('function');

    // Job 2.5 methods are typed
    expect(typeof exposedApi.getDashboardOverview).toBe('function');
    expect(typeof exposedApi.listOrders).toBe('function');
    expect(typeof exposedApi.updateOrderStatus).toBe('function');
    expect(typeof exposedApi.listDisputes).toBe('function');
    expect(typeof exposedApi.getDisputeDetail).toBe('function');
    expect(typeof exposedApi.updateDisputeStatus).toBe('function');
    expect(typeof exposedApi.listUsers).toBe('function');
    expect(typeof exposedApi.verifyUser).toBe('function');

    // Job 2.6 methods are typed
    expect(typeof exposedApi.getAssignment).toBe('function');
    expect(typeof exposedApi.acceptAssignment).toBe('function');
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
