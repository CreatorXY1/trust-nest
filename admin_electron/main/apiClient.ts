import {
  ApiError,
  PingBackendResult,
  AdminUser,
  AdminAssignmentContext,
  AdminTeam,
  AdminFunctionalRole,
  AssignmentStatus,
  AdminAssignmentData,
  AcceptAssignmentResult,
  SafeOrderStatus,
  SafeDisputeStatus,
  AdminOverviewData,
  AdminOrdersData,
  AdminOrderUpdateResult,
  AdminDisputesData,
  AdminDisputeDetail,
  AdminDisputeUpdateResult,
  AdminUsersData,
  AdminUserVerifyResult,
  AdminUserAccountStatusResult,
  TeamMembersListRequest,
  TeamInvitesListRequest,
  TeamInviteCreateRequest,
  TeamInviteRevokeRequest,
  AssignmentStatusUpdateRequest,
  AdminTeamMembersData,
  AdminTeamInvitesData,
  AdminTeamInviteCreateResult,
  AdminTeamInviteRevokeResult,
  AdminAssignmentStatusUpdateResult,
  CaseType,
  CreateGrantIpcRequest,
  RevokeGrantIpcRequest,
  CreateRfiIpcRequest,
  RespondRfiIpcRequest,
  ResolveRfiIpcRequest,
  RejectRfiIpcRequest,
  CancelRfiIpcRequest,
  UploadRfiAttachmentIpcRequest,
  CaseDocketDto,
  RfiDto,
  CaseGrantDto,
  RfiAttachmentDto,
  CollaborationBinaryResult,
  // Wave-2 types
  SellersListRequest,
  SellersUpdateApprovalRequest,
  SellersRecordActionRequest,
  AdminSellersData,
  AdminSellerApprovalResult,
  AdminSellerActionResult,
  StoreHubRegistrationListRequest,
  StoreHubRegistrationReviewRequest,
  StoreHubManagerProvisionRequest,
  StoreHubRegistrationDocumentRequest,
  StoreHubRegistrationRecord,
  AdminStoreHubRegistrationsData,
  AdminStoreHubRegistrationDetail,
  AdminStoreHubRegistrationReviewResult,
  AdminStoreHubManagerProvisionResult,
  StoreHubRecoveryCaseListRequest,
  StoreHubRecoveryCaseGetRequest,
  StoreHubRecoveryCaseDecideRequest,
  StoreHubRecoveryCaseOpenAdminRequest,
  StoreHubDocumentReviewRequest,
  StoreHubDocumentDeleteRequest,
  StoreHubDocumentPurgeRequest,
  AdminStoreHubRecoveryCasesData,
  AdminStoreHubRecoveryCaseDetail,
  AdminStoreHubRecoveryDecisionResult,
  AdminStoreHubRecoveryCaseRecord,
  AdminStoreHubDocumentReviewResult,
  AdminStoreHubDocumentDeleteResult,
  AdminStoreHubDocumentPurgeResult,
  StoreHubPayoutReviewRequest,
  StoreHubPayoutDestinationRecord,
  AdminStoreHubPayoutDestinationsData,
  StoreHubTransitionCaseListRequest,
  StoreHubTransitionCaseGetRequest,
  StoreHubTransitionCaseCreateRequest,
  StoreHubTransitionDecisionRequest,
  StoreHubTransitionRecusalRequest,
  AdminStoreHubTransitionCasesData,
  AdminStoreHubTransitionCaseDetail,
  AdminStoreHubTransitionMutationResult,
  AdminStoreHubTransitionRecusalResult,
  AdminStoreHubTransitionCloseoutReport,
  ProductsListRequest,
  ProductsReviewRequest,
  AdminProductsSummary,
  AdminProductsData,
  AdminProductReviewResult,
  AdminProductsEscrowFeePolicy,
  ProductsEscrowFeePolicyUpdateRequest,
  LogisticsUpdateRequest,
  AdminLogisticsSummary,
  AdminLogisticsUpdateResult,
  AdminBuyerSupportSummary,
  PaymentsLedgerRequest,
  PaymentsSettlementsRequest,
  PaymentsAuditRequest,
  PaymentsReleaseRequest,
  PaymentsRefundRequest,
  PaymentsPartialRefundRequest,
  PaymentsFreezeRequest,
  PaymentsAdjustmentRequest,
  AdminPaymentsOverview,
  AdminPaymentsLedgerData,
  AdminPaymentsSettlementsData,
  AdminPaymentsMonitoringData,
  AdminPaymentsAuditData,
  AdminPaymentsReportsData,
  AdminPaymentsActionResult,
} from '../shared/ipc-contracts';

export const DEFAULT_BACKEND_URL = 'https://trustnest-589r.onrender.com/api';
export const REQUEST_TIMEOUT_MS = 25000;

type BackendErrorBody = { message?: string; error?: string; code?: string };

