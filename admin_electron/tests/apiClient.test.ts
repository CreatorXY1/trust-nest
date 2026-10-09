import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { AdminApiClient, DEFAULT_BACKEND_URL, extractAdminUser } from '../main/apiClient';

describe('AdminApiClient & Strict HTTPS Enforcement', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.unstubAllEnvs();
  });

  it('uses secure HTTPS URL by default', () => {
    const client = new AdminApiClient();
    expect(client.getBaseUrl()).toBe(DEFAULT_BACKEND_URL);
    expect(client.getBaseUrl().startsWith('https://')).toBe(true);
  });

  it('accepts custom HTTPS backend URL', () => {
    const customUrl = 'https://custom-admin.trustnest.com/api';
    const client = new AdminApiClient(customUrl);
    expect(client.getBaseUrl()).toBe(customUrl);
  });

  it('strictly rejects insecure HTTP URLs with ApiError', () => {
    expect(() => new AdminApiClient('http://insecure-backend.trustnest.com/api')).toThrow(
      'Insecure HTTP backend protocol is prohibited.'
    );

    expect(() => new AdminApiClient('http://localhost:4000/api')).toThrow(
      'Insecure HTTP backend protocol is prohibited.'
    );
  });

  it('allows a loopback HTTP backend in development only', () => {
    vi.stubEnv('NODE_ENV', 'development');
    expect(new AdminApiClient('http://localhost:4000/api').getBaseUrl()).toBe('http://localhost:4000/api');
    expect(() => new AdminApiClient('http://insecure-backend.trustnest.com/api')).toThrow(
      'Insecure HTTP backend protocol is prohibited.'
    );
  });

  it('rejects malformed or invalid URLs', () => {
    expect(() => new AdminApiClient('not-a-valid-url')).toThrow();
  });

  it('performs ping operation and calculates latency', async () => {
    const mockResponse = {
      status: 200,
      ok: true,
      json: vi.fn().mockResolvedValue({ status: 'ok' }),
    };
    globalThis.fetch = vi.fn().mockResolvedValue(mockResponse) as any;

    const client = new AdminApiClient();
    const result = await client.ping();

    expect(result.ok).toBe(true);
    expect(result.status).toBe(200);
    expect(typeof result.latencyMs).toBe('number');
    expect(result.timestamp).toBeDefined();
    expect(globalThis.fetch).toHaveBeenCalledWith(
      `${DEFAULT_BACKEND_URL}/auth/me`,
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({
          Accept: 'application/json',
          'User-Agent': 'TrustNest-AdminElectron/1.0.0',
        }),
      })
    );
  });

  it('handles 401 response from backend ping as reachable server', async () => {
    const mockResponse = {
      status: 401,
      ok: false,
    };
    globalThis.fetch = vi.fn().mockResolvedValue(mockResponse) as any;

    const client = new AdminApiClient();
    const result = await client.ping();

    // 401 means server is active and reachable over TLS
    expect(result.ok).toBe(true);
    expect(result.status).toBe(401);
  });

  it('maps timeout errors properly', async () => {
    const abortError = new Error('The operation was aborted');
    abortError.name = 'AbortError';
    globalThis.fetch = vi.fn().mockRejectedValue(abortError) as any;

    const client = new AdminApiClient();
    await expect(client.ping()).rejects.toThrow('timed out');
  });
});

describe('extractAdminUser — Model A Authorization', () => {
  const BASE_USER = {
    id: 'usr-admin-1',
    name: 'Unified Admin',
    email: 'admin@trustnest.com',
    role: 'admin',
    employee_id: '123456',
    created_at: '2026-01-01T00:00:00.000Z',
  };

  it('role = admin -> accepted with full admin privileges', () => {
    const admin = extractAdminUser(BASE_USER);
    expect(admin.role).toBe('admin');
    expect(admin.admin_role).toBe('ADMIN');
    expect(admin.admin_department).toBeNull();
    expect(admin.id).toBe('usr-admin-1');
    expect(admin.email).toBe('admin@trustnest.com');
  });

  it('role = ADMIN (case-insensitive) -> accepted', () => {
    const admin = extractAdminUser({ ...BASE_USER, role: 'ADMIN' });
    expect(admin.role).toBe('admin');
  });

  it('role = buyer -> rejected with 403 ApiError', () => {
    expect(() => extractAdminUser({ ...BASE_USER, role: 'buyer' })).toThrow(
      'Account is not authorized as a TrustNest Admin.'
    );
  });

  it('role = seller -> rejected with 403 ApiError', () => {
    expect(() => extractAdminUser({ ...BASE_USER, role: 'seller' })).toThrow(
      'Account is not authorized as a TrustNest Admin.'
    );
  });

  it('role = null or missing -> rejected with 403 ApiError', () => {
    expect(() => extractAdminUser({ ...BASE_USER, role: null })).toThrow(
      'Account is not authorized as a TrustNest Admin.'
    );
    expect(() => extractAdminUser({ ...BASE_USER, role: undefined })).toThrow(
      'Account is not authorized as a TrustNest Admin.'
    );
  });

  it('role = admin with adminRole missing -> accepted (not an independent gate)', () => {
    const userWithoutAdminRole = { ...BASE_USER };
    delete (userWithoutAdminRole as Record<string, unknown>).admin_role;
    const admin = extractAdminUser(userWithoutAdminRole);
    expect(admin.role).toBe('admin');
    expect(admin.admin_role).toBe('ADMIN');
  });

  it('role = admin with adminRole = ADMIN -> accepted', () => {
    const admin = extractAdminUser({ ...BASE_USER, admin_role: 'ADMIN' });
    expect(admin.role).toBe('admin');
    expect(admin.admin_role).toBe('ADMIN');
  });

  it('admin_department does not create an authorization boundary (normalized to null)', () => {
    const adminWithDept = extractAdminUser({
      ...BASE_USER,
      admin_department: 'logistics',
      department: 'finance',
    });
    expect(adminWithDept.role).toBe('admin');
    expect(adminWithDept.admin_department).toBeNull();
  });

  it('strips password_hash and sensitive raw backend fields', () => {
    const rawUserWithSecrets = {
      ...BASE_USER,
      password_hash: '$2b$10$abcdefghijklmnopqrstuvwxyz',
      raw_token: 'secret-token',
      extra_internal_data: { debug: true },
    };
    const admin = extractAdminUser(rawUserWithSecrets);
    expect((admin as unknown as Record<string, unknown>).password_hash).toBeUndefined();
    expect((admin as unknown as Record<string, unknown>).raw_token).toBeUndefined();
    expect((admin as unknown as Record<string, unknown>).extra_internal_data).toBeUndefined();
  });
});
