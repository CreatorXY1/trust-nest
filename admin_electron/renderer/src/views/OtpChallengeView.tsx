import React, { useState, useCallback, useEffect, useRef } from 'react';
import type { AdminApi } from '../../../preload/index';
import type { AdminUser } from '../../../shared/ipc-contracts';
import { AppError } from '../../../shared/ipc-contracts';

interface OtpChallengeViewProps {
  /** Opaque nonce from the main process. NOT the backend otpSessionId. */
  challengeId: string;
  maskedEmail?: string;
  onAuthenticated: (user: AdminUser) => void;
  onBack: () => void;
}

export const OtpChallengeView: React.FC<OtpChallengeViewProps> = ({
  challengeId,
  maskedEmail,
  onAuthenticated,
  onBack,
}) => {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const api = (window as unknown as { adminApi?: AdminApi }).adminApi;

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!api) return;

      setError(null);

      const trimmed = code.replace(/\s/g, '');
      if (trimmed.length !== 6 || !/^\d{6}$/.test(trimmed)) {
        setError('Please enter the 6-digit verification code.');
        return;
      }

      setIsLoading(true);
      try {
        // The renderer submits challengeId (opaque nonce), NOT the backend otpSessionId
        const result = await api.verifyOtp(challengeId, trimmed);
        onAuthenticated(result.user);
      } catch (err) {
        const appErr = err instanceof AppError ? err : null;
        if (appErr?.code === 'OTP_EXPIRED') {
          setError('This verification session has expired. Please sign in again.');
        } else if (appErr?.code === 'OTP_UNKNOWN_CHALLENGE') {
          setError('Verification session not found. Please sign in again.');
        } else if (appErr?.code === 'RATE_LIMITED') {
          setError('Too many attempts. Please wait before trying again.');
        } else {
          setError(appErr?.message || 'Verification failed. Please check the code and try again.');
        }
        setCode('');
        inputRef.current?.focus();
      } finally {
        setIsLoading(false);
      }
    },
    [api, challengeId, code, onAuthenticated]
  );

  const handleCodeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value.replace(/\D/g, '').slice(0, 6);
    setCode(val);
    if (error) setError(null);
  };

  return (
    <div className="login-container">
      <div className="otp-card">
        <div className="otp-icon" aria-hidden="true">🔐</div>
        <div className="otp-title">2-Step Verification</div>
        <div className="otp-description">
          Enter the 6-digit code sent to{' '}
          {maskedEmail ? (
            <span className="otp-masked-email">{maskedEmail}</span>
          ) : (
            'your company email'
          )}
          .
        </div>

        {error && (
          <div className="alert alert-error" role="alert" id="otp-error">
            <span>✕</span>
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate>
          <input
            id="otp-code-input"
            ref={inputRef}
            type="text"
            inputMode="numeric"
            pattern="\d{6}"
            maxLength={6}
            className="otp-input"
            value={code}
            onChange={handleCodeChange}
            placeholder="000000"
            autoComplete="one-time-code"
            disabled={isLoading}
            aria-label="6-digit verification code"
          />

          <div style={{ height: '16px' }} />

          <button
            id="otp-verify-btn"
            type="submit"
            className={`btn btn-primary btn-full${isLoading ? ' btn-loading' : ''}`}
            disabled={isLoading || code.length !== 6 || !api}
            aria-busy={isLoading}
          >
            {isLoading ? '' : 'Verify Code'}
          </button>
        </form>

        <button
          id="otp-back-btn"
          type="button"
          className="otp-back-link"
          onClick={onBack}
          disabled={isLoading}
        >
          ← Back to Sign In
        </button>
      </div>
    </div>
  );
};
