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
    await user.click(screen.getByRole('button', { name: /create account/i }));

    await waitFor(() => expect(registerMock).toHaveBeenCalledWith(expect.objectContaining({
      accountType: 'buyer', email: 'buyer@example.com', name: 'Jeffrey Buyer',
    })));
    expect(await screen.findByText('Buyer Dashboard')).toBeInTheDocument();
  });

  it('uses Step 1 account setup and does not collect business or currency data', async () => {
    const user = userEvent.setup();
    registerMock.mockResolvedValue({ id: 'seller-1', role: 'seller', seller_type: 'business' });
    renderRegisterPage('/register?type=business_seller');

    expect(screen.getByText(/Step 1 of 5/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/First Name/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Middle Name/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Last Name/)).toBeInTheDocument();
    expect(screen.queryByText(/Preferred Currency/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Full Name \/ Business Name/i)).not.toBeInTheDocument();

    await user.type(screen.getByLabelText(/First Name/), 'Jeffrey');
    await user.type(screen.getByLabelText(/Last Name/), 'Seller');
    await user.type(screen.getByLabelText(/Email Address/), 'seller@example.com');
    await user.type(screen.getByLabelText(/Phone Number/), '09171234567');
    await user.type(screen.getByLabelText(/^Password/), 'SellerPass123!');
    await user.type(screen.getByLabelText(/Confirm Password/), 'SellerPass123!');
    await user.click(screen.getByRole('button', { name: /create account & continue/i }));

    await waitFor(() => expect(registerMock).toHaveBeenCalledWith(expect.objectContaining({
      accountType: 'business_seller',
      firstName: 'Jeffrey',
      lastName: 'Seller',
      email: 'seller@example.com',
      phone: '09171234567',
      portal: 'seller',
    })));
    const request = registerMock.mock.calls[0][0];
    expect(request).not.toHaveProperty('preferredCurrency');
    expect(request).not.toHaveProperty('businessType');
    expect(await screen.findByText('Seller Onboarding')).toBeInTheDocument();
  });

  it('blocks weak seller passwords before the account request', async () => {
    const user = userEvent.setup();
    renderRegisterPage('/register?type=business_seller');
    await user.type(screen.getByLabelText(/First Name/), 'Jeffrey');
    await user.type(screen.getByLabelText(/Last Name/), 'Seller');
    await user.type(screen.getByLabelText(/Email Address/), 'seller@example.com');
    await user.type(screen.getByLabelText(/Phone Number/), '09171234567');
    await user.type(screen.getByLabelText(/^Password/), 'password123');
    await user.type(screen.getByLabelText(/Confirm Password/), 'password123');
    await user.click(screen.getByRole('button', { name: /create account/i }));

    expect(await screen.findByText(/security requirements/i)).toBeInTheDocument();
    expect(registerMock).not.toHaveBeenCalled();
  });
});
