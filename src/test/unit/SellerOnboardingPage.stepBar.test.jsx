import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import SellerOnboardingPage from '../../pages/seller/SellerOnboardingPage';

const mockGet = vi.fn();

vi.mock('../../context/AuthContext', () => ({
    useAuth: () => ({ user: { email: 'seller@example.com', role: 'seller', emailVerificationStatus: 'VERIFIED' } }),
}));

vi.mock('../../services/api', () => ({
    authAPI: { requestEmailVerification: vi.fn() },
    sellerOnboardingAPI: {
        get: (...args) => mockGet(...args),
        saveStep: vi.fn(),
        uploadDocument: vi.fn(),
        submit: vi.fn(),
    },
}));

function renderOnboarding(step = 2) {
    mockGet.mockResolvedValue({
        onboarding: {
            currentStep: 3,
            accountStatus: 'ACCOUNT_CREATED',
            businessStatus: 'INCOMPLETE',
            ownershipStatus: 'NOT_STARTED',
            complianceStatus: 'NOT_STARTED',
            payoutStatus: 'NOT_STARTED',
        },
        user: { email: 'seller@example.com', emailVerificationStatus: 'VERIFIED' },
        business: {},
        documents: [],
    });

    return render(
        <MemoryRouter initialEntries={[`/seller/onboarding?step=${step}`]}>
            <Routes>
                <Route path="/seller/onboarding" element={<SellerOnboardingPage />} />
            </Routes>
        </MemoryRouter>,
    );
}

function stepBar(stepNumber) {
    return screen.getByTitle(`Go to Step ${stepNumber}: ${['Account Setup', 'Business Identity', 'Ownership & Authorization', 'Verification & Compliance', 'Payout Setup'][stepNumber - 1]}`).firstElementChild;
}

describe('Seller onboarding step bar colors', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('uses green for steps left behind, white for the active step, and gray for future steps', async () => {
        renderOnboarding();

        await waitFor(() => expect(screen.getByTitle('Go to Step 2: Business Identity')).toBeInTheDocument());

        expect(stepBar(1)).toHaveClass('bg-emerald-500');
        expect(stepBar(2)).toHaveClass('bg-white');
        expect(stepBar(3)).toHaveClass('bg-slate-200');
    });

    it('returns a revisited step to white without leaving blue or red step-bar classes', async () => {
        const user = userEvent.setup();
        renderOnboarding();

        await waitFor(() => expect(screen.getByTitle('Go to Step 3: Ownership & Authorization')).toBeInTheDocument());
        await user.click(screen.getByTitle('Go to Step 3: Ownership & Authorization'));

        expect(stepBar(2)).toHaveClass('bg-emerald-500');
        expect(stepBar(3)).toHaveClass('bg-white');

        await user.click(screen.getByTitle('Go to Step 2: Business Identity'));

        expect(stepBar(2)).toHaveClass('bg-white');
        expect(stepBar(2)).not.toHaveClass('bg-blue-400', 'bg-red-400');
    });
});