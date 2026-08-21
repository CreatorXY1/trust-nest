import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import RegisterPage from '../../pages/auth/RegisterPage';

const registerMock = vi.fn();

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({
    register: (...args) => registerMock(...args),
  }),
}));

function getFieldByLabel(labelText, selector = 'input') {
  const label = screen.getByText(labelText);
  const container = label.parentElement;
  const field = container?.querySelector(selector);

  if (!field) {
    throw new Error(`Unable to find ${selector} for label: ${labelText}`);
  }

  return field;
}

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
    registerMock.mockResolvedValue({
      id: 'user-1',
      role: 'buyer',
    });
  });

  it('redirects buyer registrations to the buyer dashboard', async () => {
    const user = userEvent.setup();

    renderRegisterPage('/register?type=buyer');

    await user.type(getFieldByLabel('Full Name'), 'Jeffrey Buyer');
    await user.type(getFieldByLabel('Email Address'), 'buyer@example.com');
    await user.type(getFieldByLabel('Password'), 'buyer-pass-123');
    await user.type(getFieldByLabel('Confirm Password'), 'buyer-pass-123');
    await user.click(screen.getByRole('button', { name: /create buyer account/i }));

    await waitFor(() => {
      expect(registerMock).toHaveBeenCalledWith(expect.objectContaining({
        accountType: 'buyer',
        email: 'buyer@example.com',
        name: 'Jeffrey Buyer',
      }));
    });

    expect(await screen.findByText('Buyer Dashboard')).toBeInTheDocument();
  });

  it('blocks seller step progression until required business details are present', async () => {
    const user = userEvent.setup();

    renderRegisterPage('/register?type=business_seller&company=mandaue-foam');

    await user.type(getFieldByLabel('Full Name / Business Name'), 'Jeffrey Seller');
    await user.type(getFieldByLabel('Email Address'), 'seller@example.com');
    await user.type(getFieldByLabel('Password'), 'seller-pass-123');
    await user.type(getFieldByLabel('Confirm Password'), 'seller-pass-123');
    await user.click(screen.getByRole('button', { name: /next step/i }));
    await screen.findByText('Business Details');
    await user.click(screen.getByRole('button', { name: /next step/i }));

    expect(await screen.findByText('Business type is required.')).toBeInTheDocument();
    expect(registerMock).not.toHaveBeenCalled();
  });

  it('submits complete seller registrations and redirects to seller onboarding', async () => {
    const user = userEvent.setup();

    registerMock.mockResolvedValue({
      id: 'seller-1',
      role: 'seller',
      seller_type: 'business',
    });

    renderRegisterPage('/register?type=business_seller&company=mandaue-foam');

    await user.type(getFieldByLabel('Full Name / Business Name'), 'Jeffrey Seller');
    await user.type(getFieldByLabel('Email Address'), 'seller@example.com');
    await user.type(getFieldByLabel('Password'), 'seller-pass-123');
    await user.type(getFieldByLabel('Confirm Password'), 'seller-pass-123');
    await user.click(screen.getByRole('button', { name: /next step/i }));

    await user.selectOptions(getFieldByLabel('Business Type', 'select'), 'company');
    await user.type(getFieldByLabel('Store / Brand Name'), 'TrustNest Store');
    await user.type(getFieldByLabel('Business Address'), '123 Seller Street');
    await user.type(getFieldByLabel('Business City'), 'Davao');
    await user.type(getFieldByLabel('Business Country'), 'Philippines');
    await user.click(screen.getByRole('button', { name: /next step/i }));

    await user.type(getFieldByLabel('Government-issued ID Number'), 'GOV-12345');
    await user.click(screen.getByRole('button', { name: /next step/i }));

    await user.selectOptions(getFieldByLabel('Payout Method', 'select'), 'Bank');
    await user.clear(getFieldByLabel('Preferred Currency'));
    await user.type(getFieldByLabel('Preferred Currency'), 'usd');
    await user.type(getFieldByLabel('Bank / Processor Account Details'), 'Bank Account 123');
    await user.click(screen.getByRole('button', { name: /create seller account/i }));

    await waitFor(() => {
      expect(registerMock).toHaveBeenCalledWith(expect.objectContaining({
        accountType: 'business_seller',
        businessType: 'company',
        storeName: 'TrustNest Store',
        businessAddress: '123 Seller Street',
        businessCity: 'Davao',
        businessCountry: 'Philippines',
        governmentIdNumber: 'GOV-12345',
        payoutMethod: 'Bank',
        payoutAccount: 'Bank Account 123',
        preferredCurrency: 'USD',
      }));
    });

    expect(await screen.findByText('Seller Onboarding')).toBeInTheDocument();
  });
});
