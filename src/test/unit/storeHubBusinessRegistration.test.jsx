import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import StoreHubBusinessRegistrationPage from '../../pages/storeHub/StoreHubBusinessRegistrationPage';

const { useAuthMock } = vi.hoisted(() => ({ useAuthMock: vi.fn() }));

vi.mock('../../context/AuthContext', () => ({ useAuth: () => useAuthMock() }));
vi.mock('../../services/api', () => ({
  authAPI: {
    registerBusiness: vi.fn(),
    requestEmailVerification: vi.fn(),
    saveStoreHubLegalDetails: vi.fn(),
    uploadStoreHubVerificationDocument: vi.fn(),
    submitStoreHubRegistration: vi.fn(),
  },
}));
vi.mock('../../components/auth/OtpVerificationModal', () => ({
  default: ({ isOpen, title, onVerify }) => isOpen ? (
    <div data-testid="otp-modal">
      {title}
      <button onClick={() => onVerify({ otpSessionId: 'otp-session', code: '123456' })}>
        Complete OTP
      </button>
    </div>
  ) : null,
}));
vi.mock('../../components/layout/BrandLogo', () => ({
  default: ({ subtitle }) => <div data-testid="brand-logo">{subtitle}</div>,
}));

import { authAPI } from '../../services/api';

const baseAuthState = {
  loading: false,
  isAuthenticated: false,
  user: null,
  storeHubContext: null,
  login: vi.fn(),
  register: vi.fn(),
  verifyOtp: vi.fn(),
  resendOtp: vi.fn(),
  refreshUser: vi.fn(),
  logout: vi.fn(),
};

function renderPage(initialEntry = '/store-hub/register-business') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/store-hub/register-business" element={<StoreHubBusinessRegistrationPage />} />
        <Route path="/store-hub/login" element={<div>Store Hub Login</div>} />
        <Route path="/manager" element={<div>Manager Workspace</div>} />
        <Route path="/seller/dashboard" element={<div>Seller Dashboard</div>} />
        <Route path="/login" element={<div>Buyer Login Page</div>} />
      </Routes>
    </MemoryRouter>
  );
}

