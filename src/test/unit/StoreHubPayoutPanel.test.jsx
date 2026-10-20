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
    expect(authAPI.storeHubPayoutChangeRequests).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('heading', { name: 'Seller change requests' })).toBeNull();

    await user.type(screen.getByLabelText('Reason'), 'Please update our business payout bank account.');
    await user.click(screen.getByRole('button', { name: 'Send request to Manager' }));
    await waitFor(() => expect(authAPI.requestStoreHubPayoutChange).toHaveBeenCalledWith('Please update our business payout bank account.'));
    expect(await screen.findByRole('status')).toHaveTextContent('Payout change request sent to the business Manager.');
  });

});
