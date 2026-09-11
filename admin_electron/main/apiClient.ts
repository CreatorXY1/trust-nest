import { ApiError, PingBackendResult, AdminUser } from '../shared/ipc-contracts';

export const DEFAULT_BACKEND_URL = 'https://trustnest-589r.onrender.com/api';
export const REQUEST_TIMEOUT_MS = 25000;

/**
 * Sensitive log masking utility. Ensures JWTs, passwords, and tokens
 * are never leaked into console or disk logs.
 */
export function maskSensitive(text: string): string {
  if (typeof text !== 'string') {
    return String(text);
  }

  return text
    // Mask JWT format tokens
    .replace(/eyJ[A-Za-z0-9-_]+\.[A-Za-z0-9-_]+\.[A-Za-z0-9-_]+/g, '[REDACTED_JWT]')
    // Mask Bearer header tokens
    .replace(/(Bearer\s+)[A-Za-z0-9\-.+=/]+/gi, '$1[REDACTED_TOKEN]')
    // Mask password fields in JSON/query
    .replace(/([\"']?password[\"']?\s*[:=]\s*[\"'])[^\"']+([\"'])/gi, '$1[REDACTED]$2')
    // Mask access_code / secret / OTP fields
    .replace(
      /([\"']?(?:access_code|secret|api_key|token|inviteCode|otpSessionId|code)[\"']?\s*[:=]\s*[\"'])[^\"']+([\"'])/gi,
      '$1[REDACTED]$2'
    );
}

// ── Internal auth response shapes from backend ───────────────────────────────

interface BackendLoginResponse {
  token?: string;
  user?: Record<string, unknown>;
  onboarding?: null;
  adminLogin?: boolean;
  otpRequired?: boolean;
  otpSessionId?: string;
  maskedEmail?: string;
  expiresIn?: number;
  message?: string;
}

interface BackendMeResponse {
  user?: Record<string, unknown>;
  onboarding?: null;
}

interface BackendAuthResponse {
  token?: string;
  user?: Record<string, unknown>;
  message?: string;
}

// ── API Client ───────────────────────────────────────────────────────────────

export class AdminApiClient {
  private readonly baseUrl: string;

  constructor(backendUrl = process.env.ADMIN_BACKEND_URL || DEFAULT_BACKEND_URL) {
    const trimmed = backendUrl.trim().replace(/\/+$/, '');

    // Strict HTTPS enforcement: zero disable switch
    if (!trimmed.startsWith('https://')) {
      throw new ApiError(
        'Insecure HTTP backend protocol is prohibited. Only HTTPS endpoints are permitted.'
      );
    }

    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'https:') {
        throw new ApiError('Backend URL must strictly use HTTPS protocol.');
      }
      this.baseUrl = trimmed;
    } catch (err) {
      if (err instanceof ApiError) throw err;
      throw new ApiError(`Invalid backend URL configuration: ${(err as Error).message}`);
    }
  }

  public getBaseUrl(): string {
    return this.baseUrl;
  }

  /**
   * Creates a fetch request with timeout and standard headers.
   */
  private async fetchWithTimeout(
    url: string,
    options: RequestInit,
    timeoutMs = REQUEST_TIMEOUT_MS
  ): Promise<Response> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...options, signal: controller.signal });
    } catch (err) {
      const e = err as Error;
      if (e.name === 'AbortError') {
        throw new ApiError(`Request timed out after ${timeoutMs / 1000}s`);
      }
      throw new ApiError(`Network error: ${maskSensitive(e.message || 'Unknown error')}`);
    } finally {
      clearTimeout(timeoutId);
    }
  }

  /**
   * Pings backend to check connectivity and measures round-trip latency.
   * Does NOT expose generic HTTP request capabilities.
   */
  public async ping(): Promise<PingBackendResult> {
    const startTime = Date.now();

    try {
      const response = await this.fetchWithTimeout(`${this.baseUrl}/auth/me`, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': 'TrustNest-AdminElectron/1.0.0',
        },
      });

      const latencyMs = Date.now() - startTime;
      const ok = response.status < 500;

      return {
        ok,
        status: response.status,
        latencyMs,
        timestamp: new Date().toISOString(),
      };
    } catch (err) {
      if (err instanceof ApiError) throw err;
      const maskedMessage = maskSensitive((err as Error).message || 'Unknown network error');
      throw new ApiError(`Backend connection failed: ${maskedMessage}`);
    }
  }

  /**
   * Authenticates an admin user.
   * Returns the raw backend response (token stays in main process).
   * Caller is responsible for never forwarding the token to the renderer.
   */
  public async login(email: string, password: string): Promise<BackendLoginResponse> {
    const response = await this.fetchWithTimeout(`${this.baseUrl}/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': 'TrustNest-AdminElectron/1.0.0',
      },
      body: JSON.stringify({ email, password }),
    });

    if (response.status === 429) {
      throw new ApiError('Too many login attempts. Please wait before trying again.', 429);
    }

    let body: BackendLoginResponse;
    try {
      body = (await response.json()) as BackendLoginResponse;
    } catch {
      throw new ApiError('Server returned an invalid response', response.status);
    }

    if (response.status === 401 || response.status === 403) {
      throw new ApiError(body.message || 'Invalid email or password', response.status);
    }

    if (!response.ok) {
      throw new ApiError(
        body.message || 'Authentication failed. Please try again.',
        response.status
      );
    }

    return body;
  }

  /**
   * Verifies an OTP code against a backend session.
   * The otpSessionId must stay inside the main process — this method is
   * called with the backend ID after resolving from the challengeId.
   */
  public async verifyOtp(otpSessionId: string, code: string): Promise<BackendAuthResponse> {
    const response = await this.fetchWithTimeout(`${this.baseUrl}/auth/verify-otp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': 'TrustNest-AdminElectron/1.0.0',
      },
      body: JSON.stringify({ otpSessionId, code }),
    });

    if (response.status === 429) {
      throw new ApiError('Too many verification attempts. Please wait before trying again.', 429);
    }

    let body: BackendAuthResponse;
    try {
      body = (await response.json()) as BackendAuthResponse;
    } catch {
      throw new ApiError('Server returned an invalid response', response.status);
    }

    if (!response.ok) {
      throw new ApiError(body.message || 'Verification failed.', response.status);
    }

    return body;
  }

  /**
   * Validates a token against the backend and returns the authenticated user.
   * A 401/403 means the token is definitively rejected.
   * A network error means backend is unavailable (do not invalidate the token).
   */
  public async getMe(token: string): Promise<BackendMeResponse> {
    const response = await this.fetchWithTimeout(`${this.baseUrl}/auth/me`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        'User-Agent': 'TrustNest-AdminElectron/1.0.0',
      },
    });

    let body: BackendMeResponse;
    try {
      body = (await response.json()) as BackendMeResponse;
    } catch {
      throw new ApiError('Server returned an invalid response', response.status);
    }

    if (response.status === 401 || response.status === 403) {
      throw new ApiError(
        (body as { message?: string }).message || 'Session is invalid or expired.',
        response.status
      );
    }

    if (!response.ok) {
      throw new ApiError(
        (body as { message?: string }).message || 'Failed to validate session.',
        response.status
      );
    }

    return body;
  }

  /**
   * Revokes the session token on the backend.
   * Caller must treat this as best-effort — local session must be cleared regardless.
   */
  public async logout(token: string): Promise<void> {
    try {
      await this.fetchWithTimeout(`${this.baseUrl}/auth/logout`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
          'User-Agent': 'TrustNest-AdminElectron/1.0.0',
        },
      });
    } catch {
      // Best-effort: network failure must not prevent local credential destruction
    }
  }

  /**
   * Registers a new admin using an invite code.
   * Returns the raw backend response (token stays in main process).
   */
  public async registerAdmin(fields: {
    name: string;
    email: string;
    password: string;
    inviteCode: string;
    employeeId: string;
    birthdate: string;
    age: number;
    sex: string;
    fullAddress: string;
  }): Promise<BackendAuthResponse> {
    const response = await this.fetchWithTimeout(`${this.baseUrl}/admin/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': 'TrustNest-AdminElectron/1.0.0',
      },
      body: JSON.stringify(fields),
    });

    if (response.status === 429) {
      throw new ApiError(
        'Too many registration attempts. Please wait before trying again.',
        429
      );
    }

    let body: BackendAuthResponse;
    try {
      body = (await response.json()) as BackendAuthResponse;
    } catch {
      throw new ApiError('Server returned an invalid response', response.status);
    }

    if (!response.ok) {
      throw new ApiError(
        body.message || 'Registration failed. Please try again.',
        response.status
      );
    }

    return body;
  }
}

/**
 * Extracts a renderer-safe AdminUser from a raw backend user object.
 * Strips all sensitive fields. Asserts admin role.
 */
export function extractAdminUser(rawUser: Record<string, unknown>): AdminUser {
  const role = String(rawUser.role ?? '').toLowerCase();
  if (role !== 'admin') {
    throw new ApiError('Account is not authorized as a TrustNest Admin.', 403);
  }

  return {
    id: String(rawUser.id ?? ''),
    name: String(rawUser.name ?? ''),
    email: String(rawUser.email ?? ''),
    role: 'admin',
    admin_role: 'ADMIN',
    admin_department: null,
    employee_id:
      rawUser.employee_id != null ? String(rawUser.employee_id) : null,
    created_at: rawUser.created_at != null ? String(rawUser.created_at) : undefined,
  };
}
