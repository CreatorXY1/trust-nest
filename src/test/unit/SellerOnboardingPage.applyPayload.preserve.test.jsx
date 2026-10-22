/**
 * Preservation Baseline Tests — Property 2
 * Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5
 *
 * IMPORTANT: These tests MUST PASS on UNFIXED code.
 * They establish the baseline preservation behavior that the fix must not regress:
 *  - Editable business fields are restored from API response unchanged when
 *    city/region/country are already correct (non-buggy inputs)
 *  - `isOwner: false` is not coerced away
 *  - `taxNotApplicable: false` is not coerced away
 *  - Payout `?? ''` fallback continues to restore all payout fields
 *  - validateStep(2) still blocks on blank editable required fields even when
 *    locked fields hold their correct defaults
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import { cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import * as fc from 'fast-check';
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

// ── Payload builders ─────────────────────────────────────────────────────────

/**
 * A returning-seller business payload where city/region/country are already
 * the correct locked values — the non-buggy case.
 */
function returningSellerPayload({
  legalBusinessName = 'Acme Corp',
  storeBrandName = 'Acme',
  businessAddress = '123 Quirino Ave',
  barangay = '76-A',
  postalCode = '8000',
  businessContactNumber = '09171234567',
  businessEmail = 'acme@example.com',
  websiteSocial = 'https://acme.example.com',
} = {}) {
  return {
    onboarding: {
      currentStep: 2,
      accountStatus: 'ACCOUNT_CREATED',
      businessStatus: 'INCOMPLETE',
      ownershipStatus: 'NOT_STARTED',
      complianceStatus: 'NOT_STARTED',
      payoutStatus: 'NOT_STARTED',
    },
    user: { ...mockUser },
    business: {
      businessType: 'SOLE_PROPRIETOR',
      legalBusinessName,
      storeBrandName,
      businessAddress,
      barangay,
      // Non-buggy: locked fields already hold correct values
      city: 'Davao City',
      region: 'Davao del Sur',
      country: 'Philippines',
      postalCode,
      businessContactNumber,
      businessEmail,
      websiteSocial,
    },
    documents: [],
  };
}

/**
 * An ownership payload with isOwner explicitly set to a given value.
 */
function ownershipPayload({ isOwner = false } = {}) {
  return {
    onboarding: {
      currentStep: 3,
      accountStatus: 'ACCOUNT_CREATED',
      businessStatus: 'SUBMITTED',
      ownershipStatus: 'INCOMPLETE',
      complianceStatus: 'NOT_STARTED',
      payoutStatus: 'NOT_STARTED',
    },
    user: { ...mockUser },
    business: {
      businessType: 'SOLE_PROPRIETOR',
      legalBusinessName: 'Acme Corp',
      storeBrandName: 'Acme',
      businessAddress: '123 Quirino Ave',
      barangay: '76-A',
      city: 'Davao City',
      region: 'Davao del Sur',
      country: 'Philippines',
      postalCode: '8000',
      businessContactNumber: '09171234567',
      businessEmail: '',
      websiteSocial: '',
    },
    ownership: {
      isOwner,
      role: 'AUTHORIZED_REPRESENTATIVE',
      ownerRepresentativeName: 'Juan dela Cruz',
      ownerIdNumber: '',
      ownerIdNumberMasked: 'XXXX-1234',
      contactNumber: '09181234567',
      authorizationType: 'Special Power of Attorney',
      authorizationDocumentId: 'doc-99',
      beneficialOwners: [],
    },
    documents: [],
  };
}

/**
 * A compliance payload with taxNotApplicable explicitly set to a given value.
 */
function compliancePayload({ taxNotApplicable = false } = {}) {
  return {
    onboarding: {
      currentStep: 4,
      accountStatus: 'ACCOUNT_CREATED',
      businessStatus: 'SUBMITTED',
      ownershipStatus: 'SUBMITTED',
      complianceStatus: 'SUBMITTED',
      payoutStatus: 'NOT_STARTED',
    },
    user: { ...mockUser },
    business: {
      businessType: 'SOLE_PROPRIETOR',
      legalBusinessName: 'Acme Corp',
      storeBrandName: 'Acme',
      businessAddress: '123 Quirino Ave',
      barangay: '76-A',
      city: 'Davao City',
      region: 'Davao del Sur',
      country: 'Philippines',
      postalCode: '8000',
      businessContactNumber: '09171234567',
      businessEmail: '',
      websiteSocial: '',
    },
    compliance: {
      governmentIdType: 'Philippine Passport',
      governmentIdNumber: '',
      governmentIdNumberMasked: 'A-XXXX-1234',
      registrationType: 'DTI',
      registrationNumber: '',
      registrationNumberMasked: 'DTI-XXXX',
      taxIdentificationNumber: '123-456-789',
      taxNotApplicable,
      proofOfAddressType: 'Utility Bill',
    },
    documents: [],
  };
}

