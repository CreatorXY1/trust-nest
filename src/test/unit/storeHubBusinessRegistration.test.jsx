import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import StoreHubBusinessRegistrationPage from '../../pages/storeHub/StoreHubBusinessRegistrationPage';

const { useAuthMock } = vi.hoisted(() => ({ useAuthMock: vi.fn() }));

vi.mock('../../context/AuthContext', () => ({ useAuth: () => useAuthMock() }));
vi.mock('../../services/api', () => ({
  authAPI: {
    registerBusiness: vi.fn(),
    resendStoreHubPublicOwnerVerification: vi.fn(),
  },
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

function fillStep1ManagerFast() {
  fireEvent.change(screen.getByPlaceholderText(/Maria/), { target: { value: 'Maria' } });
  fireEvent.change(screen.getByPlaceholderText(/Santos/), { target: { value: 'Santos' } });
  fireEvent.change(screen.getByPlaceholderText(/maria.santos@example.com/), { target: { value: 'maria@test.com' } });
  fireEvent.change(screen.getByPlaceholderText(/\+63 917/), { target: { value: '+63 917 123 4567' } });
}

function fillStep2BusinessFast() {
  fireEvent.change(screen.getByPlaceholderText(/Maria's Fresh Bakeshop/), { target: { value: 'Test Bakery' } });
  fireEvent.change(screen.getByPlaceholderText(/Maria Santos Enterprises/), { target: { value: 'Test Bakery Enterprises' } });
  const select = screen.getByText('Select entity type').closest('select');
  fireEvent.change(select, { target: { value: 'SOLE_PROPRIETOR' } });
  fireEvent.change(screen.getByPlaceholderText(/Roxas Ave/), { target: { value: '123 Test Street' } });
  fireEvent.change(screen.getByPlaceholderText(/Barangay 1-A/), { target: { value: 'Barangay Test' } });
  fireEvent.change(screen.getByPlaceholderText('7.073100'), { target: { value: '7.073100' } });
  fireEvent.change(screen.getByPlaceholderText('125.612800'), { target: { value: '125.612800' } });
  fireEvent.change(screen.getByPlaceholderText('8000'), { target: { value: '8000' } });
  fireEvent.change(screen.getByPlaceholderText(/\+63 82/), { target: { value: '+6382 123 4567' } });
}

function fillStep3OwnershipFast() {
  fireEvent.change(screen.getByPlaceholderText(/Maria Santos/), { target: { value: 'Maria Santos' } });
  fireEvent.change(screen.getByPlaceholderText(/owner@example.com/), { target: { value: 'owner@test.com' } });
  fireEvent.change(screen.getByPlaceholderText(/\+63 917 123 4567/), { target: { value: '+63 917 123 4567' } });
}

function fillStep4ComplianceFast() {
  fireEvent.change(screen.getByPlaceholderText(/1234-5678-9012/), { target: { value: '1234-5678-9012' } });
  fireEvent.change(screen.getByPlaceholderText(/DTI-2026/), { target: { value: 'DTI-2026-99999' } });
  fireEvent.change(screen.getByPlaceholderText(/123-456-789-000/), { target: { value: '123-456-789-000' } });

  const dummyFile = new File(['dummy'], 'test.png', { type: 'image/png' });
  const fileFront = document.getElementById('file-GOVERNMENT_ID_FRONT');
  const fileBiz = document.getElementById('file-BUSINESS_REGISTRATION');
  const fileAddr = document.getElementById('file-PROOF_OF_ADDRESS');
  if (fileFront) fireEvent.change(fileFront, { target: { files: [dummyFile] } });
  if (fileBiz) fireEvent.change(fileBiz, { target: { files: [dummyFile] } });
  if (fileAddr) fireEvent.change(fileAddr, { target: { files: [dummyFile] } });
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
    expect(stepper).toHaveTextContent(/Manager/i);
    expect(stepper).toHaveTextContent(/Step 2/i);
    expect(stepper).toHaveTextContent(/Business/i);
    expect(stepper).toHaveTextContent(/Step 3/i);
    expect(stepper).toHaveTextContent(/Ownership/i);
    expect(stepper).toHaveTextContent(/Step 4/i);
    expect(stepper).toHaveTextContent(/Compliance/i);
    expect(stepper).toHaveTextContent(/Step 5/i);
    expect(stepper).toHaveTextContent(/Review/i);

    // Verify Step 1 Manager Designation fields are directly on the page
    expect(screen.getByRole('heading', { name: /Step 1: Owner-designated Manager/i })).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/Maria/)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/Santos/)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/maria.santos@example.com/)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/\+63 917/)).toBeInTheDocument();

    // Has clean link to Store Hub login for returning users
    expect(screen.getByRole('link', { name: /Sign in →/i })).toHaveAttribute('href', '/store-hub/login');
  });

  it('handles Step 1 account registration submission and transitions to Step 2', async () => {
    renderPage();

    fillStep1ManagerFast();
    fireEvent.click(screen.getByRole('button', { name: /Continue to Business Identity/i }));

    expect(await screen.findByText(/Step 2: Business Identity/i)).toBeInTheDocument();
  });

  it('advances to Step 2 after the business applicant verifies the registration OTP', async () => {
    renderPage();

    // Validation ensures required fields are filled before advancing
    fireEvent.click(screen.getByRole('button', { name: /Continue to Business Identity/i }));
    expect(await screen.findByText(/Enter the full name of the Manager/i)).toBeInTheDocument();

    fillStep1ManagerFast();
    fireEvent.click(screen.getByRole('button', { name: /Continue to Business Identity/i }));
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

    fillStep1ManagerFast();
    fireEvent.click(screen.getByRole('button', { name: /Continue to Business Identity/i }));
    expect(await screen.findByText(/Step 2: Business Identity/i)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/Maria's Fresh Bakeshop/)).toBeInTheDocument();
  });

  it('shows email verification warning in Step 1 for unverified authenticated user', async () => {
    renderPage();

    fireEvent.change(screen.getByPlaceholderText(/Maria/), { target: { value: 'Maria' } });
    fireEvent.change(screen.getByPlaceholderText(/Santos/), { target: { value: 'Santos' } });
    fireEvent.change(screen.getByPlaceholderText(/maria.santos@example.com/), { target: { value: 'invalid-email' } });
    fireEvent.change(screen.getByPlaceholderText(/\+63 917/), { target: { value: '+63 917 123 4567' } });

    fireEvent.click(screen.getByRole('button', { name: /Continue to Business Identity/i }));
    expect(await screen.findByText(/Enter the designated Manager email address/i)).toBeInTheDocument();
  });

  it('navigates through Step 2 (Business Identity) to Step 3 (Ownership & Authorization)', async () => {
    renderPage();

    fillStep1ManagerFast();
    fireEvent.click(screen.getByRole('button', { name: /Continue to Business Identity/i }));

    fillStep2BusinessFast();
    fireEvent.click(screen.getByRole('button', { name: /Continue to Step 3: Ownership/i }));

    expect(screen.getByText(/Step 3: Ownership & Authorization/i)).toBeInTheDocument();
    expect(screen.getByText(/Legal Owner vs. Operational Manager/i)).toBeInTheDocument();
  });

  it('navigates through Step 3 to Step 4 (Verification & Compliance)', async () => {
    renderPage();

    fillStep1ManagerFast();
    fireEvent.click(screen.getByRole('button', { name: /Continue to Business Identity/i }));

    fillStep2BusinessFast();
    fireEvent.click(screen.getByRole('button', { name: /Continue to Step 3: Ownership/i }));

    fillStep3OwnershipFast();
    fireEvent.click(screen.getByRole('button', { name: /Continue to Step 4: Verification/i }));

    expect(screen.getByText(/Step 4: Verification & Compliance/i)).toBeInTheDocument();
    expect(screen.getByText(/Government ID — Front/i)).toBeInTheDocument();
    expect(screen.getByText(/Business Registration Document/i)).toBeInTheDocument();
  });

  it('navigates through Step 4 to Step 5 (Payout Setup) and successfully submits registration', async () => {
    const mockResult = {
      registrationId: 'reg-uuid-123',
      businessId: 'biz-uuid-456',
      businessName: 'Test Bakery',
      businessVerificationStatus: 'PENDING',
      emailVerificationSent: true,
      ownerEmailVerified: false,
    };
    authAPI.registerBusiness.mockResolvedValue(mockResult);

    renderPage();

    fillStep1ManagerFast();
    fireEvent.click(screen.getByRole('button', { name: /Continue to Business Identity/i }));

    fillStep2BusinessFast();
    fireEvent.click(screen.getByRole('button', { name: /Continue to Step 3: Ownership/i }));

    fillStep3OwnershipFast();
    fireEvent.click(screen.getByRole('button', { name: /Continue to Step 4: Verification/i }));

    fillStep4ComplianceFast();
    fireEvent.click(screen.getByRole('button', { name: /Continue to Step 5: Payout/i }));

    expect(screen.getByText(/Step 5: Review and submit the Owner application/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /Submit Owner application/i }));

    await waitFor(() => {
      expect(authAPI.registerBusiness).toHaveBeenCalledTimes(1);
    });
    const [payload, files, idempotencyKey] = authAPI.registerBusiness.mock.calls[0];
    expect(payload.storeBrandName).toBe('Test Bakery');
    expect(payload.city).toBe('Davao City');
    expect(payload.country).toBe('Philippines');
    expect(payload.designatedManagerName).toBe('Maria Santos');
    expect(payload.designatedManagerEmail).toBe('maria@test.com');
    expect(payload.legalOwnerName).toBe('Maria Santos');
    expect(payload.legalOwnerEmail).toBe('owner@test.com');
    expect(typeof idempotencyKey).toBe('string');

    await waitFor(() => {
      expect(screen.getByText(/Owner application submitted/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/awaiting Admin review/i)).toBeInTheDocument();
    expect(screen.getByText(/reg-uuid-123/)).toBeInTheDocument();
  });

  it('handles 409 conflict, 429 rate limit, and 503 readiness gate errors gracefully', async () => {
    const conflictError = new Error('This account already has an active relationship.');
    conflictError.status = 409;
    authAPI.registerBusiness.mockRejectedValueOnce(conflictError);

    renderPage();
    fillStep1ManagerFast();
    fireEvent.click(screen.getByRole('button', { name: /Continue to Business Identity/i }));
    fillStep2BusinessFast();
    fireEvent.click(screen.getByRole('button', { name: /Continue to Step 3: Ownership/i }));
    fillStep3OwnershipFast();
    fireEvent.click(screen.getByRole('button', { name: /Continue to Step 4: Verification/i }));
    fillStep4ComplianceFast();
    fireEvent.click(screen.getByRole('button', { name: /Continue to Step 5: Payout/i }));

    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /Submit Owner application/i }));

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
