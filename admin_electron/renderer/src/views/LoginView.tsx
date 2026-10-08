import React, { useState, useCallback } from 'react';
import type { AdminApi } from '../../../preload/index';
import type { LoginResult } from '../../../shared/ipc-contracts';
import { AppError } from '../../../shared/ipc-contracts';

interface LoginViewProps {
  onAuthenticated: (user: LoginResult & { status: 'AUTHENTICATED' | 'ASSIGNMENT_REQUIRED' }) => void;
  onOtpRequired: (challengeId: string, maskedEmail?: string) => void;
  onRegister: () => void;
  connectivityWarning?: boolean;
}

interface FieldErrors {
  employeeId?: string;
  password?: string;
}

function validateFields(employeeId: string, password: string): FieldErrors {
  const errors: FieldErrors = {};
  if (!employeeId.trim()) {
    errors.employeeId = 'Employee ID is required';
  } else if (!/^\d{6}$/.test(employeeId)) {
    errors.employeeId = 'Employee ID must be exactly 6 digits';
  }
  if (!password) {
    errors.password = 'Password is required';
  }
  return errors;
}

export const LoginView: React.FC<LoginViewProps> = ({
  onAuthenticated,
  onOtpRequired,
  onRegister,
  connectivityWarning,
}) => {
  const [employeeId, setEmployeeId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const api = (window as unknown as { adminApi?: AdminApi }).adminApi;

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!api) return;

      setServerError(null);
      const fieldErrors = validateFields(employeeId, password);
      setErrors(fieldErrors);
      if (Object.keys(fieldErrors).length > 0) return;

      setIsLoading(true);
      try {
        const result = await api.login({ portal: 'admin', employeeId: employeeId.trim(), password });

        if (result.status === 'OTP_REQUIRED') {
          onOtpRequired(result.challengeId, result.maskedEmail);
        } else {
          onAuthenticated(result);
        }
      } catch (err) {
        const appErr = err instanceof AppError ? err : null;
        if (appErr?.code === 'RATE_LIMITED') {
          setServerError('Too many attempts. Please wait a few minutes before trying again.');
        } else if (appErr?.code === 'BACKEND_UNAVAILABLE') {
          setServerError('Cannot reach the TrustNest server. Check your connection and try again.');
        } else if (appErr?.code === 'INVALID_CREDENTIALS') {
          setServerError('Employee ID or password is incorrect.');
        } else {
          setServerError(
            appErr?.message || 'Sign-in failed. Check your credentials and try again.'
          );
        }
      } finally {
        setIsLoading(false);
      }
    },
    [api, employeeId, password, onAuthenticated, onOtpRequired]
  );

  return (
    <div className="login-container">
      <div className="login-card">
        <div className="login-header">
          <div className="login-wordmark">TrustNest</div>
          <div className="login-tagline">Admin Control Center</div>
        </div>

        <div className="login-divider" />

        {connectivityWarning && (
          <div className="alert alert-warning" role="alert">
            <span>⚠</span>
            <span>
              Backend is currently unreachable. Your previous session is preserved. Sign in when
              connectivity is restored.
            </span>
          </div>
        )}

        {serverError && (
          <div className="alert alert-error" role="alert" id="login-server-error">
            <span>✕</span>
            <span>{serverError}</span>
          </div>
        )}

        <form className="login-form" onSubmit={handleSubmit} noValidate>
          <div className="form-group">
            <label className="form-label" htmlFor="login-employee-id">
              Employee ID <span className="required">*</span>
            </label>
            <input
              id="login-employee-id"
              type="text"
              inputMode="numeric"
              maxLength={6}
              className={`input-field${errors.employeeId ? ' error' : ''}`}
              value={employeeId}
              onChange={(e) => {
                setEmployeeId(e.target.value.replace(/\D/g, '').slice(0, 6));
                if (errors.employeeId) setErrors((prev) => ({ ...prev, employeeId: undefined }));
              }}
              placeholder="123456"
              autoComplete="username"
              disabled={isLoading}
            />
            {errors.employeeId && (
              <span className="form-error" role="alert">
                {errors.employeeId}
              </span>
            )}
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="login-password">
              Password <span className="required">*</span>
            </label>
            <div className="input-wrapper">
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                className={`input-field${errors.password ? ' error' : ''}`}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (errors.password) setErrors((prev) => ({ ...prev, password: undefined }));
                }}
                placeholder="••••••••••"
                autoComplete="current-password"
                disabled={isLoading}
              />
              <button
                type="button"
                className="input-toggle-btn"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                tabIndex={-1}
              >
                {showPassword ? '🙈' : '👁'}
              </button>
            </div>
            {errors.password && (
              <span className="form-error" role="alert">
                {errors.password}
              </span>
            )}
          </div>

          <button
            id="login-submit-btn"
            type="submit"
            className={`btn btn-primary btn-full${isLoading ? ' btn-loading' : ''}`}
            disabled={isLoading || !api}
            aria-busy={isLoading}
          >
            {isLoading ? '' : 'Sign In'}
          </button>
        </form>

        <div className="login-footer-actions">
          <button
            id="login-register-link"
            type="button"
            className="login-register-link"
            onClick={onRegister}
            disabled={isLoading}
          >
            Register with Enrollment Credential
          </button>
        </div>
      </div>
    </div>
  );
};
