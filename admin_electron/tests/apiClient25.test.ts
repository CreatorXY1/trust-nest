/**
 * Job 2.5 — ApiClient New Method Tests
 * Validates HTTP method, endpoint URL, auth header, and JSON parsing patterns
 * for all 8 Job 2.5 operational methods.
 */
import { describe, it, expect, vi } from 'vitest';
import { AdminApiClient } from '../main/apiClient';
import { ApiError } from '../shared/ipc-contracts';

const BACKEND = 'https://trustnest-589r.onrender.com/api';
const TOKEN = 'eyJtest.header.signature';

function makeFetchMock(status: number, body: unknown) {
  return vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  });
}

describe('AdminApiClient — getAdminOverview', () => {
  it('GET /admin/overview with Authorization header', async () => {
    const fetch = makeFetchMock(200, { metrics: {}, recentOrders: [], recentDisputes: [] });
    vi.stubGlobal('fetch', fetch);
    const client = new AdminApiClient(BACKEND);
    const result = await client.getAdminOverview(TOKEN);
    expect(result).toEqual({ metrics: {}, recentOrders: [], recentDisputes: [] });
    const [url, opts] = fetch.mock.calls[0];
    expect(url).toBe(`${BACKEND}/admin/overview`);
    expect(opts.headers.Authorization).toBe(`Bearer ${TOKEN}`);
    vi.unstubAllGlobals();
  });

  it('throws ApiError on 401', async () => {
    vi.stubGlobal('fetch', makeFetchMock(401, { message: 'Unauthorized' }));
    const client = new AdminApiClient(BACKEND);
    await expect(client.getAdminOverview(TOKEN)).rejects.toThrow(ApiError);
    vi.unstubAllGlobals();
  });

  it('preserves backend authorization errors', async () => {
    vi.stubGlobal('fetch', makeFetchMock(403, {
      error: 'Access to module "dashboard" is not permitted for your team assignment',
      code: 'MODULE_ACCESS_DENIED',
    }));
    const client = new AdminApiClient(BACKEND);
    await expect(client.getAdminOverview(TOKEN)).rejects.toMatchObject({
      message: 'Access to module "dashboard" is not permitted for your team assignment',
      code: 'FORBIDDEN',
      backendCode: 'MODULE_ACCESS_DENIED',
    });
    vi.unstubAllGlobals();
  });
});

describe('AdminApiClient — listAdminOrders', () => {
  it('GET /admin/orders without query params', async () => {
    const fetch = makeFetchMock(200, { orders: [] });
    vi.stubGlobal('fetch', fetch);
    const client = new AdminApiClient(BACKEND);
    await client.listAdminOrders(TOKEN);
    const [url] = fetch.mock.calls[0];
    expect(url).toBe(`${BACKEND}/admin/orders`);
    vi.unstubAllGlobals();
  });

  it('GET /admin/orders with status and q params', async () => {
    const fetch = makeFetchMock(200, { orders: [] });
    vi.stubGlobal('fetch', fetch);
    const client = new AdminApiClient(BACKEND);
    await client.listAdminOrders(TOKEN, { status: 'PROCESSING', q: 'alice', limit: 20 });
    const [url] = fetch.mock.calls[0];
    expect(url).toContain('status=PROCESSING');
    expect(url).toContain('q=alice');
    expect(url).toContain('limit=20');
    vi.unstubAllGlobals();
  });

  it('preserves the owning-team error from the backend', async () => {
    vi.stubGlobal('fetch', makeFetchMock(403, {
      error: 'Operation requires team "FULFILLMENT_AND_LOGISTICS"',
      code: 'FORBIDDEN_TEAM_BOUNDARY',
    }));
    const client = new AdminApiClient(BACKEND);
    await expect(client.listAdminOrders(TOKEN)).rejects.toMatchObject({
      message: 'Operation requires team "FULFILLMENT_AND_LOGISTICS"',
      code: 'FORBIDDEN',
      backendCode: 'FORBIDDEN_TEAM_BOUNDARY',
    });
    vi.unstubAllGlobals();
  });
});

