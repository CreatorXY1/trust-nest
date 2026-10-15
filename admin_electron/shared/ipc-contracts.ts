import { z } from 'zod';

// ── Channel Registry ─────────────────────────────────────────────────────────

export const ADMIN_CHANNELS = {
  // Job 2.2 — Infrastructure channels (preserved)
  SYSTEM_INFO: 'admin:system-info',
  SESSION_STATUS: 'admin:session-status',  // Legacy alias kept for existing tests
  PING_BACKEND: 'admin:ping-backend',
  OPEN_EXTERNAL: 'admin:open-external',

  // Job 2.4 — Business-operation authentication channels
  LOGIN: 'admin:login',
  VERIFY_OTP: 'admin:verify-otp',
  GET_SESSION: 'admin:get-session',
  LOGOUT: 'admin:logout',
  REGISTER: 'admin:register',

  // Job 2.5 — Wave-1 operational feature channels (8 channels)
  // NOTE: admin:disputes:resolve and admin:disputes:resolveAppeal are
  //       DEFERRED — Future Finance/Dispute Authorization Phase.
  DASHBOARD_GET_OVERVIEW: 'admin:dashboard:getOverview',
  ORDERS_LIST: 'admin:orders:list',
  ORDERS_UPDATE_STATUS: 'admin:orders:updateStatus',
  DISPUTES_LIST: 'admin:disputes:list',
  DISPUTES_GET: 'admin:disputes:get',
  DISPUTES_UPDATE: 'admin:disputes:update',
  USERS_LIST: 'admin:users:list',
  USERS_VERIFY: 'admin:users:verify',
  USERS_ACCOUNT_STATUS: 'admin:users:accountStatus',

  // Job 2.6 — Admin assignment & module access enforcement channels
  ASSIGNMENT_GET: 'admin:assignment:get',
  ASSIGNMENT_ACCEPT: 'admin:assignment:accept',

  // Job 2.7 — Admin Team & administrative governance channels
  ADMIN_TEAM_MEMBERS_LIST: 'admin:team:members:list',
  ADMIN_TEAM_INVITES_LIST: 'admin:team:invites:list',
  ADMIN_TEAM_INVITE_CREATE: 'admin:team:invite:create',
  ADMIN_TEAM_INVITE_REVOKE: 'admin:team:invite:revoke',
  ADMIN_ASSIGNMENT_STATUS_UPDATE: 'admin:assignment:status:update',

  // Job 2.8 — Governed Case Dockets & RFIs
  COLLABORATION_GET_CASE_DOCKET: 'collaboration:getCaseDocket',
  COLLABORATION_CREATE_RFI: 'collaboration:createRfi',
  COLLABORATION_LIST_CASE_RFIS: 'collaboration:listCaseRfis',
  COLLABORATION_GET_RFI: 'collaboration:getRfi',
  COLLABORATION_ACKNOWLEDGE_RFI: 'collaboration:acknowledgeRfi',
  COLLABORATION_RESPOND_RFI: 'collaboration:respondRfi',
  COLLABORATION_RESOLVE_RFI: 'collaboration:resolveRfi',
  COLLABORATION_REJECT_RFI: 'collaboration:rejectRfi',
  COLLABORATION_CANCEL_RFI: 'collaboration:cancelRfi',
  COLLABORATION_CREATE_GRANT: 'collaboration:createGrant',
  COLLABORATION_REVOKE_GRANT: 'collaboration:revokeGrant',
  COLLABORATION_LIST_CASE_GRANTS: 'collaboration:listCaseGrants',
  COLLABORATION_DOWNLOAD_RFI_ATTACHMENT: 'collaboration:downloadRfiAttachment',
  COLLABORATION_DOWNLOAD_CASE_EVIDENCE: 'collaboration:downloadCaseEvidence',
  COLLABORATION_UPLOAD_RFI_REQUEST_ATTACHMENT: 'collaboration:uploadRfiRequestAttachment',
  COLLABORATION_UPLOAD_RFI_RESPONSE_ATTACHMENT: 'collaboration:uploadRfiResponseAttachment',
  COLLABORATION_DOWNLOAD_COURIER_LABEL: 'collaboration:downloadCourierLabel',
  COLLABORATION_DOWNLOAD_DELIVERY_PROOF: 'collaboration:downloadDeliveryProof',

  // Wave-2 — Sellers (Merchant & Catalog Team)
  SELLERS_LIST: 'admin:sellers:list',
  SELLERS_UPDATE_APPROVAL: 'admin:sellers:updateApproval',
  SELLERS_RECORD_ACTION: 'admin:sellers:recordAction',
  STORE_HUB_REGISTRATIONS_LIST: 'admin:storeHub:registrations:list',
  STORE_HUB_REGISTRATION_GET: 'admin:storeHub:registration:get',
  STORE_HUB_REGISTRATION_REVIEW: 'admin:storeHub:registration:review',
  STORE_HUB_REGISTRATION_PROVISION_MANAGER: 'admin:storeHub:registration:provisionManager',
  STORE_HUB_REGISTRATION_DOCUMENT: 'admin:storeHub:registration:document',
  STORE_HUB_DOCUMENT_REVIEW: 'admin:storeHub:document:review',
  STORE_HUB_DOCUMENT_DELETE: 'admin:storeHub:document:delete',
  STORE_HUB_DOCUMENT_PURGE: 'admin:storeHub:document:purge',
  STORE_HUB_RECOVERY_CASES_LIST: 'admin:storeHub:recoveryCases:list',
  STORE_HUB_RECOVERY_CASE_GET: 'admin:storeHub:recoveryCase:get',
  STORE_HUB_RECOVERY_CASE_DECIDE: 'admin:storeHub:recoveryCase:decide',
  STORE_HUB_RECOVERY_CASE_OPEN_ADMIN: 'admin:storeHub:recoveryCase:openAdmin',
  STORE_HUB_PAYOUTS_LIST: 'admin:storeHub:payouts:list',
  STORE_HUB_PAYOUT_REVIEW: 'admin:storeHub:payout:review',
  STORE_HUB_TRANSITION_CASES_LIST: 'admin:storeHub:transitionCases:list',
  STORE_HUB_TRANSITION_CASE_GET: 'admin:storeHub:transitionCase:get',
  STORE_HUB_TRANSITION_CASE_CREATE: 'admin:storeHub:transitionCase:create',
  STORE_HUB_TRANSITION_PRIMARY_DECIDE: 'admin:storeHub:transitionCase:primaryDecide',
  STORE_HUB_TRANSITION_RECUSAL: 'admin:storeHub:transitionCase:recuse',
  STORE_HUB_TRANSITION_APPEAL_REQUEST: 'admin:storeHub:transitionCase:appealRequest',
  STORE_HUB_TRANSITION_APPEAL_DECIDE: 'admin:storeHub:transitionCase:appealDecide',
  STORE_HUB_TRANSITION_CLOSEOUT: 'admin:storeHub:transitionCases:closeout',

  // Wave-2 — Products (Merchant & Catalog Team)
  PRODUCTS_SUMMARY: 'admin:products:summary',
  PRODUCTS_LIST: 'admin:products:list',
  PRODUCTS_REVIEW: 'admin:products:review',
  PRODUCTS_ESCROW_FEE_POLICY_GET: 'admin:products:escrowFeePolicy:get',
  PRODUCTS_ESCROW_FEE_POLICY_UPDATE: 'admin:products:escrowFeePolicy:update',

  // Wave-2 — Logistics (Fulfillment & Logistics Team)
  LOGISTICS_SUMMARY: 'admin:logistics:summary',
  LOGISTICS_UPDATE: 'admin:logistics:update',

  // Wave-2 — Buyer Support (Trust, Safety & Resolution Team)
  BUYER_SUPPORT_SUMMARY: 'admin:buyerSupport:summary',

  // Wave-2 — Payments & Escrow (Finance & Escrow Team)
  PAYMENTS_OVERVIEW: 'admin:payments:overview',
  PAYMENTS_LEDGER: 'admin:payments:ledger',
  PAYMENTS_SETTLEMENTS: 'admin:payments:settlements',
  PAYMENTS_MONITORING: 'admin:payments:monitoring',
  PAYMENTS_AUDIT: 'admin:payments:audit',
  PAYMENTS_REPORTS: 'admin:payments:reports',
  PAYMENTS_RELEASE: 'admin:payments:release',
  PAYMENTS_REFUND: 'admin:payments:refund',
  PAYMENTS_PARTIAL_REFUND: 'admin:payments:partialRefund',
  PAYMENTS_FREEZE: 'admin:payments:freeze',
  PAYMENTS_ADJUSTMENT: 'admin:payments:adjustment',

  // Job 2.6.2 Gate 4 — Enrollment channels
  REGISTER_ENROLLMENT: 'admin:register:enrollment',        // unauthenticated — registration page
  ENROLLMENT_PROVISION: 'admin:enrollment:provision',       // TL / PA — provision a credential
  ENROLLMENT_LIST:      'admin:enrollment:list',            // TL / PA — list enrollments
  ENROLLMENT_GET:       'admin:enrollment:get',             // TL / PA — get one enrollment
  ENROLLMENT_REVOKE:    'admin:enrollment:revoke',          // TL / PA — revoke an enrollment
} as const;

