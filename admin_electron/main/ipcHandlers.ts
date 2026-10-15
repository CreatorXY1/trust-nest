import { app, ipcMain } from 'electron';
import {
  ADMIN_CHANNELS,
  IpcResult,
  LoginRequestSchema,
  VerifyOtpRequestSchema,
  RegisterRequestSchema,
  OpenExternalRequestSchema,
  OrdersListRequestSchema,
  OrdersUpdateStatusRequestSchema,
  DisputesListRequestSchema,
  DisputesGetRequestSchema,
  DisputesUpdateRequestSchema,
  UsersListRequestSchema,
  UsersVerifyRequestSchema,
  UsersAccountStatusRequestSchema,
  AcceptAssignmentRequestSchema,
  TeamMembersListRequestSchema,
  TeamInvitesListRequestSchema,
  TeamInviteCreateRequestSchema,
  TeamInviteRevokeRequestSchema,
  AssignmentStatusUpdateRequestSchema,
  // Wave-2 schemas (payload-bearing only)
  SellersListRequestSchema,
  SellersUpdateApprovalRequestSchema,
  SellersRecordActionRequestSchema,
  StoreHubRegistrationListRequestSchema,
  StoreHubRegistrationGetRequestSchema,
  StoreHubRegistrationReviewRequestSchema,
  StoreHubManagerProvisionRequestSchema,
  StoreHubRegistrationDocumentRequestSchema,
  StoreHubDocumentReviewRequestSchema,
  StoreHubDocumentDeleteRequestSchema,
  StoreHubDocumentPurgeRequestSchema,
  StoreHubRecoveryCaseListRequestSchema,
  StoreHubRecoveryCaseGetRequestSchema,
  StoreHubRecoveryCaseDecideRequestSchema,
  StoreHubRecoveryCaseOpenAdminRequestSchema,
  StoreHubPayoutListRequestSchema,
  StoreHubPayoutReviewRequestSchema,
  StoreHubTransitionCaseListRequestSchema,
  StoreHubTransitionCaseGetRequestSchema,
  StoreHubTransitionCaseCreateRequestSchema,
  StoreHubTransitionDecisionRequestSchema,
  StoreHubTransitionRecusalRequestSchema,
  StoreHubTransitionCloseoutRequestSchema,
  ProductsListRequestSchema,
  ProductsReviewRequestSchema,
  ProductsEscrowFeePolicyUpdateRequestSchema,
  LogisticsUpdateRequestSchema,
  PaymentsLedgerRequestSchema,
  PaymentsSettlementsRequestSchema,
  PaymentsAuditRequestSchema,
  PaymentsReleaseRequestSchema,
  PaymentsRefundRequestSchema,
  PaymentsPartialRefundRequestSchema,
  PaymentsFreezeRequestSchema,
  PaymentsAdjustmentRequestSchema,
  // Job 2.6.2 Gate 4 — Enrollment schemas
  RegisterEnrollmentRequestSchema,
  EnrollmentProvisionRequestSchema,
  EnrollmentListRequestSchema,
  EnrollmentGetRequestSchema,
  EnrollmentRevokeRequestSchema,
  LoginResult,
  VerifyOtpResult,
  SessionResult,
  LogoutResult,
  RegisterResult,
  PingBackendResult,
  SessionStatus,
  SystemInfo,
  AdminOverviewData,
  AdminOrdersData,
  AdminOrderUpdateResult,
  AdminDisputesData,
  AdminDisputeDetail,
  AdminDisputeUpdateResult,
  AdminUsersData,
  AdminUserVerifyResult,
  AdminUserAccountStatusResult,
  AdminAssignmentData,
  AcceptAssignmentResult,
  AdminTeamMembersData,
  AdminTeamInvitesData,
  AdminTeamInviteCreateResult,
  AdminTeamInviteRevokeResult,
  AdminAssignmentStatusUpdateResult,
  // Wave-2 response types
  AdminSellersData,
  AdminSellerApprovalResult,
  AdminSellerActionResult,
  AdminStoreHubRegistrationsData,
  AdminStoreHubRegistrationDetail,
  AdminStoreHubRegistrationReviewResult,
  AdminStoreHubManagerProvisionResult,
  AdminStoreHubDocumentReviewResult,
  AdminStoreHubDocumentDeleteResult,
  AdminStoreHubDocumentPurgeResult,
  AdminStoreHubRecoveryCasesData,
  AdminStoreHubRecoveryCaseDetail,
  AdminStoreHubRecoveryDecisionResult,
  AdminStoreHubRecoveryCaseRecord,
  AdminStoreHubPayoutDestinationsData,
  AdminStoreHubTransitionCasesData,
  AdminStoreHubTransitionCaseDetail,
  AdminStoreHubTransitionMutationResult,
  AdminStoreHubTransitionRecusalResult,
  AdminStoreHubTransitionCloseoutReport,
  AdminProductsSummary,
  AdminProductsData,
  AdminProductReviewResult,
  AdminProductsEscrowFeePolicy,
  AdminLogisticsSummary,
  AdminLogisticsUpdateResult,
  AdminBuyerSupportSummary,
  AdminPaymentsOverview,
  AdminPaymentsLedgerData,
  AdminPaymentsSettlementsData,
  AdminPaymentsMonitoringData,
  AdminPaymentsAuditData,
  AdminPaymentsReportsData,
  AdminPaymentsActionResult,
  // Job 2.6.2 Gate 4 — Enrollment response types
  EnrollmentProvisionResult,
  EnrollmentListResult,
  EnrollmentGetResult,
  EnrollmentRevokeResult,
  sanitizeError,
  ApiError,
  OtpError,
  AuthError,
  GetCaseDocketIpcSchema,
  CreateRfiIpcSchema,
  ListCaseRfisIpcSchema,
  GetRfiIpcSchema,
  RespondRfiIpcSchema,
  ResolveRfiIpcSchema,
  RejectRfiIpcSchema,
  CancelRfiIpcSchema,
  CreateGrantIpcSchema,
  RevokeGrantIpcSchema,
  ListCaseGrantsIpcSchema,
  DownloadRfiAttachmentIpcSchema,
  DownloadCaseEvidenceIpcSchema,
  DownloadCaseDocumentIpcSchema,
  UploadRfiAttachmentIpcSchema,
  CaseDocketDto,
  RfiDto,
  CaseGrantDto,
  RfiAttachmentDto,
  CollaborationBinaryResult,
} from '../shared/ipc-contracts';
import { SecureSessionStore } from './secureStore';
import { AdminApiClient, extractAdminUser } from './apiClient';
import { OtpChallengeStore, OtpChallengeExpiredError, OtpChallengeInvalidError } from './challengeStore';
import { openExternalSafe } from './security';

