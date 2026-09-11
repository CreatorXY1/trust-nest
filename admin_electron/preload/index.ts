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
  AppError,
} from '../shared/ipc-contracts';

// ── Typed API exposed to the renderer ───────────────────────────────────────

export interface AdminApi {
  // Job 2.2 — Infrastructure (preserved)
  getSystemInfo(): Promise<SystemInfo>;
  /** @deprecated Use getSession() for full authenticated session validation. */
  getSessionStatus(): Promise<SessionStatus>;
  pingBackend(): Promise<PingBackendResult>;
  openExternal(url: string): Promise<OpenExternalResult>;

  // Job 2.4 — Authentication
  /**
   * Authenticates with email and password.
   * Returns AUTHENTICATED (with user) or OTP_REQUIRED (with opaque challengeId).
   * NEVER returns a JWT — token is handled exclusively in the main process.
   */
  login(email: string, password: string): Promise<LoginResult>;

  /**
   * Verifies an OTP code for a pending challenge.
   * challengeId is the opaque nonce returned by login() — NOT the backend otpSessionId.
   * NEVER returns a JWT.
   */
  verifyOtp(challengeId: string, code: string): Promise<VerifyOtpResult>;

  /**
   * Validates the stored session against the backend /api/auth/me.
   * Returns { authenticated: true, user } ONLY after successful backend validation.
   * A locally stored token is only a credential candidate, not proof of auth.
   */
  getSession(): Promise<SessionResult>;

  /**
   * Revokes backend session and destroys local encrypted credential.
   * Always succeeds locally even if the backend call fails.
   */
  logout(): Promise<LogoutResult>;

  /**
   * Registers a new admin using a pre-issued invite code.
   * NEVER returns a JWT.
   */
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
}

// ── IPC helper ───────────────────────────────────────────────────────────────

async function invokeChannel<T>(channel: string, payload?: unknown): Promise<T> {
  const result: IpcResult<T> = await ipcRenderer.invoke(channel, payload);
  if (!result.success) {
    throw new AppError(result.error.code, result.error.message);
  }
  return result.data;
}

// ── Concrete adminApi implementation ─────────────────────────────────────────

const adminApi: AdminApi = {
  // Job 2.2 (preserved)
  getSystemInfo: () => invokeChannel<SystemInfo>(ADMIN_CHANNELS.SYSTEM_INFO),
  getSessionStatus: () => invokeChannel<SessionStatus>(ADMIN_CHANNELS.SESSION_STATUS),
  pingBackend: () => invokeChannel<PingBackendResult>(ADMIN_CHANNELS.PING_BACKEND),
  openExternal: (url: string) =>
    invokeChannel<OpenExternalResult>(ADMIN_CHANNELS.OPEN_EXTERNAL, { url }),

  // Job 2.4 auth
  login: (email: string, password: string) =>
    invokeChannel<LoginResult>(ADMIN_CHANNELS.LOGIN, { email, password }),

  verifyOtp: (challengeId: string, code: string) =>
    invokeChannel<VerifyOtpResult>(ADMIN_CHANNELS.VERIFY_OTP, { challengeId, code }),

  getSession: () => invokeChannel<SessionResult>(ADMIN_CHANNELS.GET_SESSION),

  logout: () => invokeChannel<LogoutResult>(ADMIN_CHANNELS.LOGOUT),

  register: (fields) => invokeChannel<RegisterResult>(ADMIN_CHANNELS.REGISTER, fields),
};

// Expose strictly the typed adminApi interface to the Renderer isolated context.
// No filesystem, no token, no apiClient, no safeStorage is exposed.
contextBridge.exposeInMainWorld('adminApi', adminApi);