export type AdminChannel = (typeof ADMIN_CHANNELS)[keyof typeof ADMIN_CHANNELS];

// ── Zod Request Schemas ──────────────────────────────────────────────────────

// Job 2.2 (preserved)
export const SystemInfoRequestSchema = z.object({}).optional();
export const SessionStatusRequestSchema = z.object({}).optional();
export const PingBackendRequestSchema = z.object({}).optional();

export const OpenExternalRequestSchema = z.object({
  url: z.string().min(1, 'URL cannot be empty'),
});
export type OpenExternalRequest = z.infer<typeof OpenExternalRequestSchema>;

// Job 2.4 auth schemas
// Portal 'buyer' | 'seller' | 'store_hub' use email+password
// Portal 'admin' uses employeeId+password (Job 2.6.2 Gate 5)
export const LoginRequestSchema = z.union([
  z.object({
    portal: z.literal('buyer').or(z.literal('seller')).or(z.literal('store_hub')),
    email: z.string().email('A valid email address is required'),
    password: z.string().min(1, 'Password is required'),
  }),
  z.object({
    portal: z.literal('admin'),
    employeeId: z
      .string()
      .length(6, 'Employee ID must be exactly 6 digits')
      .regex(/^\d{6}$/, 'Employee ID must contain only digits'),
    password: z.string().min(1, 'Password is required'),
  }),
]);
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const VerifyOtpRequestSchema = z.object({
  /**
   * Opaque challenge token generated by the main process.
   * Never contains the backend otpSessionId.
   */
  challengeId: z.string().min(1, 'Challenge ID is required'),
  code: z
    .string()
    .length(6, 'Verification code must be exactly 6 digits')
    .regex(/^\d{6}$/, 'Verification code must contain only digits'),
});
export type VerifyOtpRequest = z.infer<typeof VerifyOtpRequestSchema>;

export const RegisterRequestSchema = z.object({
  name: z.string().min(1, 'Full name is required'),
  email: z.string().email('A valid company email is required'),
  password: z.string().min(10, 'Password must be at least 10 characters'),
  inviteCode: z
    .string()
    .length(10, 'Access code must be exactly 10 digits')
    .regex(/^\d{10}$/, 'Access code must contain only digits'),
  employeeId: z
    .string()
    .length(6, 'Employee ID must be exactly 6 digits')
    .regex(/^\d{6}$/, 'Employee ID must contain only digits'),
  birthdate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Birthdate must be in YYYY-MM-DD format'),
  age: z.number().int().min(18, 'Minimum age is 18'),
  sex: z.enum(['male', 'female', 'other'], {
    error: 'Sex must be Male, Female, or Other',
  }),
  fullAddress: z.string().min(8, 'Full address must be at least 8 characters'),
});
export type RegisterRequest = z.infer<typeof RegisterRequestSchema>;

// Job 2.6.2 Gate 4 — Enrollment registration (POST /api/admin/register/enrollment)
export const RegisterEnrollmentRequestSchema = z.object({
  employeeId: z
    .string()
    .length(6, 'Employee ID must be exactly 6 digits')
    .regex(/^\d{6}$/, 'Employee ID must contain only digits'),
  credential: z
    .string()
    .length(10, 'Enrollment credential must be exactly 10 digits')
    .regex(/^\d{10}$/, 'Enrollment credential must contain only digits'),
  name: z.string().min(1, 'Full name is required'),
  email: z.string().email('A valid email is required').optional().or(z.literal('')).transform(v => v || undefined),
  password: z.string().min(10, 'Password must be at least 10 characters'),
  confirmPassword: z.string().min(10, 'Password confirmation must be at least 10 characters'),
  birthdate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Birthdate must be in YYYY-MM-DD format'),
  age: z.number().int().min(18, 'Minimum age is 18'),
  sex: z.enum(['male', 'female', 'other'], {
    error: 'Sex must be Male, Female, or Other',
  }),
  fullAddress: z.string().min(8, 'Full address must be at least 8 characters'),
});
export type RegisterEnrollmentRequest = z.infer<typeof RegisterEnrollmentRequestSchema>;

// Job 2.6.2 Gate 4 — Enrollment management Zod schemas are declared below,
// after ADMIN_TEAMS and ADMIN_FUNCTIONAL_ROLES (required by z.enum).


// ── Job 2.6 Types ────────────────────────────────────────────────────────────

export const ASSIGNMENT_STATUSES = [
  'ACTIVE',
  'UNASSIGNED',
  'SUSPENDED',
  'REVOKED',
] as const;
export type AssignmentStatus = (typeof ASSIGNMENT_STATUSES)[number];

export const ADMIN_TEAMS = [
  'FULFILLMENT_AND_LOGISTICS',
  'TRUST_SAFETY_AND_RESOLUTION',
  'MARKETPLACE_AND_CATALOG',
  'STORE_HUB_AND_ACCOUNT_OPERATIONS',
  'FINANCE_AND_ESCROW',
  'PLATFORM_GOVERNANCE',
] as const;
export type AdminTeam = (typeof ADMIN_TEAMS)[number];

export const ADMIN_FUNCTIONAL_ROLES = [
  'TEAM_MEMBER',
  'TEAM_LEADER',
  'PLATFORM_ADMINISTRATOR',
] as const;
export type AdminFunctionalRole = (typeof ADMIN_FUNCTIONAL_ROLES)[number];

// Job 2.6.2 Gate 4 — Enrollment management (TL / PA)
export const EnrollmentProvisionRequestSchema = z.object({
  employeeId: z
    .string()
    .length(6, 'Employee ID must be exactly 6 digits')
    .regex(/^\d{6}$/, 'Employee ID must contain only digits'),
  targetTeam: z.enum(ADMIN_TEAMS, { error: 'Invalid target team' }),
  targetFunctionalRole: z.enum(ADMIN_FUNCTIONAL_ROLES, { error: 'Invalid functional role' }),
  targetModules: z.array(z.string().min(1)).max(30).optional(),
  targetPermissions: z.array(z.string().min(1)).max(100).optional(),
  ttlHours: z.number().int().min(1).max(720).optional(),
  // Job 2.6.2 Gate 5 — explicit supersession of a PROVISIONING_CONFLICT row (D-16).
  supersedeEnrollmentId: z.string().uuid('supersedeEnrollmentId must be a UUID').optional(),
});
export type EnrollmentProvisionRequest = z.infer<typeof EnrollmentProvisionRequestSchema>;

export const EnrollmentListRequestSchema = z.object({
  team: z.enum(ADMIN_TEAMS).optional(),
}).optional();
export type EnrollmentListRequest = z.infer<typeof EnrollmentListRequestSchema>;

export const EnrollmentGetRequestSchema = z.object({
  enrollmentId: z.string().uuid('Enrollment ID must be a UUID'),
});
export type EnrollmentGetRequest = z.infer<typeof EnrollmentGetRequestSchema>;

export const EnrollmentRevokeRequestSchema = z.object({
  enrollmentId: z.string().uuid('Enrollment ID must be a UUID'),
});
export type EnrollmentRevokeRequest = z.infer<typeof EnrollmentRevokeRequestSchema>;

export interface AdminAssignmentContext {
  assignmentId?: string | null;
  team?: AdminTeam | null;
  functionalRole?: AdminFunctionalRole | null;
  modules: string[];
  effectivePermissions: string[];
  assignmentStatus: AssignmentStatus;
}

// ── Job 2.8 Collaboration Contracts ─────────────────────────────────────────

export const CASE_TYPES = [
  'ORDER_EXCEPTION',
  'HANDOVER_FAILURE',
  'DISPUTE_INVESTIGATION',
  'MERCHANT_CATALOG_INVESTIGATION',
] as const;
export type CaseType = (typeof CASE_TYPES)[number];

export const OPERATIONAL_TEAMS = [
  'FULFILLMENT_AND_LOGISTICS',
  'TRUST_SAFETY_AND_RESOLUTION',
  'MARKETPLACE_AND_CATALOG',
  'STORE_HUB_AND_ACCOUNT_OPERATIONS',
  'FINANCE_AND_ESCROW',
] as const;
export type OperationalTeam = (typeof OPERATIONAL_TEAMS)[number];

export const RFI_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const;
export type RfiPriority = (typeof RFI_PRIORITIES)[number];
export const RFI_STATUSES = ['OPEN', 'ACKNOWLEDGED', 'RESPONDED', 'RESOLVED', 'REJECTED', 'CANCELLED'] as const;
export type RfiStatus = (typeof RFI_STATUSES)[number];
export type AttachmentPhase = 'REQUEST' | 'RESPONSE';
export type GrantAccessLevel = 'READ_ONLY_DOCKET';

