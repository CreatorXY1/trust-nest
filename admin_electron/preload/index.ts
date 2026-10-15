import { contextBridge, ipcRenderer } from 'electron';
import {
  ADMIN_CHANNELS,
  IpcResult,
  OpenExternalResult,
  PingBackendResult,
  SessionStatus,
  SystemInfo,
  LoginResult,
  VerifyOtpResult,
  SessionResult,
  LogoutResult,
  RegisterResult,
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
  EnrollmentProvisionRequest,
  EnrollmentListRequest,
  EnrollmentGetRequest,
  EnrollmentRevokeRequest,
  EnrollmentProvisionResult,
  EnrollmentListResult,
  EnrollmentGetResult,
  EnrollmentRevokeResult,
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
  OrdersListRequest,
  OrdersUpdateStatusRequest,
  DisputesListRequest,
  DisputesUpdateRequest,
  UsersListRequest,
  UsersVerifyRequest,
  UsersAccountStatusRequest,
  AppError,
  // Wave-2 types
  SellersListRequest,
  SellersUpdateApprovalRequest,
  SellersRecordActionRequest,
  AdminSellersData,
  AdminSellerApprovalResult,
  AdminSellerActionResult,
  StoreHubRegistrationListRequest,
  StoreHubRegistrationGetRequest,
  StoreHubRegistrationReviewRequest,
  StoreHubManagerProvisionRequest,
  StoreHubRegistrationDocumentRequest,
  StoreHubDocumentReviewRequest,
  StoreHubDocumentDeleteRequest,
  StoreHubDocumentPurgeRequest,
  StoreHubRecoveryCaseListRequest,
  StoreHubRecoveryCaseGetRequest,
  StoreHubRecoveryCaseDecideRequest,
  StoreHubRecoveryCaseOpenAdminRequest,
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
  StoreHubPayoutReviewRequest,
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
  ProductsEscrowFeePolicyUpdateRequest,
  AdminProductsEscrowFeePolicy,
  AdminProductsSummary,
  AdminProductsData,
  AdminProductReviewResult,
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

export interface AdminApi {
  getSystemInfo(): Promise<SystemInfo>;
  /** @deprecated Use getSession() for full authenticated session validation. */
  getSessionStatus(): Promise<SessionStatus>;
  pingBackend(): Promise<PingBackendResult>;
  openExternal(url: string): Promise<OpenExternalResult>;
  // Updated for Job 2.6.2 Gate 5: admin portal uses employeeId+password
  login(credentials: { portal: 'admin'; employeeId: string; password: string }): Promise<LoginResult>;
  verifyOtp(challengeId: string, code: string): Promise<VerifyOtpResult>;
  getSession(): Promise<SessionResult>;
  logout(): Promise<LogoutResult>;
  // Enrollment-based registration (Job 2.6.2 Gate 4)
  register(fields: {
    employeeId: string;
    credential: string;
    name: string;
    password: string;
    confirmPassword: string;
    birthdate: string;
    age: number;
    sex: 'male' | 'female' | 'other';
    fullAddress: string;
    email?: string;
  }): Promise<RegisterResult>;
  getDashboardOverview(): Promise<AdminOverviewData>;
  listOrders(query?: OrdersListRequest): Promise<AdminOrdersData>;
  updateOrderStatus(req: OrdersUpdateStatusRequest): Promise<AdminOrderUpdateResult>;
  listDisputes(query?: DisputesListRequest): Promise<AdminDisputesData>;
  getDisputeDetail(disputeId: string): Promise<AdminDisputeDetail>;
  updateDisputeStatus(req: DisputesUpdateRequest): Promise<AdminDisputeUpdateResult>;
  listUsers(query?: UsersListRequest): Promise<AdminUsersData>;
  verifyUser(req: UsersVerifyRequest): Promise<AdminUserVerifyResult>;
  updateUserAccountStatus(req: UsersAccountStatusRequest): Promise<AdminUserAccountStatusResult>;
  getAssignment(): Promise<AdminAssignmentData>;
  acceptAssignment(code: string): Promise<AcceptAssignmentResult>;
  listAdminTeamMembers(query?: TeamMembersListRequest): Promise<AdminTeamMembersData>;
  listAdminTeamInvites(query?: TeamInvitesListRequest): Promise<AdminTeamInvitesData>;
  createAdminTeamInvite(request: TeamInviteCreateRequest): Promise<AdminTeamInviteCreateResult>;
  revokeAdminTeamInvite(request: TeamInviteRevokeRequest): Promise<AdminTeamInviteRevokeResult>;
  updateAdminAssignmentStatus(request: AssignmentStatusUpdateRequest): Promise<AdminAssignmentStatusUpdateResult>;
  provisionEnrollment(request: EnrollmentProvisionRequest): Promise<EnrollmentProvisionResult>;
  listEnrollments(query?: EnrollmentListRequest): Promise<EnrollmentListResult>;
  getEnrollment(request: EnrollmentGetRequest): Promise<EnrollmentGetResult>;
  revokeEnrollment(request: EnrollmentRevokeRequest): Promise<EnrollmentRevokeResult>;
  getCaseDocket?(caseType: CaseType, caseId: string): Promise<CaseDocketDto>;
  createRfi?(request: CreateRfiIpcRequest): Promise<RfiDto>;
  listCaseRfis?(caseType: CaseType, caseId: string): Promise<RfiDto[]>;
  getRfi?(rfiId: string): Promise<RfiDto>;
  acknowledgeRfi?(rfiId: string): Promise<RfiDto>;
  respondRfi?(request: RespondRfiIpcRequest): Promise<RfiDto>;
  resolveRfi?(request: ResolveRfiIpcRequest): Promise<RfiDto>;
  rejectRfi?(request: RejectRfiIpcRequest): Promise<RfiDto>;
  cancelRfi?(request: CancelRfiIpcRequest): Promise<RfiDto>;
  createGrant?(request: CreateGrantIpcRequest): Promise<CaseGrantDto>;
  revokeGrant?(request: RevokeGrantIpcRequest): Promise<CaseGrantDto>;
  listCaseGrants?(caseType: CaseType, caseId: string): Promise<CaseGrantDto[]>;
  downloadRfiAttachment?(rfiId: string, attachmentId: string): Promise<CollaborationBinaryResult>;
  downloadCaseEvidence?(caseType: CaseType, caseId: string, evidenceId: string): Promise<CollaborationBinaryResult>;
  uploadRfiRequestAttachment?(request: UploadRfiAttachmentIpcRequest): Promise<RfiAttachmentDto>;
  uploadRfiResponseAttachment?(request: UploadRfiAttachmentIpcRequest): Promise<RfiAttachmentDto>;
  downloadCourierLabel?(caseType: CaseType, caseId: string): Promise<CollaborationBinaryResult>;
  downloadDeliveryProof?(caseType: CaseType, caseId: string): Promise<CollaborationBinaryResult>;
  // Wave-2 — Sellers
  listSellers(query?: SellersListRequest): Promise<AdminSellersData>;
  updateSellerApproval(req: SellersUpdateApprovalRequest): Promise<AdminSellerApprovalResult>;
  recordSellerAction(req: SellersRecordActionRequest): Promise<AdminSellerActionResult>;
  listStoreHubRegistrations?(query?: StoreHubRegistrationListRequest): Promise<AdminStoreHubRegistrationsData>;
  getStoreHubRegistration?(request: StoreHubRegistrationGetRequest): Promise<AdminStoreHubRegistrationDetail>;
  reviewStoreHubRegistration?(request: StoreHubRegistrationReviewRequest): Promise<AdminStoreHubRegistrationReviewResult>;
  provisionStoreHubManager?(request:StoreHubManagerProvisionRequest):Promise<AdminStoreHubManagerProvisionResult>;
  downloadStoreHubRegistrationDocument?(request: StoreHubRegistrationDocumentRequest): Promise<CollaborationBinaryResult>;
  reviewStoreHubDocument?(request: StoreHubDocumentReviewRequest): Promise<AdminStoreHubDocumentReviewResult>;
  deleteStoreHubDocument?(request: StoreHubDocumentDeleteRequest): Promise<AdminStoreHubDocumentDeleteResult>;
  purgeStoreHubDocument?(request: StoreHubDocumentPurgeRequest): Promise<AdminStoreHubDocumentPurgeResult>;
  listStoreHubRecoveryCases?(query?: StoreHubRecoveryCaseListRequest): Promise<AdminStoreHubRecoveryCasesData>;
  getStoreHubRecoveryCase?(request: StoreHubRecoveryCaseGetRequest): Promise<AdminStoreHubRecoveryCaseDetail>;
  decideStoreHubRecoveryCase?(request: StoreHubRecoveryCaseDecideRequest): Promise<AdminStoreHubRecoveryDecisionResult>;
  openAdminStoreHubRecoveryCase?(request: StoreHubRecoveryCaseOpenAdminRequest): Promise<AdminStoreHubRecoveryCaseRecord>;
  listStoreHubPayoutDestinations?(): Promise<AdminStoreHubPayoutDestinationsData>;
  reviewStoreHubPayoutDestination?(request: StoreHubPayoutReviewRequest): Promise<Record<string, unknown>>;
  listStoreHubTransitionCases?(query?: StoreHubTransitionCaseListRequest): Promise<AdminStoreHubTransitionCasesData>;
  getStoreHubTransitionCase?(request: StoreHubTransitionCaseGetRequest): Promise<AdminStoreHubTransitionCaseDetail>;
  createStoreHubTransitionCase?(request: StoreHubTransitionCaseCreateRequest): Promise<AdminStoreHubTransitionMutationResult>;
  decideStoreHubTransitionCase?(request: StoreHubTransitionDecisionRequest): Promise<AdminStoreHubTransitionMutationResult>;
  recuseStoreHubTransitionReviewer?(request: StoreHubTransitionRecusalRequest): Promise<AdminStoreHubTransitionRecusalResult>;
  decideStoreHubTransitionAppeal?(request: StoreHubTransitionDecisionRequest): Promise<AdminStoreHubTransitionMutationResult>;
  getStoreHubTransitionCloseout?(): Promise<AdminStoreHubTransitionCloseoutReport>;
  // Wave-2 — Products
  getProductsSummary(): Promise<AdminProductsSummary>;
  listProducts(query?: ProductsListRequest): Promise<AdminProductsData>;
  reviewProduct(req: ProductsReviewRequest): Promise<AdminProductReviewResult>;
  getProductsEscrowFeePolicy(): Promise<AdminProductsEscrowFeePolicy>;
  updateProductsEscrowFeePolicy(req: ProductsEscrowFeePolicyUpdateRequest): Promise<AdminProductsEscrowFeePolicy>;
  // Wave-2 — Logistics
  getLogisticsSummary(): Promise<AdminLogisticsSummary>;
  updateLogistics(req: LogisticsUpdateRequest): Promise<AdminLogisticsUpdateResult>;
  // Wave-2 — Buyer Support
  getBuyerSupportSummary(): Promise<AdminBuyerSupportSummary>;
  // Wave-2 — Payments & Escrow
  getPaymentsOverview(): Promise<AdminPaymentsOverview>;
  getPaymentsLedger(query?: PaymentsLedgerRequest): Promise<AdminPaymentsLedgerData>;
  getPaymentsSettlements(query?: PaymentsSettlementsRequest): Promise<AdminPaymentsSettlementsData>;
  getPaymentsMonitoring(): Promise<AdminPaymentsMonitoringData>;
  getPaymentsAudit(query?: PaymentsAuditRequest): Promise<AdminPaymentsAuditData>;
  getPaymentsReports(): Promise<AdminPaymentsReportsData>;
  releaseEscrow(req: PaymentsReleaseRequest): Promise<AdminPaymentsActionResult>;
  refundEscrow(req: PaymentsRefundRequest): Promise<AdminPaymentsActionResult>;
  partialRefundEscrow(req: PaymentsPartialRefundRequest): Promise<AdminPaymentsActionResult>;
  freezeEscrow(req: PaymentsFreezeRequest): Promise<AdminPaymentsActionResult>;
  adjustEscrow(req: PaymentsAdjustmentRequest): Promise<AdminPaymentsActionResult>;
}

async function invokeChannel<T>(channel: string, payload?: unknown): Promise<T> {
  const result: IpcResult<T> = await ipcRenderer.invoke(channel, payload);
  if (!result.success) {
    throw new AppError(result.error.code, result.error.message);
  }
  return result.data;
}

const adminApi: AdminApi = {
  getSystemInfo: () => invokeChannel<SystemInfo>(ADMIN_CHANNELS.SYSTEM_INFO),
  getSessionStatus: () => invokeChannel<SessionStatus>(ADMIN_CHANNELS.SESSION_STATUS),
  pingBackend: () => invokeChannel<PingBackendResult>(ADMIN_CHANNELS.PING_BACKEND),
  openExternal: (url: string) =>
    invokeChannel<OpenExternalResult>(ADMIN_CHANNELS.OPEN_EXTERNAL, { url }),
  login: (credentials: { portal: 'admin'; employeeId: string; password: string }) =>
    invokeChannel<LoginResult>(ADMIN_CHANNELS.LOGIN, credentials),
  verifyOtp: (challengeId: string, code: string) =>
    invokeChannel<VerifyOtpResult>(ADMIN_CHANNELS.VERIFY_OTP, { challengeId, code }),
  getSession: () => invokeChannel<SessionResult>(ADMIN_CHANNELS.GET_SESSION),
  logout: () => invokeChannel<LogoutResult>(ADMIN_CHANNELS.LOGOUT),
  // Enrollment-based registration routes to REGISTER_ENROLLMENT (Job 2.6.2 Gate 7)
  // INV-01: token stays in main process; INV-10: validated before saveSession
  register: (fields) => invokeChannel<RegisterResult>(ADMIN_CHANNELS.REGISTER_ENROLLMENT, fields),
  getDashboardOverview: () =>
    invokeChannel<AdminOverviewData>(ADMIN_CHANNELS.DASHBOARD_GET_OVERVIEW),
  listOrders: (query?) =>
    invokeChannel<AdminOrdersData>(ADMIN_CHANNELS.ORDERS_LIST, query),
  updateOrderStatus: (req) =>
    invokeChannel<AdminOrderUpdateResult>(ADMIN_CHANNELS.ORDERS_UPDATE_STATUS, req),
  listDisputes: (query?) =>
    invokeChannel<AdminDisputesData>(ADMIN_CHANNELS.DISPUTES_LIST, query),
  getDisputeDetail: (disputeId) =>
    invokeChannel<AdminDisputeDetail>(ADMIN_CHANNELS.DISPUTES_GET, { disputeId }),
  updateDisputeStatus: (req) =>
    invokeChannel<AdminDisputeUpdateResult>(ADMIN_CHANNELS.DISPUTES_UPDATE, req),
  listUsers: (query?) =>
    invokeChannel<AdminUsersData>(ADMIN_CHANNELS.USERS_LIST, query),
  verifyUser: (req) =>
    invokeChannel<AdminUserVerifyResult>(ADMIN_CHANNELS.USERS_VERIFY, req),
  updateUserAccountStatus: (req) =>
    invokeChannel<AdminUserAccountStatusResult>(ADMIN_CHANNELS.USERS_ACCOUNT_STATUS, req),
  getAssignment: () =>
    invokeChannel<AdminAssignmentData>(ADMIN_CHANNELS.ASSIGNMENT_GET),
  acceptAssignment: (code: string) =>
    invokeChannel<AcceptAssignmentResult>(ADMIN_CHANNELS.ASSIGNMENT_ACCEPT, { code }),
  listAdminTeamMembers: (query?) =>
    invokeChannel<AdminTeamMembersData>(ADMIN_CHANNELS.ADMIN_TEAM_MEMBERS_LIST, query),
  listAdminTeamInvites: (query?) =>
    invokeChannel<AdminTeamInvitesData>(ADMIN_CHANNELS.ADMIN_TEAM_INVITES_LIST, query),
  createAdminTeamInvite: (request) =>
    invokeChannel<AdminTeamInviteCreateResult>(ADMIN_CHANNELS.ADMIN_TEAM_INVITE_CREATE, request),
  revokeAdminTeamInvite: (request) =>
    invokeChannel<AdminTeamInviteRevokeResult>(ADMIN_CHANNELS.ADMIN_TEAM_INVITE_REVOKE, request),
  updateAdminAssignmentStatus: (request) =>
    invokeChannel<AdminAssignmentStatusUpdateResult>(ADMIN_CHANNELS.ADMIN_ASSIGNMENT_STATUS_UPDATE, request),
  provisionEnrollment: (request) =>
    invokeChannel<EnrollmentProvisionResult>(ADMIN_CHANNELS.ENROLLMENT_PROVISION, request),
  listEnrollments: (query) =>
    invokeChannel<EnrollmentListResult>(ADMIN_CHANNELS.ENROLLMENT_LIST, query),
  getEnrollment: (request) =>
    invokeChannel<EnrollmentGetResult>(ADMIN_CHANNELS.ENROLLMENT_GET, request),
  revokeEnrollment: (request) =>
    invokeChannel<EnrollmentRevokeResult>(ADMIN_CHANNELS.ENROLLMENT_REVOKE, request),
  getCaseDocket: (caseType, caseId) =>
    invokeChannel<CaseDocketDto>(ADMIN_CHANNELS.COLLABORATION_GET_CASE_DOCKET, { caseType, caseId }),
  createRfi: (request) => invokeChannel<RfiDto>(ADMIN_CHANNELS.COLLABORATION_CREATE_RFI, request),
  listCaseRfis: (caseType, caseId) =>
    invokeChannel<RfiDto[]>(ADMIN_CHANNELS.COLLABORATION_LIST_CASE_RFIS, { caseType, caseId }),
  getRfi: (rfiId) => invokeChannel<RfiDto>(ADMIN_CHANNELS.COLLABORATION_GET_RFI, { rfiId }),
  acknowledgeRfi: (rfiId) => invokeChannel<RfiDto>(ADMIN_CHANNELS.COLLABORATION_ACKNOWLEDGE_RFI, { rfiId }),
  respondRfi: (request) => invokeChannel<RfiDto>(ADMIN_CHANNELS.COLLABORATION_RESPOND_RFI, request),
  resolveRfi: (request) => invokeChannel<RfiDto>(ADMIN_CHANNELS.COLLABORATION_RESOLVE_RFI, request),
  rejectRfi: (request) => invokeChannel<RfiDto>(ADMIN_CHANNELS.COLLABORATION_REJECT_RFI, request),
  cancelRfi: (request) => invokeChannel<RfiDto>(ADMIN_CHANNELS.COLLABORATION_CANCEL_RFI, request),
  createGrant: (request) => invokeChannel<CaseGrantDto>(ADMIN_CHANNELS.COLLABORATION_CREATE_GRANT, request),
  revokeGrant: (request) => invokeChannel<CaseGrantDto>(ADMIN_CHANNELS.COLLABORATION_REVOKE_GRANT, request),
  listCaseGrants: (caseType, caseId) =>
    invokeChannel<CaseGrantDto[]>(ADMIN_CHANNELS.COLLABORATION_LIST_CASE_GRANTS, { caseType, caseId }),
  downloadRfiAttachment: (rfiId, attachmentId) =>
    invokeChannel<CollaborationBinaryResult>(ADMIN_CHANNELS.COLLABORATION_DOWNLOAD_RFI_ATTACHMENT, { rfiId, attachmentId }),
  downloadCaseEvidence: (caseType, caseId, evidenceId) =>
    invokeChannel<CollaborationBinaryResult>(ADMIN_CHANNELS.COLLABORATION_DOWNLOAD_CASE_EVIDENCE, { caseType, caseId, evidenceId }),
  uploadRfiRequestAttachment: (request) =>
    invokeChannel<RfiAttachmentDto>(ADMIN_CHANNELS.COLLABORATION_UPLOAD_RFI_REQUEST_ATTACHMENT, request),
  uploadRfiResponseAttachment: (request) =>
    invokeChannel<RfiAttachmentDto>(ADMIN_CHANNELS.COLLABORATION_UPLOAD_RFI_RESPONSE_ATTACHMENT, request),
  downloadCourierLabel: (caseType, caseId) =>
    invokeChannel<CollaborationBinaryResult>(ADMIN_CHANNELS.COLLABORATION_DOWNLOAD_COURIER_LABEL, { caseType, caseId }),
  downloadDeliveryProof: (caseType, caseId) =>
    invokeChannel<CollaborationBinaryResult>(ADMIN_CHANNELS.COLLABORATION_DOWNLOAD_DELIVERY_PROOF, { caseType, caseId }),
  // Wave-2 — Sellers
  listSellers: (query?) => invokeChannel<AdminSellersData>(ADMIN_CHANNELS.SELLERS_LIST, query),
  updateSellerApproval: (req) => invokeChannel<AdminSellerApprovalResult>(ADMIN_CHANNELS.SELLERS_UPDATE_APPROVAL, req),
  recordSellerAction: (req) => invokeChannel<AdminSellerActionResult>(ADMIN_CHANNELS.SELLERS_RECORD_ACTION, req),
  listStoreHubRegistrations: (query?) => invokeChannel<AdminStoreHubRegistrationsData>(ADMIN_CHANNELS.STORE_HUB_REGISTRATIONS_LIST, query),
  getStoreHubRegistration: (request) => invokeChannel<AdminStoreHubRegistrationDetail>(ADMIN_CHANNELS.STORE_HUB_REGISTRATION_GET, request),
  reviewStoreHubRegistration: (request) => invokeChannel<AdminStoreHubRegistrationReviewResult>(ADMIN_CHANNELS.STORE_HUB_REGISTRATION_REVIEW, request),
  provisionStoreHubManager: (request) => invokeChannel<AdminStoreHubManagerProvisionResult>(ADMIN_CHANNELS.STORE_HUB_REGISTRATION_PROVISION_MANAGER,request),
  downloadStoreHubRegistrationDocument: (request) => invokeChannel<CollaborationBinaryResult>(ADMIN_CHANNELS.STORE_HUB_REGISTRATION_DOCUMENT, request),
  reviewStoreHubDocument: (request) => invokeChannel<AdminStoreHubDocumentReviewResult>(ADMIN_CHANNELS.STORE_HUB_DOCUMENT_REVIEW, request),
  deleteStoreHubDocument: (request) => invokeChannel<AdminStoreHubDocumentDeleteResult>(ADMIN_CHANNELS.STORE_HUB_DOCUMENT_DELETE, request),
  purgeStoreHubDocument: (request) => invokeChannel<AdminStoreHubDocumentPurgeResult>(ADMIN_CHANNELS.STORE_HUB_DOCUMENT_PURGE, request),
  listStoreHubRecoveryCases: (query?) => invokeChannel<AdminStoreHubRecoveryCasesData>(ADMIN_CHANNELS.STORE_HUB_RECOVERY_CASES_LIST, query),
  getStoreHubRecoveryCase: (request) => invokeChannel<AdminStoreHubRecoveryCaseDetail>(ADMIN_CHANNELS.STORE_HUB_RECOVERY_CASE_GET, request),
  decideStoreHubRecoveryCase: (request) => invokeChannel<AdminStoreHubRecoveryDecisionResult>(ADMIN_CHANNELS.STORE_HUB_RECOVERY_CASE_DECIDE, request),
  openAdminStoreHubRecoveryCase: (request) => invokeChannel<AdminStoreHubRecoveryCaseRecord>(ADMIN_CHANNELS.STORE_HUB_RECOVERY_CASE_OPEN_ADMIN, request),
  listStoreHubPayoutDestinations: () => invokeChannel<AdminStoreHubPayoutDestinationsData>(ADMIN_CHANNELS.STORE_HUB_PAYOUTS_LIST),
  reviewStoreHubPayoutDestination: (request) => invokeChannel<Record<string, unknown>>(ADMIN_CHANNELS.STORE_HUB_PAYOUT_REVIEW, request),
  listStoreHubTransitionCases: (query?) => invokeChannel<AdminStoreHubTransitionCasesData>(ADMIN_CHANNELS.STORE_HUB_TRANSITION_CASES_LIST, query),
  getStoreHubTransitionCase: (request) => invokeChannel<AdminStoreHubTransitionCaseDetail>(ADMIN_CHANNELS.STORE_HUB_TRANSITION_CASE_GET, request),
  createStoreHubTransitionCase: (request) => invokeChannel<AdminStoreHubTransitionMutationResult>(ADMIN_CHANNELS.STORE_HUB_TRANSITION_CASE_CREATE, request),
  decideStoreHubTransitionCase: (request) => invokeChannel<AdminStoreHubTransitionMutationResult>(ADMIN_CHANNELS.STORE_HUB_TRANSITION_PRIMARY_DECIDE, request),
  recuseStoreHubTransitionReviewer: (request) => invokeChannel<AdminStoreHubTransitionRecusalResult>(ADMIN_CHANNELS.STORE_HUB_TRANSITION_RECUSAL, request),
  decideStoreHubTransitionAppeal: (request) => invokeChannel<AdminStoreHubTransitionMutationResult>(ADMIN_CHANNELS.STORE_HUB_TRANSITION_APPEAL_DECIDE, request),
  getStoreHubTransitionCloseout: () => invokeChannel<AdminStoreHubTransitionCloseoutReport>(ADMIN_CHANNELS.STORE_HUB_TRANSITION_CLOSEOUT, {}),
  // Wave-2 — Products
  getProductsSummary: () => invokeChannel<AdminProductsSummary>(ADMIN_CHANNELS.PRODUCTS_SUMMARY),
  listProducts: (query?) => invokeChannel<AdminProductsData>(ADMIN_CHANNELS.PRODUCTS_LIST, query),
  reviewProduct: (req) => invokeChannel<AdminProductReviewResult>(ADMIN_CHANNELS.PRODUCTS_REVIEW, req),
  getProductsEscrowFeePolicy: () => invokeChannel<AdminProductsEscrowFeePolicy>(ADMIN_CHANNELS.PRODUCTS_ESCROW_FEE_POLICY_GET),
  updateProductsEscrowFeePolicy: (req) => invokeChannel<AdminProductsEscrowFeePolicy>(ADMIN_CHANNELS.PRODUCTS_ESCROW_FEE_POLICY_UPDATE, req),
  // Wave-2 — Logistics
  getLogisticsSummary: () => invokeChannel<AdminLogisticsSummary>(ADMIN_CHANNELS.LOGISTICS_SUMMARY),
  updateLogistics: (req) => invokeChannel<AdminLogisticsUpdateResult>(ADMIN_CHANNELS.LOGISTICS_UPDATE, req),
  // Wave-2 — Buyer Support
  getBuyerSupportSummary: () => invokeChannel<AdminBuyerSupportSummary>(ADMIN_CHANNELS.BUYER_SUPPORT_SUMMARY),
  // Wave-2 — Payments & Escrow
  getPaymentsOverview: () => invokeChannel<AdminPaymentsOverview>(ADMIN_CHANNELS.PAYMENTS_OVERVIEW),
  getPaymentsLedger: (query?) => invokeChannel<AdminPaymentsLedgerData>(ADMIN_CHANNELS.PAYMENTS_LEDGER, query),
  getPaymentsSettlements: (query?) => invokeChannel<AdminPaymentsSettlementsData>(ADMIN_CHANNELS.PAYMENTS_SETTLEMENTS, query),
  getPaymentsMonitoring: () => invokeChannel<AdminPaymentsMonitoringData>(ADMIN_CHANNELS.PAYMENTS_MONITORING),
  getPaymentsAudit: (query?) => invokeChannel<AdminPaymentsAuditData>(ADMIN_CHANNELS.PAYMENTS_AUDIT, query),
  getPaymentsReports: () => invokeChannel<AdminPaymentsReportsData>(ADMIN_CHANNELS.PAYMENTS_REPORTS),
  releaseEscrow: (req) => invokeChannel<AdminPaymentsActionResult>(ADMIN_CHANNELS.PAYMENTS_RELEASE, req),
  refundEscrow: (req) => invokeChannel<AdminPaymentsActionResult>(ADMIN_CHANNELS.PAYMENTS_REFUND, req),
  partialRefundEscrow: (req) => invokeChannel<AdminPaymentsActionResult>(ADMIN_CHANNELS.PAYMENTS_PARTIAL_REFUND, req),
  freezeEscrow: (req) => invokeChannel<AdminPaymentsActionResult>(ADMIN_CHANNELS.PAYMENTS_FREEZE, req),
  adjustEscrow: (req) => invokeChannel<AdminPaymentsActionResult>(ADMIN_CHANNELS.PAYMENTS_ADJUSTMENT, req),
};

contextBridge.exposeInMainWorld('adminApi', adminApi);
