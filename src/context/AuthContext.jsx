import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { authAPI } from '../services/api';
import { initSocket, disconnectSocket } from '../services/socket';
import {
  clearAuthToken,
  getAuthToken,
  setAuthToken,
  getDeviceToken,
  setDeviceToken,
  clearAllDeviceTokens,
  getUserPortal,
} from '../utils/authSession';

const AuthContext = createContext(null);

function syncSessionSocket(token) {
  initSocket(token);
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [sellerContext, setSellerContext] = useState(null);
  const [storeHubContext, setStoreHubContext] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // ── Bootstrap: verify stored token ─────────────────────
  useEffect(() => {
    const token = getAuthToken();
    if (!token) { setLoading(false); return; }
    authAPI.me()
      .then((data) => {
        // me() returns null when the server responds 401 (stale/revoked token).
        // Clear the token silently without producing a rejected promise — this
        // prevents the browser from logging a console 401 on the login page.
        if (!data) {
          clearAuthToken();
          disconnectSocket();
          setUser(null);
          setSellerContext(null);
          setStoreHubContext(null);
          return;
        }
        setUser(data.user);
        setSellerContext(data.sellerContext ?? null);
        setStoreHubContext(data.storeHubContext ?? null);
        syncSessionSocket(token, data);
      })
      .catch(() => {
        clearAuthToken();
        disconnectSocket();
        setUser(null);
        setSellerContext(null);
        setStoreHubContext(null);
      })
      .finally(() => setLoading(false));
  }, []);

  /**
   * Login callback.
   *
   * Reads any stored device token for the given user+portal and forwards it to
   * the backend.  If the backend recognises the device it returns a session
   * token directly (trustedDevice: true) and OTP is skipped.  The JWT is then
   * stored persistently (localStorage + sessionStorage) so the session survives
   * browser restarts on trusted devices.
   *
   * When OTP is still required the flow is unchanged — data.otpRequired is
   * returned to the caller and the OTP modal is shown.
   */
  const login = useCallback(async (credentials) => {
    setError(null);

    // Look up any saved device token for this user+portal combination.
    // We don't know the userId yet (pre-auth), so we derive a temporary lookup
    // key from the normalised email + portal — see note below. The Store Hub
    // portal participates in trusted-device recognition as well; the token is
    // only an opaque hint and the backend still verifies it server-side against
    // the trusted_devices row for this exact user, so a token belonging to
    // another account or another portal can never be honoured.
    const portal = credentials.portal ?? 'buyer';
    const deviceKey = portal === 'store_hub'
      ? String(credentials.employeeId ?? '').trim().toUpperCase()
      : String(credentials.email ?? '').trim().toLowerCase();
    const storedDeviceToken = getDeviceToken(deviceKey, portal);

    const data = await authAPI.login({
      ...credentials,
      ...(storedDeviceToken ? { deviceToken: storedDeviceToken } : {}),
    });

    if (data.otpRequired) {
      // OTP required — backend did not recognise the device (or no token was sent).
      return data;
    }

    // Backend either recognised the trusted device (data.trustedDevice === true)
    // or the login flow was OTP-less for another reason.  Persist the session:
    // if the device was trusted, keep it in localStorage so the session survives
    // a browser restart.
    const persistent = Boolean(data.trustedDevice);
    setAuthToken(data.token, persistent);
    setUser(data.user);
    setSellerContext(data.sellerContext ?? null);
    setStoreHubContext(data.storeHubContext ?? null);
    syncSessionSocket(data.token, data);
    return data;
  }, []);

  const register = useCallback(async (payload) => {
    setError(null);
    const data = await authAPI.register(payload);
    if (data.otpRequired) {
      return data;
    }
    setAuthToken(data.token);
    setUser(data.user);
    setSellerContext(data.sellerContext ?? null);
    setStoreHubContext(data.storeHubContext ?? null);
    syncSessionSocket(data.token, data);
    return data;
  }, []);

  /**
   * OTP verification callback.
   *
   * After a successful OTP verification the backend may include a `deviceToken`
   * in the response when the user had Remember Me enabled.  We persist that
   * token in localStorage keyed by email+portal so it can be included in the
   * next login request.  The JWT itself is also stored persistently when a
   * device token was issued (trusting this session to survive browser restarts).
   *
   * Note on the lookup key: we use the normalised email rather than the userId
   * because the userId is unavailable at the start of the login() call.  Both
   * sides of the lookup (write here / read in login()) use the same key, so
   * they are consistent.
   */
  const verifyOtp = useCallback(async (payload) => {
    setError(null);
    const data = await authAPI.verifyOtp(payload);
    if (data.token) {
      // Persist the device token if the backend issued one (rememberMe was true).
      if (data.deviceToken && data.user) {
        const portal = data.storeHubContext ? 'store_hub' : getUserPortal(data.user);
        const deviceKey = portal === 'store_hub'
          ? String(data.user.store_hub_employee_id ?? '').trim().toUpperCase()
          : String(data.user.email ?? '').trim().toLowerCase();
        if (deviceKey) setDeviceToken(deviceKey, portal, data.deviceToken);
        // Also persist the JWT in localStorage so a browser restart restores
        // the session on this trusted device.
        setAuthToken(data.token, /* persistent= */ true);
      } else {
        // No device token — normal session stored in sessionStorage only.
        setAuthToken(data.token, /* persistent= */ false);
      }
      setUser(data.user);
      setSellerContext(data.sellerContext ?? null);
      setStoreHubContext(data.storeHubContext ?? null);
      syncSessionSocket(data.token, data);
    }
    return data;
  }, []);

  const resendOtp = useCallback(async (payload) => {
    setError(null);
    return await authAPI.resendOtp(payload);
  }, []);

  /**
   * Logout callback.
   *
   * Normal logout terminates the active session but intentionally keeps the
   * trusted-device token so the user can skip OTP on their next login on this
   * device.  This matches the expected UX: "remember me" should survive a
   * normal logout — only an explicit revocation (password change, reset, or
   * logout-from-all-devices) should clear it.
   *
   * If you want logout to also clear the trusted-device token (stricter
   * policy), swap the `clearAllDeviceTokens()` call below for a targeted
   * `clearDeviceToken(emailKey, portal)` from authSession.js.  The backend
   * already revokes the JWT via its token revocation list, so the device-token
   * key in localStorage is the only client-side artifact.
   */
  const logout = useCallback(async () => {
    try {
      if (getAuthToken()) await authAPI.logout();
    } catch {
      // Local cleanup still runs if the network is unavailable; the server
      // revocation endpoint remains authoritative when it can be reached.
    } finally {
      // Clear the session JWT (both sessionStorage and localStorage copies).
      clearAuthToken();
      // Device tokens intentionally NOT cleared on normal logout —
      // the next login on this trusted device should still skip OTP.
      disconnectSocket();
      setUser(null);
      setSellerContext(null);
      setStoreHubContext(null);
    }
  }, []);

  /**
   * Hard logout: clears session AND all trusted-device tokens in this browser.
   * Use this when the user explicitly requests "sign out of all devices" or
   * after a forced security event (password changed, account locked, etc.).
   */
  const logoutAll = useCallback(async () => {
    try {
      if (getAuthToken()) await authAPI.logout();
    } catch {
      // ignore network errors — local cleanup still runs
    } finally {
      clearAuthToken();
      clearAllDeviceTokens();
      disconnectSocket();
      setUser(null);
      setSellerContext(null);
      setStoreHubContext(null);
    }
  }, []);

  const updateUser = useCallback(async (payload) => {
    const data = await authAPI.updateProfile(payload);
    setUser(data.user);
    return data.user;
  }, []);

  const refreshUser = useCallback(async () => {
    const data = await authAPI.me();
    setUser(data.user);
    setSellerContext(data.sellerContext ?? null);
    setStoreHubContext(data.storeHubContext ?? null);
    return data.user;
  }, []);

  // Handle Google OAuth callback
  const handleGoogleCallback = useCallback(async (token) => {
    setError(null);

    // Store the HET Portal session token for authenticated API calls.
    setAuthToken(token);

    // Fetch user data using the token
    const data = await authAPI.me();
    setUser(data.user);
    setSellerContext(data.sellerContext ?? null);
    setStoreHubContext(data.storeHubContext ?? null);

    // Initialize Socket.IO connection
    syncSessionSocket(token, data);

    return { ...data, token };
  }, []);

  return (
    <AuthContext.Provider value={{
      user,
      sellerContext,
      storeHubContext,
      loading,
      error,
      login,
      register,
      verifyOtp,
      resendOtp,
      logout,
      logoutAll,
      updateUser,
      refreshUser,
      handleGoogleCallback,
      isAuthenticated: !!user
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
};