export interface RfiAttachmentDto {
  id: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  phase: AttachmentPhase;
  uploaderTeam: AdminTeam;
  uploadedAt: string;
}

export interface CaseDocketDto {
  caseType: CaseType;
  caseId: string;
  owningTeam: OperationalTeam;
  accessBasis: 'OWNERSHIP' | 'CONTEXTUAL_GRANT' | 'PLATFORM_GOVERNANCE';
  accessExpiresAt: string | null;
  generatedAt: string;
  freshness: { generatedAt: string; sourceTimestamps: Record<string, string | null> };
  readOnly: true;
  sections: Record<string, unknown>;
}

export interface RfiDto {
  id: string;
  caseType: CaseType;
  caseId: string;
  requestingTeam: OperationalTeam;
  targetTeam: OperationalTeam;
  subject: string;
  question: string;
  priority: RfiPriority;
  status: RfiStatus;
  createdBy: string;
  responseText?: string | null;
  resolutionNotes?: string | null;
  rejectionReason?: string | null;
  acknowledgedAt: string | null;
  respondedAt: string | null;
  resolvedAt: string | null;
  dueAt: string;
  createdAt: string;
  updatedAt: string;
  attachments: RfiAttachmentDto[];
}

export interface CaseGrantDto {
  id: string;
  caseType: CaseType;
  caseId: string;
  adminId: string;
  grantedBy: string;
  accessLevel: GrantAccessLevel;
  reason: string;
  expiresAt: string;
  revokedAt: string | null;
  revokedBy: string | null;
  revocationReason: string | null;
  createdAt: string;
}

export interface CollaborationBinaryResult {
  bytes: ArrayBuffer;
  contentType: string;
  fileName?: string;
}

const CaseTypeSchema = z.enum(CASE_TYPES);
const OperationalTeamSchema = z.enum(OPERATIONAL_TEAMS);
const RfiPrioritySchema = z.enum(RFI_PRIORITIES);
const CaseReferenceSchema = z.object({ caseType: CaseTypeSchema, caseId: z.string().min(1) });
const RfiIdSchema = z.object({ rfiId: z.string().uuid() });

export const GetCaseDocketIpcSchema = CaseReferenceSchema;
export const ListCaseRfisIpcSchema = CaseReferenceSchema;
export const CreateGrantIpcSchema = z.object({
  adminId: z.string().uuid(), caseType: CaseTypeSchema, caseId: z.string().min(1),
  reason: z.string().min(10).max(500), ttlHours: z.number().int().min(1).max(336).default(168),
});
export const RevokeGrantIpcSchema = z.object({ grantId: z.string().uuid(), revocationReason: z.string().min(1).max(120) });
export const ListCaseGrantsIpcSchema = CaseReferenceSchema;
export const CreateRfiIpcSchema = CaseReferenceSchema.extend({
  targetTeam: OperationalTeamSchema,
  subject: z.string().min(5).max(120),
  question: z.string().min(10).max(2000),
  priority: RfiPrioritySchema.default('MEDIUM'),
  dueHours: z.number().int().min(24).max(336).default(168),
});
export const GetRfiIpcSchema = RfiIdSchema;
export const RespondRfiIpcSchema = RfiIdSchema.extend({ responseText: z.string().min(1).max(4000) });
export const ResolveRfiIpcSchema = RfiIdSchema.extend({ resolutionNotes: z.string().min(1).max(2000) });
export const RejectRfiIpcSchema = RfiIdSchema.extend({ reason: z.string().min(1).max(2000) });
export const CancelRfiIpcSchema = RfiIdSchema.extend({ reason: z.string().min(1).max(2000) });
export const DownloadRfiAttachmentIpcSchema = z.object({ rfiId: z.string().uuid(), attachmentId: z.string().uuid() });
export const DownloadCaseEvidenceIpcSchema = CaseReferenceSchema.extend({ evidenceId: z.string().uuid() });
export const DownloadCaseDocumentIpcSchema = CaseReferenceSchema;
export const UploadRfiAttachmentIpcSchema = z.object({
  rfiId: z.string().uuid(),
  fileName: z.string().min(1).max(180),
  mimeType: z.enum(['application/pdf', 'image/png', 'image/jpeg', 'image/webp']),
  fileBuffer: z.instanceof(ArrayBuffer),
}).strict();
export type CreateGrantIpcRequest = z.infer<typeof CreateGrantIpcSchema>;
export type RevokeGrantIpcRequest = z.infer<typeof RevokeGrantIpcSchema>;
export type CreateRfiIpcRequest = z.infer<typeof CreateRfiIpcSchema>;
export type RespondRfiIpcRequest = z.infer<typeof RespondRfiIpcSchema>;
export type ResolveRfiIpcRequest = z.infer<typeof ResolveRfiIpcSchema>;
export type RejectRfiIpcRequest = z.infer<typeof RejectRfiIpcSchema>;
export type CancelRfiIpcRequest = z.infer<typeof CancelRfiIpcSchema>;
export type UploadRfiAttachmentIpcRequest = z.infer<typeof UploadRfiAttachmentIpcSchema>;

// ── Renderer-Safe Response Types (no JWTs cross this boundary) ───────────────

/**
 * Represents the sanitized admin user data safe for the renderer.
 * Never includes password_hash, raw JWT, or safeStorage contents.
 */
export interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: 'admin';
  admin_role: 'ADMIN';
  admin_department: null;
  employee_id?: string | null;
  created_at?: string;
  assignmentContext?: AdminAssignmentContext;
}

/**
 * LoginResult — renderer never receives a token.
 * AUTHENTICATED: direct admin login with active assignment.
 * ASSIGNMENT_REQUIRED: admin is authenticated but has no active assignment.
 * OTP_REQUIRED: challengeId is an opaque main-process-generated nonce.
 *               The backend otpSessionId NEVER reaches the renderer.
 */
export type LoginResult =
  | {
    status: 'AUTHENTICATED';
    user: AdminUser;
  }
  | {
    status: 'ASSIGNMENT_REQUIRED';
    user: AdminUser;
  }
  | {
    status: 'OTP_REQUIRED';
    /** Opaque random nonce mapping to the backend otpSessionId inside main process. */
    challengeId: string;
    maskedEmail?: string;
    expiresIn?: number;
  };

/**
 * VerifyOtpResult — renderer receives only sanitized user data.
 */
export interface VerifyOtpResult {
  user: AdminUser;
}

/**
 * SessionResult — result of startup credential validation via /api/auth/me.
 * authenticated: true ONLY after backend confirmed the token is valid AND assignment is active.
 * ASSIGNMENT_REQUIRED: valid admin token, but unassigned/suspended/revoked assignment.
 */
export type SessionResult =
  | {
    authenticated: true;
    user: AdminUser;
  }
  | {
    authenticated: false;
    reason:
    | 'NO_SESSION'
    | 'SESSION_INVALID'
    | 'STORAGE_UNAVAILABLE'
    | 'BACKEND_UNAVAILABLE'
    | 'ASSIGNMENT_REQUIRED'
    | 'ASSIGNMENT_SUSPENDED'
    | 'ASSIGNMENT_REVOKED';
    user?: AdminUser;
  };

/**
 * LogoutResult — always succeeds locally.
 */
export interface LogoutResult {
  success: boolean;
}

/**
 * RegisterResult — renderer receives sanitized user only.
 */
export interface RegisterResult {
  user: AdminUser;
}

// ── Job 2.2 Response Types (preserved) ──────────────────────────────────────

export interface SystemInfo {
  appVersion: string;
  electronVersion: string;
  nodeVersion: string;
  platform: string;
  arch: string;
}

/**
 * Legacy session status (preserved for existing Job 2.2 tests).
 * For full auth state use admin:get-session instead.
 */
export interface SessionStatus {
  storageReady: boolean;
  hasStoredSession: boolean;
}

export interface PingBackendResult {
  ok: boolean;
  status: number;
  latencyMs: number;
  timestamp: string;
}

export interface OpenExternalResult {
  success: boolean;
}

// ── Error Codes ──────────────────────────────────────────────────────────────

export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'STORAGE_ERROR'
  | 'API_ERROR'
  | 'TIMEOUT'
  | 'FORBIDDEN_URL'
  | 'AUTH_ERROR'
  | 'FORBIDDEN'              // HTTP 403: authenticated but not authorized — session preserved
  | 'FORBIDDEN_ORDER_STATUS' // Rejected mutation of financially consequential order status
  | 'INVALID_CREDENTIALS'
  | 'OTP_INVALID'
  | 'OTP_EXPIRED'
  | 'OTP_UNKNOWN_CHALLENGE'
  | 'RATE_LIMITED'
  | 'BACKEND_UNAVAILABLE'
  | 'STORAGE_UNAVAILABLE'
  | 'ASSIGNMENT_REQUIRED'
  | 'ASSIGNMENT_SUSPENDED'
  | 'ASSIGNMENT_REVOKED'
  | 'UNKNOWN_ERROR';