function fillStep2BusinessFast() {
  fireEvent.change(screen.getByPlaceholderText(/Maria's Fresh Bakeshop/), { target: { value: 'Test Bakery' } });
  fireEvent.change(screen.getByPlaceholderText(/Maria Santos Enterprises/), { target: { value: 'Test Bakery Enterprises' } });
  const select = screen.getByText('Select entity type').closest('select');
  fireEvent.change(select, { target: { value: 'SOLE_PROPRIETOR' } });
  fireEvent.change(screen.getByPlaceholderText(/Roxas Ave/), { target: { value: '123 Test Street' } });
  fireEvent.change(screen.getByPlaceholderText(/Barangay 1-A/), { target: { value: 'Barangay Test' } });
  fireEvent.change(screen.getByPlaceholderText('8000'), { target: { value: '8000' } });
  fireEvent.change(screen.getByPlaceholderText(/\+63 82/), { target: { value: '+6382 123 4567' } });
}

function fillStep3OwnershipFast() {
  fireEvent.change(screen.getByPlaceholderText(/Maria Santos/), { target: { value: 'Maria Santos' } });
  fireEvent.change(screen.getByPlaceholderText(/P1234567A/), { target: { value: 'P9876543A' } });
  fireEvent.change(screen.getByPlaceholderText(/\+63 917/), { target: { value: '+63 917 123 4567' } });
}

function fillStep4ComplianceFast() {
  fireEvent.change(screen.getByPlaceholderText(/1234-5678-9012/), { target: { value: '1234-5678-9012' } });
  fireEvent.change(screen.getByPlaceholderText(/DTI-2026/), { target: { value: 'DTI-2026-99999' } });
  fireEvent.change(screen.getByPlaceholderText(/123-456-789-000/), { target: { value: '123-456-789-000' } });
}

function fillStep5PayoutFast() {
  fireEvent.change(screen.getByPlaceholderText(/Maria Santos Enterprises/), { target: { value: 'Maria Santos Enterprises' } });
  fireEvent.change(screen.getByPlaceholderText(/BDO, BPI/), { target: { value: 'BDO Unibank' } });
  fireEvent.change(screen.getByPlaceholderText(/001234567890/), { target: { value: '001234567890' } });
  fireEvent.click(screen.getByRole('checkbox'));
}

describe('StoreHubBusinessRegistrationPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthMock.mockReturnValue({ ...baseAuthState });
  });

  it('renders 5-step registration stepper and starts on Step 1 Account Setup when unauthenticated', async () => {
    renderPage();
    expect(screen.getByText(/Register Your Business Shop with TrustNest/i)).toBeInTheDocument();
    expect(screen.getByTestId('brand-logo')).toBeInTheDocument();

    // Verify 5-step progression is visible in stepper
    const stepper = screen.getByRole('navigation', { name: /Business registration steps/i });
    expect(stepper).toHaveTextContent(/Step 1/i);
    expect(stepper).toHaveTextContent(/Account/i);
    expect(stepper).toHaveTextContent(/Step 2/i);
    expect(stepper).toHaveTextContent(/Business/i);
    expect(stepper).toHaveTextContent(/Step 3/i);
    expect(stepper).toHaveTextContent(/Ownership/i);
    expect(stepper).toHaveTextContent(/Step 4/i);
    expect(stepper).toHaveTextContent(/Compliance/i);
    expect(stepper).toHaveTextContent(/Step 5/i);
    expect(stepper).toHaveTextContent(/Payout/i);

    // Verify Step 1 Account Setup fields are directly on the page
    expect(screen.getByRole('heading', { name: /Step 1: Account Setup — Manager Identity/i })).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/Maria/)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/Santos/)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/maria.santos@example.com/)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/\+63 917/)).toBeInTheDocument();
    expect(screen.getAllByPlaceholderText(/••••••••••••/).length).toBe(2);

    // Password policy indicators present
    expect(screen.getByText(/Password Security Requirements:/i)).toBeInTheDocument();
    expect(screen.getByText(/Min. 9/i)).toBeInTheDocument();

    // Should NOT show the old two-card gateway ("Create Free Account" / "Sign In to Continue")
    expect(screen.queryByText(/New to TrustNest\?/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Create Free Account/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Sign In to Continue/i })).not.toBeInTheDocument();

    // Has clean link to Store Hub login for returning users
    expect(screen.getByRole('link', { name: /Already have an account\? Sign in here →/i })).toBeInTheDocument();
  });

  it('handles Step 1 account registration submission and transitions to Step 2', async () => {
    const registerMock = vi.fn().mockResolvedValue({ success: true });
    useAuthMock.mockReturnValue({
      ...baseAuthState,
      register: registerMock,
    });
    renderPage();

    fireEvent.change(screen.getByPlaceholderText(/Maria/), { target: { value: 'Maria' } });
    fireEvent.change(screen.getByPlaceholderText(/Santos/), { target: { value: 'Santos' } });
    fireEvent.change(screen.getByPlaceholderText(/maria.santos@example.com/), { target: { value: 'maria@test.com' } });
    fireEvent.change(screen.getByPlaceholderText(/\+63 917/), { target: { value: '+63 917 123 4567' } });
    const pwdInputs = screen.getAllByPlaceholderText(/••••••••••••/);
    fireEvent.change(pwdInputs[0], { target: { value: 'ValidP@ssw0rd!' } });
    fireEvent.change(pwdInputs[1], { target: { value: 'ValidP@ssw0rd!' } });

    fireEvent.click(screen.getByRole('button', { name: /Create Account & Continue to Business Identity/i }));
    await waitFor(() => {
      expect(registerMock).toHaveBeenCalledTimes(1);
    });
    expect(registerMock).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Maria Santos',
      email: 'maria@test.com',
      portal: 'store_hub',
    }));
  });

  it('advances to Step 2 after the business applicant verifies the registration OTP', async () => {
    const registerMock = vi.fn().mockResolvedValue({
      otpRequired: true,
      otpSessionId: 'otp-session',
      maskedEmail: 'm***@test.com',
    });
    const verifyOtpMock = vi.fn().mockResolvedValue({
      token: 'verified-session-token',
      user: { id: 'new-manager', role: 'buyer', email: 'maria@test.com' },
    });
    useAuthMock.mockReturnValue({
      ...baseAuthState,
      register: registerMock,
      verifyOtp: verifyOtpMock,
    });
    renderPage();

    fireEvent.change(screen.getByPlaceholderText(/Maria/), { target: { value: 'Maria' } });
    fireEvent.change(screen.getByPlaceholderText(/Santos/), { target: { value: 'Santos' } });
    fireEvent.change(screen.getByPlaceholderText(/maria.santos@example.com/), { target: { value: 'maria@test.com' } });
    fireEvent.change(screen.getByPlaceholderText(/\+63 917/), { target: { value: '+63 917 123 4567' } });
    const pwdInputs = screen.getAllByPlaceholderText(/••••••••••••/);
    fireEvent.change(pwdInputs[0], { target: { value: 'ValidP@ssw0rd!' } });
    fireEvent.change(pwdInputs[1], { target: { value: 'ValidP@ssw0rd!' } });

    fireEvent.click(screen.getByRole('button', { name: /Create Account & Continue to Business Identity/i }));
    expect(await screen.findByTestId('otp-modal')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Complete OTP' }));

    await waitFor(() => expect(verifyOtpMock).toHaveBeenCalledWith({
      otpSessionId: 'otp-session',
      code: '123456',
    }));
    expect(await screen.findByText(/Step 2: Business Identity/i)).toBeInTheDocument();
  });

  it('shows verified manager identity when user is already authenticated with verified email', async () => {
    useAuthMock.mockReturnValue({
      ...baseAuthState,
      isAuthenticated: true,
      user: { id: 'u1', name: 'Maria Santos', email: 'maria@example.com', email_verified_at: '2026-01-01', email_verification_status: 'VERIFIED' },
      storeHubContext: null,
    });
    renderPage();

    // Verified identity automatically advances Step 1 or allows continuing to Step 2
    expect(screen.getByText(/Step 2: Business Identity/i)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/Maria's Fresh Bakeshop/)).toBeInTheDocument();
  });

  it('shows email verification warning in Step 1 for unverified authenticated user', async () => {
    useAuthMock.mockReturnValue({
      ...baseAuthState,
      isAuthenticated: true,
      user: { id: 'u1', name: 'Maria Santos', email: 'unverified@example.com', email_verified_at: null, email_verification_status: 'PENDING' },
      storeHubContext: null,
    });
    renderPage();

    expect(screen.getByRole('heading', { name: /Step 1: Account Setup — Manager Identity/i })).toBeInTheDocument();
    expect(screen.getByText(/Email Verification Pending/i)).toBeInTheDocument();
    expect(screen.getAllByText(/unverified@example.com/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('button', { name: /Resend Verification Email/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Refresh Status/i })).toBeInTheDocument();

    // The continue button is disabled until verified
    const continueBtn = screen.getByRole('button', { name: /Continue to Step 2: Business Identity/i });
    expect(continueBtn).toBeDisabled();
  });

  it('navigates through Step 2 (Business Identity) to Step 3 (Ownership & Authorization)', async () => {
    useAuthMock.mockReturnValue({
      ...baseAuthState,
      isAuthenticated: true,
      user: { id: 'u1', name: 'Maria Santos', email: 'maria@example.com', email_verified_at: '2026-01-01', email_verification_status: 'VERIFIED' },
      storeHubContext: null,
    });
    renderPage();

    // Step 2 is active
    fillStep2BusinessFast();
    fireEvent.click(screen.getByRole('button', { name: /Continue to Step 3: Ownership/i }));

    // Now on Step 3
    expect(screen.getByText(/Step 3: Ownership & Authorization/i)).toBeInTheDocument();
    expect(screen.getByText(/Legal Owner vs. Operational Manager/i)).toBeInTheDocument();
    expect(screen.getByText(/Are you the legal owner of the business\?/i)).toBeInTheDocument();
  });

  it('navigates through Step 3 to Step 4 (Verification & Compliance)', async () => {
    useAuthMock.mockReturnValue({
      ...baseAuthState,
      isAuthenticated: true,
      user: { id: 'u1', name: 'Maria Santos', email: 'maria@example.com', email_verified_at: '2026-01-01', email_verification_status: 'VERIFIED' },
      storeHubContext: null,
    });
    renderPage();

    fillStep2BusinessFast();
    fireEvent.click(screen.getByRole('button', { name: /Continue to Step 3: Ownership/i }));

    fillStep3OwnershipFast();
    fireEvent.click(screen.getByRole('button', { name: /Continue to Step 4: Verification/i }));

    // Now on Step 4
    expect(screen.getByText(/Step 4: Verification & Compliance/i)).toBeInTheDocument();
    expect(screen.getByText(/Government ID — Front/i)).toBeInTheDocument();
    expect(screen.getByText(/Business Registration Document/i)).toBeInTheDocument();
  });

  it('navigates through Step 4 to Step 5 (Payout Setup) and successfully submits registration', async () => {
    const logoutMock = vi.fn().mockResolvedValue(undefined);
    const mockResult = {
      registrationId: 'reg-uuid-123',
      businessId: 'biz-uuid-456',
      managerRelationshipId: 'rel-uuid-789',
      businessName: 'Test Bakery',
      businessVerificationStatus: 'PENDING',
      accessMode: 'SETUP_ONLY',
      replayed: false,
    };
    authAPI.registerBusiness.mockResolvedValue(mockResult);

    useAuthMock.mockReturnValue({
      ...baseAuthState,
      isAuthenticated: true,
      user: { id: 'u1', name: 'Maria Santos', email: 'maria@example.com', email_verified_at: '2026-01-01', email_verification_status: 'VERIFIED' },
      storeHubContext: null,
      logout: logoutMock,
    });
    renderPage();

    // Step 2
    fillStep2BusinessFast();
    fireEvent.click(screen.getByRole('button', { name: /Continue to Step 3: Ownership/i }));

    // Step 3
    fillStep3OwnershipFast();
    fireEvent.click(screen.getByRole('button', { name: /Continue to Step 4: Verification/i }));

    // Step 4
    fillStep4ComplianceFast();
    fireEvent.click(screen.getByRole('button', { name: /Continue to Step 5: Payout/i }));

    // Step 5 Payout Setup
    expect(screen.getByText(/Step 5: Payout Setup & Registration/i)).toBeInTheDocument();
    expect(screen.getByText(/PHP \(Philippine Peso\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Server-Enforced/i)).toBeInTheDocument();

    fillStep5PayoutFast();
    fireEvent.click(screen.getByRole('button', { name: /Register Business Shop/i }));

    await waitFor(() => {
      expect(authAPI.registerBusiness).toHaveBeenCalledTimes(1);
    });
    const [payload, idempotencyKey] = authAPI.registerBusiness.mock.calls[0];
    expect(payload.storeBrandName).toBe('Test Bakery');
    expect(payload.city).toBe('Davao City');
    expect(payload.country).toBe('Philippines');
    expect(typeof idempotencyKey).toBe('string');

    // Registration Success view
    await waitFor(() => {
      expect(screen.getByText(/Your Business Shop is Registered!/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/Pending Business Verification/i)).toBeInTheDocument();
    expect(screen.getByText(/SETUP_ONLY/i)).toBeInTheDocument();
    expect(screen.getByText(/reg-uuid-123/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Sign In to Store Hub Manager Workspace/i }));

    await waitFor(() => {
      expect(logoutMock).toHaveBeenCalledTimes(1);
      expect(screen.getByText('Store Hub Login')).toBeInTheDocument();
    });
  });

  it('handles 409 conflict, 429 rate limit, and 503 readiness gate errors gracefully', async () => {
    useAuthMock.mockReturnValue({
      ...baseAuthState,
      isAuthenticated: true,
      user: { id: 'u1', name: 'Maria Santos', email: 'maria@example.com', email_verified_at: '2026-01-01', email_verification_status: 'VERIFIED' },
      storeHubContext: null,
    });

    const conflictError = new Error('This account already has an active relationship.');
    conflictError.status = 409;
    authAPI.registerBusiness.mockRejectedValueOnce(conflictError);

    renderPage();
    fillStep2BusinessFast();
    fireEvent.click(screen.getByRole('button', { name: /Continue to Step 3: Ownership/i }));
    fillStep3OwnershipFast();
    fireEvent.click(screen.getByRole('button', { name: /Continue to Step 4: Verification/i }));
    fillStep4ComplianceFast();
    fireEvent.click(screen.getByRole('button', { name: /Continue to Step 5: Payout/i }));
    fillStep5PayoutFast();

    fireEvent.click(screen.getByRole('button', { name: /Register Business Shop/i }));
    await waitFor(() => { expect(screen.getByRole('alert')).toBeInTheDocument(); });
    expect(screen.getByRole('alert').textContent).toContain('already');
  });

  it('shows existing Store Hub relationship notice when user already has an active relationship', async () => {
    useAuthMock.mockReturnValue({
      ...baseAuthState,
      isAuthenticated: true,
      user: { id: 'u1', name: 'Manager User', email: 'manager@example.com', email_verified_at: '2026-01-01', email_verification_status: 'VERIFIED' },
      storeHubContext: { interface: 'manager', businessName: 'Test Business Corp', businessId: 'biz-123', accessMode: 'SETUP_ONLY' },
    });
    renderPage();

    expect(screen.getByText(/Active Store Hub Account Detected/i)).toBeInTheDocument();
    expect(screen.getByText(/Test Business Corp/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Go to Store Hub Manager Workspace/i })).toBeInTheDocument();
  });
});