function backendError(body: BackendErrorBody, fallback: string, status: number): ApiError {
  return new ApiError(body.message || body.error || fallback, status, body.code);
}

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
  adminContext?: Record<string, unknown>;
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

    try {
      const parsed = new URL(trimmed);
      const isLoopbackHost = ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname);
      const isLocalDevelopmentHttp =
        process.env.NODE_ENV === 'development' &&
        parsed.protocol === 'http:' &&
        isLoopbackHost;

      if (parsed.protocol !== 'https:' && !isLocalDevelopmentHttp) {
        throw new ApiError(
          'Insecure HTTP backend protocol is prohibited. Only HTTPS endpoints are permitted, except for loopback development servers.'
        );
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

  private async collaborationJson<T>(token: string, path: string, init: RequestInit = {}): Promise<T> {
    const response = await this.fetchWithTimeout(`${this.baseUrl}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        'User-Agent': 'TrustNest-AdminElectron/1.0.0',
        ...(init.headers || {}),
      },
    });
    let body: unknown;
    try { body = await response.json(); }
    catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) throw backendError(body as BackendErrorBody, 'Collaboration request failed', response.status);
    return body as T;
  }

  private async collaborationBinary(token: string, path: string, init: RequestInit = {}): Promise<CollaborationBinaryResult> {
    const response = await this.fetchWithTimeout(`${this.baseUrl}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: '*/*',
        'User-Agent': 'TrustNest-AdminElectron/1.0.0',
        ...(init.headers || {}),
      },
    });
    if (!response.ok) {
      let body: BackendErrorBody = {};
      try { body = await response.json() as BackendErrorBody; } catch { /* binary error response */ }
      throw backendError(body, 'Collaboration download failed', response.status);
    }
    return {
      bytes: await response.arrayBuffer(),
      contentType: response.headers.get('content-type') || 'application/octet-stream',
      fileName: response.headers.get('content-disposition')?.match(/filename="?([^";]+)"?/)?.[1],
    };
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
   * Job 2.6.2 Gate 5: admin portal uses employeeId+password
   */
  public async login(credentials: { portal: 'admin'; employeeId: string; password: string }): Promise<BackendLoginResponse> {
    const response = await this.fetchWithTimeout(`${this.baseUrl}/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': 'TrustNest-AdminElectron/1.0.0',
      },
      body: JSON.stringify(credentials),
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
      throw new ApiError(body.message || 'Invalid credentials', response.status);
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

  // ── Job 2.6.2 Gate 4 — Enrollment Methods ────────────────────────────────

  /**
   * POST /api/admin/register/enrollment
   * Unauthenticated — registration page flow.
   * credential is the plain-text 10-digit code (never logged here).
   * Returns raw backend response — token stays in main process.
   */
  public async registerAdminEnrollment(fields: {
    employeeId: string;
    credential: string;
    name: string;
    email?: string;
    password: string;
    confirmPassword: string;
    birthdate: string;
    age: number;
    sex: string;
    fullAddress: string;
  }): Promise<BackendAuthResponse> {
    const response = await this.fetchWithTimeout(`${this.baseUrl}/admin/register/enrollment`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': 'TrustNest-AdminElectron/1.0.0',
      },
      body: JSON.stringify(fields),
    });

    if (response.status === 429) {
      throw new ApiError('Too many registration attempts. Please wait before trying again.', 429);
    }

    let body: BackendAuthResponse;
    try {
      body = (await response.json()) as BackendAuthResponse;
    } catch {
      throw new ApiError('Server returned an invalid response', response.status);
    }

    if (!response.ok) {
      throw new ApiError(body.message || 'Enrollment registration failed. Please try again.', response.status);
    }

    return body;
  }

  /**
   * POST /api/admin/enrollments — Provision a new enrollment credential.
   * Requires active assignment with admin.enrollment.provision permission.
   */
  public async provisionEnrollment(token: string, req: {
    employeeId: string;
    targetTeam: string;
    targetFunctionalRole: string;
    targetModules?: string[];
    targetPermissions?: string[];
    ttlHours?: number;
    supersedeEnrollmentId?: string;
  }): Promise<{ enrollment: Record<string, unknown>; credential: string }> {
    const response = await this.fetchWithTimeout(`${this.baseUrl}/admin/enrollments`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': 'TrustNest-AdminElectron/1.0.0',
      },
      body: JSON.stringify(req),
    });
    if (response.status === 429) throw new ApiError('Too many requests. Please wait.', 429);
    let body: { enrollment: Record<string, unknown>; credential: string };
    try { body = await response.json() as typeof body; } catch { throw new ApiError('Invalid response', response.status); }
    if (!response.ok) throw new ApiError((body as unknown as { error?: string }).error || 'Failed to provision enrollment', response.status);
    return body;
  }

  /**
   * GET /api/admin/enrollments — List enrollments.
   * TL sees own-created; PA sees all (filtered by ?team= if provided).
   */
  public async listEnrollments(token: string, query?: { team?: string }): Promise<{ enrollments: unknown[] }> {
    const params = query?.team ? `?team=${encodeURIComponent(query.team)}` : '';
    const response = await this.fetchWithTimeout(`${this.baseUrl}/admin/enrollments${params}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'User-Agent': 'TrustNest-AdminElectron/1.0.0' },
    });
    if (!response.ok) {
      let msg = 'Failed to list enrollments';
      try { msg = ((await response.json()) as { error?: string }).error ?? msg; } catch { /* ignore */ }
      throw new ApiError(msg, response.status);
    }
    return response.json() as Promise<{ enrollments: unknown[] }>;
  }

  /**
   * GET /api/admin/enrollments/:id — Get a single enrollment by ID.
   */
  public async getEnrollment(token: string, enrollmentId: string): Promise<{ enrollment: unknown }> {
    const response = await this.fetchWithTimeout(`${this.baseUrl}/admin/enrollments/${encodeURIComponent(enrollmentId)}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'User-Agent': 'TrustNest-AdminElectron/1.0.0' },
    });
    if (!response.ok) {
      let msg = 'Failed to get enrollment';
      try { msg = ((await response.json()) as { error?: string }).error ?? msg; } catch { /* ignore */ }
      throw new ApiError(msg, response.status);
    }
    return response.json() as Promise<{ enrollment: unknown }>;
  }

  /**
   * DELETE /api/admin/enrollments/:id — Revoke an enrollment.
   */
  public async revokeEnrollment(token: string, enrollmentId: string): Promise<{ success: boolean; enrollment: unknown }> {
    const response = await this.fetchWithTimeout(`${this.baseUrl}/admin/enrollments/${encodeURIComponent(enrollmentId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'User-Agent': 'TrustNest-AdminElectron/1.0.0' },
    });
    if (!response.ok) {
      let msg = 'Failed to revoke enrollment';
      try { msg = ((await response.json()) as { error?: string }).error ?? msg; } catch { /* ignore */ }
      throw new ApiError(msg, response.status);
    }
    return response.json() as Promise<{ success: boolean; enrollment: unknown }>;
  }

  // ── Job 2.5 — Wave-1 Operational Methods ─────────────────────────────────


  /** GET /api/admin/overview — Global platform metrics and recent activity. */
  public async getAdminOverview(token: string): Promise<AdminOverviewData> {
    const response = await this.fetchWithTimeout(`${this.baseUrl}/admin/overview`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        'User-Agent': 'TrustNest-AdminElectron/1.0.0',
      },
    });
    let body: AdminOverviewData | BackendErrorBody;
    try { body = (await response.json()) as AdminOverviewData | BackendErrorBody; }
    catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) {
      throw backendError(body as BackendErrorBody, 'Failed to fetch overview', response.status);
    }
    return body as AdminOverviewData;
  }

  /** GET /api/admin/orders — List admin orders with optional status/q/limit filters. */
  public async listAdminOrders(
    token: string,
    query?: { status?: string; q?: string; limit?: number }
  ): Promise<AdminOrdersData> {
    const params = new URLSearchParams();
    if (query?.status) params.set('status', query.status);
    if (query?.q) params.set('q', query.q);
    if (query?.limit != null) params.set('limit', String(query.limit));
    const qs = params.toString();
    const response = await this.fetchWithTimeout(
      `${this.baseUrl}/admin/orders${qs ? `?${qs}` : ''}`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
          'User-Agent': 'TrustNest-AdminElectron/1.0.0',
        },
      }
    );
    let body: AdminOrdersData | BackendErrorBody;
    try { body = (await response.json()) as AdminOrdersData | BackendErrorBody; }
    catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) {
      throw backendError(body as BackendErrorBody, 'Failed to fetch orders', response.status);
    }
    return body as AdminOrdersData;
  }

  /**
   * PATCH /api/admin/orders/:id/status — Update order status (safe statuses only).
   * The SafeOrderStatus type ensures COMPLETED, REFUNDED, DISPUTED, HANDOVER_VERIFIED
   * cannot be passed as parameters at the call-site.
   */
  public async updateAdminOrderStatus(
    token: string,
    orderId: string,
    status: SafeOrderStatus,
    note?: string
  ): Promise<AdminOrderUpdateResult> {
    const response = await this.fetchWithTimeout(
      `${this.baseUrl}/admin/orders/${encodeURIComponent(orderId)}/status`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'User-Agent': 'TrustNest-AdminElectron/1.0.0',
        },
        body: JSON.stringify({ status, ...(note ? { note } : {}) }),
      }
    );
    let body: AdminOrderUpdateResult;
    try { body = (await response.json()) as AdminOrderUpdateResult; }
    catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) {
      throw new ApiError(
        (body as unknown as { message?: string }).message || 'Failed to update order status',
        response.status
      );
    }
    return body;
  }

  /** GET /api/admin/disputes — List admin disputes with optional status/limit filters. */
  public async listAdminDisputes(
    token: string,
    query?: { status?: string; limit?: number }
  ): Promise<AdminDisputesData> {
    const params = new URLSearchParams();
    if (query?.status) params.set('status', query.status);
    if (query?.limit != null) params.set('limit', String(query.limit));
    const qs = params.toString();
    const response = await this.fetchWithTimeout(
      `${this.baseUrl}/admin/disputes${qs ? `?${qs}` : ''}`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
          'User-Agent': 'TrustNest-AdminElectron/1.0.0',
        },
      }
    );
    let body: AdminDisputesData | BackendErrorBody;
    try { body = (await response.json()) as AdminDisputesData | BackendErrorBody; }
    catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) {
      throw backendError(body as BackendErrorBody, 'Failed to fetch disputes', response.status);
    }
    return body as AdminDisputesData;
  }

  /** GET /api/admin/disputes/:id — Get dispute detail with evidence, messages, logs. */
  public async getAdminDisputeDetail(
    token: string,
    disputeId: string
  ): Promise<AdminDisputeDetail> {
    const response = await this.fetchWithTimeout(
      `${this.baseUrl}/admin/disputes/${encodeURIComponent(disputeId)}`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
          'User-Agent': 'TrustNest-AdminElectron/1.0.0',
        },
      }
    );
    let body: AdminDisputeDetail;
    try { body = (await response.json()) as AdminDisputeDetail; }
    catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) {
      throw new ApiError(
        (body as unknown as { message?: string }).message || 'Failed to fetch dispute detail',
        response.status
      );
    }
    return body;
  }

  /**
   * PATCH /api/admin/disputes/:id — Operational dispute status update.
   * SafeDisputeStatus type restricts to OPEN | IN_REVIEW (non-financial only).
   * orderStatus is deliberately NOT sent to prevent escrow side-effects.
   */
  public async updateAdminDisputeStatus(
    token: string,
    disputeId: string,
    status: SafeDisputeStatus,
    resolutionNote?: string
  ): Promise<AdminDisputeUpdateResult> {
    const payload: Record<string, unknown> = { status };
    if (resolutionNote) payload.resolutionNote = resolutionNote;
    // CRITICAL: orderStatus is NOT included in the payload.
    const response = await this.fetchWithTimeout(
      `${this.baseUrl}/admin/disputes/${encodeURIComponent(disputeId)}`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'User-Agent': 'TrustNest-AdminElectron/1.0.0',
        },
        body: JSON.stringify(payload),
      }
    );
    let responseBody: AdminDisputeUpdateResult;
    try { responseBody = (await response.json()) as AdminDisputeUpdateResult; }
    catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) {
      throw new ApiError(
        (responseBody as unknown as { message?: string }).message || 'Failed to update dispute',
        response.status
      );
    }
    return responseBody;
  }

  /** GET /api/admin/users — List admin users with optional role/sellerType/q/includeDeleted/limit filters. */
  public async listAdminUsers(
    token: string,
    query?: {
      role?: string;
      sellerType?: string;
      q?: string;
      includeDeleted?: boolean;
      limit?: number;
    }
  ): Promise<AdminUsersData> {
    const params = new URLSearchParams();
    if (query?.role) params.set('role', query.role);
    if (query?.sellerType) params.set('sellerType', query.sellerType);
    if (query?.q) params.set('q', query.q);
    if (query?.includeDeleted != null) params.set('includeDeleted', String(query.includeDeleted));
    if (query?.limit != null) params.set('limit', String(query.limit));
    const qs = params.toString();
    const response = await this.fetchWithTimeout(
      `${this.baseUrl}/admin/users${qs ? `?${qs}` : ''}`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
          'User-Agent': 'TrustNest-AdminElectron/1.0.0',
        },
      }
    );
    let body: AdminUsersData;
    try { body = (await response.json()) as AdminUsersData; }
    catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) throw backendError(body as unknown as BackendErrorBody, 'Failed to fetch users', response.status);
    return body;
  }

  /**
   * PATCH /api/admin/users/:id/verify — Toggle user identity verification.
   * Confirmed by AnalyticsRepository.cjs:547-557: mutates ONLY users.is_verified.
   * Does NOT affect seller_can_sell or seller_onboarding_completed.
   */
  public async updateUserVerification(
    token: string,
    userId: string,
    isVerified: boolean
  ): Promise<AdminUserVerifyResult> {
    const response = await this.fetchWithTimeout(
      `${this.baseUrl}/admin/users/${encodeURIComponent(userId)}/verify`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'User-Agent': 'TrustNest-AdminElectron/1.0.0',
        },
        body: JSON.stringify({ isVerified }),
      }
    );
    let body: AdminUserVerifyResult;
    try { body = (await response.json()) as AdminUserVerifyResult; }
    catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) throw backendError(body as unknown as BackendErrorBody, 'Failed to update user verification', response.status);
    return body;
  }

  public async updateAdminUserAccountStatus(
    token: string,
    userId: string,
    status: 'ACTIVE' | 'SUSPENDED',
    reason: string
  ): Promise<AdminUserAccountStatusResult> {
    const response = await this.fetchWithTimeout(
      `${this.baseUrl}/admin/users/${encodeURIComponent(userId)}/account-status`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'User-Agent': 'TrustNest-AdminElectron/1.0.0',
        },
        body: JSON.stringify({ status, reason }),
      }
    );
    let body: AdminUserAccountStatusResult;
    try { body = (await response.json()) as AdminUserAccountStatusResult; }
    catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) throw backendError(body as unknown as BackendErrorBody, 'Failed to update account status', response.status);
    return body;
  }

  // ── Job 2.6 — Admin Assignment Methods ─────────────────────────────────────

  /** GET /api/admin/assignment/me — Retrieve current user assignment context */
  public async getAssignment(token: string): Promise<AdminAssignmentData> {
    const response = await this.fetchWithTimeout(`${this.baseUrl}/admin/assignment/me`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        'User-Agent': 'TrustNest-AdminElectron/1.0.0',
      },
    });
    let body: any;
    try {
      body = await response.json();
    } catch {
      throw new ApiError('Server returned an invalid response', response.status);
    }
    if (!response.ok) {
      throw new ApiError(
        body.message || body.error || 'Failed to retrieve assignment context',
        response.status
      );
    }

    const rawAssignment = body.assignment;
    return {
      assignmentStatus: body.assignmentStatus || (rawAssignment ? rawAssignment.status : 'UNASSIGNED'),
      assignment: rawAssignment
        ? {
            id: String(rawAssignment.id),
            team: rawAssignment.team as AdminTeam,
            functionalRole: (rawAssignment.functionalRole || rawAssignment.functional_role) as AdminFunctionalRole,
            modules: Array.isArray(rawAssignment.modules) ? rawAssignment.modules : [],
            effectivePermissions: Array.isArray(rawAssignment.effectivePermissions)
              ? rawAssignment.effectivePermissions
              : (Array.isArray(rawAssignment.permissions) ? rawAssignment.permissions : []),
            status: (rawAssignment.status as AssignmentStatus) || 'ACTIVE',
            assignedAt: rawAssignment.assigned_at || rawAssignment.assignedAt,
          }
        : null,
    };
  }

  /** POST /api/admin/assignment/accept — Redeem an assignment code atomically */
  public async acceptAssignment(token: string, code: string): Promise<AcceptAssignmentResult> {
    const response = await this.fetchWithTimeout(`${this.baseUrl}/admin/assignment/accept`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': 'TrustNest-AdminElectron/1.0.0',
      },
      body: JSON.stringify({ code }),
    });
    let body: any;
    try {
      body = await response.json();
    } catch {
      throw new ApiError('Server returned an invalid response', response.status);
    }
    if (!response.ok) throw backendError(body, 'Failed to accept assignment code', response.status);

    const rawAssignment = body.assignment;
    return {
      success: true,
      assignmentStatus: body.assignmentStatus || 'ACTIVE',
      assignment: {
        id: String(rawAssignment.id),
        team: rawAssignment.team as AdminTeam,
        functionalRole: (rawAssignment.functionalRole || rawAssignment.functional_role) as AdminFunctionalRole,
        modules: Array.isArray(rawAssignment.modules) ? rawAssignment.modules : [],
        effectivePermissions: Array.isArray(rawAssignment.effectivePermissions)
          ? rawAssignment.effectivePermissions
          : (Array.isArray(rawAssignment.permissions) ? rawAssignment.permissions : []),
        status: (rawAssignment.status as AssignmentStatus) || 'ACTIVE',
        assignedAt: rawAssignment.assigned_at || rawAssignment.assignedAt,
      },
    };
  }

  // ── Job 2.7 — Admin Team & Governance Methods ────────────────────────────

  /** GET /api/admin/team/members — assignment-aware, server-scoped roster. */
  public async listAdminTeamMembers(
    token: string,
    query?: TeamMembersListRequest
  ): Promise<AdminTeamMembersData> {
    const params = new URLSearchParams();
    if (query?.team) params.set('team', query.team);
    const qs = params.toString();
    const response = await this.fetchWithTimeout(
      `${this.baseUrl}/admin/team/members${qs ? `?${qs}` : ''}`,
      { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'User-Agent': 'TrustNest-AdminElectron/1.0.0' } }
    );
    let body: AdminTeamMembersData | BackendErrorBody;
    try { body = await response.json() as AdminTeamMembersData | BackendErrorBody; }
    catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) throw backendError(body as BackendErrorBody, 'Failed to fetch admin team members', response.status);
    return body as AdminTeamMembersData;
  }

  /** GET /api/admin/team/invites — invite metadata only; codes are never listed. */
  public async listAdminTeamInvites(
    token: string,
    query?: TeamInvitesListRequest
  ): Promise<AdminTeamInvitesData> {
    const params = new URLSearchParams();
    if (query?.status) params.set('status', query.status);
    if (query?.limit != null) params.set('limit', String(query.limit));
    const qs = params.toString();
    const response = await this.fetchWithTimeout(
      `${this.baseUrl}/admin/team/invites${qs ? `?${qs}` : ''}`,
      { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'User-Agent': 'TrustNest-AdminElectron/1.0.0' } }
    );
    let body: AdminTeamInvitesData | BackendErrorBody;
    try { body = await response.json() as AdminTeamInvitesData | BackendErrorBody; }
    catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) throw backendError(body as BackendErrorBody, 'Failed to fetch admin invites', response.status);
    return body as AdminTeamInvitesData;
  }

  /** POST /api/admin/team/invites — governed, email-bound invite creation. */
  public async createAdminTeamInvite(
    token: string,
    request: TeamInviteCreateRequest
  ): Promise<AdminTeamInviteCreateResult> {
    const response = await this.fetchWithTimeout(`${this.baseUrl}/admin/team/invites`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'TrustNest-AdminElectron/1.0.0' },
      body: JSON.stringify(request),
    });
    let body: AdminTeamInviteCreateResult | BackendErrorBody;
    try { body = await response.json() as AdminTeamInviteCreateResult | BackendErrorBody; }
    catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) throw backendError(body as BackendErrorBody, 'Failed to create admin invite', response.status);
    const created = body as AdminTeamInviteCreateResult & { accessCode?: string };
    return {
      invite: created.invite,
      inviteCode: created.inviteCode || created.accessCode || '',
      assignedEmployeeId: created.assignedEmployeeId ?? null,
      message: created.message,
    };
  }

  /** PATCH /api/admin/team/invites/:id/revoke — revokes an unused invite. */
  public async revokeAdminTeamInvite(
    token: string,
    request: TeamInviteRevokeRequest
  ): Promise<AdminTeamInviteRevokeResult> {
    const response = await this.fetchWithTimeout(
      `${this.baseUrl}/admin/team/invites/${encodeURIComponent(request.inviteId)}/revoke`,
      {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'User-Agent': 'TrustNest-AdminElectron/1.0.0' },
      }
    );
    let body: AdminTeamInviteRevokeResult | BackendErrorBody;
    try { body = await response.json() as AdminTeamInviteRevokeResult | BackendErrorBody; }
    catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) throw backendError(body as BackendErrorBody, 'Failed to revoke admin invite', response.status);
    return body as AdminTeamInviteRevokeResult;
  }

  /** PATCH /api/admin/assignments/:id/status — Platform Governance lifecycle action. */
  public async updateAdminAssignmentStatus(
    token: string,
    request: AssignmentStatusUpdateRequest
  ): Promise<AdminAssignmentStatusUpdateResult> {
    const response = await this.fetchWithTimeout(
      `${this.baseUrl}/admin/assignments/${encodeURIComponent(request.assignmentId)}/status`,
      {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'TrustNest-AdminElectron/1.0.0' },
        body: JSON.stringify({ status: request.status }),
      }
    );
    let body: AdminAssignmentStatusUpdateResult | BackendErrorBody;
    try { body = await response.json() as AdminAssignmentStatusUpdateResult | BackendErrorBody; }
    catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) throw backendError(body as BackendErrorBody, 'Failed to update admin assignment status', response.status);
    return body as AdminAssignmentStatusUpdateResult;
  }

  // ── Job 2.8 — Governed Case Dockets & RFIs ───────────────────────────────

  public async getCaseDocket(token: string, caseType: CaseType, caseId: string): Promise<CaseDocketDto> {
    const body = await this.collaborationJson<{ docket: CaseDocketDto }>(token, `/admin/cases/${encodeURIComponent(caseType)}/${encodeURIComponent(caseId)}/docket`);
    return body.docket;
  }

  public async createRfi(token: string, request: CreateRfiIpcRequest): Promise<RfiDto> {
    const body = await this.collaborationJson<{ rfi: RfiDto }>(token, `/admin/cases/${encodeURIComponent(request.caseType)}/${encodeURIComponent(request.caseId)}/rfis`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
        targetTeam: request.targetTeam, subject: request.subject, question: request.question, priority: request.priority, dueHours: request.dueHours,
      }),
    });
    return body.rfi;
  }

  public async listCaseRfis(token: string, caseType: CaseType, caseId: string): Promise<RfiDto[]> {
    const body = await this.collaborationJson<{ rfis: RfiDto[] }>(token, `/admin/cases/${encodeURIComponent(caseType)}/${encodeURIComponent(caseId)}/rfis`);
    return body.rfis;
  }

  public async getRfi(token: string, rfiId: string): Promise<RfiDto> {
    const body = await this.collaborationJson<{ rfi: RfiDto }>(token, `/admin/rfis/${encodeURIComponent(rfiId)}`);
    return body.rfi;
  }

  public async acknowledgeRfi(token: string, rfiId: string): Promise<RfiDto> {
    const body = await this.collaborationJson<{ rfi: RfiDto }>(token, `/admin/rfis/${encodeURIComponent(rfiId)}/acknowledge`, { method: 'POST' });
    return body.rfi;
  }

  public async respondRfi(token: string, request: RespondRfiIpcRequest): Promise<RfiDto> {
    const body = await this.collaborationJson<{ rfi: RfiDto }>(token, `/admin/rfis/${encodeURIComponent(request.rfiId)}/respond`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ responseText: request.responseText }) });
    return body.rfi;
  }

  public async resolveRfi(token: string, request: ResolveRfiIpcRequest): Promise<RfiDto> {
    const body = await this.collaborationJson<{ rfi: RfiDto }>(token, `/admin/rfis/${encodeURIComponent(request.rfiId)}/resolve`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ resolutionNotes: request.resolutionNotes }) });
    return body.rfi;
  }

  public async rejectRfi(token: string, request: RejectRfiIpcRequest): Promise<RfiDto> {
    const body = await this.collaborationJson<{ rfi: RfiDto }>(token, `/admin/rfis/${encodeURIComponent(request.rfiId)}/reject`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason: request.reason }) });
    return body.rfi;
  }

  public async cancelRfi(token: string, request: CancelRfiIpcRequest): Promise<RfiDto> {
    const body = await this.collaborationJson<{ rfi: RfiDto }>(token, `/admin/rfis/${encodeURIComponent(request.rfiId)}/cancel`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason: request.reason }) });
    return body.rfi;
  }

  public async createGrant(token: string, request: CreateGrantIpcRequest): Promise<CaseGrantDto> {
    const body = await this.collaborationJson<{ grant: CaseGrantDto }>(token, '/admin/cases/grants', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request) });
    return body.grant;
  }

  public async revokeGrant(token: string, request: RevokeGrantIpcRequest): Promise<CaseGrantDto> {
    const body = await this.collaborationJson<{ grant: CaseGrantDto }>(token, `/admin/cases/grants/${encodeURIComponent(request.grantId)}/revoke`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason: request.revocationReason }) });
    return body.grant;
  }

  public async listCaseGrants(token: string, caseType: CaseType, caseId: string): Promise<CaseGrantDto[]> {
    const body = await this.collaborationJson<{ grants: CaseGrantDto[] }>(token, `/admin/cases/${encodeURIComponent(caseType)}/${encodeURIComponent(caseId)}/grants`);
    return body.grants;
  }

  public async downloadRfiAttachment(token: string, rfiId: string, attachmentId: string): Promise<CollaborationBinaryResult> {
    return this.collaborationBinary(token, `/admin/rfis/${encodeURIComponent(rfiId)}/attachments/${encodeURIComponent(attachmentId)}`);
  }

  public async downloadCaseEvidence(token: string, caseType: CaseType, caseId: string, evidenceId: string): Promise<CollaborationBinaryResult> {
    return this.collaborationBinary(token, `/admin/cases/${encodeURIComponent(caseType)}/${encodeURIComponent(caseId)}/evidence/${encodeURIComponent(evidenceId)}`);
  }

  public async uploadRfiRequestAttachment(token: string, request: UploadRfiAttachmentIpcRequest): Promise<RfiAttachmentDto> {
    return this.uploadRfiAttachment(token, request, 'request');
  }

  public async uploadRfiResponseAttachment(token: string, request: UploadRfiAttachmentIpcRequest): Promise<RfiAttachmentDto> {
    return this.uploadRfiAttachment(token, request, 'response');
  }

  private async uploadRfiAttachment(token: string, request: UploadRfiAttachmentIpcRequest, phase: 'request' | 'response'): Promise<RfiAttachmentDto> {
    const form = new FormData();
    form.append('file', new Blob([request.fileBuffer], { type: request.mimeType }), request.fileName);
    const body = await this.collaborationJson<{ attachment: RfiAttachmentDto }>(token, `/admin/rfis/${encodeURIComponent(request.rfiId)}/attachments/${phase}`, { method: 'POST', body: form });
    return body.attachment;
  }

  public async downloadCourierLabel(token: string, caseType: CaseType, caseId: string): Promise<CollaborationBinaryResult> {
    return this.collaborationBinary(token, `/admin/cases/${encodeURIComponent(caseType)}/${encodeURIComponent(caseId)}/documents/courier-label`);
  }

  public async downloadDeliveryProof(token: string, caseType: CaseType, caseId: string): Promise<CollaborationBinaryResult> {
    return this.collaborationBinary(token, `/admin/cases/${encodeURIComponent(caseType)}/${encodeURIComponent(caseId)}/documents/delivery-proof`);
  }

  // ── Wave-2 — Sellers (Merchant & Catalog) ──────────────────────────────────

  /** GET /api/admin/sellers — List sellers with optional filters. */
  public async listAdminSellers(token: string, query?: SellersListRequest): Promise<AdminSellersData> {
    const params = new URLSearchParams();
    if (query?.q) params.set('q', query.q);
    if (query?.status) params.set('sellerType', query.status);
    if (query?.limit != null) params.set('limit', String(query.limit));
    const qs = params.toString();
    const response = await this.fetchWithTimeout(
      `${this.baseUrl}/admin/sellers${qs ? `?${qs}` : ''}`,
      { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'User-Agent': 'TrustNest-AdminElectron/1.0.0' } }
    );
    let body: any;
    try { body = await response.json(); }
    catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) throw backendError(body, 'Failed to fetch sellers', response.status);
    const users = Array.isArray(body.users) ? body.users : [];
    return {
      sellers: users.map((u: any) => ({
        id: String(u.id),
        name: String(u.name || ''),
        email: String(u.email || ''),
        sellerType: u.sellerType || null,
        canSell: Boolean(u.sellerCanSell),
        isVerified: Boolean(u.isVerified),
        onboardingCompleted: Boolean(u.sellerOnboardingCompleted),
        hasGovernmentId: Boolean(u.hasGovernmentId),
        hasBusinessRegistration: Boolean(u.hasBusinessRegistration),
        totalProducts: Number(u.totalProducts || 0),
        totalOrders: Number(u.totalOrders || 0),
        avgRating: Number(u.avgRating || 0),
        createdAt: String(u.createdAt || ''),
        suspendedAt: u.suspendedAt || null,
      })),
    };
  }

  /** PATCH /api/admin/sellers/:id/approval — Update seller approval status. */
  public async updateSellerApproval(token: string, req: SellersUpdateApprovalRequest): Promise<AdminSellerApprovalResult> {
    const response = await this.fetchWithTimeout(
      `${this.baseUrl}/admin/sellers/${encodeURIComponent(req.sellerId)}/approval`,
      {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'TrustNest-AdminElectron/1.0.0' },
        body: JSON.stringify({ isVerified: req.isVerified, canSell: req.canSell, note: req.note }),
      }
    );
    let body: any;
    try { body = await response.json(); } catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) throw backendError(body, 'Failed to update seller approval', response.status);
    return body as AdminSellerApprovalResult;
  }

  /** POST /api/admin/sellers/:id/actions — Record administrative action on seller. */
  public async recordSellerAction(token: string, req: SellersRecordActionRequest): Promise<AdminSellerActionResult> {
    const response = await this.fetchWithTimeout(
      `${this.baseUrl}/admin/sellers/${encodeURIComponent(req.sellerId)}/actions`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'TrustNest-AdminElectron/1.0.0' },
        body: JSON.stringify({ actionType: req.actionType, note: req.note }),
      }
    );
    let body: any;
    try { body = await response.json(); } catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) throw backendError(body, 'Failed to record seller action', response.status);
    return body as AdminSellerActionResult;
  }

  public async listStoreHubRegistrations(token: string, query?: StoreHubRegistrationListRequest): Promise<AdminStoreHubRegistrationsData> {
    const params = new URLSearchParams();
    if (query?.status) params.set('status', query.status);
    const response = await this.fetchWithTimeout(`${this.baseUrl}/admin/store-hub/business-registrations${params.size ? `?${params}` : ''}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'User-Agent': 'TrustNest-AdminElectron/1.0.0' },
    });
    let body: any;
    try { body = await response.json(); } catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) throw backendError(body, 'Failed to fetch Store Hub business registrations', response.status);
    return { registrations: Array.isArray(body.registrations) ? body.registrations as StoreHubRegistrationRecord[] : [] };
  }

  public async getStoreHubRegistration(token: string, businessId: string): Promise<AdminStoreHubRegistrationDetail> {
    const response = await this.fetchWithTimeout(`${this.baseUrl}/admin/store-hub/business-registrations/${encodeURIComponent(businessId)}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'User-Agent': 'TrustNest-AdminElectron/1.0.0' },
    });
    let body: any;
    try { body = await response.json(); } catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) throw backendError(body, 'Failed to fetch Store Hub business registration', response.status);
    return body as AdminStoreHubRegistrationDetail;
  }

  public async reviewStoreHubRegistration(token: string, req: StoreHubRegistrationReviewRequest): Promise<AdminStoreHubRegistrationReviewResult> {
    const response = await this.fetchWithTimeout(`${this.baseUrl}/admin/store-hub/business-registrations/${encodeURIComponent(req.businessId)}/review`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'TrustNest-AdminElectron/1.0.0' },
      body: JSON.stringify({ status: req.status, reason: req.reason }),
    });
    let body: any;
    try { body = await response.json(); } catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) throw backendError(body, 'Failed to review Store Hub business registration', response.status);
    return body as AdminStoreHubRegistrationReviewResult;
  }

  public async provisionStoreHubManager(token:string,req:StoreHubManagerProvisionRequest):Promise<AdminStoreHubManagerProvisionResult> {
    const response=await this.fetchWithTimeout(`${this.baseUrl}/admin/store-hub/business-registrations/${encodeURIComponent(req.businessId)}/provision-manager`,{
      method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json',Accept:'application/json','User-Agent':'TrustNest-AdminElectron/1.0.0'},body:JSON.stringify({}),
    });
    let body:any;
    try { body=await response.json(); } catch { throw new ApiError('Server returned an invalid response',response.status); }
    if(!response.ok) throw backendError(body,'Failed to provision the designated Store Hub Manager',response.status);
    return body as AdminStoreHubManagerProvisionResult;
  }

  public async downloadStoreHubRegistrationDocument(token: string, req: StoreHubRegistrationDocumentRequest): Promise<CollaborationBinaryResult> {
    return this.collaborationBinary(token, `/admin/store-hub/business-registrations/${encodeURIComponent(req.businessId)}/documents/${encodeURIComponent(req.documentId)}`);
  }

  public async reviewStoreHubDocument(token: string, req: StoreHubDocumentReviewRequest): Promise<AdminStoreHubDocumentReviewResult> {
    const response = await this.fetchWithTimeout(`${this.baseUrl}/admin/store-hub/business-registrations/${encodeURIComponent(req.businessId)}/documents/${encodeURIComponent(req.documentId)}/review`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'TrustNest-AdminElectron/1.0.0' },
      body: JSON.stringify({ status: req.status, reason: req.reason }),
    });
    let body: any;
    try { body = await response.json(); } catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) throw backendError(body, 'Failed to review verification document', response.status);
    return body as AdminStoreHubDocumentReviewResult;
  }

  public async deleteStoreHubDocument(token: string, req: StoreHubDocumentDeleteRequest): Promise<AdminStoreHubDocumentDeleteResult> {
    const response = await this.fetchWithTimeout(`${this.baseUrl}/admin/store-hub/business-registrations/${encodeURIComponent(req.businessId)}/documents/${encodeURIComponent(req.documentId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'TrustNest-AdminElectron/1.0.0' },
      body: JSON.stringify({ reason: req.reason }),
    });
    let body: any;
    try { body = await response.json(); } catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) throw backendError(body, 'Failed to delete verification document', response.status);
    return body as AdminStoreHubDocumentDeleteResult;
  }

  public async purgeStoreHubDocument(token: string, req: StoreHubDocumentPurgeRequest): Promise<AdminStoreHubDocumentPurgeResult> {
    const response = await this.fetchWithTimeout(`${this.baseUrl}/admin/store-hub/business-registrations/${encodeURIComponent(req.businessId)}/documents/${encodeURIComponent(req.documentId)}/purge`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'TrustNest-AdminElectron/1.0.0' },
      body: JSON.stringify({ reason: req.reason, confirmation: req.confirmation }),
    });
    let body: any;
    try { body = await response.json(); } catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) throw backendError(body, 'Failed to permanently delete verification document', response.status);
    return body as AdminStoreHubDocumentPurgeResult;
  }

  public async listStoreHubRecoveryCases(token: string, query?: StoreHubRecoveryCaseListRequest): Promise<AdminStoreHubRecoveryCasesData> {
    const params = new URLSearchParams();
    if (query?.status) params.set('status', query.status);
    const response = await this.fetchWithTimeout(`${this.baseUrl}/admin/store-hub/manager-recovery${params.size ? `?${params}` : ''}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'User-Agent': 'TrustNest-AdminElectron/1.0.0' },
    });
    let body: any;
    try { body = await response.json(); } catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) throw backendError(body, 'Failed to fetch Store Hub manager recovery cases', response.status);
    return { cases: Array.isArray(body.cases) ? body.cases as AdminStoreHubRecoveryCasesData['cases'] : [] };
  }

  public async getStoreHubRecoveryCase(token: string, req: StoreHubRecoveryCaseGetRequest): Promise<AdminStoreHubRecoveryCaseDetail> {
    const response = await this.fetchWithTimeout(`${this.baseUrl}/admin/store-hub/manager-recovery/${encodeURIComponent(req.caseId)}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'User-Agent': 'TrustNest-AdminElectron/1.0.0' },
    });
    let body: any;
    try { body = await response.json(); } catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) throw backendError(body, 'Failed to fetch Store Hub manager recovery case details', response.status);
    return body as AdminStoreHubRecoveryCaseDetail;
  }

  public async decideStoreHubRecoveryCase(token: string, req: StoreHubRecoveryCaseDecideRequest): Promise<AdminStoreHubRecoveryDecisionResult> {
    const response = await this.fetchWithTimeout(`${this.baseUrl}/admin/store-hub/manager-recovery/${encodeURIComponent(req.caseId)}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'TrustNest-AdminElectron/1.0.0' },
      body: JSON.stringify({ status: req.status, reason: req.reason }),
    });
    let body: any;
    try { body = await response.json(); } catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) throw backendError(body, 'Failed to decide Store Hub manager recovery case', response.status);
    return body as AdminStoreHubRecoveryDecisionResult;
  }

  public async openAdminStoreHubRecoveryCase(token: string, req: StoreHubRecoveryCaseOpenAdminRequest): Promise<AdminStoreHubRecoveryCaseRecord> {
    const response = await this.fetchWithTimeout(`${this.baseUrl}/admin/store-hub/business-registrations/${encodeURIComponent(req.businessId)}/manager-recovery`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'TrustNest-AdminElectron/1.0.0' },
      body: JSON.stringify({ requestedManagerUserId: req.requestedManagerUserId, proofReference: req.proofReference }),
    });
    let body: any;
    try { body = await response.json(); } catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) throw backendError(body, 'Failed to open Admin-verified recovery case', response.status);
    return body as AdminStoreHubRecoveryCaseRecord;
  }

  public async listStoreHubPayoutDestinations(token: string): Promise<AdminStoreHubPayoutDestinationsData> {
    const response = await this.fetchWithTimeout(`${this.baseUrl}/admin/store-hub/payout-destinations`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'User-Agent': 'TrustNest-AdminElectron/1.0.0' },
    });
    let body: any;
    try { body = await response.json(); } catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) throw backendError(body, 'Failed to fetch Store Hub payout destinations', response.status);
    return { destinations: Array.isArray(body.destinations) ? body.destinations as StoreHubPayoutDestinationRecord[] : [] };
  }

  public async reviewStoreHubPayoutDestination(token: string, req: StoreHubPayoutReviewRequest): Promise<Record<string, unknown>> {
    const response = await this.fetchWithTimeout(`${this.baseUrl}/admin/store-hub/payout-destinations/${encodeURIComponent(req.destinationId)}/review`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'TrustNest-AdminElectron/1.0.0' },
      body: JSON.stringify({ status: req.status, reason: req.reason }),
    });
    let body: any;
    try { body = await response.json(); } catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) throw backendError(body, 'Failed to review Store Hub payout destination', response.status);
    return body as Record<string, unknown>;
  }

  public async listStoreHubTransitionCases(token: string, query?: StoreHubTransitionCaseListRequest): Promise<AdminStoreHubTransitionCasesData> {
    const params = new URLSearchParams();
    if (query?.status) params.set('status', query.status);
    const response = await this.fetchWithTimeout(`${this.baseUrl}/admin/store-hub/account-transition-cases${params.size ? `?${params}` : ''}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'User-Agent': 'TrustNest-AdminElectron/1.0.0' },
    });
    let body: any;
    try { body = await response.json(); } catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) throw backendError(body, 'Failed to fetch Store Hub transition cases', response.status);
    return {
      cases: Array.isArray(body.cases) ? body.cases as AdminStoreHubTransitionCasesData['cases'] : [],
      capabilities: body.capabilities as AdminStoreHubTransitionCasesData['capabilities'],
    };
  }

  public async getStoreHubTransitionCase(token: string, req: StoreHubTransitionCaseGetRequest): Promise<AdminStoreHubTransitionCaseDetail> {
    const response = await this.fetchWithTimeout(`${this.baseUrl}/admin/store-hub/account-transition-cases/${encodeURIComponent(req.caseId)}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'User-Agent': 'TrustNest-AdminElectron/1.0.0' },
    });
    let body: any;
    try { body = await response.json(); } catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) throw backendError(body, 'Failed to fetch Store Hub transition case', response.status);
    return body as AdminStoreHubTransitionCaseDetail;
  }

  public async createStoreHubTransitionCase(token: string, req: StoreHubTransitionCaseCreateRequest): Promise<AdminStoreHubTransitionMutationResult> {
    const response = await this.fetchWithTimeout(`${this.baseUrl}/admin/store-hub/account-transition-cases`, {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'TrustNest-AdminElectron/1.0.0' }, body: JSON.stringify(req),
    });
    let body: any;
    try { body = await response.json(); } catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) throw backendError(body, 'Failed to intake Store Hub transition case', response.status);
    return body as AdminStoreHubTransitionMutationResult;
  }

  public async decideStoreHubTransitionCase(token: string, req: StoreHubTransitionDecisionRequest): Promise<AdminStoreHubTransitionMutationResult> {
    const response = await this.fetchWithTimeout(`${this.baseUrl}/admin/store-hub/account-transition-cases/${encodeURIComponent(req.caseId)}/decision`, {
      method: 'PATCH', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'TrustNest-AdminElectron/1.0.0' },
      body: JSON.stringify({ outcome: req.outcome, rationale: req.rationale, conflictCheck: req.conflictCheck }),
    });
    let body: any;
    try { body = await response.json(); } catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) throw backendError(body, 'Failed to record Store Hub transition decision', response.status);
    return body as AdminStoreHubTransitionMutationResult;
  }

  public async recuseStoreHubTransitionReviewer(token: string, req: StoreHubTransitionRecusalRequest): Promise<AdminStoreHubTransitionRecusalResult> {
    const response = await this.fetchWithTimeout(`${this.baseUrl}/admin/store-hub/account-transition-cases/${encodeURIComponent(req.caseId)}/recuse`, {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'TrustNest-AdminElectron/1.0.0' },
      body: JSON.stringify({ stage: req.stage }),
    });
    let body: any;
    try { body = await response.json(); } catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) throw backendError(body, 'Failed to record Store Hub transition reviewer recusal', response.status);
    return body as AdminStoreHubTransitionRecusalResult;
  }

  public async decideStoreHubTransitionAppeal(token: string, req: StoreHubTransitionDecisionRequest): Promise<AdminStoreHubTransitionMutationResult> {
    const response = await this.fetchWithTimeout(`${this.baseUrl}/admin/store-hub/account-transition-cases/${encodeURIComponent(req.caseId)}/appeal-decision`, {
      method: 'PATCH', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'TrustNest-AdminElectron/1.0.0' },
      body: JSON.stringify({ outcome: req.outcome, rationale: req.rationale, conflictCheck: req.conflictCheck }),
    });
    let body: any;
    try { body = await response.json(); } catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) throw backendError(body, 'Failed to record Store Hub transition appeal decision', response.status);
    return body as AdminStoreHubTransitionMutationResult;
  }

  public async getStoreHubTransitionCloseout(token: string): Promise<AdminStoreHubTransitionCloseoutReport> {
    const response = await this.fetchWithTimeout(`${this.baseUrl}/admin/store-hub/account-transition-cases/reconciliation-closeout`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'User-Agent': 'TrustNest-AdminElectron/1.0.0' },
    });
    let body: any;
    try { body = await response.json(); } catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) throw backendError(body, 'Failed to build Store Hub transition closeout report', response.status);
    return body as AdminStoreHubTransitionCloseoutReport;
  }

  // ── Wave-2 — Products (Merchant & Catalog) ─────────────────────────────────

  /** GET /api/admin/product-category/summary — Product catalog summary. */
  public async getProductsSummary(token: string): Promise<AdminProductsSummary> {
    const response = await this.fetchWithTimeout(
      `${this.baseUrl}/admin/product-category/summary`,
      { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'User-Agent': 'TrustNest-AdminElectron/1.0.0' } }
    );
    let body: any;
    try { body = await response.json(); } catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) throw backendError(body, 'Failed to fetch products summary', response.status);
    return body as AdminProductsSummary;
  }

  /** GET /api/admin/product-category/products — List products for moderation. */
  public async listAdminProducts(token: string, query?: ProductsListRequest): Promise<AdminProductsData> {
    const params = new URLSearchParams();
    if (query?.q) params.set('q', query.q);
    if (query?.status) params.set('status', query.status);
    if (query?.categoryId) params.set('categoryId', query.categoryId);
    if (query?.limit != null) params.set('limit', String(query.limit));
    const qs = params.toString();
    const response = await this.fetchWithTimeout(
      `${this.baseUrl}/admin/product-category/products${qs ? `?${qs}` : ''}`,
      { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'User-Agent': 'TrustNest-AdminElectron/1.0.0' } }
    );
    let body: any;
    try { body = await response.json(); } catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) throw backendError(body, 'Failed to fetch products', response.status);
    return body as AdminProductsData;
  }

  /** PATCH /api/admin/product-category/products/:id/review — Review/moderate product. */
  public async reviewProduct(token: string, req: ProductsReviewRequest): Promise<AdminProductReviewResult> {
    const response = await this.fetchWithTimeout(
      `${this.baseUrl}/admin/product-category/products/${encodeURIComponent(req.productId)}/review`,
      {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'TrustNest-AdminElectron/1.0.0' },
        body: JSON.stringify({ action: req.action, reason: req.reason }),
      }
    );
    let body: any;
    try { body = await response.json(); } catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) throw backendError(body, 'Failed to review product', response.status);
    return { success: true, productId: req.productId, action: req.action };
  }

  public async getProductsEscrowFeePolicy(token: string): Promise<AdminProductsEscrowFeePolicy> {
    const response = await this.fetchWithTimeout(`${this.baseUrl}/admin/marketplace/escrow-fee-policy`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'User-Agent': 'TrustNest-AdminElectron/1.0.0' },
    });
    let body: any;
    try { body = await response.json(); } catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) throw backendError(body, 'Failed to fetch Store Hub escrow fee policy', response.status);
    return body as AdminProductsEscrowFeePolicy;
  }

  public async updateProductsEscrowFeePolicy(token: string, req: ProductsEscrowFeePolicyUpdateRequest): Promise<AdminProductsEscrowFeePolicy> {
    const response = await this.fetchWithTimeout(`${this.baseUrl}/admin/marketplace/escrow-fee-policy`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'TrustNest-AdminElectron/1.0.0' },
      body: JSON.stringify(req),
    });
    let body: any;
    try { body = await response.json(); } catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) throw backendError(body, 'Failed to update Store Hub escrow fee policy', response.status);
    return { ...body, canUpdate: true } as AdminProductsEscrowFeePolicy;
  }

  // ── Wave-2 — Logistics (Fulfillment & Logistics) ──────────────────────────

  /** GET /api/admin/logistics/summary — Logistics overview metrics. */
  public async getLogisticsSummary(token: string): Promise<AdminLogisticsSummary> {
    const response = await this.fetchWithTimeout(
      `${this.baseUrl}/admin/logistics/summary`,
      { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'User-Agent': 'TrustNest-AdminElectron/1.0.0' } }
    );
    let body: any;
    try { body = await response.json(); } catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) throw backendError(body, 'Failed to fetch logistics summary', response.status);
    return body as AdminLogisticsSummary;
  }

  /** POST /api/admin/orders/:id/logistics — Update order logistics details. */
  public async updateOrderLogistics(token: string, req: LogisticsUpdateRequest): Promise<AdminLogisticsUpdateResult> {
    const response = await this.fetchWithTimeout(
      `${this.baseUrl}/admin/orders/${encodeURIComponent(req.orderId)}/logistics`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'TrustNest-AdminElectron/1.0.0' },
        body: JSON.stringify({ action: req.action, courierPartner: req.courierPartner, trackingId: req.trackingId }),
      }
    );
    let body: any;
    try { body = await response.json(); } catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) throw backendError(body, 'Failed to update logistics', response.status);
    return body as AdminLogisticsUpdateResult;
  }

  // ── Wave-2 — Buyer Support (Trust, Safety & Resolution) ───────────────────

  /** GET /api/admin/buyer-support/summary — Buyer support overview. */
  public async getBuyerSupportSummary(token: string): Promise<AdminBuyerSupportSummary> {
    const response = await this.fetchWithTimeout(
      `${this.baseUrl}/admin/buyer-support/summary`,
      { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'User-Agent': 'TrustNest-AdminElectron/1.0.0' } }
    );
    let body: any;
    try { body = await response.json(); } catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) throw backendError(body, 'Failed to fetch buyer support summary', response.status);
    return body as AdminBuyerSupportSummary;
  }

  // ── Wave-2 — Payments & Escrow (Finance & Escrow) ─────────────────────────

  private async escrowGet<T>(token: string, path: string): Promise<T> {
    const response = await this.fetchWithTimeout(`${this.baseUrl}${path}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'User-Agent': 'TrustNest-AdminElectron/1.0.0' },
    });
    let body: any;
    try { body = await response.json(); } catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) throw backendError(body, 'Escrow request failed', response.status);
    return body as T;
  }

  private async escrowPost<T>(token: string, path: string, payload: Record<string, unknown>): Promise<T> {
    const response = await this.fetchWithTimeout(`${this.baseUrl}${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'TrustNest-AdminElectron/1.0.0' },
      body: JSON.stringify(payload),
    });
    let body: any;
    try { body = await response.json(); } catch { throw new ApiError('Server returned an invalid response', response.status); }
    if (!response.ok) throw backendError(body, 'Escrow action failed', response.status);
    return body as T;
  }

  public async getPaymentsOverview(token: string): Promise<AdminPaymentsOverview> {
    return this.escrowGet<AdminPaymentsOverview>(token, '/admin/escrow');
  }

  public async getPaymentsLedger(token: string, query?: PaymentsLedgerRequest): Promise<AdminPaymentsLedgerData> {
    const params = new URLSearchParams();
    if (query?.q) params.set('q', query.q);
    if (query?.status) params.set('status', query.status);
    if (query?.limit != null) params.set('limit', String(query.limit));
    const qs = params.toString();
    return this.escrowGet<AdminPaymentsLedgerData>(token, `/admin/escrow/ledger${qs ? `?${qs}` : ''}`);
  }

  public async getPaymentsSettlements(token: string, query?: PaymentsSettlementsRequest): Promise<AdminPaymentsSettlementsData> {
    const params = new URLSearchParams();
    if (query?.limit != null) params.set('limit', String(query.limit));
    const qs = params.toString();
    return this.escrowGet<AdminPaymentsSettlementsData>(token, `/admin/escrow/settlements${qs ? `?${qs}` : ''}`);
  }

  public async getPaymentsMonitoring(token: string): Promise<AdminPaymentsMonitoringData> {
    return this.escrowGet<AdminPaymentsMonitoringData>(token, '/admin/escrow/monitoring');
  }

  public async getPaymentsAudit(token: string, query?: PaymentsAuditRequest): Promise<AdminPaymentsAuditData> {
    const params = new URLSearchParams();
    if (query?.limit != null) params.set('limit', String(query.limit));
    const qs = params.toString();
    return this.escrowGet<AdminPaymentsAuditData>(token, `/admin/escrow/audit${qs ? `?${qs}` : ''}`);
  }

  public async getPaymentsReports(token: string): Promise<AdminPaymentsReportsData> {
    return this.escrowGet<AdminPaymentsReportsData>(token, '/admin/reports/escrow');
  }

  public async releaseEscrow(token: string, req: PaymentsReleaseRequest): Promise<AdminPaymentsActionResult> {
    await this.escrowPost(token, '/admin/escrow/release', { orderId: req.orderId, note: req.note });
    return { success: true, orderId: req.orderId, action: 'RELEASE' };
  }

  public async refundEscrow(token: string, req: PaymentsRefundRequest): Promise<AdminPaymentsActionResult> {
    await this.escrowPost(token, '/admin/escrow/refund', { orderId: req.orderId, reason: req.reason });
    return { success: true, orderId: req.orderId, action: 'REFUND' };
  }

  public async partialRefundEscrow(token: string, req: PaymentsPartialRefundRequest): Promise<AdminPaymentsActionResult> {
    await this.escrowPost(token, '/admin/escrow/partial-refund', { orderId: req.orderId, amount: req.amount, reason: req.reason });
    return { success: true, orderId: req.orderId, action: 'PARTIAL_REFUND' };
  }

  public async freezeEscrow(token: string, req: PaymentsFreezeRequest): Promise<AdminPaymentsActionResult> {
    await this.escrowPost(token, '/admin/escrow/freeze', { orderId: req.orderId, reason: req.reason });
    return { success: true, orderId: req.orderId, action: 'FREEZE' };
  }

  public async adjustEscrow(token: string, req: PaymentsAdjustmentRequest): Promise<AdminPaymentsActionResult> {
    await this.escrowPost(token, '/admin/escrow/adjustment', { orderId: req.orderId, amount: req.amount, reason: req.reason });
    return { success: true, orderId: req.orderId, action: 'ADJUSTMENT' };
  }
}