/**
 * A payout payload with all non-null values.
 */
function payoutPayload() {
  return {
    onboarding: {
      currentStep: 5,
      accountStatus: 'ACCOUNT_CREATED',
      businessStatus: 'SUBMITTED',
      ownershipStatus: 'SUBMITTED',
      complianceStatus: 'SUBMITTED',
      payoutStatus: 'INCOMPLETE',
    },
    user: { ...mockUser },
    business: {
      businessType: 'SOLE_PROPRIETOR',
      legalBusinessName: 'Acme Corp',
      storeBrandName: 'Acme',
      businessAddress: '123 Quirino Ave',
      barangay: '76-A',
      city: 'Davao City',
      region: 'Davao del Sur',
      country: 'Philippines',
      postalCode: '8000',
      businessContactNumber: '09171234567',
      businessEmail: '',
      websiteSocial: '',
    },
    payout: {
      method: 'BANK_ACCOUNT',
      accountHolderName: 'Acme Corp',
      provider: 'BDO',
      accountIdentifier: null,              // null → '' via ?? ''
      accountIdentifierMasked: 'XXXX-5678', // only masked version returned
    },
    documents: [],
  };
}

// ── Render helper ────────────────────────────────────────────────────────────

function renderOnStep(step, apiPayload) {
  mockGet.mockResolvedValue(apiPayload);
  return render(
    <MemoryRouter initialEntries={[`/seller/onboarding?step=${step}`]}>
      <Routes>
        <Route path="/seller/onboarding" element={<SellerOnboardingPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

// ── Preservation Tests ───────────────────────────────────────────────────────

describe('Property 2 — Preservation: Editable Field Restoration and Boolean Coercion Unchanged', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // ── Observation 1: editable field restoration on Step 2 ─────────────────

  /**
   * Observation test — direct verification that returning-seller editable fields
   * are rendered correctly when city/region/country are already correct.
   *
   * On UNFIXED code this MUST PASS — the bug only triggers when locked fields are null.
   */
  it('OBS-1: editable business fields are displayed correctly when API returns correct locked values', async () => {
    renderOnStep(2, returningSellerPayload());

    await waitFor(() => {
      expect(screen.getByLabelText(/Legal Business Name/i)).toBeInTheDocument();
    });

    expect(screen.getByLabelText(/Legal Business Name/i)).toHaveValue('Acme Corp');
    expect(screen.getByLabelText(/Store \/ Brand Name/i)).toHaveValue('Acme');
    expect(screen.getByLabelText(/Barangay/i)).toHaveValue('76-A');
    expect(screen.getByLabelText(/Postal \/ ZIP Code/i)).toHaveValue('8000');
    expect(screen.getByLabelText(/Business Contact Number/i)).toHaveValue('09171234567');
    expect(screen.getByLabelText(/Business Email/i)).toHaveValue('acme@example.com');
    expect(screen.getByLabelText(/Website \/ Social Media/i)).toHaveValue('https://acme.example.com');
  });

  /**
   * Observation test — locked fields show the correct defaults when API already
   * provides the correct locked values (the non-buggy path).
   */
  it('OBS-2: locked fields show correct defaults when API returns non-buggy values', async () => {
    renderOnStep(2, returningSellerPayload());

    await waitFor(() => {
      expect(screen.getByLabelText(/City \/ Municipality/i)).toBeInTheDocument();
    });

    expect(screen.getByLabelText(/City \/ Municipality/i)).toHaveValue('Davao City');
    expect(screen.getByLabelText(/Province \/ Region/i)).toHaveValue('Davao del Sur');
    expect(screen.getByLabelText(/Country/i)).toHaveValue('Philippines');
  });

  // ── Property-based test: editable fields preserved for all non-buggy inputs ─

  /**
   * Property 2a — Editable Field Restoration
   * Validates: Requirements 3.1, 3.2
   *
   * For all returning-seller payloads where city/region/country are already correct,
   * all editable fields are restored from the API response unchanged.
   *
   * Tests MUST PASS on unfixed code — the bug only fires when locked fields are null/empty.
   */
  it('P2a: editable business fields are always restored from API when locked fields are non-buggy', async () => {
    const editableFields = [
      { label: /Legal Business Name/i, key: 'legalBusinessName' },
      { label: /Store \/ Brand Name/i, key: 'storeBrandName' },
      { label: /Barangay/i, key: 'barangay' },
      { label: /Postal \/ ZIP Code/i, key: 'postalCode' },
      { label: /Business Contact Number/i, key: 'businessContactNumber' },
    ];

    // Focused set of representative non-buggy inputs (avoid full PBT render overhead)
    const samples = [
      { legalBusinessName: 'Sunrise Traders', storeBrandName: 'Sunrise', barangay: '1-A', postalCode: '8001', businessContactNumber: '09991234567' },
      { legalBusinessName: 'Metro Goods Inc', storeBrandName: 'MetroG', barangay: 'Buhangin', postalCode: '8002', businessContactNumber: '09181234567' },
      { legalBusinessName: 'ABC Enterprise', storeBrandName: 'ABC', barangay: 'Poblacion', postalCode: '8000', businessContactNumber: '09161234567' },
    ];

    for (const fields of samples) {
      cleanup();
      vi.clearAllMocks();
      renderOnStep(2, returningSellerPayload(fields));

      await waitFor(() => {
        expect(screen.getByLabelText(/Legal Business Name/i)).toBeInTheDocument();
      });

      for (const { label, key } of editableFields) {
        expect(screen.getByLabelText(label)).toHaveValue(fields[key]);
      }
    }
  }, 15000);

  // ── Observation 2: isOwner: false is not coerced ─────────────────────────

  /**
   * Observation test — `isOwner: false` from the API renders the "No" radio
   * as selected on Step 3 (unfixed code must pass this).
   */
  it('OBS-3: isOwner: false from API sets the "No" radio as checked on Step 3', async () => {
    renderOnStep(3, ownershipPayload({ isOwner: false }));

    await waitFor(() => {
      expect(screen.getAllByRole('radio').length).toBeGreaterThan(0);
    });

    // The radios are inside a fieldset — find Yes and No by looking at radio inputs
    // and checking their sibling text via closest label
    const radios = screen.getAllByRole('radio');
    // Yes radio = checked when isOwner: true; No radio = checked when isOwner: false
    // The component renders two radios: index 0 = Yes, index 1 = No
    const yesRadio = radios[0];
    const noRadio = radios[1];

    expect(noRadio).toBeChecked();
    expect(yesRadio).not.toBeChecked();
  });

  /**
   * Observation test — `isOwner: true` from the API renders the "Yes" radio
   * as selected on Step 3.
   */
  it('OBS-3b: isOwner: true from API sets the "Yes" radio as checked on Step 3', async () => {
    renderOnStep(3, ownershipPayload({ isOwner: true }));

    await waitFor(() => {
      expect(screen.getAllByRole('radio').length).toBeGreaterThan(0);
    });

    const radios = screen.getAllByRole('radio');
    const yesRadio = radios[0];
    const noRadio = radios[1];

    expect(yesRadio).toBeChecked();
    expect(noRadio).not.toBeChecked();
  });

  /**
   * Property 2b — Boolean isOwner Preservation
   * Validates: Requirements 3.4
   *
   * When the API provides isOwner: false, it must never be coerced to true.
   * `false ?? previous.isOwner` evaluates to `false`, so the null-coercion
   * guard (when added) must not break this.
   *
   * Tested on unfixed code: the current spread-only implementation must also
   * preserve false correctly (spread doesn't change false to true either).
   */
  it('P2b: isOwner boolean from API is preserved exactly — false stays false, true stays true', async () => {
    for (const isOwner of [false, true]) {
      cleanup();
      vi.clearAllMocks();
      renderOnStep(3, ownershipPayload({ isOwner }));

      await waitFor(() => {
        expect(screen.getAllByRole('radio').length).toBeGreaterThan(0);
      });

      const radios = screen.getAllByRole('radio');
      const yesRadio = radios[0]; // Yes = index 0
      const noRadio = radios[1];  // No  = index 1

      if (isOwner) {
        expect(yesRadio).toBeChecked();
        expect(noRadio).not.toBeChecked();
      } else {
        expect(noRadio).toBeChecked();
        expect(yesRadio).not.toBeChecked();
      }
    }
  });

  // ── Observation 3: taxNotApplicable: false is not coerced ───────────────

  /**
   * Observation test — `taxNotApplicable: false` from the API leaves the
   * checkbox unchecked on Step 4 (unfixed code must pass this).
   */
  it('OBS-4: taxNotApplicable: false from API leaves the checkbox unchecked on Step 4', async () => {
    renderOnStep(4, compliancePayload({ taxNotApplicable: false }));

    await waitFor(() => {
      // Look for the checkbox directly — it's in a label containing that text
      const checkboxes = screen.getAllByRole('checkbox');
      expect(checkboxes.length).toBeGreaterThan(0);
    });

    // The taxNotApplicable checkbox is the only checkbox on Step 4
    const checkbox = screen.getAllByRole('checkbox')[0];
    expect(checkbox).not.toBeChecked();
  });

  /**
   * Observation test — `taxNotApplicable: true` from the API leaves the
   * checkbox checked on Step 4.
   */
  it('OBS-5: taxNotApplicable: true from API leaves the checkbox checked on Step 4', async () => {
    renderOnStep(4, compliancePayload({ taxNotApplicable: true }));

    await waitFor(() => {
      const checkboxes = screen.getAllByRole('checkbox');
      expect(checkboxes.length).toBeGreaterThan(0);
    });

    const checkbox = screen.getAllByRole('checkbox')[0];
    expect(checkbox).toBeChecked();
  });

  /**
   * Property 2c — Boolean taxNotApplicable Preservation
   * Validates: Requirements 3.4
   *
   * When the API provides taxNotApplicable: false, the checkbox must remain unchecked.
   * When it provides true, the checkbox must be checked.
   * The null-coercion guard (when added) must not alter a legitimately saved false.
   */
  it('P2c: taxNotApplicable boolean from API is preserved exactly (no coercion)', async () => {
    for (const taxNotApplicable of [false, true]) {
      cleanup();
      vi.clearAllMocks();
      renderOnStep(4, compliancePayload({ taxNotApplicable }));

      await waitFor(() => {
        const checkboxes = screen.getAllByRole('checkbox');
        expect(checkboxes.length).toBeGreaterThan(0);
      });

      const checkbox = screen.getAllByRole('checkbox')[0];

      if (taxNotApplicable) {
        expect(checkbox).toBeChecked();
      } else {
        expect(checkbox).not.toBeChecked();
      }
    }
  });

  // ── Payout `?? ''` fallback ──────────────────────────────────────────────

  /**
   * Observation test — the existing `?? ''` pattern in applyPayload correctly
   * restores all payout fields on Step 5 when non-null values are provided.
   * accountIdentifier is blank (null from API → '' via ??) but masked version shown.
   */
  it('OBS-6: payout fields are restored from API with correct ?? "" fallback on Step 5', async () => {
    renderOnStep(5, payoutPayload());

    await waitFor(() => {
      expect(screen.getByLabelText(/Account Holder Name/i)).toBeInTheDocument();
    });

    expect(screen.getByLabelText(/Account Holder Name/i)).toHaveValue('Acme Corp');
    expect(screen.getByLabelText(/Bank Name/i)).toHaveValue('BDO');
    // accountIdentifier is null from API → '' via `?? ''`, input should be empty
    expect(screen.getByLabelText(/Bank Account Number/i)).toHaveValue('');
    // But the helper text shows the masked value
    expect(screen.getByText(/Saved securely as XXXX-5678/i)).toBeInTheDocument();
  });

  // ── validateStep(2) editable-field blocking ──────────────────────────────

  /**
   * Preservation test — validateStep(2) must still block when an editable required
   * field (legalBusinessName) is blank, even when locked fields hold correct defaults.
   *
   * This ensures the fix doesn't accidentally bypass required-field validation.
   * On unfixed code: locked fields are already correct in the non-buggy case,
   * so this test exercises the editable-field branch of validateStep(2).
   */
  it('OBS-7: validateStep(2) blocks on blank legalBusinessName even when locked fields are correct', async () => {
    const user = userEvent.setup();
    // Payload with correct locked fields but blank legalBusinessName
    const payload = returningSellerPayload({ legalBusinessName: '' });
    mockSaveStep.mockResolvedValue(payload);
    renderOnStep(2, payload);

    await waitFor(() => {
      expect(screen.getByLabelText(/Legal Business Name/i)).toBeInTheDocument();
    });

    // Locked fields should be correct (non-buggy path)
    expect(screen.getByLabelText(/City \/ Municipality/i)).toHaveValue('Davao City');
    expect(screen.getByLabelText(/Province \/ Region/i)).toHaveValue('Davao del Sur');
    expect(screen.getByLabelText(/Country/i)).toHaveValue('Philippines');

    // Click Next — validateStep blocks before saveStep is called
    await act(async () => {
      await user.click(screen.getByRole('button', { name: /^next$/i }));
    });

    // Wait for the error to appear
    await waitFor(() => {
      expect(screen.getByText(/Complete all required Business Identity fields/i)).toBeInTheDocument();
    });

    // Confirm the location error is NOT shown (locked fields are correct in this payload)
    expect(screen.queryByText(/Home Essential & Tools Portal seller businesses must operate in Davao City/i)).not.toBeInTheDocument();
  });
});
