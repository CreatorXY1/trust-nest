import { useState, useEffect, useRef, useCallback } from 'react';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import Spinner from '../ui/Spinner';
import '../../styles/otp-verification-modal.css';

const OTP_EXPIRES_IN_SECONDS = 5 * 60;

export default function OtpVerificationModal({
  isOpen,
  onClose,
  otpSessionId,
  maskedEmail,
  expiresIn = OTP_EXPIRES_IN_SECONDS,
  onVerify,
  onResend,
  title = 'Verify Your Email',
  subtitle,
  className = '',
}) {
  const [digits, setDigits] = useState(['', '', '', '', '', '']);
  const [timeLeft, setTimeLeft] = useState(expiresIn);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);
  const [cooldown, setCooldown] = useState(false);
  // After an incorrect code the backend locks further verification for ~5
  // minutes (lockedUntil epoch ms). While active, digit entry and Verify are
  // disabled and a live countdown tells the user to wait.
  const [lockUntil, setLockUntil] = useState(null);
  const [lockSecondsLeft, setLockSecondsLeft] = useState(0);

  const inputRefs = useRef([]);

  // Reset state when modal opens
  useEffect(() => {
    if (isOpen) {
      setDigits(['', '', '', '', '', '']);
      setTimeLeft(expiresIn);
      setError(null);
      setSuccessMessage(null);
      setCooldown(false);
      setLockUntil(null);
      setLockSecondsLeft(0);
      setTimeout(() => {
        inputRefs.current[0]?.focus();
      }, 100);
    }
  }, [isOpen, expiresIn, otpSessionId]);

  // Countdown timer
  useEffect(() => {
    if (!isOpen || timeLeft <= 0) return;
    const timer = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [isOpen, timeLeft]);

  // Lock countdown — re-enables OTP entry the moment the wait period lapses so
  // the user can immediately try the code that was emailed to them.
  useEffect(() => {
    if (!isOpen || !lockUntil) {
      setLockSecondsLeft(0);
      return;
    }
    const update = () => {
      const remaining = Math.ceil((lockUntil - Date.now()) / 1000);
      if (remaining <= 0) {
        setLockSecondsLeft(0);
        setLockUntil(null);
        setError(null);
      } else {
        setLockSecondsLeft(remaining);
      }
    };
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [isOpen, lockUntil]);

  const handleDigitChange = (index, value) => {
    setError(null);
    const cleaned = value.replace(/\D/g, '');
    if (!cleaned) {
      const next = [...digits];
      next[index] = '';
      setDigits(next);
      return;
    }

    // Handle single digit input
    if (cleaned.length === 1) {
      const next = [...digits];
      next[index] = cleaned;
      setDigits(next);
      if (index < 5) {
        inputRefs.current[index + 1]?.focus();
      }
      return;
    }

    // Handle paste across inputs
    const chars = cleaned.slice(0, 6).split('');
    const next = [...digits];
    for (let i = 0; i < chars.length; i++) {
      if (index + i < 6) {
        next[index + i] = chars[i];
      }
    }
    setDigits(next);
    const nextFocusIndex = Math.min(index + chars.length, 5);
    inputRefs.current[nextFocusIndex]?.focus();
  };

  const handleKeyDown = (index, e) => {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const handlePaste = (e) => {
    e.preventDefault();
    const pasteData = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasteData) return;
    const next = ['', '', '', '', '', ''];
    for (let i = 0; i < pasteData.length; i++) {
      next[i] = pasteData[i];
    }
    setDigits(next);
    const nextFocusIndex = Math.min(pasteData.length, 5);
    inputRefs.current[nextFocusIndex]?.focus();
  };

  const code = digits.join('');
  const isComplete = code.length === 6;

  const handleVerify = useCallback(async () => {
    if (!isComplete || isVerifying) return;
    if (timeLeft <= 0) {
      setError('Verification code has expired. Please request a new code.');
      return;
    }
    if (lockSecondsLeft > 0) {
      setError(`Too many incorrect attempts. Please try again in ${formatTimer(lockSecondsLeft)} with the code sent to your email.`);
      return;
    }

    setIsVerifying(true);
    setError(null);
    try {
      await onVerify({ otpSessionId, code });
    } catch (err) {
      // The backend signals an entry lock after an incorrect attempt via a 429
      // (during an active lock) or via lockedUntil in the error payload (set the
      // moment the first wrong code is submitted). Either way the UI must block
      // further entry and show a 5-minute countdown.
      const details = err?.payload ?? {};
      if (err?.status === 429 || details?.lockedUntil) {
        const lockedMillis = Number(details?.lockedUntil) || (
          Date.now() + (Number(details?.retryAfterSeconds) || OTP_EXPIRES_IN_SECONDS) * 1000
        );
        const isFreshLock = !lockUntil || lockedMillis > lockUntil;
        setLockUntil(lockedMillis);
        if (isFreshLock) {
          // The backend extends the session past the lock (expiresAt = lockedUntil
          // + a fresh 5-minute window) so the SAME emailed code stays valid once
          // the wait ends. Mirror that in the visible countdown so the code does
          // not appear expired right when entry is re-enabled.
          setTimeLeft((Number(details?.retryAfterSeconds) || OTP_EXPIRES_IN_SECONDS) + OTP_EXPIRES_IN_SECONDS);
        }
        setError(err?.message || 'Too many incorrect verification attempts. Please wait 5 minutes before trying again.');
      } else {
        setError(err?.message || 'Invalid verification code. Please try again.');
        setDigits(['', '', '', '', '', '']);
        inputRefs.current[0]?.focus();
      }
    } finally {
      setIsVerifying(false);
    }
  }, [code, isComplete, isVerifying, lockSecondsLeft, lockUntil, onVerify, otpSessionId, timeLeft]);

  const handleResend = async () => {
    if (isResending || cooldown) return;
    setIsResending(true);
    setError(null);
    setSuccessMessage(null);
    try {
      const res = await onResend({ otpSessionId });
      setTimeLeft(res?.expiresIn || OTP_EXPIRES_IN_SECONDS);
      setDigits(['', '', '', '', '', '']);
      setSuccessMessage('A new 6-digit code has been sent to your email.');
      inputRefs.current[0]?.focus();
    } catch (err) {
      if (err?.status === 429 || err?.message?.includes('too many') || err?.message?.includes('wait')) {
        setCooldown(true);
        setError('You have reached the maximum resend limit. Please wait 5 minutes before trying again.');
      } else {
        setError(err?.message || 'Failed to resend verification code. Please try again.');
      }
    } finally {
      setIsResending(false);
    }
  };

  const formatTimer = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={isVerifying ? undefined : onClose}
      title={title}
      size="sm"
      className={className}
    >
      <div className="space-y-6 pt-2">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          {subtitle || (
            <>
              Enter the 6-digit verification code sent to{' '}
              <span className="font-semibold text-slate-900 dark:text-white">{maskedEmail}</span>.
            </>
          )}
        </p>

        {error && (
          <div className="p-3 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800/40 rounded-lg text-sm text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {successMessage && (
          <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/40 rounded-lg text-sm text-emerald-700 dark:text-emerald-300">
            {successMessage}
          </div>
        )}

        {/* 6-Digit PIN input boxes */}
        <div className="flex justify-center gap-2 sm:gap-3" onPaste={handlePaste}>
          {digits.map((digit, idx) => (
            <input
              key={idx}
              ref={(el) => (inputRefs.current[idx] = el)}
              type="text"
              inputMode="numeric"
              maxLength={1}
              value={digit}
              disabled={isVerifying || lockSecondsLeft > 0}
              onChange={(e) => handleDigitChange(idx, e.target.value)}
              onKeyDown={(e) => handleKeyDown(idx, e)}
              aria-disabled={lockSecondsLeft > 0}
              className={`w-11 h-13 sm:w-12 sm:h-14 text-center text-2xl font-bold rounded-lg border focus:outline-none focus:ring-2 transition-all ${timeLeft === 0
                  ? 'border-red-300 dark:border-red-700 bg-red-50/50 dark:bg-red-950/20 text-slate-400'
                  : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:border-brand-500 focus:ring-brand-500/20'
                }`}
            />
          ))}
        </div>

        {/* Countdown & Status */}
        <div className="flex items-center justify-between text-xs sm:text-sm">
          {lockSecondsLeft > 0 ? (
            <span className="text-red-600 dark:text-red-400 font-medium flex items-center gap-1.5">
              <span className="inline-block w-2 h-2 rounded-full bg-red-500 animate-pulse"></span>
              Try again in: <strong className="font-mono">{formatTimer(lockSecondsLeft)}</strong>
            </span>
          ) : timeLeft > 0 ? (
            <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <span className="inline-block w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
              Code expires in: <strong className="text-slate-700 dark:text-slate-200 font-mono">{formatTimer(timeLeft)}</strong>
            </span>
          ) : (
            <span className="text-red-600 dark:text-red-400 font-medium">
              Code expired. Please request a new code.
            </span>
          )}

          <button
            type="button"
            onClick={handleResend}
            disabled={isResending || cooldown || (timeLeft > 0 && timeLeft < 55) || lockSecondsLeft > 0}
            className="store-hub-otp-resend hover:underline font-medium disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isResending ? 'Resending...' : 'Resend Code'}
          </button>
        </div>

        {/* Actions */}
        <div className="flex gap-3 pt-2">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={isVerifying}
            className="flex-1"
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={handleVerify}
            disabled={!isComplete || isVerifying || timeLeft <= 0 || lockSecondsLeft > 0}
            className="flex-1"
          >
            {isVerifying ? (
              <span className="flex items-center justify-center gap-2">
                <Spinner size="sm" /> Verifying...
              </span>
            ) : (
              'Verify & Continue'
            )}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