export interface IpcHandlerDependencies {
  secureStore: SecureSessionStore;
  apiClient: AdminApiClient;
  challengeStore?: OtpChallengeStore;
}

/**
 * Registers all allowlisted IPC handlers in the Electron Main process.
 *
 * Security invariants enforced here:
 * - INV-01: Renderer never receives a JWT.
 * - INV-02: Renderer never receives the backend otpSessionId.
 * - INV-03: OTP session state exists only in main-process memory.
 * - INV-04: Stored JWT is only a credential candidate.
 * - INV-05: /api/auth/me validates every token before authenticated: true.
 * - INV-06: 401/403 clears stored credential.
 * - INV-07: Network failure does not clear stored credential.
 * - INV-10: Newly issued tokens validated via /api/auth/me before persistence.
 * - INV-12: No generic HTTP tunnel.
 */
export function registerIpcHandlers({
  secureStore,
  apiClient,
  challengeStore: injectedChallengeStore,
}: IpcHandlerDependencies): OtpChallengeStore {
  // The challenge store is created here and never exposed outside main process
  const challengeStore = injectedChallengeStore ?? new OtpChallengeStore();

  function assignmentSessionReason(status: string): 'ASSIGNMENT_REQUIRED' | 'ASSIGNMENT_SUSPENDED' | 'ASSIGNMENT_REVOKED' {
    if (status === 'SUSPENDED') return 'ASSIGNMENT_SUSPENDED';
    if (status === 'REVOKED') return 'ASSIGNMENT_REVOKED';
    return 'ASSIGNMENT_REQUIRED';
  }

  // ── Job 2.2 Handlers (preserved exactly) ──────────────────────────────────

  // 1. System Info
  ipcMain.handle(
    ADMIN_CHANNELS.SYSTEM_INFO,
    async (): Promise<IpcResult<SystemInfo>> => {
      try {
        const info: SystemInfo = {
          appVersion: app.getVersion() || '1.0.0',
          electronVersion: process.versions.electron || 'unknown',
          nodeVersion: process.versions.node || 'unknown',
          platform: process.platform,
          arch: process.arch,
        };
        return { success: true, data: info };
      } catch (err) {
        return { success: false, error: sanitizeError(err) };
      }
    }
  );

  // 2. Session Status (legacy — preserved for Job 2.2 tests)
  ipcMain.handle(
    ADMIN_CHANNELS.SESSION_STATUS,
    async (): Promise<IpcResult<SessionStatus>> => {
      try {
        const status: SessionStatus = {
          storageReady: secureStore.isReady(),
          hasStoredSession: secureStore.hasStoredSession(),
        };
        return { success: true, data: status };
      } catch (err) {
        return { success: false, error: sanitizeError(err) };
      }
    }
  );

  // 3. Backend Ping
  ipcMain.handle(
    ADMIN_CHANNELS.PING_BACKEND,
    async (): Promise<IpcResult<PingBackendResult>> => {
      try {
        const result = await apiClient.ping();
        return { success: true, data: result };
      } catch (err) {
        return { success: false, error: sanitizeError(err) };
      }
    }
  );

  // 4. Safe External URL
  ipcMain.handle(
    ADMIN_CHANNELS.OPEN_EXTERNAL,
    async (_, rawPayload: unknown): Promise<IpcResult<{ success: boolean }>> => {
      try {
        const validated = OpenExternalRequestSchema.parse(rawPayload);
        const success = await openExternalSafe(validated.url);
        return { success: true, data: { success } };
      } catch (err) {
        return { success: false, error: sanitizeError(err) };
      }
    }
  );

  // ── Job 2.4 Auth Handlers ─────────────────────────────────────────────────

  // 5. admin:login
  // INV-01: Token never returned to renderer.
  // INV-10: Token validated via /api/auth/me before persistence.
  ipcMain.handle(
    ADMIN_CHANNELS.LOGIN,
    async (_, rawPayload: unknown): Promise<IpcResult<LoginResult>> => {
      try {
        const request = LoginRequestSchema.parse(rawPayload);
        if (request.portal !== 'admin') {
          throw new ApiError('The admin Electron client only supports the admin portal', 403);
        }

        const backendResponse = await apiClient.login({
          portal: 'admin',
          employeeId: request.employeeId,
          password: request.password,
        });

        // Direct admin login — validate token before persisting (INV-10)
        if (!backendResponse.token) {
          throw new ApiError('Backend did not return a token for admin login');
        }

        const meResponse = await apiClient.getMe(backendResponse.token);
        if (!meResponse.user) {
          throw new AuthError('Could not confirm admin identity after login');
        }

        const adminUser = extractAdminUser(
          meResponse.user as Record<string, unknown>,
          meResponse.adminContext
        );

        // INV-01: Token saved in secureStore, never forwarded to renderer
        secureStore.saveSession(backendResponse.token);

        if (adminUser.assignmentContext && adminUser.assignmentContext.assignmentStatus !== 'ACTIVE') {
          return {
            success: true,
            data: {
              status: 'ASSIGNMENT_REQUIRED',
              user: adminUser,
            },
          };
        }

        return {
          success: true,
          data: {
            status: 'AUTHENTICATED',
            user: adminUser,
          },
        };
      } catch (err) {
        return { success: false, error: sanitizeError(err) };
      }
    }
  );

  // 6. admin:verify-otp
  // INV-02: challengeId resolved to backendOtpSessionId inside main process.
  // INV-10: Token validated via /api/auth/me before persistence.
  ipcMain.handle(
    ADMIN_CHANNELS.VERIFY_OTP,
    async (_, rawPayload: unknown): Promise<IpcResult<VerifyOtpResult>> => {
      try {
        const { challengeId, code } = VerifyOtpRequestSchema.parse(rawPayload);

        // Resolve and consume the opaque challengeId → backend otpSessionId
        let backendOtpSessionId: string | null;
        try {
          backendOtpSessionId = challengeStore.consume(challengeId);
        } catch (err) {
          if (err instanceof OtpChallengeExpiredError) {
            throw new OtpError('OTP_EXPIRED', err.message);
          }
          if (err instanceof OtpChallengeInvalidError) {
            throw new OtpError('OTP_INVALID', err.message);
          }
          throw err;
        }

        if (backendOtpSessionId === null) {
          throw new OtpError('OTP_UNKNOWN_CHALLENGE', 'Verification session not found. Please sign in again.');
        }

        // INV-02: backendOtpSessionId used here, never returned
        const backendResponse = await apiClient.verifyOtp(backendOtpSessionId, code);

        if (!backendResponse.token) {
          throw new ApiError('Backend did not return a token after OTP verification');
        }

        // INV-10: Validate token before persisting
        const meResponse = await apiClient.getMe(backendResponse.token);
        if (!meResponse.user) {
          throw new AuthError('Could not confirm admin identity after OTP verification');
        }

        const adminUser = extractAdminUser(
          meResponse.user as Record<string, unknown>,
          meResponse.adminContext
        );

        // INV-01: Token saved in secureStore, never returned to renderer
        secureStore.saveSession(backendResponse.token);

        return {
          success: true,
          data: { user: adminUser },
        };
      } catch (err) {
        return { success: false, error: sanitizeError(err) };
      }
    }
  );

  // 7. admin:get-session
  // INV-04: Stored token is only a credential candidate.
  // INV-05: /api/auth/me validates before authenticated: true.
  // INV-06: 401/403 clears session.
  // INV-07: Network failure does NOT clear session.
  ipcMain.handle(
    ADMIN_CHANNELS.GET_SESSION,
    async (): Promise<IpcResult<SessionResult>> => {
      try {
        if (!secureStore.isReady()) {
          return {
            success: true,
            data: { authenticated: false, reason: 'STORAGE_UNAVAILABLE' },
          };
        }

        const stored = secureStore.getSession();
        if (!stored) {
          return {
            success: true,
            data: { authenticated: false, reason: 'NO_SESSION' },
          };
        }

        // INV-04: Token is only a candidate — must be validated by backend
        let meResponse;
        try {
          meResponse = await apiClient.getMe(stored.token);
        } catch (err) {
          const apiErr = err instanceof ApiError ? err : null;

          if (apiErr && (apiErr.httpStatus === 401 || apiErr.httpStatus === 403)) {
            // INV-06: Definitive rejection — clear the stored credential
            secureStore.clearSession();
            return {
              success: true,
              data: { authenticated: false, reason: 'SESSION_INVALID' },
            };
          }

          // INV-07: Network/backend failure — retain credential, report unavailable
          return {
            success: true,
            data: { authenticated: false, reason: 'BACKEND_UNAVAILABLE' },
          };
        }

        if (!meResponse.user) {
          secureStore.clearSession();
          return {
            success: true,
            data: { authenticated: false, reason: 'SESSION_INVALID' },
          };
        }

        // Verify Model A — must be a unified admin account
        const role = String((meResponse.user as Record<string, unknown>).role ?? '').toLowerCase();
        if (role !== 'admin') {
          secureStore.clearSession();
          return {
            success: true,
            data: { authenticated: false, reason: 'SESSION_INVALID' },
          };
        }

        const adminUser = extractAdminUser(
          meResponse.user as Record<string, unknown>,
          meResponse.adminContext
        );

        if (adminUser.assignmentContext && adminUser.assignmentContext.assignmentStatus !== 'ACTIVE') {
          // INV-J: Stored credential is preserved, but authenticated: false with reason: ASSIGNMENT_REQUIRED
          return {
            success: true,
            data: {
              authenticated: false,
              reason: assignmentSessionReason(adminUser.assignmentContext.assignmentStatus),
              user: adminUser,
            },
          };
        }

        // INV-05: Only return authenticated: true after backend validation
        return {
          success: true,
          data: { authenticated: true, user: adminUser },
        };
      } catch (err) {
        return { success: false, error: sanitizeError(err) };
      }
    }
  );

  // 8. admin:logout
  // Local credential ALWAYS cleared regardless of backend outcome.
  ipcMain.handle(
    ADMIN_CHANNELS.LOGOUT,
    async (): Promise<IpcResult<LogoutResult>> => {
      // Always clear locally first — this must succeed regardless of backend
      const token = secureStore.getSession()?.token ?? null;
      try { secureStore.clearSession(); } catch { /* ignore */ }
      try { challengeStore.clearAll(); } catch { /* ignore */ }

      // Best-effort backend token revocation (fire-and-forget)
      if (token) {
        apiClient.logout(token).catch(() => { /* best-effort */ });
      }

      return { success: true, data: { success: true } };
    }
  );

  // 9. admin:register
  // INV-01: Token never returned to renderer.
  // INV-10: Token validated via /api/auth/me before persistence.
  // INV-14: No department or specialized admin role.
  ipcMain.handle(
    ADMIN_CHANNELS.REGISTER,
    async (_, rawPayload: unknown): Promise<IpcResult<RegisterResult>> => {
      try {
        const fields = RegisterRequestSchema.parse(rawPayload);

        // Confirm password validation is renderer-side only.
        // age is sent to backend for server-side verification.
        const backendResponse = await apiClient.registerAdmin({
          name: fields.name,
          email: fields.email,
          password: fields.password,
          inviteCode: fields.inviteCode,
          employeeId: fields.employeeId,
          birthdate: fields.birthdate,
          age: fields.age,
          sex: fields.sex,
          fullAddress: fields.fullAddress,
        });

        if (!backendResponse.token) {
          throw new ApiError('Backend did not return a token after registration');
        }

        // INV-10: Validate the newly issued token before persisting
        const meResponse = await apiClient.getMe(backendResponse.token);
        if (!meResponse.user) {
          throw new AuthError('Could not confirm admin identity after registration');
        }

        const adminUser = extractAdminUser(
          meResponse.user as Record<string, unknown>,
          meResponse.adminContext
        );

        // INV-01: Token saved in secureStore, never returned to renderer
        secureStore.saveSession(backendResponse.token);

        return {
          success: true,
          data: { user: adminUser },
        };
      } catch (err) {
        return { success: false, error: sanitizeError(err) };
      }
    }
  );

  // ── Job 2.5 — Authenticated Handler Wrapper ───────────────────────────────

  /**
   * Wrapper for all authenticated operational handlers.
   *
   * Session lifecycle:
   * - HTTP 401: Token invalid/expired → clears session → returns AUTH_ERROR → renderer shows login.
   * - HTTP 403: Authenticated but forbidden → SESSION PRESERVED → returns FORBIDDEN → inline denial.
   * - Network errors: Session preserved → returns BACKEND_UNAVAILABLE.
   */
  async function handleAuthenticated<TReq, TRes>(
    rawPayload: unknown,
    schema: { parse: (v: unknown) => TReq } | null,
    apiCall: (token: string, payload: TReq) => Promise<TRes>
  ): Promise<IpcResult<TRes>> {
    try {
      const validated = schema ? schema.parse(rawPayload) : (rawPayload as TReq);
      const session = secureStore.getSession();
      if (!session?.token) {
        return { success: false, error: { code: 'AUTH_ERROR', message: 'No active session' } };
      }
      const data = await apiCall(session.token, validated);
      return { success: true, data };
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.httpStatus === 401) {
          // Session is expired/invalid — evict credential
          try { secureStore.clearSession(); } catch { /* ignore */ }
        }
        // 403 does NOT clear session — error is returned as-is (sanitized)
      }
      return { success: false, error: sanitizeError(err) };
    }
  }

  // ── Job 2.5 Handlers ──────────────────────────────────────────────────────

  // 10. admin:dashboard:getOverview
  ipcMain.handle(
    ADMIN_CHANNELS.DASHBOARD_GET_OVERVIEW,
    (_, rawPayload: unknown): Promise<IpcResult<AdminOverviewData>> =>
      handleAuthenticated<undefined, AdminOverviewData>(
        rawPayload,
        null,
        (token) => apiClient.getAdminOverview(token)
      )
  );

  // 11. admin:orders:list
  ipcMain.handle(
    ADMIN_CHANNELS.ORDERS_LIST,
    (_, rawPayload: unknown): Promise<IpcResult<AdminOrdersData>> =>
      handleAuthenticated(
        rawPayload,
        OrdersListRequestSchema,
        (token, query) => apiClient.listAdminOrders(token, query ?? undefined)
      )
  );

  // 12. admin:orders:updateStatus
  // Financial safety: Zod schema rejects COMPLETED/REFUNDED/DISPUTED/HANDOVER_VERIFIED
  ipcMain.handle(
    ADMIN_CHANNELS.ORDERS_UPDATE_STATUS,
    (_, rawPayload: unknown): Promise<IpcResult<AdminOrderUpdateResult>> =>
      handleAuthenticated(
        rawPayload,
        OrdersUpdateStatusRequestSchema,
        (token, req) => apiClient.updateAdminOrderStatus(token, req.orderId, req.status, req.note)
      )
  );

  // 13. admin:disputes:list
  ipcMain.handle(
    ADMIN_CHANNELS.DISPUTES_LIST,
    (_, rawPayload: unknown): Promise<IpcResult<AdminDisputesData>> =>
      handleAuthenticated(
        rawPayload,
        DisputesListRequestSchema,
        (token, query) => apiClient.listAdminDisputes(token, query ?? undefined)
      )
  );

  // 14. admin:disputes:get
  ipcMain.handle(
    ADMIN_CHANNELS.DISPUTES_GET,
    (_, rawPayload: unknown): Promise<IpcResult<AdminDisputeDetail>> =>
      handleAuthenticated(
        rawPayload,
        DisputesGetRequestSchema,
        (token, req) => apiClient.getAdminDisputeDetail(token, req.disputeId)
      )
  );

  // 15. admin:disputes:update
  // Non-financial operational status only (OPEN | IN_REVIEW). orderStatus absent.
  ipcMain.handle(
    ADMIN_CHANNELS.DISPUTES_UPDATE,
    (_, rawPayload: unknown): Promise<IpcResult<AdminDisputeUpdateResult>> =>
      handleAuthenticated(
        rawPayload,
        DisputesUpdateRequestSchema,
        (token, req) =>
          apiClient.updateAdminDisputeStatus(token, req.disputeId, req.status, req.resolutionNote)
      )
  );

  // 16. admin:users:list
  ipcMain.handle(
    ADMIN_CHANNELS.USERS_LIST,
    (_, rawPayload: unknown): Promise<IpcResult<AdminUsersData>> =>
      handleAuthenticated(
        rawPayload,
        UsersListRequestSchema,
        (token, query) => apiClient.listAdminUsers(token, query ?? undefined)
      )
  );

  // 17. admin:users:verify
  // Confirmed: mutates ONLY users.is_verified (AnalyticsRepository.cjs:547-557).
  ipcMain.handle(
    ADMIN_CHANNELS.USERS_VERIFY,
    (_, rawPayload: unknown): Promise<IpcResult<AdminUserVerifyResult>> =>
      handleAuthenticated(
        rawPayload,
        UsersVerifyRequestSchema,
        (token, req) => apiClient.updateUserVerification(token, req.userId, req.isVerified)
      )
  );

  ipcMain.handle(
    ADMIN_CHANNELS.USERS_ACCOUNT_STATUS,
    (_, rawPayload: unknown): Promise<IpcResult<AdminUserAccountStatusResult>> =>
      handleAuthenticated(
        rawPayload,
        UsersAccountStatusRequestSchema,
        (token, req) => apiClient.updateAdminUserAccountStatus(token, req.userId, req.status, req.reason)
      )
  );

  // 18. admin:assignment:get
  ipcMain.handle(
    ADMIN_CHANNELS.ASSIGNMENT_GET,
    (_, rawPayload: unknown): Promise<IpcResult<AdminAssignmentData>> =>
      handleAuthenticated(
        rawPayload,
        null,
        (token) => apiClient.getAssignment(token)
      )
  );

  // 19. admin:assignment:accept
  ipcMain.handle(
    ADMIN_CHANNELS.ASSIGNMENT_ACCEPT,
    (_, rawPayload: unknown): Promise<IpcResult<AcceptAssignmentResult>> =>
      handleAuthenticated(
        rawPayload,
        AcceptAssignmentRequestSchema,
        (token, req) => apiClient.acceptAssignment(token, req.code)
      )
  );

  // ── Job 2.7 Handlers ──────────────────────────────────────────────────────

  ipcMain.handle(
    ADMIN_CHANNELS.ADMIN_TEAM_MEMBERS_LIST,
    (_, rawPayload: unknown): Promise<IpcResult<AdminTeamMembersData>> =>
      handleAuthenticated(
        rawPayload,
        TeamMembersListRequestSchema,
        (token, query) => apiClient.listAdminTeamMembers(token, query ?? undefined)
      )
  );

  ipcMain.handle(
    ADMIN_CHANNELS.ADMIN_TEAM_INVITES_LIST,
    (_, rawPayload: unknown): Promise<IpcResult<AdminTeamInvitesData>> =>
      handleAuthenticated(
        rawPayload,
        TeamInvitesListRequestSchema,
        (token, query) => apiClient.listAdminTeamInvites(token, query ?? undefined)
      )
  );

  ipcMain.handle(
    ADMIN_CHANNELS.ADMIN_TEAM_INVITE_CREATE,
    (_, rawPayload: unknown): Promise<IpcResult<AdminTeamInviteCreateResult>> =>
      handleAuthenticated(
        rawPayload,
        TeamInviteCreateRequestSchema,
        (token, request) => apiClient.createAdminTeamInvite(token, request)
      )
  );

  ipcMain.handle(
    ADMIN_CHANNELS.ADMIN_TEAM_INVITE_REVOKE,
    (_, rawPayload: unknown): Promise<IpcResult<AdminTeamInviteRevokeResult>> =>
      handleAuthenticated(
        rawPayload,
        TeamInviteRevokeRequestSchema,
        (token, request) => apiClient.revokeAdminTeamInvite(token, request)
      )
  );

  ipcMain.handle(
    ADMIN_CHANNELS.ADMIN_ASSIGNMENT_STATUS_UPDATE,
    (_, rawPayload: unknown): Promise<IpcResult<AdminAssignmentStatusUpdateResult>> =>
      handleAuthenticated(
        rawPayload,
        AssignmentStatusUpdateRequestSchema,
        (token, request) => apiClient.updateAdminAssignmentStatus(token, request)
      )
  );

  // ── Job 2.8 Collaboration Handlers ──────────────────────────────────────
  ipcMain.handle(ADMIN_CHANNELS.COLLABORATION_GET_CASE_DOCKET, (_, rawPayload: unknown): Promise<IpcResult<CaseDocketDto>> =>
    handleAuthenticated(rawPayload, GetCaseDocketIpcSchema, (token, req) => apiClient.getCaseDocket(token, req.caseType, req.caseId)));
  ipcMain.handle(ADMIN_CHANNELS.COLLABORATION_CREATE_RFI, (_, rawPayload: unknown): Promise<IpcResult<RfiDto>> =>
    handleAuthenticated(rawPayload, CreateRfiIpcSchema, (token, req) => apiClient.createRfi(token, req)));
  ipcMain.handle(ADMIN_CHANNELS.COLLABORATION_LIST_CASE_RFIS, (_, rawPayload: unknown): Promise<IpcResult<RfiDto[]>> =>
    handleAuthenticated(rawPayload, ListCaseRfisIpcSchema, (token, req) => apiClient.listCaseRfis(token, req.caseType, req.caseId)));
  ipcMain.handle(ADMIN_CHANNELS.COLLABORATION_GET_RFI, (_, rawPayload: unknown): Promise<IpcResult<RfiDto>> =>
    handleAuthenticated(rawPayload, GetRfiIpcSchema, (token, req) => apiClient.getRfi(token, req.rfiId)));
  ipcMain.handle(ADMIN_CHANNELS.COLLABORATION_ACKNOWLEDGE_RFI, (_, rawPayload: unknown): Promise<IpcResult<RfiDto>> =>
    handleAuthenticated(rawPayload, GetRfiIpcSchema, (token, req) => apiClient.acknowledgeRfi(token, req.rfiId)));
  ipcMain.handle(ADMIN_CHANNELS.COLLABORATION_RESPOND_RFI, (_, rawPayload: unknown): Promise<IpcResult<RfiDto>> =>
    handleAuthenticated(rawPayload, RespondRfiIpcSchema, (token, req) => apiClient.respondRfi(token, req)));
  ipcMain.handle(ADMIN_CHANNELS.COLLABORATION_RESOLVE_RFI, (_, rawPayload: unknown): Promise<IpcResult<RfiDto>> =>
    handleAuthenticated(rawPayload, ResolveRfiIpcSchema, (token, req) => apiClient.resolveRfi(token, req)));
  ipcMain.handle(ADMIN_CHANNELS.COLLABORATION_REJECT_RFI, (_, rawPayload: unknown): Promise<IpcResult<RfiDto>> =>
    handleAuthenticated(rawPayload, RejectRfiIpcSchema, (token, req) => apiClient.rejectRfi(token, req)));
  ipcMain.handle(ADMIN_CHANNELS.COLLABORATION_CANCEL_RFI, (_, rawPayload: unknown): Promise<IpcResult<RfiDto>> =>
    handleAuthenticated(rawPayload, CancelRfiIpcSchema, (token, req) => apiClient.cancelRfi(token, req)));
  ipcMain.handle(ADMIN_CHANNELS.COLLABORATION_CREATE_GRANT, (_, rawPayload: unknown): Promise<IpcResult<CaseGrantDto>> =>
    handleAuthenticated(rawPayload, CreateGrantIpcSchema, (token, req) => apiClient.createGrant(token, req)));
  ipcMain.handle(ADMIN_CHANNELS.COLLABORATION_REVOKE_GRANT, (_, rawPayload: unknown): Promise<IpcResult<CaseGrantDto>> =>
    handleAuthenticated(rawPayload, RevokeGrantIpcSchema, (token, req) => apiClient.revokeGrant(token, req)));
  ipcMain.handle(ADMIN_CHANNELS.COLLABORATION_LIST_CASE_GRANTS, (_, rawPayload: unknown): Promise<IpcResult<CaseGrantDto[]>> =>
    handleAuthenticated(rawPayload, ListCaseGrantsIpcSchema, (token, req) => apiClient.listCaseGrants(token, req.caseType, req.caseId)));
  ipcMain.handle(ADMIN_CHANNELS.COLLABORATION_DOWNLOAD_RFI_ATTACHMENT, (_, rawPayload: unknown): Promise<IpcResult<CollaborationBinaryResult>> =>
    handleAuthenticated(rawPayload, DownloadRfiAttachmentIpcSchema, (token, req) => apiClient.downloadRfiAttachment(token, req.rfiId, req.attachmentId)));
  ipcMain.handle(ADMIN_CHANNELS.COLLABORATION_DOWNLOAD_CASE_EVIDENCE, (_, rawPayload: unknown): Promise<IpcResult<CollaborationBinaryResult>> =>
    handleAuthenticated(rawPayload, DownloadCaseEvidenceIpcSchema, (token, req) => apiClient.downloadCaseEvidence(token, req.caseType, req.caseId, req.evidenceId)));
  ipcMain.handle(ADMIN_CHANNELS.COLLABORATION_UPLOAD_RFI_REQUEST_ATTACHMENT, (_, rawPayload: unknown): Promise<IpcResult<RfiAttachmentDto>> =>
    handleAuthenticated(rawPayload, UploadRfiAttachmentIpcSchema, (token, req) => apiClient.uploadRfiRequestAttachment(token, req)));
  ipcMain.handle(ADMIN_CHANNELS.COLLABORATION_UPLOAD_RFI_RESPONSE_ATTACHMENT, (_, rawPayload: unknown): Promise<IpcResult<RfiAttachmentDto>> =>
    handleAuthenticated(rawPayload, UploadRfiAttachmentIpcSchema, (token, req) => apiClient.uploadRfiResponseAttachment(token, req)));
  ipcMain.handle(ADMIN_CHANNELS.COLLABORATION_DOWNLOAD_COURIER_LABEL, (_, rawPayload: unknown): Promise<IpcResult<CollaborationBinaryResult>> =>
    handleAuthenticated(rawPayload, DownloadCaseDocumentIpcSchema, (token, req) => apiClient.downloadCourierLabel(token, req.caseType, req.caseId)));
  ipcMain.handle(ADMIN_CHANNELS.COLLABORATION_DOWNLOAD_DELIVERY_PROOF, (_, rawPayload: unknown): Promise<IpcResult<CollaborationBinaryResult>> =>
    handleAuthenticated(rawPayload, DownloadCaseDocumentIpcSchema, (token, req) => apiClient.downloadDeliveryProof(token, req.caseType, req.caseId)));

  // ── Wave-2 Sellers Handlers ─────────────────────────────────────────────────
  ipcMain.handle(ADMIN_CHANNELS.SELLERS_LIST, (_, rawPayload: unknown): Promise<IpcResult<AdminSellersData>> =>
    handleAuthenticated(rawPayload, SellersListRequestSchema, (token, query) => apiClient.listAdminSellers(token, query ?? undefined)));
  ipcMain.handle(ADMIN_CHANNELS.SELLERS_UPDATE_APPROVAL, (_, rawPayload: unknown): Promise<IpcResult<AdminSellerApprovalResult>> =>
    handleAuthenticated(rawPayload, SellersUpdateApprovalRequestSchema, (token, req) => apiClient.updateSellerApproval(token, req)));
  ipcMain.handle(ADMIN_CHANNELS.SELLERS_RECORD_ACTION, (_, rawPayload: unknown): Promise<IpcResult<AdminSellerActionResult>> =>
    handleAuthenticated(rawPayload, SellersRecordActionRequestSchema, (token, req) => apiClient.recordSellerAction(token, req)));
  ipcMain.handle(ADMIN_CHANNELS.STORE_HUB_REGISTRATIONS_LIST, (_, rawPayload: unknown): Promise<IpcResult<AdminStoreHubRegistrationsData>> =>
    handleAuthenticated(rawPayload, StoreHubRegistrationListRequestSchema, (token, query) => apiClient.listStoreHubRegistrations(token, query ?? undefined)));
  ipcMain.handle(ADMIN_CHANNELS.STORE_HUB_REGISTRATION_GET, (_, rawPayload: unknown): Promise<IpcResult<AdminStoreHubRegistrationDetail>> =>
    handleAuthenticated(rawPayload, StoreHubRegistrationGetRequestSchema, (token, req) => apiClient.getStoreHubRegistration(token, req.businessId)));
  ipcMain.handle(ADMIN_CHANNELS.STORE_HUB_REGISTRATION_REVIEW, (_, rawPayload: unknown): Promise<IpcResult<AdminStoreHubRegistrationReviewResult>> =>
    handleAuthenticated(rawPayload, StoreHubRegistrationReviewRequestSchema, (token, req) => apiClient.reviewStoreHubRegistration(token, req)));
  ipcMain.handle(ADMIN_CHANNELS.STORE_HUB_REGISTRATION_PROVISION_MANAGER, (_, rawPayload: unknown): Promise<IpcResult<AdminStoreHubManagerProvisionResult>> =>
    handleAuthenticated(rawPayload, StoreHubManagerProvisionRequestSchema, (token, req) => apiClient.provisionStoreHubManager(token, req)));
  ipcMain.handle(ADMIN_CHANNELS.STORE_HUB_REGISTRATION_DOCUMENT, (_, rawPayload: unknown): Promise<IpcResult<CollaborationBinaryResult>> =>
    handleAuthenticated(rawPayload, StoreHubRegistrationDocumentRequestSchema, (token, req) => apiClient.downloadStoreHubRegistrationDocument(token, req)));
  ipcMain.handle(ADMIN_CHANNELS.STORE_HUB_DOCUMENT_REVIEW, (_, rawPayload: unknown): Promise<IpcResult<AdminStoreHubDocumentReviewResult>> =>
    handleAuthenticated(rawPayload, StoreHubDocumentReviewRequestSchema, (token, req) => apiClient.reviewStoreHubDocument(token, req)));
  ipcMain.handle(ADMIN_CHANNELS.STORE_HUB_DOCUMENT_DELETE, (_, rawPayload: unknown): Promise<IpcResult<AdminStoreHubDocumentDeleteResult>> =>
    handleAuthenticated(rawPayload, StoreHubDocumentDeleteRequestSchema, (token, req) => apiClient.deleteStoreHubDocument(token, req)));
  ipcMain.handle(ADMIN_CHANNELS.STORE_HUB_DOCUMENT_PURGE, (_, rawPayload: unknown): Promise<IpcResult<AdminStoreHubDocumentPurgeResult>> =>
    handleAuthenticated(rawPayload, StoreHubDocumentPurgeRequestSchema, (token, req) => apiClient.purgeStoreHubDocument(token, req)));
  ipcMain.handle(ADMIN_CHANNELS.STORE_HUB_RECOVERY_CASES_LIST, (_, rawPayload: unknown): Promise<IpcResult<AdminStoreHubRecoveryCasesData>> =>
    handleAuthenticated(rawPayload, StoreHubRecoveryCaseListRequestSchema, (token, query) => apiClient.listStoreHubRecoveryCases(token, query ?? undefined)));
  ipcMain.handle(ADMIN_CHANNELS.STORE_HUB_RECOVERY_CASE_GET, (_, rawPayload: unknown): Promise<IpcResult<AdminStoreHubRecoveryCaseDetail>> =>
    handleAuthenticated(rawPayload, StoreHubRecoveryCaseGetRequestSchema, (token, req) => apiClient.getStoreHubRecoveryCase(token, req)));
  ipcMain.handle(ADMIN_CHANNELS.STORE_HUB_RECOVERY_CASE_DECIDE, (_, rawPayload: unknown): Promise<IpcResult<AdminStoreHubRecoveryDecisionResult>> =>
    handleAuthenticated(rawPayload, StoreHubRecoveryCaseDecideRequestSchema, (token, req) => apiClient.decideStoreHubRecoveryCase(token, req)));
  ipcMain.handle(ADMIN_CHANNELS.STORE_HUB_RECOVERY_CASE_OPEN_ADMIN, (_, rawPayload: unknown): Promise<IpcResult<AdminStoreHubRecoveryCaseRecord>> =>
    handleAuthenticated(rawPayload, StoreHubRecoveryCaseOpenAdminRequestSchema, (token, req) => apiClient.openAdminStoreHubRecoveryCase(token, req)));
  ipcMain.handle(ADMIN_CHANNELS.STORE_HUB_PAYOUTS_LIST, (_, rawPayload: unknown): Promise<IpcResult<AdminStoreHubPayoutDestinationsData>> =>
    handleAuthenticated(rawPayload, StoreHubPayoutListRequestSchema, (token) => apiClient.listStoreHubPayoutDestinations(token)));
  ipcMain.handle(ADMIN_CHANNELS.STORE_HUB_PAYOUT_REVIEW, (_, rawPayload: unknown): Promise<IpcResult<Record<string, unknown>>> =>
    handleAuthenticated(rawPayload, StoreHubPayoutReviewRequestSchema, (token, req) => apiClient.reviewStoreHubPayoutDestination(token, req)));
  ipcMain.handle(ADMIN_CHANNELS.STORE_HUB_TRANSITION_CASES_LIST, (_, rawPayload: unknown): Promise<IpcResult<AdminStoreHubTransitionCasesData>> =>
    handleAuthenticated(rawPayload, StoreHubTransitionCaseListRequestSchema, (token, query) => apiClient.listStoreHubTransitionCases(token, query ?? undefined)));
  ipcMain.handle(ADMIN_CHANNELS.STORE_HUB_TRANSITION_CASE_GET, (_, rawPayload: unknown): Promise<IpcResult<AdminStoreHubTransitionCaseDetail>> =>
    handleAuthenticated(rawPayload, StoreHubTransitionCaseGetRequestSchema, (token, req) => apiClient.getStoreHubTransitionCase(token, req)));
  ipcMain.handle(ADMIN_CHANNELS.STORE_HUB_TRANSITION_CASE_CREATE, (_, rawPayload: unknown): Promise<IpcResult<AdminStoreHubTransitionMutationResult>> =>
    handleAuthenticated(rawPayload, StoreHubTransitionCaseCreateRequestSchema, (token, req) => apiClient.createStoreHubTransitionCase(token, req)));
  ipcMain.handle(ADMIN_CHANNELS.STORE_HUB_TRANSITION_PRIMARY_DECIDE, (_, rawPayload: unknown): Promise<IpcResult<AdminStoreHubTransitionMutationResult>> =>
    handleAuthenticated(rawPayload, StoreHubTransitionDecisionRequestSchema, (token, req) => apiClient.decideStoreHubTransitionCase(token, req)));
  ipcMain.handle(ADMIN_CHANNELS.STORE_HUB_TRANSITION_RECUSAL, (_, rawPayload: unknown): Promise<IpcResult<AdminStoreHubTransitionRecusalResult>> =>
    handleAuthenticated(rawPayload, StoreHubTransitionRecusalRequestSchema, (token, req) => apiClient.recuseStoreHubTransitionReviewer(token, req)));
  ipcMain.handle(ADMIN_CHANNELS.STORE_HUB_TRANSITION_APPEAL_DECIDE, (_, rawPayload: unknown): Promise<IpcResult<AdminStoreHubTransitionMutationResult>> =>
    handleAuthenticated(rawPayload, StoreHubTransitionDecisionRequestSchema, (token, req) => apiClient.decideStoreHubTransitionAppeal(token, req)));
  ipcMain.handle(ADMIN_CHANNELS.STORE_HUB_TRANSITION_CLOSEOUT, (_, rawPayload: unknown): Promise<IpcResult<AdminStoreHubTransitionCloseoutReport>> =>
    handleAuthenticated(rawPayload, StoreHubTransitionCloseoutRequestSchema, (token) => apiClient.getStoreHubTransitionCloseout(token)));

  // ── Wave-2 Products Handlers ────────────────────────────────────────────────
  ipcMain.handle(ADMIN_CHANNELS.PRODUCTS_SUMMARY, (_, rawPayload: unknown): Promise<IpcResult<AdminProductsSummary>> =>
    handleAuthenticated(rawPayload, null, (token) => apiClient.getProductsSummary(token)));
  ipcMain.handle(ADMIN_CHANNELS.PRODUCTS_LIST, (_, rawPayload: unknown): Promise<IpcResult<AdminProductsData>> =>
    handleAuthenticated(rawPayload, ProductsListRequestSchema, (token, query) => apiClient.listAdminProducts(token, query ?? undefined)));
  ipcMain.handle(ADMIN_CHANNELS.PRODUCTS_REVIEW, (_, rawPayload: unknown): Promise<IpcResult<AdminProductReviewResult>> =>
    handleAuthenticated(rawPayload, ProductsReviewRequestSchema, (token, req) => apiClient.reviewProduct(token, req)));
  ipcMain.handle(ADMIN_CHANNELS.PRODUCTS_ESCROW_FEE_POLICY_GET, (_, rawPayload: unknown): Promise<IpcResult<AdminProductsEscrowFeePolicy>> =>
    handleAuthenticated(rawPayload, null, (token) => apiClient.getProductsEscrowFeePolicy(token)));
  ipcMain.handle(ADMIN_CHANNELS.PRODUCTS_ESCROW_FEE_POLICY_UPDATE, (_, rawPayload: unknown): Promise<IpcResult<AdminProductsEscrowFeePolicy>> =>
    handleAuthenticated(rawPayload, ProductsEscrowFeePolicyUpdateRequestSchema, (token, req) => apiClient.updateProductsEscrowFeePolicy(token, req)));

  // ── Wave-2 Logistics Handlers ───────────────────────────────────────────────
  ipcMain.handle(ADMIN_CHANNELS.LOGISTICS_SUMMARY, (_, rawPayload: unknown): Promise<IpcResult<AdminLogisticsSummary>> =>
    handleAuthenticated(rawPayload, null, (token) => apiClient.getLogisticsSummary(token)));
  ipcMain.handle(ADMIN_CHANNELS.LOGISTICS_UPDATE, (_, rawPayload: unknown): Promise<IpcResult<AdminLogisticsUpdateResult>> =>
    handleAuthenticated(rawPayload, LogisticsUpdateRequestSchema, (token, req) => apiClient.updateOrderLogistics(token, req)));

  // ── Wave-2 Buyer Support Handlers ───────────────────────────────────────────
  ipcMain.handle(ADMIN_CHANNELS.BUYER_SUPPORT_SUMMARY, (_, rawPayload: unknown): Promise<IpcResult<AdminBuyerSupportSummary>> =>
    handleAuthenticated(rawPayload, null, (token) => apiClient.getBuyerSupportSummary(token)));

  // ── Wave-2 Payments & Escrow Handlers ───────────────────────────────────────
  ipcMain.handle(ADMIN_CHANNELS.PAYMENTS_OVERVIEW, (_, rawPayload: unknown): Promise<IpcResult<AdminPaymentsOverview>> =>
    handleAuthenticated(rawPayload, null, (token) => apiClient.getPaymentsOverview(token)));
  ipcMain.handle(ADMIN_CHANNELS.PAYMENTS_LEDGER, (_, rawPayload: unknown): Promise<IpcResult<AdminPaymentsLedgerData>> =>
    handleAuthenticated(rawPayload, PaymentsLedgerRequestSchema, (token, query) => apiClient.getPaymentsLedger(token, query ?? undefined)));
  ipcMain.handle(ADMIN_CHANNELS.PAYMENTS_SETTLEMENTS, (_, rawPayload: unknown): Promise<IpcResult<AdminPaymentsSettlementsData>> =>
    handleAuthenticated(rawPayload, PaymentsSettlementsRequestSchema, (token, query) => apiClient.getPaymentsSettlements(token, query ?? undefined)));
  ipcMain.handle(ADMIN_CHANNELS.PAYMENTS_MONITORING, (_, rawPayload: unknown): Promise<IpcResult<AdminPaymentsMonitoringData>> =>
    handleAuthenticated(rawPayload, null, (token) => apiClient.getPaymentsMonitoring(token)));
  ipcMain.handle(ADMIN_CHANNELS.PAYMENTS_AUDIT, (_, rawPayload: unknown): Promise<IpcResult<AdminPaymentsAuditData>> =>
    handleAuthenticated(rawPayload, PaymentsAuditRequestSchema, (token, query) => apiClient.getPaymentsAudit(token, query ?? undefined)));
  ipcMain.handle(ADMIN_CHANNELS.PAYMENTS_REPORTS, (_, rawPayload: unknown): Promise<IpcResult<AdminPaymentsReportsData>> =>
    handleAuthenticated(rawPayload, null, (token) => apiClient.getPaymentsReports(token)));
  ipcMain.handle(ADMIN_CHANNELS.PAYMENTS_RELEASE, (_, rawPayload: unknown): Promise<IpcResult<AdminPaymentsActionResult>> =>
    handleAuthenticated(rawPayload, PaymentsReleaseRequestSchema, (token, req) => apiClient.releaseEscrow(token, req)));
  ipcMain.handle(ADMIN_CHANNELS.PAYMENTS_REFUND, (_, rawPayload: unknown): Promise<IpcResult<AdminPaymentsActionResult>> =>
    handleAuthenticated(rawPayload, PaymentsRefundRequestSchema, (token, req) => apiClient.refundEscrow(token, req)));
  ipcMain.handle(ADMIN_CHANNELS.PAYMENTS_PARTIAL_REFUND, (_, rawPayload: unknown): Promise<IpcResult<AdminPaymentsActionResult>> =>
    handleAuthenticated(rawPayload, PaymentsPartialRefundRequestSchema, (token, req) => apiClient.partialRefundEscrow(token, req)));
  ipcMain.handle(ADMIN_CHANNELS.PAYMENTS_FREEZE, (_, rawPayload: unknown): Promise<IpcResult<AdminPaymentsActionResult>> =>
    handleAuthenticated(rawPayload, PaymentsFreezeRequestSchema, (token, req) => apiClient.freezeEscrow(token, req)));
  ipcMain.handle(ADMIN_CHANNELS.PAYMENTS_ADJUSTMENT, (_, rawPayload: unknown): Promise<IpcResult<AdminPaymentsActionResult>> =>
    handleAuthenticated(rawPayload, PaymentsAdjustmentRequestSchema, (token, req) => apiClient.adjustEscrow(token, req)));

  // ── Job 2.6.2 Gate 4 — Enrollment Handlers ──────────────────────────────

  // admin:register:enrollment
  // Unauthenticated — enrollment-credential registration page flow.
  // INV-01: Token never returned to renderer.
  // INV-10: Token validated via /api/auth/me before persistence.
  ipcMain.handle(
    ADMIN_CHANNELS.REGISTER_ENROLLMENT,
    async (_, rawPayload: unknown): Promise<IpcResult<RegisterResult>> => {
      try {
        const fields = RegisterEnrollmentRequestSchema.parse(rawPayload);

        const backendResponse = await apiClient.registerAdminEnrollment({
          employeeId: fields.employeeId,
          credential: fields.credential,
          name: fields.name,
          email: fields.email,
          password: fields.password,
          confirmPassword: fields.confirmPassword,
          birthdate: fields.birthdate,
          age: fields.age,
          sex: fields.sex,
          fullAddress: fields.fullAddress,
        });

        if (!backendResponse.token) {
          throw new ApiError('Backend did not return a token after enrollment registration');
        }

        // INV-10: Validate the newly issued token before persisting
        const meResponse = await apiClient.getMe(backendResponse.token);
        if (!meResponse.user) {
          throw new AuthError('Could not confirm admin identity after enrollment registration');
        }

        const adminUser = extractAdminUser(
          meResponse.user as Record<string, unknown>,
          meResponse.adminContext
        );

        // INV-01: Token saved in secureStore, never returned to renderer
        secureStore.saveSession(backendResponse.token);

        return { success: true, data: { user: adminUser } };
      } catch (err) {
        return { success: false, error: sanitizeError(err) };
      }
    }
  );

  // admin:enrollment:provision — TL (own team) / PA
  ipcMain.handle(ADMIN_CHANNELS.ENROLLMENT_PROVISION,
    (_, rawPayload: unknown): Promise<IpcResult<EnrollmentProvisionResult>> =>
      handleAuthenticated(rawPayload, EnrollmentProvisionRequestSchema,
        (token, req) => apiClient.provisionEnrollment(token, req) as unknown as Promise<EnrollmentProvisionResult>
      )
  );

  // admin:enrollment:list — TL (own-created) / PA (all or by team)
  ipcMain.handle(ADMIN_CHANNELS.ENROLLMENT_LIST,
    (_, rawPayload: unknown): Promise<IpcResult<EnrollmentListResult>> =>
      handleAuthenticated(rawPayload, EnrollmentListRequestSchema,
        (token, query) => apiClient.listEnrollments(token, query ?? undefined) as Promise<EnrollmentListResult>
      )
  );

  // admin:enrollment:get — TL (own-created only) / PA
  ipcMain.handle(ADMIN_CHANNELS.ENROLLMENT_GET,
    (_, rawPayload: unknown): Promise<IpcResult<EnrollmentGetResult>> =>
      handleAuthenticated(rawPayload, EnrollmentGetRequestSchema,
        (token, req) => apiClient.getEnrollment(token, req.enrollmentId) as Promise<EnrollmentGetResult>
      )
  );

  // admin:enrollment:revoke — TL (own team) / PA
  ipcMain.handle(ADMIN_CHANNELS.ENROLLMENT_REVOKE,
    (_, rawPayload: unknown): Promise<IpcResult<EnrollmentRevokeResult>> =>
      handleAuthenticated(rawPayload, EnrollmentRevokeRequestSchema,
        (token, req) => apiClient.revokeEnrollment(token, req.enrollmentId) as Promise<EnrollmentRevokeResult>
      )
  );

  return challengeStore;
}

/**
 * Removes all registered IPC handlers.
 */
export function unregisterIpcHandlers(): void {
  for (const channel of Object.values(ADMIN_CHANNELS)) {
    ipcMain.removeHandler(channel);
  }
}
