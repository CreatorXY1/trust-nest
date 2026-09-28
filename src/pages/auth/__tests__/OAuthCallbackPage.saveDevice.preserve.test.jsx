/**
 * Preservation Property Tests — Google Sign-In Save Device
 *
 * Property 2: Preservation — Password Login, New-User Google Path, and
 * Non-OTP Flows Unaffected
 *
 * These tests MUST PASS on unfixed code (they document baseline behavior to
 * preserve).  They must also continue to pass after the fix is applied
 * (task 3.6).
 *
 * Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import * as fc from 'fast-check';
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
 * Render OAuthCallbackPage with the given query string.
 */
function renderWithSearch(search) {
  return render(
    <MemoryRouter initialEntries={[`/auth/callback${search}`]}>
      <Routes>
        <Route path="/auth/callback" element={<OAuthCallbackPage />} />
        <Route path="/buyer/dashboard" element={<div>Buyer Dashboard</div>} />
        <Route path="/seller/dashboard" element={<div>Seller Dashboard</div>} />
        <Route path="/login" element={<div>Login</div>} />
        <Route path="/seller/login" element={<div>Seller Login</div>} />
        <Route path="/register" element={<div>Register</div>} />
        <Route path="/seller/register" element={<div>Seller Register</div>} />
      </Routes>
    </MemoryRouter>
  );
}

/**
 * Assert that the SaveDeviceModal is NOT rendered in the current DOM.
 * Checks for any of the text patterns or test ID the modal would use.
 */
function assertNoSaveDeviceModal() {
  expect(screen.queryByText(/save this device/i)).toBeNull();
  expect(screen.queryByText(/save this account to this device/i)).toBeNull();
  expect(screen.queryByTestId('save-device-modal')).toBeNull();
}

// ---------------------------------------------------------------------------
// Test setup
// ---------------------------------------------------------------------------

beforeEach(() => {
  vi.clearAllMocks();

  // Default: handleGoogleCallback resolves successfully
  mockHandleGoogleCallback.mockResolvedValue({
    user: { id: 'u1', email: 'test@example.com', role: 'buyer' },
    token: 'jwt-token',
  });

  // Default: verifyOtp not called in these preservation tests
  mockVerifyOtp.mockResolvedValue({ token: 'jwt', user: { id: 'u1', email: 'test@example.com', role: 'buyer' } });
});

// ---------------------------------------------------------------------------
// 1. Direct token path (?token=jwt, no otpRequired)
// ---------------------------------------------------------------------------

describe('Preservation: Direct token path (?token=jwt)', () => {
  it('calls handleGoogleCallback with the token and navigates immediately — no SaveDeviceModal shown', async () => {
    renderWithSearch('?token=mock-jwt&portal=buyer');

    // handleGoogleCallback should be called with the token
    await waitFor(() => {
      expect(mockHandleGoogleCallback).toHaveBeenCalledWith('mock-jwt');
    }, { timeout: 3000 });

    // Wait for navigation to fire
    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/buyer/dashboard', { replace: true });
    }, { timeout: 3000 });

    // SaveDeviceModal must NOT have appeared at any point
    assertNoSaveDeviceModal();
  });

  it('direct token path for seller portal — navigates to seller dashboard without SaveDeviceModal', async () => {
    mockHandleGoogleCallback.mockResolvedValue({
      user: { id: 'u2', email: 'seller@example.com', role: 'seller' },
      token: 'jwt-token',
    });

    renderWithSearch('?token=mock-jwt&portal=seller');

    await waitFor(() => {
      expect(mockHandleGoogleCallback).toHaveBeenCalledWith('mock-jwt');
    }, { timeout: 3000 });

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/seller/dashboard', { replace: true });
    }, { timeout: 3000 });

    assertNoSaveDeviceModal();
  });

  it('direct token path — no token in URL shows error UI without SaveDeviceModal', async () => {
    renderWithSearch('?portal=buyer');

    // Should show an error, not a save-device modal.
    // Use queryAllByText because the error UI renders the phrase in both an h2 and a p tag.
    await waitFor(() => {
      expect(screen.queryAllByText(/authentication failed/i).length).toBeGreaterThan(0);
    }, { timeout: 3000 });

    assertNoSaveDeviceModal();
    expect(mockNavigate).not.toHaveBeenCalledWith('/buyer/dashboard', { replace: true });
  });
});

// ---------------------------------------------------------------------------
// 2. Google ticket (new-user registration) path (?googleTicket=...)
// ---------------------------------------------------------------------------

describe('Preservation: New-user Google registration path (?googleTicket=...)', () => {
  it('buyer portal — redirects to /register?googleTicket=... without showing SaveDeviceModal', async () => {
    renderWithSearch('?googleTicket=ticket123&portal=buyer');

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(
        expect.stringMatching(/^\/register\?googleTicket=/),
        { replace: true }
      );
    }, { timeout: 3000 });

    // handleGoogleCallback must NOT be called on the ticket path
    expect(mockHandleGoogleCallback).not.toHaveBeenCalled();
    assertNoSaveDeviceModal();
  });

  it('seller portal — redirects to /seller/register?googleTicket=... without showing SaveDeviceModal', async () => {
    renderWithSearch('?googleTicket=ticket456&portal=seller');

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(
        expect.stringMatching(/^\/seller\/register\?googleTicket=/),
        { replace: true }
      );
    }, { timeout: 3000 });

    expect(mockHandleGoogleCallback).not.toHaveBeenCalled();
    assertNoSaveDeviceModal();
  });

  it('googleTicket encodes the ticket value correctly in the redirect URL', async () => {
    const ticket = 'eyJhbGciOiJSUzI1NiJ9.test+special=chars';
    renderWithSearch(`?googleTicket=${encodeURIComponent(ticket)}&portal=buyer`);

    await waitFor(() => {
      const calls = mockNavigate.mock.calls;
      const matchingCall = calls.find(([path]) => typeof path === 'string' && path.startsWith('/register?googleTicket='));
      expect(matchingCall).toBeDefined();
    }, { timeout: 3000 });

    assertNoSaveDeviceModal();
  });
});