/**
 * Extracts a renderer-safe AdminUser from a raw backend user object.
 * Strips all sensitive fields. Asserts admin role.
 */
export function extractAdminUser(
  rawUser: Record<string, unknown>,
  rawAdminContext?: Record<string, unknown> | null
): AdminUser {
  const role = String(rawUser.role ?? '').toLowerCase();
  if (role !== 'admin') {
    throw new ApiError('Account is not authorized as a TrustNest Admin.', 403);
  }

  const ac = (rawAdminContext || rawUser.adminContext) as Record<string, unknown> | undefined;
  let assignmentContext: AdminAssignmentContext | undefined = undefined;

  if (ac) {
    assignmentContext = {
      assignmentId: ac.assignmentId != null ? String(ac.assignmentId) : (ac.id != null ? String(ac.id) : null),
      team: (ac.team as AdminTeam) || null,
      functionalRole: (ac.functionalRole as AdminFunctionalRole) || (ac.functional_role as AdminFunctionalRole) || null,
      modules: Array.isArray(ac.modules) ? (ac.modules as string[]) : [],
      effectivePermissions: Array.isArray(ac.effectivePermissions)
        ? (ac.effectivePermissions as string[])
        : (Array.isArray(ac.permissions) ? (ac.permissions as string[]) : []),
      assignmentStatus: (ac.assignmentStatus as AssignmentStatus) || (ac.status as AssignmentStatus) || 'UNASSIGNED',
    };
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
    assignmentContext,
  };
}
