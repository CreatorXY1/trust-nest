import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { authAPI } from '../services/api';
import { initSocket, disconnectSocket } from '../services/socket';
import { clearAuthToken, getAuthToken, setAuthToken } from '../utils/authSession';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // ── Bootstrap: verify stored token ─────────────────────
  useEffect(() => {
    const token = getAuthToken();
    if (!token) { setLoading(false); return; }
    authAPI.me()
      .then((data) => {
        setUser(data.user);
        initSocket(token);
      })
      .catch(() => {
        clearAuthToken();
        disconnectSocket();
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (credentials) => {
    setError(null);
    const data = await authAPI.login(credentials);
    setAuthToken(data.token);
    setUser(data.user);
    initSocket(data.token);
    return data.user;
  }, []);

  const register = useCallback(async (payload) => {
    setError(null);
    const data = await authAPI.register(payload);
    setAuthToken(data.token);
    setUser(data.user);
    initSocket(data.token);
    return data.user;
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

    // Initialize Socket.IO connection
    initSocket(token);

    return data.user;
  }, []);

  return (
    <AuthContext.Provider value={{
      user,
      loading,
      error,
      login,
      register,
      logout,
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
