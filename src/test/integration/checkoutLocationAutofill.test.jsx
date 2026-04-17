import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import CheckoutPage from '../../pages/checkout/CheckoutPage';

const listAddressesMock = vi.fn();
const createAddressMock = vi.fn();
const setDefaultAddressMock = vi.fn();
const createOrderMock = vi.fn();
const clearCartMock = vi.fn();
const originalGeolocation = window.navigator.geolocation;

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({
    user: {
      id: 'buyer-1',
      name: 'Jeffrey Autentico',
      email: 'jeffrey@example.com',
    },
  }),
}));

vi.mock('../../context/CartContext', () => ({
  useCart: () => ({
    items: [
      {
        key: 'item-1',
        productId: 'product-1',
        quantity: 1,
        name: 'Redmagic 11 Air',
        price: 33866.99,
        currency: 'PHP',
      },
    ],
    subtotal: 33866.99,
    escrowFees: 1016.01,
    clearCart: clearCartMock,
    isEmpty: false,
  }),
}));

vi.mock('../../context/CurrencyContext', () => ({
  useCurrency: () => ({
    formatAmount: (amount) => `PHP ${amount}`,
    formatRaw: (amount) => `PHP ${Number(amount).toFixed(2)}`,
  }),
}));

vi.mock('../../services/api', () => ({
  addressesAPI: {
    list: (...args) => listAddressesMock(...args),
    create: (...args) => createAddressMock(...args),
    setDefault: (...args) => setDefaultAddressMock(...args),
  },
  ordersAPI: {
    create: (...args) => createOrderMock(...args),
  },
}));

vi.mock('../../components/buyer/EscrowBardge', () => ({
  default: () => <div>Escrow Protected Transaction</div>,
}));

function getField(labelPattern) {
  const label = screen.getByText(labelPattern);
  const field = label.parentElement?.querySelector('input');

  if (!field) {
    throw new Error(`Unable to find field for label: ${labelPattern}`);
  }

  return field;
}

describe('CheckoutPage location autofill', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listAddressesMock.mockResolvedValue({ addresses: [] });

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          locality: 'Poblacion District',
          city: 'Davao',
          principalSubdivision: 'Davao del Sur',
          postcode: '8000',
          countryName: 'Philippines',
          plusCode: '6QV7+123',
        }),
      })
    );

    Object.defineProperty(window.navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: vi.fn((success) =>
          success({
            coords: {
              latitude: 7.0707,
              longitude: 125.6087,
            },
          })
        ),
      },
    });
  });

  afterEach(() => {
    Object.defineProperty(window.navigator, 'geolocation', {
      configurable: true,
      value: originalGeolocation,
    });
    vi.unstubAllGlobals();
  });

  it('lets the buyer auto-fill a checkout address from shared location', async () => {
    const user = userEvent.setup();

    render(
      <MemoryRouter>
        <CheckoutPage />
      </MemoryRouter>
    );

    await screen.findByText(/No saved addresses yet\./i);

    await user.click(screen.getByRole('button', { name: /Add Address/i }));

    expect(
      screen.getByText(/Add it manually or share your location/i)
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Share Location/i }));

    await waitFor(() => {
      expect(window.navigator.geolocation.getCurrentPosition).toHaveBeenCalledTimes(1);
      expect(fetch).toHaveBeenCalledTimes(1);
    });

    await user.click(await screen.findByRole('button', { name: /Use This Location/i }));

    expect(getField(/^Address Line 1/)).toHaveValue('Poblacion District');
    expect(getField(/^City$/)).toHaveValue('Davao');
    expect(getField(/^Province$/)).toHaveValue('Davao del Sur');
    expect(getField(/^ZIP$/)).toHaveValue('8000');
    expect(getField(/^Country$/)).toHaveValue('Philippines');
  });
});
