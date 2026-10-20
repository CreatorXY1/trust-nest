import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import StoreHubPayoutPanel from '../../pages/storeHub/StoreHubPayoutPanel';
import { authAPI } from '../../services/api';

vi.mock('../../services/api', () => ({
  authAPI: {
    storeHubPayoutOverview: vi.fn(),
    requestStoreHubPayoutChange: vi.fn(),
    storeHubPayoutChangeRequests: vi.fn(),
    reviewStoreHubPayoutChange: vi.fn(),
    submitStoreHubPayoutDestination: vi.fn(),
  },
}));

const request = { id: 'request-1', status: 'APPROVED', reason: 'Update the business bank account.', created_at: '2026-10-01T10:00:00Z', requested_by_name: 'Seller One' };

describe('StoreHubPayoutPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authAPI.storeHubPayoutOverview.mockResolvedValue({
      ready: true,
      currentDestination: { id: 'destination-1', version: 1, method: 'BANK_ACCOUNT', account_holder_name: 'Green Market', provider: 'Sample Bank', account_identifier_last4: '6789', currency: 'PHP', status: 'VERIFIED' },
      latestDestination: null,
      events: [],
    });
    authAPI.storeHubPayoutChangeRequests.mockResolvedValue([]);
    authAPI.requestStoreHubPayoutChange.mockResolvedValue({ id: 'new-request' });
    authAPI.reviewStoreHubPayoutChange.mockResolvedValue({ status: 'APPROVED' });
    authAPI.submitStoreHubPayoutDestination.mockResolvedValue({ id: 'new-destination', status: 'SUBMITTED' });
  });

  afterEach(() => cleanup());

  it('lets a Seller request a change without exposing Manager controls', async () => {
    const user = userEvent.setup();
    render(<StoreHubPayoutPanel role="SELLER" />);
    expect(await screen.findByText('•••• 6789')).toBeTruthy();
    const sellerPanel = screen.getByRole('region', { name: 'Business payout' });
    expect(sellerPanel).toHaveClass('store-hub-payout-panel--seller');
    expect(sellerPanel).not.toHaveClass('bg-white');
    expect(screen.getByRole('button', { name: 'Send request to Manager' })).toBeDisabled();
    expect(authAPI.storeHubPayoutChangeRequests).not.toHaveBeenCalled();
    expect(screen.queryByRole('heading', { name: 'Seller change requests' })).toBeNull();

    await user.type(screen.getByLabelText('Reason'), 'Please update our business payout bank account.');
    await user.click(screen.getByRole('button', { name: 'Send request to Manager' }));
    await waitFor(() => expect(authAPI.requestStoreHubPayoutChange).toHaveBeenCalledWith('Please update our business payout bank account.'));
    expect(await screen.findByRole('status')).toHaveTextContent('Payout change request sent to the business Manager.');
  });

  it('allows a Manager to approve a Seller request and only submit a destination against an approved request', async () => {
    const user = userEvent.setup();
    authAPI.storeHubPayoutChangeRequests
      .mockResolvedValueOnce([{ ...request, status: 'OPEN' }])
      .mockResolvedValueOnce([request]);
    render(<StoreHubPayoutPanel role="MANAGER" />);
    const managerPanel = screen.getByRole('region', { name: 'Business payout' });
    expect(managerPanel).toHaveClass('bg-white');
    expect(managerPanel).not.toHaveClass('store-hub-payout-panel--seller');
    expect(await screen.findByText(/Update the business bank account/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(authAPI.reviewStoreHubPayoutChange).toHaveBeenCalledWith('request-1', 'APPROVED', undefined));
    expect(await screen.findByRole('option', { name: /Seller One/ })).toBeTruthy();

    await user.selectOptions(screen.getByLabelText('Approved request'), 'request-1');
    await user.type(screen.getByLabelText('Account holder name'), 'Green Market Cooperative');
    await user.type(screen.getByLabelText('Bank or provider'), 'Sample Bank');
    const accountNumber = 'ABC123456789';
    await user.type(screen.getByRole('textbox', { name: /Account identifier/ }), accountNumber);
    await user.click(screen.getByRole('button', { name: 'Submit for Admin/Finance verification' }));

    await waitFor(() => expect(authAPI.submitStoreHubPayoutDestination).toHaveBeenCalledWith({
      method: 'BANK_ACCOUNT', accountHolderName: 'Green Market Cooperative', provider: 'Sample Bank', accountIdentifier: accountNumber, requestId: 'request-1',
    }));
    expect(screen.queryByText(accountNumber)).toBeNull();
    expect(await screen.findByRole('status')).toHaveTextContent('New destination submitted for TrustNest Admin/Finance verification. It is not active until verified.');
  });

  it('requires a reason before declining a change request', async () => {
    const user = userEvent.setup();
    authAPI.storeHubPayoutChangeRequests.mockResolvedValue([{ ...request, status: 'OPEN' }]);
    render(<StoreHubPayoutPanel role="MANAGER" />);
    await screen.findByText(/Update the business bank account/);
    expect(screen.getByText('Decline', { selector: 'button' })).toBeDisabled();
    await user.type(screen.getByLabelText(/Decision note/), 'Reason is too short.');
    expect(screen.getByText('Decline', { selector: 'button' })).toBeEnabled();
    await user.click(screen.getByText('Decline', { selector: 'button' }));
    await waitFor(() => expect(authAPI.reviewStoreHubPayoutChange).toHaveBeenCalledWith('request-1', 'DECLINED', 'Reason is too short.'));
  });
});
