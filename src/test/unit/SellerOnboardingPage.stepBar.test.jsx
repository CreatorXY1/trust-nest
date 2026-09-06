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

function renderOnboarding(onboarding, step = 1) {
    mockGet.mockResolvedValue({
        onboarding,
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

function stateOf(stepNumber) {
    return stepBar(stepNumber).getAttribute('data-step-state');
}

const initialOnboarding = {
    currentStep: 1,
    accountStatus: 'ACCOUNT_CREATED',
    businessStatus: 'NOT_STARTED',
    ownershipStatus: 'NOT_STARTED',
    complianceStatus: 'NOT_STARTED',
    payoutStatus: 'NOT_STARTED',
};

describe('Seller onboarding step bar colors', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('uses active white and future gray for initial onboarding', async () => {
        renderOnboarding(initialOnboarding);

        await waitFor(() => expect(screen.getByTitle('Go to Step 1: Account Setup')).toBeInTheDocument());

        expect(stateOf(1)).toBe('ACTIVE');
        expect(stateOf(2)).toBe('FUTURE');
        expect(stateOf(3)).toBe('FUTURE');
        expect(stepBar(1)).toHaveClass('seller-onboarding-step__bar--active');
        expect(stepBar(1)).not.toHaveClass('bg-white');
        [1, 2, 3, 4, 5].forEach((stepNumber) => {
            expect(stepBar(stepNumber)).toHaveClass('seller-onboarding-step__bar');
        });
    });

    it('redirects a direct future-step URL to the first incomplete step', async () => {
        renderOnboarding({ ...initialOnboarding, currentStep: 2 }, 4);

        await waitFor(() => expect(screen.getByRole('heading', { name: 'Business Identity' })).toBeInTheDocument());

        expect(screen.getByTitle('Go to Step 2: Business Identity')).toHaveAttribute('aria-current', 'step');
        expect(screen.getByTitle('Go to Step 3: Ownership & Authorization')).toBeDisabled();
    });

    it.each([
        [2, { ...initialOnboarding, currentStep: 2 }],
        [3, { ...initialOnboarding, currentStep: 3, businessStatus: 'SUBMITTED' }],
        [4, { ...initialOnboarding, currentStep: 4, businessStatus: 'SUBMITTED', ownershipStatus: 'SUBMITTED' }],
    ])('maps persisted progress through step %s to completed, active, and future states', async (_step, onboarding) => {
        renderOnboarding(onboarding);

        await waitFor(() => expect(screen.getByTitle('Go to Step 1: Account Setup')).toBeInTheDocument());

        const expectedStates = onboarding.currentStep === 2
            ? ['COMPLETED', 'ACTIVE', 'FUTURE', 'FUTURE', 'FUTURE']
            : onboarding.currentStep === 3
                ? ['COMPLETED', 'COMPLETED', 'ACTIVE', 'FUTURE', 'FUTURE']
                : ['COMPLETED', 'COMPLETED', 'COMPLETED', 'ACTIVE', 'FUTURE'];
        expectedStates.forEach((state, index) => expect(stateOf(index + 1)).toBe(state));
    });

    it('keeps completed steps green when they are revisited and navigation repeats', async () => {
        const user = userEvent.setup();
        renderOnboarding({
            ...initialOnboarding,
            currentStep: 4,
            businessStatus: 'SUBMITTED',
            ownershipStatus: 'SUBMITTED',
            complianceStatus: 'INCOMPLETE',
        }, 4);

        await waitFor(() => expect(screen.getByTitle('Go to Step 4: Verification & Compliance')).toBeInTheDocument());
        await user.click(screen.getByTitle('Go to Step 2: Business Identity'));
        expect(stateOf(1)).toBe('COMPLETED');
        expect(stateOf(2)).toBe('COMPLETED');
        expect(stateOf(3)).toBe('COMPLETED');
        expect(stateOf(4)).toBe('ACTIVE');

        await user.click(screen.getByTitle('Go to Step 3: Ownership & Authorization'));
        await user.click(screen.getByTitle('Go to Step 4: Verification & Compliance'));

        expect(stateOf(1)).toBe('COMPLETED');
        expect(stateOf(2)).toBe('COMPLETED');
        expect(stateOf(3)).toBe('COMPLETED');
        expect(stateOf(4)).toBe('ACTIVE');
        expect(stepBar(4)).not.toHaveClass('bg-white', 'bg-slate-200', 'opacity-60');
    });

    it('keeps disabled future bars gray without opacity distortion', async () => {
        renderOnboarding({ ...initialOnboarding, currentStep: 2 });

        await waitFor(() => expect(screen.getByTitle('Go to Step 5: Payout Setup')).toBeInTheDocument());

        expect(stateOf(3)).toBe('FUTURE');
        expect(stateOf(4)).toBe('FUTURE');
        expect(stateOf(5)).toBe('FUTURE');
        expect(stepBar(5).parentElement).toHaveAttribute('disabled');
        expect(stepBar(5).parentElement).not.toHaveClass('opacity-60');
    });
});