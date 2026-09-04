/**
 * Bug Condition Exploration Test — Google Sign-In Save Device
 *
 * Property 1: Bug Condition — Google OTP Success Skips Save-Device Prompt
 *
 * CRITICAL: This test MUST FAIL on unfixed code — failure confirms the bug.
 * DO NOT fix the code or alter this test to make it pass.
 *
 * After the fix is applied (task 3), this same test file is re-run and
 * expected to PASS, validating that the fix is correct.
 *
 * Bug condition (isBugCondition):
 *   input.token != null
 *   AND input.user != null
 *   AND input.loginMethod === 'google'
 *   AND input.otpVerified === true
 *   AND saveDevicePromptShown === false
 *
 * Validates: Requirements 1.1, 1.2, 1.3
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import OAuthCallbackPage from '../OAuthCallbackPage';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const mockNavigate = vi.fn();

vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

// Mock AuthContext
const mockVerifyOtp = vi.fn();
const mockHandleGoogleCallback = vi.fn();
const mockResendOtp = vi.fn();

vi.mock('../../../context/AuthContext', () => ({
  useAuth: () => ({
    handleGoogleCallback: mockHandleGoogleCallback,
    verifyOtp: mockVerifyOtp,
    resendOtp: mockResendOtp,
  }),
  AuthProvider: ({ children }) => children,
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Render OAuthCallbackPage simulating the OTP-required query params that
 * arrive after a Google Sign-In, matching the bug condition.
 */
function renderOtpRequiredPage(portal = 'buyer') {
  const search = `?otpRequired=true&otpSessionId=sess1&maskedEmail=a***%40b.com&expiresIn=300&portal=${portal}`;
  return render(
    <MemoryRouter initialEntries={[`/auth/callback${search}`]}>
      <Routes>
        <Route path="/auth/callback" element={<OAuthCallbackPage />} />
        <Route path="/buyer/dashboard" element={<div>Buyer Dashboard</div>} />
        <Route path="/seller/dashboard" element={<div>Seller Dashboard</div>} />
        <Route path="/login" element={<div>Login</div>} />
        <Route path="/seller/login" element={<div>Seller Login</div>} />
      </Routes>
    </MemoryRouter>
  );
}

/**
 * Fill all 6 OTP digit inputs with individual characters and trigger the
 * "Verify & Continue" button, which calls handleOtpVerify → verifyOtp().
 */
async function submitOtp(digitCode = '123456') {
  const inputs = screen.getAllByRole('textbox');
  // There should be exactly 6 single-digit inputs in the OTP modal
  const otpInputs = inputs.filter((el) => el.getAttribute('maxlength') === '1');

  for (let i = 0; i < otpInputs.length; i++) {
    fireEvent.change(otpInputs[i], { target: { value: digitCode[i] } });
  }

  // Now the "Verify & Continue" button should be enabled
  const verifyBtn = screen.getByRole('button', { name: /verify & continue/i });
  fireEvent.click(verifyBtn);
}

// ---------------------------------------------------------------------------
// Test data — matches isBugCondition
// ---------------------------------------------------------------------------
const BUYER_OTP_RESULT = {
  token: 'jwt',
  user: { id: 'u1', email: 'a@b.com', role: 'buyer' },
};

const SELLER_OTP_RESULT = {
  token: 'jwt',
  user: { id: 'u1', email: 'a@b.com', role: 'seller' },
};

// ---------------------------------------------------------------------------
// Suite
// ---------------------------------------------------------------------------

