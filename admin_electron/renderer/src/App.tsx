import React, { useEffect, useState, useCallback } from 'react';
import type { AdminApi } from '../../preload/index';
import type { AdminUser, LoginResult } from '../../shared/ipc-contracts';
import { SplashScreen } from './views/SplashScreen';
import { LoginView } from './views/LoginView';
import { OtpChallengeView } from './views/OtpChallengeView';
import { RegisterModal } from './views/RegisterModal';
import { AdminShell } from './views/AdminShell';
import { AssignmentRequiredView } from './views/AssignmentRequiredView';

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
  | { view: 'ASSIGNMENT_REQUIRED'; user: AdminUser }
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
        } else if (
          (result.reason === 'ASSIGNMENT_REQUIRED' || result.reason === 'ASSIGNMENT_SUSPENDED' || result.reason === 'ASSIGNMENT_REVOKED') &&
          result.user
        ) {
          setViewState({ view: 'ASSIGNMENT_REQUIRED', user: result.user });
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
  const handleAuthenticated = useCallback(
    (result: LoginResult & { status: 'AUTHENTICATED' | 'ASSIGNMENT_REQUIRED' }) => {
      if (
        result.status === 'ASSIGNMENT_REQUIRED' ||
        (result.user.assignmentContext &&
          result.user.assignmentContext.assignmentStatus !== 'ACTIVE')
      ) {
        setViewState({ view: 'ASSIGNMENT_REQUIRED', user: result.user });
      } else {
        setViewState({ view: 'ADMIN_SHELL', user: result.user });
      }
    },
    []
  );

  const handleOtpRequired = useCallback((challengeId: string, maskedEmail?: string) => {
    setViewState({ view: 'OTP_CHALLENGE', challengeId, maskedEmail });
  }, []);

  const handleOtpAuthenticated = useCallback((user: AdminUser) => {
    if (user.assignmentContext && user.assignmentContext.assignmentStatus !== 'ACTIVE') {
      setViewState({ view: 'ASSIGNMENT_REQUIRED', user });
    } else {
      setViewState({ view: 'ADMIN_SHELL', user });
    }
  }, []);

  const handleOtpBack = useCallback(() => {
    setViewState({ view: 'LOGIN' });
  }, []);

  const handleRegister = useCallback(() => {
    setViewState({ view: 'REGISTER' });
  }, []);

  const handleRegistered = useCallback((user: AdminUser) => {
    if (user.assignmentContext && user.assignmentContext.assignmentStatus !== 'ACTIVE') {
      setViewState({ view: 'ASSIGNMENT_REQUIRED', user });
    } else {
      setViewState({ view: 'ADMIN_SHELL', user });
    }
  }, []);

  const handleRegisterCancel = useCallback(() => {
    setViewState({ view: 'LOGIN' });
  }, []);

  const handleLogout = useCallback(() => {
    setViewState({ view: 'LOGIN' });
  }, []);

  const handleAssigned = useCallback(async () => {
    if (!api) return;
    try {
      const sessionRes = await api.getSession();
      if (sessionRes.authenticated) {
        setViewState({ view: 'ADMIN_SHELL', user: sessionRes.user });
      } else if (
        (sessionRes.reason === 'ASSIGNMENT_REQUIRED' || sessionRes.reason === 'ASSIGNMENT_SUSPENDED' || sessionRes.reason === 'ASSIGNMENT_REVOKED') &&
        sessionRes.user
      ) {
        setViewState({ view: 'ASSIGNMENT_REQUIRED', user: sessionRes.user });
      }
    } catch {
      // fallback
    }
  }, [api]);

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

    case 'ASSIGNMENT_REQUIRED':
      return (
        <AssignmentRequiredView
          user={viewState.user}
          onAssigned={handleAssigned}
          onLogout={handleLogout}
        />
      );

    case 'ADMIN_SHELL':
      return (
        <AdminShell
          user={viewState.user}
          onLogout={handleLogout}
          onAssignmentRequired={(user) => setViewState({ view: 'ASSIGNMENT_REQUIRED', user })}
          connectivityWarning={viewState.connectivityWarning}
        />
      );
  }
};