describe('AdminApiClient — updateAdminOrderStatus', () => {
  it('PATCH /admin/orders/:id/status with safe status', async () => {
    const fetch = makeFetchMock(200, { success: true, status: 'SHIPPED' });
    vi.stubGlobal('fetch', fetch);
    const client = new AdminApiClient(BACKEND);
    await client.updateAdminOrderStatus(TOKEN, 'ord-123', 'SHIPPED');
    const [url, opts] = fetch.mock.calls[0];
    expect(url).toBe(`${BACKEND}/admin/orders/ord-123/status`);
    expect(opts.method).toBe('PATCH');
    const body = JSON.parse(opts.body);
    expect(body.status).toBe('SHIPPED');
    expect(body.orderStatus).toBeUndefined();
    vi.unstubAllGlobals();
  });

  it('includes optional note in body', async () => {
    const fetch = makeFetchMock(200, { success: true });
    vi.stubGlobal('fetch', fetch);
    const client = new AdminApiClient(BACKEND);
    await client.updateAdminOrderStatus(TOKEN, 'ord-1', 'DELIVERED', 'Delivered by courier');
    const body = JSON.parse(fetch.mock.calls[0][1].body);
    expect(body.note).toBe('Delivered by courier');
    vi.unstubAllGlobals();
  });

  it('throws ApiError on 403', async () => {
    vi.stubGlobal('fetch', makeFetchMock(403, { message: 'Forbidden' }));
    const client = new AdminApiClient(BACKEND);
    await expect(client.updateAdminOrderStatus(TOKEN, 'ord-1', 'PROCESSING')).rejects.toMatchObject({ httpStatus: 403 });
    vi.unstubAllGlobals();
  });
});

describe('AdminApiClient — listAdminDisputes', () => {
  it('GET /admin/disputes', async () => {
    const fetch = makeFetchMock(200, { disputes: [] });
    vi.stubGlobal('fetch', fetch);
    const client = new AdminApiClient(BACKEND);
    await client.listAdminDisputes(TOKEN, { status: 'OPEN' });
    const [url] = fetch.mock.calls[0];
    expect(url).toContain('/admin/disputes');
    expect(url).toContain('status=OPEN');
    vi.unstubAllGlobals();
  });

  it('preserves the owning-team error from the backend', async () => {
    vi.stubGlobal('fetch', makeFetchMock(403, {
      error: 'Operation requires team "TRUST_SAFETY_AND_RESOLUTION"',
      code: 'FORBIDDEN_TEAM_BOUNDARY',
    }));
    const client = new AdminApiClient(BACKEND);
    await expect(client.listAdminDisputes(TOKEN)).rejects.toMatchObject({
      message: 'Operation requires team "TRUST_SAFETY_AND_RESOLUTION"',
      code: 'FORBIDDEN',
      backendCode: 'FORBIDDEN_TEAM_BOUNDARY',
    });
    vi.unstubAllGlobals();
  });
});

describe('AdminApiClient — getAdminDisputeDetail', () => {
  it('GET /admin/disputes/:id with encoded ID', async () => {
    const fetch = makeFetchMock(200, { dispute: { id: 'd-1' }, evidence: [], messages: [], statusLogs: [], resolutions: [], appeals: [] });
    vi.stubGlobal('fetch', fetch);
    const client = new AdminApiClient(BACKEND);
    await client.getAdminDisputeDetail(TOKEN, 'd-1');
    const [url] = fetch.mock.calls[0];
    expect(url).toBe(`${BACKEND}/admin/disputes/d-1`);
    vi.unstubAllGlobals();
  });
});

