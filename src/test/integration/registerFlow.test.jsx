import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import RegisterPage from '../../pages/auth/RegisterPage';

const registerMock = vi.fn();
const verifyOtpMock = vi.fn();
const resendOtpMock = vi.fn();

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({
    register: (...args) => registerMock(...args),
    verifyOtp: (...args) => verifyOtpMock(...args),
    resendOtp: (...args) => resendOtpMock(...args),
  }),
}));

function renderRegisterPage(initialEntry) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/buyer/dashboard" element={<div>Buyer Dashboard</div>} />
        <Route path="/seller/onboarding" element={<div>Seller Onboarding</div>} />
      </Routes>
    </MemoryRouter>
  );
}

describe('RegisterPage registration flow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    registerMock.mockResolvedValue({ id: 'user-1', role: 'buyer' });
  });

  it('redirects buyer registrations to the buyer dashboard when registration completes directly', async () => {
    const user = userEvent.setup();
    renderRegisterPage('/register?type=buyer');
    await user.type(screen.getByLabelText(/Full Name/), 'Jeffrey Buyer');
    await user.type(screen.getByLabelText(/Email Address/), 'buyer@example.com');
    await user.type(screen.getByLabelText(/^Password/), 'BuyerPass123!');
    await user.type(screen.getByLabelText(/Confirm Password/), 'BuyerPass123!');
    const submit = screen.getByRole('button', { name: /create account/i });
    expect(submit).toBeDisabled();
    await user.click(screen.getByRole('checkbox'));
    await user.click(submit);

    await waitFor(() => expect(registerMock).toHaveBeenCalledWith(expect.objectContaining({
      accountType: 'buyer', email: 'buyer@example.com', name: 'Jeffrey Buyer',
    })));
    expect(await screen.findByText('Buyer Dashboard')).toBeInTheDocument();
  });

  it('does not allow public self-registration as a Seller', async () => {
    const user = userEvent.setup();
    renderRegisterPage('/register?type=business_seller');

    expect(screen.queryByLabelText(/First Name/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Last Name/)).not.toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Business Seller/i })).not.toBeInTheDocument();
    await user.type(screen.getByLabelText(/Full Name/), 'Jeffrey Employee');
    await user.type(screen.getByLabelText(/Email Address/), 'seller@example.com');
    await user.type(screen.getByLabelText(/^Password/), 'SellerPass123!');
    await user.type(screen.getByLabelText(/Confirm Password/), 'SellerPass123!');
    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: /create account/i }));

    await waitFor(() => expect(registerMock).toHaveBeenCalledWith(expect.objectContaining({
      accountType: 'buyer',
      name: 'Jeffrey Employee',
      email: 'seller@example.com',
    })));
    expect(await screen.findByText('Buyer Dashboard')).toBeInTheDocument();
  });

});
