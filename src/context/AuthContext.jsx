import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { authAPI } from '../services/api';
import { initSocket, disconnectSocket } from '../services/socket';
import { clearAuthToken, getAuthToken, setAuthToken } from '../utils/authSession';

const AuthContext = createContext(null);

function syncSessionSocket(token, data) {
  if (data?.sellerContext?.requiresBusinessSelection) {
    disconnectSocket();
    return;
  }
  initSocket(token);
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [sellerContext, setSellerContext] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // ── Bootstrap: verify stored token ─────────────────────
  useEffect(() => {
    const token = getAuthToken();
    if (!token) { setLoading(false); return; }
    authAPI.me()
      .then((data) => {
        setUser(data.user);
        setSellerContext(data.sellerContext ?? null);
        syncSessionSocket(token, data);
      })
      .catch(() => {
        clearAuthToken();
        disconnectSocket();
        setUser(null);
        setSellerContext(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (credentials) => {
    setError(null);
    const data = await authAPI.login(credentials);
    if (data.otpRequired) {
      return data;
    }
    setAuthToken(data.token);
    setUser(data.user);
    setSellerContext(data.sellerContext ?? null);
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
    syncSessionSocket(data.token, data);
    return data;
  }, []);

  const verifyOtp = useCallback(async (payload) => {
    setError(null);
    const data = await authAPI.verifyOtp(payload);
    if (data.token) {
      setAuthToken(data.token);
      setUser(data.user);
      setSellerContext(data.sellerContext ?? null);
      syncSessionSocket(data.token, data);
    }
    return data;
  }, []);

  const resendOtp = useCallback(async (payload) => {
    setError(null);
    return await authAPI.resendOtp(payload);
  }, []);

  const logout = useCallback(async () => {
    try {
      if (getAuthToken()) await authAPI.logout();
    } catch {
      // Local cleanup still runs if the network is unavailable; the server
      // revocation endpoint remains authoritative when it can be reached.
    } finally {
      clearAuthToken();
      disconnectSocket();
      setUser(null);
      setSellerContext(null);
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
    return data.user;
  }, []);

  // Handle Google OAuth callback
  const handleGoogleCallback = useCallback(async (token) => {
    setError(null);

    // Store the TrustNest session token for authenticated API calls.
    setAuthToken(token);

    // Fetch user data using the token
    const data = await authAPI.me();
    setUser(data.user);
    setSellerContext(data.sellerContext ?? null);

    // Initialize Socket.IO connection
    syncSessionSocket(token, data);

    return { ...data, token };
  }, []);

  const selectSellerBusiness = useCallback(async (businessId) => {
    setError(null);
    const data = await authAPI.selectSellerBusiness(businessId);
    setAuthToken(data.token);
    setUser(data.user);
    setSellerContext(data.sellerContext ?? null);
    syncSessionSocket(data.token, data);
    return data;
  }, []);

  return (
    <AuthContext.Provider value={{
      user,
      sellerContext,
      loading,
      error,
      login,
      register,
      verifyOtp,
      resendOtp,
      logout,
      updateUser,
      refreshUser,
      handleGoogleCallback,
      selectSellerBusiness,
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