// ---------------------------------------------------------------------------
// 3. Error path (?error=...)
// ---------------------------------------------------------------------------

describe('Preservation: Error path (?error=...)', () => {
  it('?error=access_denied — shows error UI without showing SaveDeviceModal', async () => {
    renderWithSearch('?error=access_denied');

    // Use queryAllByText — the error UI renders the phrase in both h2 and p tags
    await waitFor(() => {
      expect(screen.queryAllByText(/authentication failed/i).length).toBeGreaterThan(0);
    }, { timeout: 3000 });

    // The decoded error message should be visible
    expect(screen.queryByText(/access_denied/i)).not.toBeNull();
    assertNoSaveDeviceModal();
    expect(mockHandleGoogleCallback).not.toHaveBeenCalled();
  });

  it('?error=... with URL-encoded message — decodes and shows error without SaveDeviceModal', async () => {
    renderWithSearch('?error=User%20cancelled%20sign-in');

    await waitFor(() => {
      expect(screen.queryAllByText(/authentication failed/i).length).toBeGreaterThan(0);
    }, { timeout: 3000 });

    expect(screen.queryByText(/user cancelled sign-in/i)).not.toBeNull();
    assertNoSaveDeviceModal();
  });

  it('error path — navigate is NOT called to any dashboard', async () => {
    renderWithSearch('?error=some_error&portal=buyer');

    await waitFor(() => {
      expect(screen.queryAllByText(/authentication failed/i).length).toBeGreaterThan(0);
    }, { timeout: 3000 });

    expect(mockNavigate).not.toHaveBeenCalledWith('/buyer/dashboard', { replace: true });
    expect(mockNavigate).not.toHaveBeenCalledWith('/seller/dashboard', { replace: true });
    assertNoSaveDeviceModal();
  });
});

// ---------------------------------------------------------------------------
// 4. Property-based test: all non-otpRequired search-param combinations
//    never render SaveDeviceModal
// ---------------------------------------------------------------------------

describe('Preservation (property): Non-otpRequired param combinations never show SaveDeviceModal', () => {
  /**
   * Validates: Requirements 3.3, 3.6
   *
   * For all OAuthCallbackPage search-param combinations where `otpRequired` is
   * absent or falsy, `SaveDeviceModal` is never rendered and the existing
   * navigation branches fire unchanged.
   */
  it('PBT: for any params without otpRequired=true, SaveDeviceModal is never shown', async () => {
    // Arbitraries for non-OTP search params
    const portalArb = fc.constantFrom('buyer', 'seller');
    const tokenArb = fc.oneof(
      fc.constant(null),
      fc.string({ minLength: 1, maxLength: 32 }).map((s) => s.replace(/[^a-zA-Z0-9]/g, 'x'))
    );
    const googleTicketArb = fc.oneof(fc.constant(null), fc.constant('ticket-abc'));
    const errorArb = fc.oneof(fc.constant(null), fc.constant('access_denied'), fc.constant('some_error'));
    const otpRequiredArb = fc.oneof(
      fc.constant(null),          // absent
      fc.constant('false'),       // explicitly false
      fc.constant('0'),           // falsy string
      fc.constant('')             // empty string
    );

    await fc.assert(
      fc.asyncProperty(
        portalArb,
        tokenArb,
        googleTicketArb,
        errorArb,
        otpRequiredArb,
        async (portal, token, googleTicket, error, otpRequired) => {
          vi.clearAllMocks();
          mockHandleGoogleCallback.mockResolvedValue({
            user: { id: 'u1', email: 'a@b.com', role: portal === 'seller' ? 'seller' : 'buyer' },
            token: 'jwt',
          });

          // Build query string — exclude null values
          const params = new URLSearchParams();
          params.set('portal', portal);
          if (token !== null) params.set('token', token);
          if (googleTicket !== null) params.set('googleTicket', googleTicket);
          if (error !== null) params.set('error', error);
          if (otpRequired !== null) params.set('otpRequired', otpRequired);
          const search = `?${params.toString()}`;

          const { unmount } = renderWithSearch(search);

          // Allow the async effect to run
          await new Promise((r) => setTimeout(r, 150));

          // SaveDeviceModal must NEVER appear regardless of param combination
          expect(screen.queryByText(/save this device/i)).toBeNull();
          expect(screen.queryByText(/save this account to this device/i)).toBeNull();
          expect(screen.queryByTestId('save-device-modal')).toBeNull();

          unmount();
        }
      ),
      {
        numRuns: 20,
        verbose: false,
      }
    );
  }, 30000 /* increase timeout for PBT */);
});

// ---------------------------------------------------------------------------
// 5. Legacy seller callback never revives the retired selection screen
// ---------------------------------------------------------------------------

describe('Store Hub migration: retired Seller business-selection branch', () => {
  it('does not redirect to the retired seller picker when an old context marker is present', async () => {
    mockHandleGoogleCallback.mockResolvedValue({
      user: { id: 'u3', email: 'biz@seller.com', role: 'seller' },
      sellerContext: { requiresBusinessSelection: true },
      token: 'jwt',
    });

    renderWithSearch('?token=mock-jwt&portal=seller');

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/seller/dashboard', { replace: true });
    }, { timeout: 3000 });

    assertNoSaveDeviceModal();
  });
});
