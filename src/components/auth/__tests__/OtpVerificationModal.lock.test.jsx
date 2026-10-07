import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import OtpVerificationModal from '../OtpVerificationModal';

const OTP_LOCK_SECONDS = 5 * 60;

/** Flush pending promise microtasks + queued React updates inside act(). */
async function flushAct() {
  for (let index = 0; index < 2; index++) {
    await act(async () => {});
  }
}

function renderModal({ onVerify, onResend = vi.fn() }) {
  render(
    <OtpVerificationModal
      isOpen
      onClose={() => {}}
      otpSessionId="otp-session-uuid"
      maskedEmail="u***@example.com"
      onVerify={onVerify}
      onResend={onResend}
    />
  );
}

function fillSixDigits(code = '123456') {
  const inputs = screen.getAllByRole('textbox');
  code.split('').forEach((digit, index) => {
    fireEvent.change(inputs[index], { target: { value: digit } });
  });
  return inputs;
}

function lockError(status, overrides = {}) {
  const err = new Error(
    overrides.message ?? 'Invalid verification code. Too many incorrect attempts lock verification for 5 minutes.'
  );
  err.status = status;
  err.payload = {
    lockedUntil: Date.now() + OTP_LOCK_SECONDS * 1000,
    retryAfterSeconds: OTP_LOCK_SECONDS,
    ...overrides,
  };
  return err;
}

describe('OtpVerificationModal — 5-minute lockout after an incorrect code', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it('disables OTP entry and shows a countdown when the backend returns a lock payload (400 + lockedUntil)', async () => {
    const onVerify = vi.fn().mockRejectedValue(lockError(400));
    renderModal({ onVerify });

    fillSixDigits();
    fireEvent.click(screen.getByRole('button', { name: /verify & continue/i }));

    await waitFor(() => {
      expect(screen.getByText(/Too many incorrect attempts/i)).toBeInTheDocument();
      expect(screen.getByText(/try again in:/i)).toBeInTheDocument();
    });

    const inputs = screen.getAllByRole('textbox');
    inputs.forEach((input) => expect(input).toBeDisabled());
    expect(screen.getByRole('button', { name: /verify & continue/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /resend code/i })).toBeDisabled();
  });

  it('blocks a second (even correct) attempt while the lock is active (429 + lockedUntil)', async () => {
    const onVerify = vi.fn().mockRejectedValue(lockError(429, { locked: true }));
    renderModal({ onVerify });

    fillSixDigits();
    fireEvent.click(screen.getByRole('button', { name: /verify & continue/i }));

    await waitFor(() => {
      expect(screen.getByText(/try again in:/i)).toBeInTheDocument();
    });

    screen.getAllByRole('textbox').forEach((input) => expect(input).toBeDisabled());
  });

  it('re-enables OTP entry after the 5-minute lock elapses so the emailed code can be entered', async () => {
    vi.useFakeTimers();
    const onVerify = vi.fn().mockRejectedValue(lockError(400));
    renderModal({ onVerify });

    const inputs = fillSixDigits();
    fireEvent.click(screen.getByRole('button', { name: /verify & continue/i }));
    await flushAct();

    expect(screen.getByText(/try again in:/i)).toBeInTheDocument();
    inputs.forEach((input) => expect(input).toBeDisabled());

    // 5 minutes + a couple of ticks pass → the lock lifts without a resend.
    act(() => {
      vi.advanceTimersByTime((OTP_LOCK_SECONDS + 5) * 1000);
    });
    await flushAct();

    inputs.forEach((input) => expect(input).not.toBeDisabled());
    expect(screen.queryByText(/try again in:/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /verify & continue/i })).not.toBeDisabled();
  });

  it('clears the digits for a plain invalid-code error that has no lock payload', async () => {
    const invalidError = new Error('Invalid verification code.');
    invalidError.status = 400;
    invalidError.payload = {};
    const onVerify = vi.fn().mockRejectedValue(invalidError);
    renderModal({ onVerify });

    fillSixDigits();
    fireEvent.click(screen.getByRole('button', { name: /verify & continue/i }));

    await waitFor(() => {
      expect(screen.getByText('Invalid verification code.')).toBeInTheDocument();
    });

    const inputs = screen.getAllByRole('textbox');
    inputs.forEach((input) => {
      expect(input).toHaveValue('');
      expect(input).not.toBeDisabled();
    });
    expect(screen.queryByText(/try again in:/i)).not.toBeInTheDocument();
  });
});