export interface SanitizedError {
  code: ErrorCode;
  message: string;
}

export type IpcResult<T> =
  | { success: true; data: T }
  | { success: false; error: SanitizedError };

// ── Error Classes ────────────────────────────────────────────────────────────

export class AppError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = 'AppError';
    this.code = code;
  }
}

export class ValidationError extends AppError {
  constructor(message: string) {
    super('VALIDATION_ERROR', message);
    this.name = 'ValidationError';
  }
}

export class StorageError extends AppError {
  constructor(message: string) {
    super('STORAGE_ERROR', message);
    this.name = 'StorageError';
  }
}

export class ApiError extends AppError {
  readonly httpStatus?: number;
  readonly backendCode?: string;

  constructor(message: string, httpStatus?: number, backendCode?: string) {
    // Map HTTP status codes to typed error codes.
    // CRITICAL: 401 (invalid/expired token) → AUTH_ERROR (clears session).
    //           403 (authenticated but forbidden) → FORBIDDEN (preserves session).
    let code: ErrorCode = 'API_ERROR';
    if (httpStatus === 401) code = 'AUTH_ERROR';
    else if (httpStatus === 403) code = 'FORBIDDEN';
    else if (httpStatus === 429) code = 'RATE_LIMITED';
    else if (httpStatus !== undefined && httpStatus >= 500) code = 'BACKEND_UNAVAILABLE';
    if (backendCode === 'ASSIGNMENT_REQUIRED') code = 'ASSIGNMENT_REQUIRED';
    else if (backendCode === 'ASSIGNMENT_SUSPENDED') code = 'ASSIGNMENT_SUSPENDED';
    else if (backendCode === 'ASSIGNMENT_REVOKED') code = 'ASSIGNMENT_REVOKED';
    super(code, message);
    this.name = 'ApiError';
    this.httpStatus = httpStatus;
    this.backendCode = backendCode;
  }
}

export class AuthError extends AppError {
  constructor(message: string) {
    super('AUTH_ERROR', message);
    this.name = 'AuthError';
  }
}

export class OtpError extends AppError {
  constructor(code: 'OTP_INVALID' | 'OTP_EXPIRED' | 'OTP_UNKNOWN_CHALLENGE', message: string) {
    super(code, message);
    this.name = 'OtpError';
  }
}

// ── Error Sanitizer ──────────────────────────────────────────────────────────

export function sanitizeError(error: unknown): SanitizedError {
  if (error instanceof AppError) {
    return {
      code: error.code,
      message: error.message,
    };
  }

  if (error instanceof z.ZodError) {
    return {
      code: 'VALIDATION_ERROR',
      message: error.issues.map((e) => e.message).join('; ') || 'Invalid request payload',
    };
  }

  const message = error instanceof Error ? error.message : String(error);
  // Strip stack trace, directory paths and potential secrets
  const sanitizedMsg = message
    .replace(/[a-zA-Z]:\\[^\s:;,]+/g, '[REDACTED_PATH]')
    .replace(/\/[^\s:;,]+/g, '[REDACTED_PATH]')
    .replace(/eyJ[A-Za-z0-9-_]+\.[A-Za-z0-9-_]+\.[A-Za-z0-9-_]*/g, '[REDACTED_JWT]')
    .replace(/(Bearer\s+)[A-Za-z0-9\-.+=/]+/gi, '$1[REDACTED_TOKEN]');

  return {
    code: 'UNKNOWN_ERROR',
    message: sanitizedMsg.slice(0, 200) || 'An unexpected error occurred',
  };
}


// ── Job 2.5 — Safe Order Status (Mutation Allowlist) ─────────────────────────

/**
 * The ONLY order statuses permitted as mutation targets in the Order Team workflow.
 * COMPLETED, REFUNDED, DISPUTED, HANDOVER_VERIFIED trigger automated escrow
 * side-effects (release/refund/freeze) in OrderService.cjs:91-113.
 * Omission is defense-in-depth; backend remains the sole security boundary.
 */
export const SAFE_ORDER_STATUSES = [
  'PROCESSING',
  'SHIPPED',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
] as const;
export type SafeOrderStatus = (typeof SAFE_ORDER_STATUSES)[number];

/**
 * Safe dispute statuses for operational investigation (non-financial).
 * RESOLVED and CLOSED are deferred pending Finance/Dispute Authorization.
 */
export const SAFE_DISPUTE_STATUSES = ['OPEN', 'IN_REVIEW'] as const;
export type SafeDisputeStatus = (typeof SAFE_DISPUTE_STATUSES)[number];

// ── Job 2.5 — Zod Request Schemas ────────────────────────────────────────────

export const DashboardOverviewRequestSchema = z.object({}).optional();

export const OrdersListRequestSchema = z.object({
  status: z.string().optional(),
  q: z.string().optional(),
  limit: z.number().int().min(1).max(200).optional(),
}).optional();
export type OrdersListRequest = z.infer<typeof OrdersListRequestSchema>;

export const OrdersUpdateStatusRequestSchema = z.object({
  orderId: z.string().min(1, 'Order ID is required'),
  status: z.enum(SAFE_ORDER_STATUSES, {
    error:
      'Order status mutation must be one of: PROCESSING, SHIPPED, OUT_FOR_DELIVERY, DELIVERED. ' +
      'COMPLETED, REFUNDED, DISPUTED, HANDOVER_VERIFIED are not permitted as mutation targets.',
  }),
  note: z.string().max(500, 'Note cannot exceed 500 characters').optional(),
});
export type OrdersUpdateStatusRequest = z.infer<typeof OrdersUpdateStatusRequestSchema>;

export const DisputesListRequestSchema = z.object({
  status: z.string().optional(),
  limit: z.number().int().min(1).max(200).optional(),
}).optional();
export type DisputesListRequest = z.infer<typeof DisputesListRequestSchema>;

export const DisputesGetRequestSchema = z.object({
  disputeId: z.string().min(1, 'Dispute ID is required'),
});
export type DisputesGetRequest = z.infer<typeof DisputesGetRequestSchema>;

export const DisputesUpdateRequestSchema = z.object({
  disputeId: z.string().min(1, 'Dispute ID is required'),
  status: z.enum(SAFE_DISPUTE_STATUSES, {
    error:
      'Operational update permits OPEN or IN_REVIEW only. ' +
      'RESOLVED/CLOSED require Finance/Dispute Authorization (deferred).',
  }),
  /** Optional note. CRITICAL: orderStatus is deliberately absent to prevent escrow mutations. */
  resolutionNote: z.string().max(1000, 'Note cannot exceed 1000 characters').optional(),
});
export type DisputesUpdateRequest = z.infer<typeof DisputesUpdateRequestSchema>;

export const UsersListRequestSchema = z.object({
  role: z.string().optional(),
  sellerType: z.string().optional(),
  q: z.string().optional(),
  includeDeleted: z.boolean().optional(),
  limit: z.number().int().min(1).max(300).optional(),
}).optional();
export type UsersListRequest = z.infer<typeof UsersListRequestSchema>;

export const UsersVerifyRequestSchema = z.object({
  userId: z.string().min(1, 'User ID is required'),
  /** Mutates ONLY users.is_verified. Does NOT affect seller_can_sell. */
  isVerified: z.boolean(),
});
export type UsersVerifyRequest = z.infer<typeof UsersVerifyRequestSchema>;

export const UsersAccountStatusRequestSchema = z.object({
  userId: z.string().min(1, 'User ID is required'),
  status: z.enum(['ACTIVE', 'SUSPENDED']),
  reason: z.string().trim().min(3).max(1000),
});
export type UsersAccountStatusRequest = z.infer<typeof UsersAccountStatusRequestSchema>;

// ── Job 2.6 — Zod Request Schemas ────────────────────────────────────────────

export const AcceptAssignmentRequestSchema = z.object({
  code: z.string().min(1, 'Assignment code is required').max(100),
});
export type AcceptAssignmentRequest = z.infer<typeof AcceptAssignmentRequestSchema>;

// ── Job 2.7 — Admin Team & Governance Request Schemas ─────────────────────

export const TeamMembersListRequestSchema = z.object({
  team: z.enum(ADMIN_TEAMS).optional(),
}).optional();
export type TeamMembersListRequest = z.infer<typeof TeamMembersListRequestSchema>;

export const TeamInvitesListRequestSchema = z.object({
  status: z.enum(['active', 'used', 'expired', 'revoked']).optional(),
  limit: z.number().int().min(1).max(300).optional(),
}).optional();
export type TeamInvitesListRequest = z.infer<typeof TeamInvitesListRequestSchema>;

