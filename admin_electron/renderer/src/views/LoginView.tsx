import React, { useState, useCallback } from 'react';
import type { AdminApi } from '../../../preload/index';
import type { LoginResult } from '../../../shared/ipc-contracts';
import { AppError } from '../../../shared/ipc-contracts';
import { AdminAuthShell } from '../components/auth/AdminAuthShell';
import { PasswordField } from '../components/auth/PasswordField';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';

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
  if (!employeeId.trim()) errors.employeeId = 'Employee ID is required';
  else if (!/^\d{6}$/.test(employeeId)) errors.employeeId = 'Employee ID must be exactly 6 digits';
  if (!password) errors.password = 'Password is required';
  return errors;
}

export const LoginView: React.FC<LoginViewProps> = ({ onAuthenticated, onOtpRequired, onRegister, connectivityWarning }) => {
  const [employeeId, setEmployeeId] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const api = (window as unknown as { adminApi?: AdminApi }).adminApi;

  const handleSubmit = useCallback(async (event: React.FormEvent) => {
    event.preventDefault();
    if (!api) return;
    setServerError(null);
    const fieldErrors = validateFields(employeeId, password);
    setErrors(fieldErrors);
    if (Object.keys(fieldErrors).length > 0) return;

    setIsLoading(true);
    try {
      const result = await api.login({ portal: 'admin', employeeId: employeeId.trim(), password });
      if (result.status === 'OTP_REQUIRED') onOtpRequired(result.challengeId, result.maskedEmail);
      else onAuthenticated(result);
    } catch (error) {
      const appError = error instanceof AppError ? error : null;
      if (appError?.code === 'RATE_LIMITED') setServerError('Too many attempts. Please wait a few minutes before trying again.');
      else if (appError?.code === 'BACKEND_UNAVAILABLE') setServerError('Cannot reach the Home Essential & Tools Admin Portal server. Check your connection and try again.');
      else if (appError?.code === 'INVALID_CREDENTIALS') setServerError('Employee ID or password is incorrect.');
      else setServerError(appError?.message || 'Sign-in failed. Check your credentials and try again.');
    } finally {
      setIsLoading(false);
    }
  }, [api, employeeId, password, onAuthenticated, onOtpRequired]);

  return (
    <AdminAuthShell mode="login" onSwitch={onRegister}>
      <div className="admin-auth-heading">
        <p className="admin-auth-eyebrow">ADMINISTRATOR SIGN IN</p>
        <h1 id="admin-auth-title">Welcome back.</h1>
        <p>Sign in with the credentials assigned to your Admin account.</p>
      </div>

      {connectivityWarning && (
        <div className="admin-auth-alert admin-auth-alert--warning" role="status">
          <span aria-hidden="true">!</span>
          <p>Backend is currently unreachable. Your previous session is preserved. Sign in when connectivity is restored.</p>
        </div>
      )}
      {serverError && (
        <div className="admin-auth-alert admin-auth-alert--error" role="alert" id="login-server-error">
          <span aria-hidden="true">!</span><p>{serverError}</p>
        </div>
      )}

      <form className="admin-auth-form" onSubmit={handleSubmit} noValidate>
        <div className="admin-auth-field">
          <Label htmlFor="login-employee-id">Employee ID<span className="admin-auth-required" aria-hidden="true">*</span></Label>
          <Input
            id="login-employee-id" type="text" inputMode="numeric" maxLength={6} value={employeeId}
            onChange={(event) => {
              setEmployeeId(event.target.value.replace(/\D/g, '').slice(0, 6));
              if (errors.employeeId) setErrors((current) => ({ ...current, employeeId: undefined }));
            }}
            placeholder="Enter your 6-digit Employee ID" autoComplete="username" disabled={isLoading}
            aria-invalid={Boolean(errors.employeeId)}
            aria-describedby={errors.employeeId ? 'login-employee-id-error' : 'login-employee-id-hint'}
          />
          {errors.employeeId
            ? <p id="login-employee-id-error" className="admin-auth-field__error">{errors.employeeId}</p>
            : <p id="login-employee-id-hint" className="admin-auth-field__hint">Six digits assigned through Admin enrollment.</p>}
        </div>

        <PasswordField
          id="login-password" label="Password" value={password}
          onChange={(event) => {
            setPassword(event.target.value);
            if (errors.password) setErrors((current) => ({ ...current, password: undefined }));
          }}
          autoComplete="current-password" error={errors.password} disabled={isLoading}
        />

        <Button id="login-submit-btn" type="submit" className="admin-auth-submit" disabled={isLoading || !api} aria-busy={isLoading}>
          {isLoading ? <><span className="admin-auth-spinner" aria-hidden="true" /> Signing in…</> : <>Sign in to Admin <span aria-hidden="true">→</span></>}
        </Button>
      </form>

      <div className="admin-auth-form-footnote">
        <span>Having trouble accessing your account?</span>
        <span>Contact your Team Leader or Platform Administrator.</span>
      </div>
    </AdminAuthShell>
  );
};
