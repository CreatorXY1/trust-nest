/**
 * Bug Condition Exploration Test — Property 1
 * Validates: Requirements 1.1, 1.2, 1.3
 *
 * CRITICAL: These tests are EXPECTED TO FAIL on unfixed code.
 * Failure confirms the bug exists: applyPayload() with a null/undefined/empty-string
 * business payload overwrites the locked city/region/country defaults.
 *
 * DO NOT fix the code or these tests when they fail.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import SellerOnboardingPage from '../../pages/seller/SellerOnboardingPage';

// ── Mock dependencies ────────────────────────────────────────────────────────

const mockUser = {
  id: 'user-1',
  email: 'seller@example.com',
  name: 'Test Seller',
  role: 'seller',
  emailVerificationStatus: 'VERIFIED',
};

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ user: mockUser }),
}));

const mockGet = vi.fn();
const mockSaveStep = vi.fn();
const mockUploadDocument = vi.fn();
const mockSubmit = vi.fn();

vi.mock('../../services/api', () => ({
  authAPI: {
    requestEmailVerification: vi.fn().mockResolvedValue({ sent: true }),
  },
  sellerOnboardingAPI: {
    get: (...args) => mockGet(...args),
    saveStep: (...args) => mockSaveStep(...args),
    uploadDocument: (...args) => mockUploadDocument(...args),
    submit: (...args) => mockSubmit(...args),
  },
}));

// ── Minimal onboarding payload shapes ───────────────────────────────────────

/**
 * Simulates the API response for a new seller (first load).
 * city, region, and country are null — no saved data yet.
 */
function newSellerPayload({ city = null, region = null, country = null } = {}) {
  return {
    onboarding: {
      currentStep: 2,
      accountStatus: 'ACCOUNT_CREATED',
      businessStatus: 'NOT_STARTED',
      ownershipStatus: 'NOT_STARTED',
      complianceStatus: 'NOT_STARTED',
      payoutStatus: 'NOT_STARTED',
    },
    user: { ...mockUser, emailVerificationStatus: 'VERIFIED' },
    business: {
      businessType: null,
      legalBusinessName: null,
      storeBrandName: null,
      businessAddress: null,
      barangay: null,
      city,
      region,
      country,
      postalCode: null,
      businessContactNumber: null,
      businessEmail: null,
      websiteSocial: null,
    },
    documents: [],
  };
}

/**
 * A payload that has all editable fields filled in (otherwise valid for validateStep 2)
 * but with null city/region/country — isolates the locked field bug.
 */
function otherwiseValidPayload() {
  return {
    onboarding: {
      currentStep: 2,
      accountStatus: 'ACCOUNT_CREATED',
      businessStatus: 'INCOMPLETE',
      ownershipStatus: 'NOT_STARTED',
      complianceStatus: 'NOT_STARTED',
      payoutStatus: 'NOT_STARTED',
    },
    user: { ...mockUser, emailVerificationStatus: 'VERIFIED' },
    business: {
      businessType: 'SOLE_PROPRIETOR',
      legalBusinessName: 'Test Business',
      storeBrandName: 'Test Brand',
      businessAddress: '123 Test Street',
      barangay: 'Poblacion',
      city: null,       // Bug condition: null overwrites 'Davao City' default
      region: null,     // Bug condition: null overwrites 'Davao del Sur' default
      country: null,    // Bug condition: null overwrites 'Philippines' default
      postalCode: '8000',
      businessContactNumber: '09171234567',
      businessEmail: 'test@business.com',
      websiteSocial: '',
    },
    documents: [],
  };
}

// ── Test helper ──────────────────────────────────────────────────────────────