export const TeamInviteCreateRequestSchema = z.object({
  email: z.string().email('A valid employee email is required'),
  targetTeam: z.enum(ADMIN_TEAMS).optional(),
  targetFunctionalRole: z.enum(ADMIN_FUNCTIONAL_ROLES).optional(),
  targetModules: z.array(z.string().min(1)).max(30).optional(),
  targetPermissions: z.array(z.string().min(1)).max(100).optional(),
  expiresHours: z.number().int().min(1).max(720).optional(),
  generateEmployeeId: z.boolean().optional(),
});
export type TeamInviteCreateRequest = z.infer<typeof TeamInviteCreateRequestSchema>;

export const TeamInviteRevokeRequestSchema = z.object({
  inviteId: z.string().uuid('Invite ID must be a UUID'),
});
export type TeamInviteRevokeRequest = z.infer<typeof TeamInviteRevokeRequestSchema>;

export const AssignmentStatusUpdateRequestSchema = z.object({
  assignmentId: z.string().uuid('Assignment ID must be a UUID'),
  status: z.enum(['ACTIVE', 'SUSPENDED', 'REVOKED']),
});
export type AssignmentStatusUpdateRequest = z.infer<typeof AssignmentStatusUpdateRequestSchema>;

// ── Job 2.5 — Renderer-Safe Response Types ───────────────────────────────────

export interface AdminOverviewMetrics {
  buyers: number;
  businessSellers: number;
  admins: number;
  totalOrders: number;
  activeOrders: number;
  openDisputes: number;
  pendingAccountDeletions: number;
}

export interface AdminRecentOrder {
  id: string;
  status: string;
  total: number;
  buyerName: string;
  itemCount: number;
  sellerCount: number;
  createdAt: string;
}

export interface AdminRecentDispute {
  id: string;
  orderId: string;
  status: string;
  buyerName: string;
  createdAt: string;
}

export interface AdminOverviewData {
  metrics: AdminOverviewMetrics;
  recentOrders: AdminRecentOrder[];
  recentDisputes: AdminRecentDispute[];
}

export interface AdminOrder {
  id: string;
  status: string;
  total: number;
  createdAt: string;
  updatedAt?: string;
  buyerId: string;
  buyerName: string;
  buyerEmail: string;
  itemCount: number;
  sellerCount: number;
  sellerNames: string | null;
  courierPartner: string | null;
  courierTrackingId: string | null;
  courierLabelUrl: string | null;
  pickupRequestedAt: string | null;
  estimatedDeliveryDate: string | null;
}

export interface AdminOrdersData {
  orders: AdminOrder[];
}

export interface AdminOrderUpdateResult {
  success: boolean;
  status: string;
}

export interface AdminDispute {
  id: string;
  orderId: string;
  status: string;
  description: string;
  resolutionNote: string | null;
  createdAt: string;
  updatedAt: string;
  buyerId: string;
  buyerName: string;
  buyerEmail: string;
  sellerNames: string | null;
}

export interface AdminDisputesData {
  disputes: AdminDispute[];
}

export interface AdminDisputeEvidence {
  id: string;
  disputeId?: string;
  uploadedBy?: string;
  fileUrl: string;
  fileType?: string;
  fileSize?: number;
  createdAt?: string;
}

export interface AdminDisputeMessage {
  id: string;
  senderId: string;
  message: string;
  isInternalNote: boolean;
  createdAt: string;
}

export interface AdminDisputeStatusLog {
  id: string;
  status: string;
  changedBy: string | null;
  note: string | null;
  createdAt: string;
}

export interface AdminDisputeDetail {
  dispute: AdminDispute & {
    category?: string;
    requestedResolution?: string;
    sellerId?: string;
  };
  evidence: AdminDisputeEvidence[];
  messages: AdminDisputeMessage[];
  statusLogs: AdminDisputeStatusLog[];
  resolutions: unknown[];
  appeals: unknown[];
}

export interface AdminDisputeUpdateResult {
  success: boolean;
  status: string;
}

export interface AdminUserRecord {
  id: string;
  name: string;
  email: string;
  role: string;
  accountStatus: 'ACTIVE' | 'SUSPENDED';
  accountStatusChangedAt: string | null;
  storeHubEmployeeId: string | null;
  adminRole: string | null;
  sellerType: string | null;
  storeHubRelationships: Array<{
    businessId: string;
    businessName: string;
    role: 'MANAGER' | 'SELLER' | 'DELIVERY_WORKER';
    status: 'INVITED' | 'PENDING' | 'ACTIVE' | 'SUSPENDED' | 'REVOKED';
  }>;
  isVerified: boolean;
  sellerCanSell: boolean;
  sellerOnboardingCompleted: boolean;
  hasGovernmentId: boolean;
  hasBusinessRegistration: boolean;
  onboardingMissing: string[];
  totalOrders: number;
  avgRating: number;
  createdAt: string;
  deletionScheduledFor: string | null;
  deletedAt: string | null;
}

export interface AdminUsersData {
  users: AdminUserRecord[];
}

export interface AdminUserVerifyResult {
  user: {
    id: string;
    name: string;
    email: string;
    role: string;
    adminRole: string | null;
    sellerType: string | null;
    isVerified: boolean;
  };
}

export interface AdminUserAccountStatusResult {
  user: { id: string; role: string; account_status: 'ACTIVE' | 'SUSPENDED'; account_status_changed_at: string };
}

// ── Job 2.6 — Assignment Response Types ──────────────────────────────────────

export interface AdminAssignmentRecord {
  id: string;
  team: AdminTeam;
  functionalRole: AdminFunctionalRole;
  modules: string[];
  effectivePermissions: string[];
  status: AssignmentStatus;
  assignedAt?: string;
}

export interface AdminAssignmentData {
  assignment: AdminAssignmentRecord | null;
  assignmentStatus: AssignmentStatus;
}

export interface AcceptAssignmentResult {
  success: boolean;
  assignmentStatus: AssignmentStatus;
  assignment: AdminAssignmentRecord;
}

export interface AdminTeamMemberRecord {
  id: string;
  assignmentId: string | null;
  name: string;
  email: string;
  adminRole: 'ADMIN';
  employeeId: string | null;
  department: string | null;
  team: AdminTeam | null;
  functionalRole: AdminFunctionalRole | null;
  assignmentStatus: AssignmentStatus;
  modules: string[];
  effectivePermissions: string[];
  createdAt: string;
  assignedAt: string | null;
}

export interface AdminTeamMembersData {
  members: AdminTeamMemberRecord[];
}

export interface AdminTeamInviteRecord {
  id: string;
  email: string;
  adminRole: 'ADMIN';
  department: string | null;
  targetTeam: AdminTeam | null;
  targetFunctionalRole: AdminFunctionalRole | null;
  targetModules: string[];
  targetPermissions: string[];
  createdAt: string;
  expiresAt: string;
  usedAt: string | null;
  revokedAt: string | null;
  createdBy: { id: string; name: string };
  usedBy: { id: string; name: string } | null;
  revokedBy: { id: string; name: string } | null;
}

export interface AdminTeamInvitesData {
  invites: AdminTeamInviteRecord[];
}

export interface AdminTeamInviteCreateResult {
  invite: {
    id: string;
    email: string;
    adminRole: 'ADMIN';
    department: string | null;
    targetTeam: AdminTeam | null;
    targetFunctionalRole: AdminFunctionalRole | null;
    targetModules: string[];
    targetPermissions: string[];
    assignedEmployeeId?: string | null;
    createdAt: string;
    expiresAt: string;
  };
  /** Returned once so the intended workflow can securely share the code. */
  inviteCode: string;
  assignedEmployeeId: string | null;
  message: string;
}

export interface AdminTeamInviteRevokeResult {
  invite: {
    id: string;
    email: string;
    adminRole: 'ADMIN';
    createdAt: string;
    expiresAt: string;
    revokedAt: string;
  };
}

export interface AdminAssignmentStatusUpdateResult {
  success: boolean;
  assignment: AdminAssignmentRecord;
}

// ── Wave-2 — Sellers IPC Schemas & Types ─────────────────────────────────────

export const SellersListRequestSchema = z.object({
  q: z.string().optional(),
  status: z.string().optional(),
  limit: z.number().int().min(1).max(300).optional(),
}).optional();
export type SellersListRequest = z.infer<typeof SellersListRequestSchema>;

export const SellersUpdateApprovalRequestSchema = z.object({
  sellerId: z.string().min(1, 'Seller ID is required'),
  isVerified: z.boolean(),
  canSell: z.boolean(),
  note: z.string().max(1000).optional(),
});
export type SellersUpdateApprovalRequest = z.infer<typeof SellersUpdateApprovalRequestSchema>;

export const SellerRecordActionSchema = z.enum([
  'TRAINING_PROVIDED',
  'SUPPORT_NOTE',
  'WARNING_ISSUED',
  'PENALTY_APPLIED',
]);
export type SellerRecordAction = z.infer<typeof SellerRecordActionSchema>;