describe('Bug Condition: Google OTP success skips save-device prompt', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Use a real localStorage mock that returns null for unset keys
    const store = {};
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation((key) => store[key] ?? null);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key, val) => { store[key] = val; });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation((key) => { delete store[key]; });
    vi.spyOn(Storage.prototype, 'clear').mockImplementation(() => { Object.keys(store).forEach((k) => delete store[k]); });

    mockHandleGoogleCallback.mockResolvedValue({ user: BUYER_OTP_RESULT.user });
  });

  // -------------------------------------------------------------------------
  // Case 1: Buyer portal — SaveDeviceModal must appear after OTP success
  // -------------------------------------------------------------------------
  it('buyer portal — SaveDeviceModal IS shown after verifyOtp() resolves (bug: it is NOT shown)', async () => {
    // Arrange: verifyOtp resolves with a Google OTP success payload (isBugCondition holds)
    mockVerifyOtp.mockResolvedValue(BUYER_OTP_RESULT);

    renderOtpRequiredPage('buyer');

    // Wait for OTP modal inputs to appear
    await waitFor(() => {
      expect(screen.getAllByRole('textbox').some((el) => el.getAttribute('maxlength') === '1')).toBe(true);
    }, { timeout: 3000 });

    // Submit the OTP form — this triggers verifyOtp() in handleOtpVerify
    await submitOtp('123456');

    // Wait for verifyOtp to have been called
    await waitFor(() => {
      expect(mockVerifyOtp).toHaveBeenCalled();
    }, { timeout: 3000 });

    // ASSERTION (expected to FAIL on unfixed code):
    // After verifyOtp() resolves, SaveDeviceModal MUST be visible in the DOM
    // before navigate() is called.
    await waitFor(() => {
      // The modal renders with role="dialog" — use that as the unambiguous selector
      const dialog =
        screen.queryByRole('dialog') ||
        screen.queryByTestId('save-device-modal') ||
        // Fallback: at least one element containing the save-device text exists
        (screen.queryAllByText(/save this device/i).length > 0 ? screen.queryAllByText(/save this device/i)[0] : null);
      expect(dialog).not.toBeNull();
    }, { timeout: 3000 });
  });

  // -------------------------------------------------------------------------
  // Case 2: Buyer portal — navigate must NOT fire before modal is answered
  // -------------------------------------------------------------------------
  it('buyer portal — navigate("/buyer/dashboard") is NOT called immediately after verifyOtp() (bug: it IS called immediately)', async () => {
    mockVerifyOtp.mockResolvedValue(BUYER_OTP_RESULT);

    renderOtpRequiredPage('buyer');

    await waitFor(() => {
      expect(screen.getAllByRole('textbox').some((el) => el.getAttribute('maxlength') === '1')).toBe(true);
    }, { timeout: 3000 });

    await submitOtp('123456');

    await waitFor(() => {
      expect(mockVerifyOtp).toHaveBeenCalled();
    }, { timeout: 3000 });

    // Short wait to let the async OTP verify flow fully settle
    await new Promise((r) => setTimeout(r, 300));

    // ASSERTION (expected to FAIL on unfixed code — navigate fires immediately):
    // On fixed code, navigate is blocked until the user responds to the modal.
    expect(mockNavigate).not.toHaveBeenCalledWith('/buyer/dashboard', { replace: true });
  });

  // -------------------------------------------------------------------------
  // Case 3: Seller portal — SaveDeviceModal must appear after OTP success
  // -------------------------------------------------------------------------
  it('seller portal — SaveDeviceModal IS shown after verifyOtp() resolves (bug: it is NOT shown)', async () => {
    mockVerifyOtp.mockResolvedValue(SELLER_OTP_RESULT);
    mockHandleGoogleCallback.mockResolvedValue({ user: SELLER_OTP_RESULT.user });

    renderOtpRequiredPage('seller');

    await waitFor(() => {
      expect(screen.getAllByRole('textbox').some((el) => el.getAttribute('maxlength') === '1')).toBe(true);
    }, { timeout: 3000 });

    await submitOtp('123456');

    await waitFor(() => {
      expect(mockVerifyOtp).toHaveBeenCalled();
    }, { timeout: 3000 });

    // ASSERTION (expected to FAIL on unfixed code):
    await waitFor(() => {
      // The modal renders with role="dialog" — use that as the unambiguous selector
      const dialog =
        screen.queryByRole('dialog') ||
        screen.queryByTestId('save-device-modal') ||
        // Fallback: at least one element containing the save-device text exists
        (screen.queryAllByText(/save this device/i).length > 0 ? screen.queryAllByText(/save this device/i)[0] : null);
      expect(dialog).not.toBeNull();
    }, { timeout: 3000 });
  });

  // -------------------------------------------------------------------------
  // Case 4: Seller portal — navigate must NOT fire before modal is answered
  // -------------------------------------------------------------------------
  it('seller portal — navigate("/seller/dashboard") is NOT called immediately after verifyOtp() (bug: it IS called immediately)', async () => {
    mockVerifyOtp.mockResolvedValue(SELLER_OTP_RESULT);
    mockHandleGoogleCallback.mockResolvedValue({ user: SELLER_OTP_RESULT.user });

    renderOtpRequiredPage('seller');

    await waitFor(() => {
      expect(screen.getAllByRole('textbox').some((el) => el.getAttribute('maxlength') === '1')).toBe(true);
    }, { timeout: 3000 });

    await submitOtp('123456');

    await waitFor(() => {
      expect(mockVerifyOtp).toHaveBeenCalled();
    }, { timeout: 3000 });

    await new Promise((r) => setTimeout(r, 300));

    // ASSERTION (expected to FAIL on unfixed code — navigate fires immediately):
    expect(mockNavigate).not.toHaveBeenCalledWith('/seller/dashboard', { replace: true });
  });
});
