import React, { useEffect, useState, useCallback } from 'react';
import type { AdminApi } from '../../preload/index';
import type { AdminUser, LoginResult } from '../../shared/ipc-contracts';
import { SplashScreen } from './views/SplashScreen';
import { LoginView } from './views/LoginView';
import { OtpChallengeView } from './views/OtpChallengeView';
import { RegisterModal } from './views/RegisterModal';
import { AdminShell } from './views/AdminShell';

// ── Window type declaration ──────────────────────────────────────────────────
declare global {
  interface Window {
    adminApi?: AdminApi;
  }
}

// ── View State Machine ───────────────────────────────────────────────────────
type ViewState =
  | { view: 'CHECKING_SESSION' }
  | { view: 'LOGIN'; connectivityWarning?: boolean }
  | {
      view: 'OTP_CHALLENGE';
      challengeId: string;
      maskedEmail?: string;
    }
  | { view: 'REGISTER' }
  | { view: 'ADMIN_SHELL'; user: AdminUser; connectivityWarning?: boolean };

// ── App Component ────────────────────────────────────────────────────────────
export const App: React.FC = () => {
  const [viewState, setViewState] = useState<ViewState>({ view: 'CHECKING_SESSION' });

  const api = window.adminApi;

  // ── Startup: validate stored session via /api/auth/me ─────────────────────
  useEffect(() => {
    if (!api) {
      setViewState({ view: 'LOGIN' });
      return;
    }

    api
      .getSession()
      .then((result) => {
        if (result.authenticated) {
          setViewState({ view: 'ADMIN_SHELL', user: result.user });
        } else if (result.reason === 'BACKEND_UNAVAILABLE') {
          // INV-07: Backend unavailable does NOT destroy credential.
          // INV-08: Backend failure does NOT unlock AdminShell.
          // Show login with connectivity warning so the admin knows the situation.
          setViewState({ view: 'LOGIN', connectivityWarning: true });
        } else {
          // NO_SESSION, SESSION_INVALID, STORAGE_UNAVAILABLE — require fresh login
          setViewState({ view: 'LOGIN' });
        }
      })
      .catch(() => {
        setViewState({ view: 'LOGIN' });
      });
  }, [api]);

  // ── Login success handlers ─────────────────────────────────────────────────
  const handleAuthenticated = useCallback((result: LoginResult & { status: 'AUTHENTICATED' }) => {
    setViewState({ view: 'ADMIN_SHELL', user: result.user });
  }, []);

  const handleOtpRequired = useCallback((challengeId: string, maskedEmail?: string) => {
    setViewState({ view: 'OTP_CHALLENGE', challengeId, maskedEmail });
  }, []);

  const handleOtpAuthenticated = useCallback((user: AdminUser) => {
    setViewState({ view: 'ADMIN_SHELL', user });
  }, []);

  const handleOtpBack = useCallback(() => {
    setViewState({ view: 'LOGIN' });
  }, []);

  const handleRegister = useCallback(() => {
    setViewState({ view: 'REGISTER' });
  }, []);

  const handleRegistered = useCallback((user: AdminUser) => {
    setViewState({ view: 'ADMIN_SHELL', user });
  }, []);

  const handleRegisterCancel = useCallback(() => {
    setViewState({ view: 'LOGIN' });
  }, []);

  const handleLogout = useCallback(() => {
    setViewState({ view: 'LOGIN' });
  }, []);

  // ── Render ────────────────────────────────────────────────────────────────
  switch (viewState.view) {
    case 'CHECKING_SESSION':
      return <SplashScreen />;

    case 'LOGIN':
      return (
        <LoginView
          onAuthenticated={handleAuthenticated}
          onOtpRequired={handleOtpRequired}
          onRegister={handleRegister}
          connectivityWarning={viewState.connectivityWarning}
        />
      );

    case 'OTP_CHALLENGE':
      return (
        <OtpChallengeView
          challengeId={viewState.challengeId}
          maskedEmail={viewState.maskedEmail}
          onAuthenticated={handleOtpAuthenticated}
          onBack={handleOtpBack}
        />
      );

    case 'REGISTER':
      return (
        <>
          {/* Login is behind the modal */}
          <LoginView
            onAuthenticated={handleAuthenticated}
            onOtpRequired={handleOtpRequired}
            onRegister={handleRegister}
          />
          <RegisterModal onRegistered={handleRegistered} onCancel={handleRegisterCancel} />
        </>
      );

    case 'ADMIN_SHELL':
      return (
        <AdminShell
          user={viewState.user}
          onLogout={handleLogout}
          connectivityWarning={viewState.connectivityWarning}
        />
      );
  }
};