export const SellersRecordActionRequestSchema = z.object({
  sellerId: z.string().min(1, 'Seller ID is required'),
  actionType: SellerRecordActionSchema,
  note: z.string().trim().min(1).max(1000),
});
export type SellersRecordActionRequest = z.infer<typeof SellersRecordActionRequestSchema>;

export interface AdminSellerRecord {
  id: string;
  name: string;
  email: string;
  sellerType: string | null;
  canSell: boolean;
  isVerified: boolean;
  onboardingCompleted: boolean;
  hasGovernmentId: boolean;
  hasBusinessRegistration: boolean;
  totalProducts: number;
  totalOrders: number;
  avgRating: number;
  createdAt: string;
  suspendedAt: string | null;
}

export interface AdminSellersData {
  sellers: AdminSellerRecord[];
}

export interface AdminSellerApprovalResult {
  seller: {
    id: string;
    name: string;
    email: string;
    role: string;
    sellerType: string | null;
    isVerified: boolean;
    sellerCanSell: boolean;
    sellerOnboardingCompleted: boolean;
  };
}

export interface AdminSellerActionResult {
  action: {
    id: string;
    sellerId: string;
    actionType: SellerRecordAction;
    note: string | null;
    createdAt: string;
  };
}

export const StoreHubRegistrationListRequestSchema = z.object({
  status: z.string().optional(),
}).optional();
export type StoreHubRegistrationListRequest = z.infer<typeof StoreHubRegistrationListRequestSchema>;

export const StoreHubRegistrationGetRequestSchema = z.object({ businessId: z.string().min(1) });
export type StoreHubRegistrationGetRequest = z.infer<typeof StoreHubRegistrationGetRequestSchema>;

export const StoreHubRegistrationDocumentRequestSchema = z.object({ businessId: z.string().min(1), documentId: z.string().min(1) });
export type StoreHubRegistrationDocumentRequest = z.infer<typeof StoreHubRegistrationDocumentRequestSchema>;

export const StoreHubRegistrationReviewRequestSchema = z.object({
  businessId: z.string().min(1),
  status: z.enum(['UNDER_REVIEW', 'VERIFIED', 'REJECTED', 'NEEDS_RESUBMISSION', 'SUSPENDED']),
  reason: z.string().max(500).optional(),
});
export type StoreHubRegistrationReviewRequest = z.infer<typeof StoreHubRegistrationReviewRequestSchema>;
export const StoreHubManagerProvisionRequestSchema = z.object({businessId:z.string().uuid()});
export type StoreHubManagerProvisionRequest = z.infer<typeof StoreHubManagerProvisionRequestSchema>;

export interface StoreHubRegistrationRecord { [key: string]: unknown }
export interface StoreHubRegistrationDocument { [key: string]: unknown }
export interface AdminStoreHubRegistrationsData { registrations: StoreHubRegistrationRecord[] }
export interface AdminStoreHubRegistrationDetail {
  registration: StoreHubRegistrationRecord;
  documents: StoreHubRegistrationDocument[];
}
export interface AdminStoreHubRegistrationReviewResult {
  status: string;
  replayed: boolean;
}
export interface AdminStoreHubManagerProvisionResult { provisioned:boolean; employeeId:string; email:string; expiresAt:string }

// ── Store Hub Manager Recovery Schemas & Types ──────────────────────────────
export const StoreHubRecoveryCaseListRequestSchema = z.object({
  status: z.enum(['OPEN', 'APPROVED', 'REJECTED', 'CANCELLED']).optional(),
}).optional();
export type StoreHubRecoveryCaseListRequest = z.infer<typeof StoreHubRecoveryCaseListRequestSchema>;

export const StoreHubRecoveryCaseGetRequestSchema = z.object({
  caseId: z.string().uuid(),
});
export type StoreHubRecoveryCaseGetRequest = z.infer<typeof StoreHubRecoveryCaseGetRequestSchema>;

export const StoreHubRecoveryCaseDecideRequestSchema = z.object({
  caseId: z.string().uuid(),
  status: z.enum(['APPROVED', 'REJECTED']),
  reason: z.string().trim().min(1, 'A decision reason is required').max(1000),
});
export type StoreHubRecoveryCaseDecideRequest = z.infer<typeof StoreHubRecoveryCaseDecideRequestSchema>;

export const StoreHubRecoveryCaseOpenAdminRequestSchema = z.object({
  businessId: z.string().uuid(),
  requestedManagerUserId: z.string().uuid(),
  proofReference: z.string().trim().min(1, 'Proof reference is required').max(500),
});
export type StoreHubRecoveryCaseOpenAdminRequest = z.infer<typeof StoreHubRecoveryCaseOpenAdminRequestSchema>;

export const StoreHubDocumentReviewRequestSchema = z.object({
  businessId: z.string().uuid(),
  documentId: z.string().uuid(),
  status: z.enum(['VERIFIED', 'REJECTED', 'NEEDS_RESUBMISSION']),
  reason: z.string().trim().max(500).optional(),
});
export type StoreHubDocumentReviewRequest = z.infer<typeof StoreHubDocumentReviewRequestSchema>;

export const StoreHubDocumentDeleteRequestSchema = z.object({
  businessId: z.string().uuid(),
  documentId: z.string().uuid(),
  reason: z.string().trim().min(1, 'A deletion reason is required').max(500),
});
export type StoreHubDocumentDeleteRequest = z.infer<typeof StoreHubDocumentDeleteRequestSchema>;

export const StoreHubDocumentPurgeRequestSchema = z.object({
  businessId: z.string().uuid(),
  documentId: z.string().uuid(),
  reason: z.string().trim().min(1, 'A purge reason is required').max(500),
  confirmation: z.literal('PERMANENTLY DELETE TEST DOCUMENT'),
});
export type StoreHubDocumentPurgeRequest = z.infer<typeof StoreHubDocumentPurgeRequestSchema>;

export interface StoreHubRecoveryCaseRecord {
  id: string;
  business_id: string;
  display_name: string;
  requested_manager_user_id: string;
  requested_manager_email: string;
  requested_manager_name?: string | null;
  authorization_path: 'OWNER_CODE' | 'ADMIN_VERIFIED_OWNER';
  status: 'OPEN' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
  previous_manager_user_id?: string | null;
  previous_manager_email?: string | null;
  previous_manager_name?: string | null;
  proof_reference?: string | null;
  opened_by_user_id?: string | null;
  opened_by_name?: string | null;
  opened_by_email?: string | null;
  created_at: string;
  decided_by?: string | null;
  decided_by_name?: string | null;
  decided_by_email?: string | null;
  decision_reason?: string | null;
  decided_at?: string | null;
  current_manager_user_id?: string | null;
  current_manager_name?: string | null;
  current_manager_email?: string | null;
}

export type AdminStoreHubRecoveryCaseRecord = StoreHubRecoveryCaseRecord;

export interface StoreHubRecoveryConflictContext {
  hasConflict: boolean;
  isOpener: boolean;
  isTargetManager: boolean;
  isBusinessReviewer: boolean;
  canDecide: boolean;
}

export interface AdminStoreHubRecoveryCasesData {
  cases: StoreHubRecoveryCaseRecord[];
}

export interface AdminStoreHubRecoveryCaseDetail {
  case: StoreHubRecoveryCaseRecord & {
    legal_name?: string;
    business_type?: string;
    business_address?: string;
    barangay?: string;
    business_city?: string;
    business_region?: string;
    business_country?: string;
    business_verification_status?: string;
    business_status?: string;
    registration_id?: string;
    registration_status?: string;
    legal_owner_name?: string;
    legal_owner_email?: string;
    legal_owner_phone?: string;
    legal_owner_email_verified_at?: string | null;
    registration_reviewed_by?: string | null;
    registration_reviewed_at?: string | null;
    requested_manager_employee_id?: string | null;
    requested_manager_role?: string | null;
    previous_manager_employee_id?: string | null;
    current_manager_employee_id?: string | null;
    events: Array<{
      id: string;
      action: string;
      actor_user_id: string | null;
      reason: string | null;
      metadata: Record<string, unknown>;
      created_at: string;
    }>;
  };
  conflict: StoreHubRecoveryConflictContext;
}

export interface AdminStoreHubRecoveryDecisionResult {
  status: 'APPROVED' | 'REJECTED';
  businessId?: string;
  replacementManagerUserId?: string;
}

export interface AdminStoreHubDocumentReviewResult {
  id: string;
  business_id: string;
  document_type: string;
  file_name: string;
  status: string;
  rejection_note?: string | null;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
}

export interface AdminStoreHubDocumentDeleteResult {
  id: string;
  business_id: string;
  document_type: string;
  file_name: string;
  status: string;
  deleted_at: string;
  deleted_by: string;
  deletion_reason: string;
}

