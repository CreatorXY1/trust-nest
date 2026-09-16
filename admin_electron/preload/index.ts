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
  AdminAssignmentData,
  AcceptAssignmentResult,
  OrdersListRequest,
  OrdersUpdateStatusRequest,
  DisputesListRequest,
  DisputesUpdateRequest,
  UsersListRequest,
  UsersVerifyRequest,
  AppError,
} from '../shared/ipc-contracts';

export interface AdminApi {
  getSystemInfo(): Promise<SystemInfo>;
  /** @deprecated Use getSession() for full authenticated session validation. */
  getSessionStatus(): Promise<SessionStatus>;
  pingBackend(): Promise<PingBackendResult>;
  openExternal(url: string): Promise<OpenExternalResult>;
  login(email: string, password: string): Promise<LoginResult>;
  verifyOtp(challengeId: string, code: string): Promise<VerifyOtpResult>;
  getSession(): Promise<SessionResult>;
  logout(): Promise<LogoutResult>;
  register(fields: {
    name: string;
    email: string;
    password: string;
    inviteCode: string;
    employeeId: string;
    birthdate: string;
    age: number;
    sex: 'male' | 'female' | 'other';
    fullAddress: string;
  }): Promise<RegisterResult>;
  getDashboardOverview(): Promise<AdminOverviewData>;
  listOrders(query?: OrdersListRequest): Promise<AdminOrdersData>;
  updateOrderStatus(req: OrdersUpdateStatusRequest): Promise<AdminOrderUpdateResult>;
  listDisputes(query?: DisputesListRequest): Promise<AdminDisputesData>;
  getDisputeDetail(disputeId: string): Promise<AdminDisputeDetail>;
  updateDisputeStatus(req: DisputesUpdateRequest): Promise<AdminDisputeUpdateResult>;
  listUsers(query?: UsersListRequest): Promise<AdminUsersData>;
  verifyUser(req: UsersVerifyRequest): Promise<AdminUserVerifyResult>;
  getAssignment(): Promise<AdminAssignmentData>;
  acceptAssignment(code: string): Promise<AcceptAssignmentResult>;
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
  login: (email: string, password: string) =>
    invokeChannel<LoginResult>(ADMIN_CHANNELS.LOGIN, { email, password }),
  verifyOtp: (challengeId: string, code: string) =>
    invokeChannel<VerifyOtpResult>(ADMIN_CHANNELS.VERIFY_OTP, { challengeId, code }),
  getSession: () => invokeChannel<SessionResult>(ADMIN_CHANNELS.GET_SESSION),
  logout: () => invokeChannel<LogoutResult>(ADMIN_CHANNELS.LOGOUT),
  register: (fields) => invokeChannel<RegisterResult>(ADMIN_CHANNELS.REGISTER, fields),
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
  getAssignment: () =>
    invokeChannel<AdminAssignmentData>(ADMIN_CHANNELS.ASSIGNMENT_GET),
  acceptAssignment: (code: string) =>
    invokeChannel<AcceptAssignmentResult>(ADMIN_CHANNELS.ASSIGNMENT_ACCEPT, { code }),
};

contextBridge.exposeInMainWorld('adminApi', adminApi);
