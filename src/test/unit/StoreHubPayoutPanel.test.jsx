import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import StoreHubPayoutPanel from '../../pages/storeHub/StoreHubPayoutPanel';
import { authAPI } from '../../services/api';

vi.mock('../../services/api', () => ({
  authAPI: {
    storeHubPayoutOverview: vi.fn(),
    storeHubPayoutRequests: vi.fn(),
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
    authAPI.storeHubPayoutRequests.mockResolvedValue([]);
  });

  afterEach(() => cleanup());

  it('keeps Seller payout controls read-only', async () => {
    render(<StoreHubPayoutPanel role="SELLER" />);
    expect(await screen.findByText('•••• 6789')).toBeTruthy();
    const sellerPanel = screen.getByRole('region', { name: 'Business revenue & payout status' });
    expect(sellerPanel).toHaveClass('store-hub-payout-panel--seller');
    expect(sellerPanel).not.toHaveClass('bg-white');
    expect(authAPI.storeHubPayoutRequests).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/read-only/i)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /submit payout request/i })).toBeNull();
  });

});