export interface AdminStoreHubDocumentPurgeResult {
  id: string;
  business_id: string;
  document_type: string;
  file_name: string;
  status: 'DELETED';
  purge_status: 'PURGED';
  purge_requested_at: string;
  purged_at: string;
  purge_error_code?: null;
}

export const StoreHubPayoutListRequestSchema = z.object({}).optional();
export type StoreHubPayoutListRequest = z.infer<typeof StoreHubPayoutListRequestSchema>;
export const StoreHubPayoutReviewRequestSchema = z.object({
  destinationId: z.string().min(1),
  status: z.enum(['VERIFIED', 'REJECTED']),
  reason: z.string().max(500).optional(),
});
export type StoreHubPayoutReviewRequest = z.infer<typeof StoreHubPayoutReviewRequestSchema>;
export interface StoreHubPayoutDestinationRecord { [key: string]: unknown }
export interface AdminStoreHubPayoutDestinationsData { destinations: StoreHubPayoutDestinationRecord[] }

export const StoreHubTransitionOutcomeSchema = z.enum([
  'KEEP_LEGACY', 'APPROVE_STORE_HUB_TRANSITION', 'REJECT_TRANSITION', 'BLOCKED_CONFLICT', 'UNRESOLVED',
]);
export type StoreHubTransitionOutcome = z.infer<typeof StoreHubTransitionOutcomeSchema>;
export const StoreHubTransitionCaseListRequestSchema = z.object({ status: z.enum(['OPEN', 'DECIDED', 'APPEAL_OPEN', 'APPEALED', 'CLOSED']).optional() }).optional();
export type StoreHubTransitionCaseListRequest = z.infer<typeof StoreHubTransitionCaseListRequestSchema>;
export const StoreHubTransitionCaseGetRequestSchema = z.object({ caseId: z.string().uuid() });
export type StoreHubTransitionCaseGetRequest = z.infer<typeof StoreHubTransitionCaseGetRequestSchema>;
const opaqueEvidenceReference = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,199}$/;
export const StoreHubTransitionCaseCreateRequestSchema = z.object({
  datasetId: z.string().min(1).max(160), inventoryRunId: z.string().min(1).max(160),
  inventoryQuerySha256: z.string().regex(/^[0-9a-f]{64}$/i), sourceRevision: z.string().min(1).max(160),
  schemaRevision: z.string().min(1).max(160), scopeReference: z.string().min(1).max(500),
  inventoryCaseKey: z.string().min(1).max(200), subjectUserId: z.string().uuid(), businessId: z.string().uuid().nullable().optional(),
  targetRelationshipType: z.enum(['MANAGER', 'SELLER', 'DELIVERY_WORKER']),
  inventoryDisposition: z.enum(['BLOCKED_CONFLICT', 'UNRESOLVED', 'ELIGIBLE_AT_CREATION', 'REVIEWED_INVITATION_REQUIRED', 'REVIEW_REQUIRED_NO_AUTOMATIC_TRANSITION']),
  inventoryReasonCodes: z.array(z.string().min(1).max(80)).max(30).optional(),
  evidenceReferences: z.record(z.string().regex(/^[a-z][a-z0-9_]{0,63}$/), z.array(z.string().regex(opaqueEvidenceReference)).max(20)).refine((refs) => Object.keys(refs).length <= 20),
});
export type StoreHubTransitionCaseCreateRequest = z.infer<typeof StoreHubTransitionCaseCreateRequestSchema>;
export const StoreHubTransitionDecisionRequestSchema = z.object({
  caseId: z.string().uuid(), outcome: StoreHubTransitionOutcomeSchema, rationale: z.string().trim().min(1).max(2000), conflictCheck: z.literal('CLEAR'),
});
export type StoreHubTransitionDecisionRequest = z.infer<typeof StoreHubTransitionDecisionRequestSchema>;
export const StoreHubTransitionRecusalRequestSchema = z.object({ caseId: z.string().uuid(), stage: z.enum(['primary', 'appeal']) });
export type StoreHubTransitionRecusalRequest = z.infer<typeof StoreHubTransitionRecusalRequestSchema>;
export const StoreHubTransitionAppealRequestSchema = z.object({
  caseId: z.string().uuid(), reason: z.string().trim().min(1).max(2000),
  evidenceReferences: z.array(z.string().regex(opaqueEvidenceReference)).min(1).max(30),
});
export type StoreHubTransitionAppealRequest = z.infer<typeof StoreHubTransitionAppealRequestSchema>;
export interface StoreHubTransitionCaseRecord {
  id: string; dataset_id: string; inventory_run_id: string; inventory_query_sha256: string;
  source_revision: string; schema_revision: string; provenance: string; scope_reference: string;
  inventory_case_key: string; subject_user_id: string; business_id: string | null;
  target_relationship_type: string; inventory_disposition: string; inventory_reason_codes: string[];
  evidence_references: Record<string, string[]>; primary_outcome: StoreHubTransitionOutcome | null;
  primary_rationale: string | null; primary_reviewer_id: string | null; primary_authority_reference: string | null;
  primary_decided_at: string | null; appeal_requested: boolean; appeal_reason: string | null;
  appeal_evidence_references: string[]; appeal_reviewer_id: string | null;
  appeal_outcome: StoreHubTransitionOutcome | null; appeal_rationale: string | null; appeal_decided_at: string | null;
  status: 'OPEN' | 'DECIDED' | 'APPEAL_OPEN' | 'APPEALED' | 'CLOSED';
  account_unchanged: true; created_at: string; updated_at: string;
}
export interface StoreHubTransitionCaseEvent { event_type: string; actor_user_id: string; authority_reference: string | null; event_metadata: Record<string, unknown>; created_at: string }
export interface AdminStoreHubTransitionCapabilities { canView: boolean; canIntake: boolean; canDecidePrimary: boolean; canDecideAppeal: boolean }
export interface AdminStoreHubTransitionCasesData { cases: StoreHubTransitionCaseRecord[]; capabilities: AdminStoreHubTransitionCapabilities }
export interface AdminStoreHubTransitionCaseDetail { case: StoreHubTransitionCaseRecord; events: StoreHubTransitionCaseEvent[]; accountUnchanged: true }
export interface AdminStoreHubTransitionMutationResult { case: StoreHubTransitionCaseRecord; accountUnchanged: true; transitionApplied?: false }
export interface AdminStoreHubTransitionRecusalResult { caseId: string; stage: 'primary' | 'appeal'; accountUnchanged: true; transitionApplied: false }
export const StoreHubTransitionCloseoutRequestSchema = z.object({}).optional();
export interface AdminStoreHubTransitionCloseoutReport {
  status: 'COMPLETE' | 'INCOMPLETE'; generatedAt: string; authorizationReference: string; datasetId: string;
  inventoryRunId: string; inventoryQuerySha256: string; manifestSha256: string; appealCloseoutReference: string | null;
  summary: { inventoryRows: number; inScopeRows: number; excludedRows: number; cases: number; settledAppeals: number; pendingAppeals: number };
  issues: Array<{ code: string; caseKeyHash?: string; keyHash?: string }>;
  accountUnchanged: true; transitionApplied: false; reportSha256: string;
}

// ── Wave-2 — Products IPC Schemas & Types ────────────────────────────────────

export const ProductsSummaryRequestSchema = z.object({}).optional();

export const ProductsListRequestSchema = z.object({
  q: z.string().optional(),
  status: z.string().optional(),
  categoryId: z.string().optional(),
  limit: z.number().int().min(1).max(300).optional(),
}).optional();
export type ProductsListRequest = z.infer<typeof ProductsListRequestSchema>;

export const ProductsReviewRequestSchema = z.object({
  productId: z.string().min(1, 'Product ID is required'),
  action: z.enum(['APPROVE', 'REJECT', 'FLAG']),
  reason: z.string().max(500).optional(),
});
export type ProductsReviewRequest = z.infer<typeof ProductsReviewRequestSchema>;

export const ProductsEscrowFeePolicyUpdateRequestSchema = z.object({
  feePercent: z.number().finite().min(0).max(100).refine((value) => Math.round(value * 100) === value * 100, 'Use at most two decimal places'),
});
export type ProductsEscrowFeePolicyUpdateRequest = z.infer<typeof ProductsEscrowFeePolicyUpdateRequestSchema>;

export interface AdminProductsEscrowFeePolicy {
  policy: { fee_percent: string | number; updated_at: string };
  canUpdate?: boolean;
}

export interface AdminProductsSummary {
  metrics: {
    activeProducts: number;
    incompleteProducts: number;
    lowStockProducts: number;
    hiddenOrArchivedProducts: number;
    recentlyCreatedProducts: number;
    totalProducts: number;
  };
  categories: { category: string; count: number }[];
  recentProducts: Array<{
    id: string;
    name: string;
    category: string;
    stock: number;
    isActive: boolean;
    sellerName: string;
    createdAt: string;
  }>;
}

