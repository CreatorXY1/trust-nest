import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { AdminApiClient, DEFAULT_BACKEND_URL } from '../main/apiClient';

describe('AdminApiClient & Strict HTTPS Enforcement', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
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
      'Insecure HTTP backend protocol is prohibited. Only HTTPS endpoints are permitted.'
    );

    expect(() => new AdminApiClient('http://localhost:4000/api')).toThrow(
      'Insecure HTTP backend protocol is prohibited. Only HTTPS endpoints are permitted.'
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
    await expect(client.ping()).rejects.toThrow('Backend ping timed out');
  });
});