describe('AdminApiClient — updateAdminDisputeStatus', () => {
  it('PATCH /admin/disputes/:id does NOT include orderStatus', async () => {
    const fetch = makeFetchMock(200, { success: true });
    vi.stubGlobal('fetch', fetch);
    const client = new AdminApiClient(BACKEND);
    await client.updateAdminDisputeStatus(TOKEN, 'd-1', 'IN_REVIEW', 'Investigating');
    const body = JSON.parse(fetch.mock.calls[0][1].body);
    expect(body.status).toBe('IN_REVIEW');
    expect(body.orderStatus).toBeUndefined();
    vi.unstubAllGlobals();
  });

  it('PATCH method used', async () => {
    const fetch = makeFetchMock(200, { success: true });
    vi.stubGlobal('fetch', fetch);
    const client = new AdminApiClient(BACKEND);
    await client.updateAdminDisputeStatus(TOKEN, 'd-1', 'OPEN');
    expect(fetch.mock.calls[0][1].method).toBe('PATCH');
    vi.unstubAllGlobals();
  });
});

describe('AdminApiClient — listAdminUsers', () => {
  it('GET /admin/users with filters', async () => {
    const fetch = makeFetchMock(200, { users: [] });
    vi.stubGlobal('fetch', fetch);
    const client = new AdminApiClient(BACKEND);
    await client.listAdminUsers(TOKEN, { role: 'seller', sellerType: 'business', includeDeleted: true });
    const [url] = fetch.mock.calls[0];
    expect(url).toContain('role=seller');
    expect(url).toContain('sellerType=business');
    expect(url).toContain('includeDeleted=true');
    vi.unstubAllGlobals();
  });
});

describe('AdminApiClient — listAdminSellers', () => {
  it('GET /admin/sellers with seller filters, not the governance-only users route', async () => {
    const fetch = makeFetchMock(200, { users: [] });
    vi.stubGlobal('fetch', fetch);
    const client = new AdminApiClient(BACKEND);
    await client.listAdminSellers(TOKEN, { q: 'North Star', status: 'business', limit: 50 });
    const [url] = fetch.mock.calls[0];
    expect(url).toContain('/admin/sellers?');
    expect(url).not.toContain('/admin/users');
    expect(url).not.toContain('role=');
    expect(url).toContain('sellerType=business');
    expect(url).toContain('q=North+Star');
    expect(url).toContain('limit=50');
    vi.unstubAllGlobals();
  });
});

describe('AdminApiClient — updateUserVerification', () => {
  it('PATCH /admin/users/:id/verify with isVerified only', async () => {
    const fetch = makeFetchMock(200, { user: { id: 'u1', isVerified: true } });
    vi.stubGlobal('fetch', fetch);
    const client = new AdminApiClient(BACKEND);
    await client.updateUserVerification(TOKEN, 'u1', true);
    const [url, opts] = fetch.mock.calls[0];
    expect(url).toBe(`${BACKEND}/admin/users/u1/verify`);
    expect(opts.method).toBe('PATCH');
    const body = JSON.parse(opts.body);
    expect(body.isVerified).toBe(true);
    expect(body.sellerCanSell).toBeUndefined();
    expect(body.seller_onboarding_completed).toBeUndefined();
    vi.unstubAllGlobals();
  });

  it('isVerified: false sends false (not omitted)', async () => {
    const fetch = makeFetchMock(200, { user: { id: 'u1', isVerified: false } });
    vi.stubGlobal('fetch', fetch);
    const client = new AdminApiClient(BACKEND);
    await client.updateUserVerification(TOKEN, 'u1', false);
    const body = JSON.parse(fetch.mock.calls[0][1].body);
    expect(body.isVerified).toBe(false);
    vi.unstubAllGlobals();
  });

  it('throws ApiError on 401', async () => {
    vi.stubGlobal('fetch', makeFetchMock(401, { message: 'Unauthorized' }));
    const client = new AdminApiClient(BACKEND);
    await expect(client.updateUserVerification(TOKEN, 'u1', true)).rejects.toMatchObject({ httpStatus: 401 });
    vi.unstubAllGlobals();
  });
});