export interface AdminProductRecord {
  id: string;
  name: string;
  price: number;
  currency: string;
  status: string;
  sellerId: string;
  sellerName: string;
  category: string;
  imageUrl: string | null;
  stockQuantity: number;
  createdAt: string;
  updatedAt: string;
}

export interface AdminProductsData {
  products: AdminProductRecord[];
}

export interface AdminProductReviewResult {
  success: boolean;
  productId: string;
  action: string;
}

// ── Wave-2 — Logistics IPC Schemas & Types ───────────────────────────────────

export const LogisticsSummaryRequestSchema = z.object({}).optional();

export const LogisticsUpdateRequestSchema = z.object({
  orderId: z.string().min(1, 'Order ID is required'),
  action: z.enum(['pickup_request', 'shipping_label']),
  courierPartner: z.string().max(100).optional(),
  trackingId: z.string().max(200).optional(),
});
export type LogisticsUpdateRequest = z.infer<typeof LogisticsUpdateRequestSchema>;
export type LogisticsAction = LogisticsUpdateRequest['action'];

export interface AdminLogisticsSummary {
  metrics: {
    awaitingPickup: number;
    inTransit: number;
    delivered: number;
    handoverVerified: number;
    exceptionOrders: number;
    lowStockProducts: number;
  };
  recentOrders: Array<{
    id: string;
    status: string;
    createdAt: string;
    buyerName: string;
    sellerNames: string;
    courierPartner: string | null;
    courierTrackingId: string | null;
  }>;
}

export interface AdminLogisticsUpdateResult {
  success: boolean;
  action: LogisticsAction;
  orderId: string;
  status: string;
  logistics: {
    courierPartner: string | null;
    courierTrackingId: string | null;
    courierLabelUrl: string | null;
    estimatedDeliveryDate: string | null;
  };
  replayed?: boolean;
  deliveryTask?: Record<string, unknown>;
}

// ── Wave-2 — Buyer Support IPC Schemas & Types ───────────────────────────────

export const BuyerSupportSummaryRequestSchema = z.object({}).optional();

export interface AdminBuyerSupportSummary {
  totalBuyers: number;
  activeBuyers: number;
  pendingInquiries: number;
  resolvedInquiries: number;
  accountDeletionQueue: number;
  recentInquiries: {
    id: string;
    buyerName: string;
    subject: string;
    status: string;
    createdAt: string;
  }[];
}

// ── Wave-2 — Payments & Escrow IPC Schemas & Types ───────────────────────────

export const PaymentsOverviewRequestSchema = z.object({}).optional();
export const PaymentsLedgerRequestSchema = z.object({
  q: z.string().optional(),
  status: z.string().optional(),
  limit: z.number().int().min(1).max(300).optional(),
}).optional();
export type PaymentsLedgerRequest = z.infer<typeof PaymentsLedgerRequestSchema>;

export const PaymentsSettlementsRequestSchema = z.object({
  limit: z.number().int().min(1).max(300).optional(),
}).optional();
export type PaymentsSettlementsRequest = z.infer<typeof PaymentsSettlementsRequestSchema>;

export const PaymentsMonitoringRequestSchema = z.object({}).optional();
export const PaymentsAuditRequestSchema = z.object({
  limit: z.number().int().min(1).max(300).optional(),
}).optional();
export type PaymentsAuditRequest = z.infer<typeof PaymentsAuditRequestSchema>;

export const PaymentsReportsRequestSchema = z.object({}).optional();

export const PaymentsReleaseRequestSchema = z.object({
  orderId: z.string().min(1, 'Order ID is required'),
  note: z.string().max(500).optional(),
});
export type PaymentsReleaseRequest = z.infer<typeof PaymentsReleaseRequestSchema>;

export const PaymentsRefundRequestSchema = z.object({
  orderId: z.string().min(1, 'Order ID is required'),
  reason: z.string().min(1).max(500),
});
export type PaymentsRefundRequest = z.infer<typeof PaymentsRefundRequestSchema>;

export const PaymentsPartialRefundRequestSchema = z.object({
  orderId: z.string().min(1, 'Order ID is required'),
  amount: z.number().positive('Refund amount must be positive'),
  reason: z.string().min(1).max(500),
});
export type PaymentsPartialRefundRequest = z.infer<typeof PaymentsPartialRefundRequestSchema>;

export const PaymentsFreezeRequestSchema = z.object({
  orderId: z.string().min(1, 'Order ID is required'),
  reason: z.string().min(1).max(500),
});
export type PaymentsFreezeRequest = z.infer<typeof PaymentsFreezeRequestSchema>;

export const PaymentsAdjustmentRequestSchema = z.object({
  orderId: z.string().min(1, 'Order ID is required'),
  amount: z.number(),
  reason: z.string().min(1).max(500),
});
export type PaymentsAdjustmentRequest = z.infer<typeof PaymentsAdjustmentRequestSchema>;

export interface AdminPaymentsOverview {
  totalEscrowHeld: number;
  totalReleased: number;
  totalRefunded: number;
  totalFrozen: number;
  pendingSettlements: number;
  currency: string;
}

export interface AdminEscrowLedgerEntry {
  id: string;
  orderId: string | null;
  buyerName: string;
  sellerName: string;
  amount: number;
  currency: string;
  status: string;
  createdAt: string;
}

export interface AdminPaymentsLedgerData {
  entries: AdminEscrowLedgerEntry[];
}

export interface AdminSettlementRecord {
  id: string;
  sellerId: string;
  sellerName: string;
  amount: number;
  currency: string;
  status: string;
  settledAt: string | null;
  createdAt: string;
}

export interface AdminPaymentsSettlementsData {
  settlements: AdminSettlementRecord[];
}

export interface AdminPaymentsMonitoringData {
  alerts: {
    id: string;
    type: string;
    severity: string;
    message: string;
    orderId: string | null;
    createdAt: string;
  }[];
}

export interface AdminPaymentsAuditData {
  entries: {
    id: string;
    action: string;
    performedBy: string;
    orderId: string | null;
    amount: number | null;
    note: string | null;
    createdAt: string;
  }[];
}

export interface AdminPaymentsReportsData {
  summary: {
    period: string;
    totalVolume: number;
    totalFees: number;
    netPayouts: number;
    refundRate: number;
  };
}

export interface AdminPaymentsActionResult {
  success: boolean;
  orderId: string;
  action: string;
}

// ── Job 2.6.2 Gate 4 — Enrollment DTO Types ──────────────────────────────────

/**
 * Renderer-safe enrollment record.
 * credential_hash is NEVER included — it is a backend-only secret.
 */
export interface AdminEnrollmentDto {
  id: string;
  employeeId: string;
  targetTeam: AdminTeam;
  targetFunctionalRole: AdminFunctionalRole;
  targetModules: string[];
  targetPermissions: string[];
  createdBy: string | null;
  createdByTeam: string | null;
  createdByRole: string | null;
  /** Derived status — never a stored enum. */
  status: 'REDEEMABLE' | 'EXPIRED' | 'CONSUMED' | 'REVOKED';
  createdAt: string;
  expiresAt: string;
  consumedAt: string | null;
  consumedBy: string | null;
  revokedAt: string | null;
  revokedBy: string | null;
}

/**
 * Result of a provision operation.
 * credential is the plain-text 10-digit credential — delivered ONCE.
 * It must be shown to the operator immediately and never stored by the shell.
 */
export interface EnrollmentProvisionResult {
  enrollment: AdminEnrollmentDto;
  /** Plain-text 10-digit credential — delivery-once, never persisted in shell. */
  credential: string;
}

export interface EnrollmentListResult {
  enrollments: AdminEnrollmentDto[];
}

export interface EnrollmentGetResult {
  enrollment: AdminEnrollmentDto;
}

export interface EnrollmentRevokeResult {
  success: boolean;
  enrollment: AdminEnrollmentDto;
}

// ── Boundary Safety Utility ──────────────────────────────────────────────────


/** List of properties that must NEVER appear in renderer-facing IPC responses. */
export const FORBIDDEN_RENDERER_PROPERTIES = [
  'token',
  'accessToken',
  'refreshToken',
  'otpSessionId',
  'encryptionKey',
  'sessionPath',
  'apiUrl',
  'password',
  'password_hash',
  'challengeMap',
] as const;

/**
 * Recursively checks that a value does not contain any forbidden properties.
 * Used in tests to assert security boundary integrity.
 */
export function containsForbiddenProperty(value: unknown, depth = 0): string | null {
  if (depth > 10 || value === null || value === undefined) return null;
  if (typeof value !== 'object' && !Array.isArray(value)) return null;

  for (const key of Object.keys(value as Record<string, unknown>)) {
    if ((FORBIDDEN_RENDERER_PROPERTIES as readonly string[]).includes(key)) {
      return key;
    }
    const nested = containsForbiddenProperty((value as Record<string, unknown>)[key], depth + 1);
    if (nested) return nested;
  }
  return null;
}