function renderOnStep2(apiPayload) {
  mockGet.mockResolvedValue(apiPayload);
  return render(
    <MemoryRouter initialEntries={['/seller/onboarding?step=2']}>
      <Routes>
        <Route path="/seller/onboarding" element={<SellerOnboardingPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

// ── Bug Condition Tests ──────────────────────────────────────────────────────

describe('Property 1 — Bug Condition: Locked Fields Overwritten by Null API Response', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  /**
   * Test case 1 — Null fields
   *
   * API returns city: null, region: null, country: null.
   * On UNFIXED code: applyPayload spreads null values over emptyForm defaults.
   * EXPECTED (correct behavior): inputs show 'Davao City', 'Davao del Sur', 'Philippines'.
   * ACTUAL (unfixed): inputs are empty/blank.
   *
   * THIS TEST SHOULD FAIL ON UNFIXED CODE.
   */
  it('TC-1: city/region/country read-only inputs show locked defaults when API returns null', async () => {
    renderOnStep2(newSellerPayload({ city: null, region: null, country: null }));

    // Wait for the API load to complete and Step 2 to be rendered
    await waitFor(() => {
      expect(screen.getByLabelText(/City \/ Municipality/i)).toBeInTheDocument();
    });

    const cityInput = screen.getByLabelText(/City \/ Municipality/i);
    const regionInput = screen.getByLabelText(/Province \/ Region/i);
    const countryInput = screen.getByLabelText(/Country/i);

    // These assertions are EXPECTED BEHAVIOR (should pass after fix)
    // On UNFIXED code these will FAIL because null overwrites the defaults
    expect(cityInput).toHaveValue('Davao City');
    expect(regionInput).toHaveValue('Davao del Sur');
    expect(countryInput).toHaveValue('Philippines');
  });

  /**
   * Test case 2 — Undefined fields (keys absent from API response)
   *
   * API returns business: {} (no city/region/country keys).
   * Spreading {} over the defaults leaves them undefined.
   * EXPECTED (correct behavior): locked defaults are preserved.
   * ACTUAL (unfixed): city/region/country become undefined.
   *
   * THIS TEST SHOULD FAIL ON UNFIXED CODE.
   */
  it('TC-2: city/region/country defaults preserved when API response omits those keys', async () => {
    // Override business to have absent city/region/country keys
    const payload = newSellerPayload();
    // Remove city/region/country entirely from the business object
    delete payload.business.city;
    delete payload.business.region;
    delete payload.business.country;

    renderOnStep2(payload);

    await waitFor(() => {
      expect(screen.getByLabelText(/City \/ Municipality/i)).toBeInTheDocument();
    });

    const cityInput = screen.getByLabelText(/City \/ Municipality/i);
    const regionInput = screen.getByLabelText(/Province \/ Region/i);
    const countryInput = screen.getByLabelText(/Country/i);

    // EXPECTED BEHAVIOR — will FAIL on unfixed code
    expect(cityInput).toHaveValue('Davao City');
    expect(regionInput).toHaveValue('Davao del Sur');
    expect(countryInput).toHaveValue('Philippines');
  });

  /**
   * Test case 3 — Empty string fields
   *
   * API returns city: '', region: '', country: ''.
   * These empty strings fail validateStep(2)'s strict equality check.
   * EXPECTED (correct behavior): locked defaults are preserved.
   * ACTUAL (unfixed): city/region/country become empty strings.
   *
   * THIS TEST SHOULD FAIL ON UNFIXED CODE.
   */
  it('TC-3: city/region/country defaults preserved when API returns empty strings', async () => {
    renderOnStep2(newSellerPayload({ city: '', region: '', country: '' }));

    await waitFor(() => {
      expect(screen.getByLabelText(/City \/ Municipality/i)).toBeInTheDocument();
    });

    const cityInput = screen.getByLabelText(/City \/ Municipality/i);
    const regionInput = screen.getByLabelText(/Province \/ Region/i);
    const countryInput = screen.getByLabelText(/Country/i);

    // EXPECTED BEHAVIOR — will FAIL on unfixed code
    expect(cityInput).toHaveValue('Davao City');
    expect(regionInput).toHaveValue('Davao del Sur');
    expect(countryInput).toHaveValue('Philippines');
  });

  /**
   * Test case 4 — validateStep(2) blocker
   *
   * After API returns null city/region/country, an otherwise-valid form
   * (all editable fields filled) should still be able to pass Step 2.
   * On UNFIXED code: validateStep(2) returns the location error even when
   * all editable fields are valid, because city/region/country are null.
   *
   * THIS TEST SHOULD FAIL ON UNFIXED CODE (the error message will appear).
   */
  it('TC-4: validateStep(2) does NOT return location error when editable fields are valid', async () => {
    const user = userEvent.setup();
    mockSaveStep.mockResolvedValue({ ...otherwiseValidPayload(), business: { ...otherwiseValidPayload().business, city: null, region: null, country: null } });
    renderOnStep2(otherwiseValidPayload());

    await waitFor(() => {
      expect(screen.getByLabelText(/City \/ Municipality/i)).toBeInTheDocument();
    });

    // Click "Next" — this triggers saveStep(2) which calls validateStep(2) first
    await act(async () => {
      await user.click(screen.getByRole('button', { name: /next/i }));
    });

    // EXPECTED BEHAVIOR after fix: NO location error is shown
    // ACTUAL (unfixed): the location error IS shown, blocking progression
    const errorBanner = screen.queryByText(
      /Home Essential & Tools Portal seller businesses must operate in Davao City, Davao del Sur, Philippines/i,
    );
    // This expect will FAIL on unfixed code because the error WILL be present
    expect(errorBanner).not.toBeInTheDocument();
  });
});
