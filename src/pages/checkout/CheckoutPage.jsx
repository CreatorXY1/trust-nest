import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useCart } from '../../context/CartContext';
import { useAuth } from '../../context/AuthContext';
import { useCurrency } from '../../context/CurrencyContext';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import EscrowBadge from '../../components/buyer/EscrowBardge';
import { addressesAPI, ordersAPI } from '../../services/api';

const SHIPPING_FEE = 0; // Free shipping for all products

// Helper to format amount in a specific currency
function formatInCurrency(amount, currencyCode) {
  try {
    return new Intl.NumberFormat('en', {
      style: 'currency',
      currency: currencyCode || 'USD',
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currencyCode || 'USD'} ${amount.toFixed(2)}`;
  }
}

const EMPTY_ADDRESS = {
  fullName: '',
  phone: '',
  line1: '',
  line2: '',
  city: '',
  province: '',
  zip: '',
  country: 'Philippines',
  isDefault: false,
};

export default function CheckoutPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { formatAmount, formatRaw } = useCurrency();
  const { items, subtotal, escrowFees, clearCart, isEmpty } = useCart();

  const [addresses, setAddresses] = useState([]);
  const [selectedAddressId, setSelectedAddressId] = useState('');
  const [addressForm, setAddressForm] = useState(EMPTY_ADDRESS);
  const [loadingAddresses, setLoadingAddresses] = useState(true);
  const [savingAddress, setSavingAddress] = useState(false);
  const [placingOrder, setPlacingOrder] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState('CARD');
  const [showAddressForm, setShowAddressForm] = useState(false);
  const [error, setError] = useState('');

  const shipping = isEmpty ? 0 : SHIPPING_FEE;
  const total = subtotal + escrowFees + shipping;

  useEffect(() => {
    let ignore = false;

    async function loadAddresses() {
      try {
        setLoadingAddresses(true);
        const data = await addressesAPI.list();
        if (ignore) return;
        const nextAddresses = data.addresses ?? [];
        setAddresses(nextAddresses);
        const preferred = nextAddresses.find((item) => item.is_default) ?? nextAddresses[0];
        setSelectedAddressId(preferred?.id ?? '');
      } catch (err) {
        if (!ignore) setError(err.message ?? 'Failed to load saved addresses.');
      } finally {
        if (!ignore) setLoadingAddresses(false);
      }
    }

    loadAddresses();
    return () => { ignore = true; };
  }, []);

  const selectedAddress = useMemo(
    () => addresses.find((item) => item.id === selectedAddressId) ?? null,
    [addresses, selectedAddressId]
  );

  async function handleAddAddress(event) {
    event.preventDefault();

    if (!addressForm.fullName || !addressForm.phone || !addressForm.line1 || !addressForm.city || !addressForm.province || !addressForm.zip) {
      setError('Please complete all required address fields.');
      return;
    }

    try {
      setSavingAddress(true);
      setError('');

      const shouldDefault = addresses.length === 0 || addressForm.isDefault;
      const data = await addressesAPI.create({
        ...addressForm,
        isDefault: shouldDefault,
      });

      const newAddress = data.address;
      const next = shouldDefault
        ? [{ ...newAddress, is_default: true }, ...addresses.map((item) => ({ ...item, is_default: false }))]
        : [...addresses, newAddress];

      setAddresses(next);
      setSelectedAddressId(newAddress.id);
      setAddressForm(EMPTY_ADDRESS);
      setShowAddressForm(false);
    } catch (err) {
      setError(err.message ?? 'Failed to save address.');
    } finally {
      setSavingAddress(false);
    }
  }

  async function handleSetDefault(id) {
    try {
      await addressesAPI.setDefault(id);
      setAddresses((prev) => prev.map((item) => ({ ...item, is_default: item.id === id })));
      setSelectedAddressId(id);
    } catch (err) {
      setError(err.message ?? 'Failed to set default address.');
    }
  }

  async function handlePlaceOrder() {
    if (isEmpty) {
      setError('Your cart is empty.');
      return;
    }
    if (!selectedAddress) {
      setError('Select a shipping address first.');
      return;
    }

    try {
      setPlacingOrder(true);
      setError('');

      const payload = {
        items: items.map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
        })),
        shippingAddress: {
          id: selectedAddress.id,
          fullName: selectedAddress.full_name ?? selectedAddress.fullName,
          phone: selectedAddress.phone,
          line1: selectedAddress.line1,
          line2: selectedAddress.line2,
          city: selectedAddress.city,
          province: selectedAddress.province,
          zip: selectedAddress.zip,
          country: selectedAddress.country,
        },
        paymentMethod,
      };

      const data = await ordersAPI.create(payload);
      clearCart();
      navigate(`/orders/${data.orderId}`, { replace: true });
    } catch (err) {
      setError(err.message ?? 'Failed to place order.');
    } finally {
      setPlacingOrder(false);
    }
  }

  if (isEmpty) {
    return (
      <div className="glass rounded-2xl border border-navy-400/30 p-8 text-center max-w-2xl mx-auto">
        <h1 className="text-3xl font-display font-bold mb-2">Checkout is ready</h1>
        <p className="text-slate-muted mb-6">Add items to your cart before placing an order.</p>
        <Link to="/products">
          <Button>Browse Products</Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[2fr_1fr] pb-6">
      <section className="space-y-5">
        <div>
          <h1 className="text-3xl font-display font-bold">Secure Checkout</h1>
          <p className="text-slate-muted mt-1">Buyer: {user?.name} ({user?.email})</p>
        </div>

        {error && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {error}
          </div>
        )}

        <article className="glass rounded-2xl border border-navy-400/30 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-display font-semibold">Shipping Address</h2>
            <Button type="button" variant="ghost" size="sm" onClick={() => setShowAddressForm((v) => !v)}>
              {showAddressForm ? 'Cancel' : 'Add Address'}
            </Button>
          </div>

          {loadingAddresses ? (
            <p className="text-sm text-slate-muted">Loading addresses...</p>
          ) : addresses.length === 0 ? (
            <p className="text-sm text-slate-muted">No saved addresses yet.</p>
          ) : (
            <div className="space-y-3">
              {addresses.map((address) => {
                const fullName = address.full_name ?? address.fullName;
                const isDefault = Boolean(address.is_default);
                const isSelected = address.id === selectedAddressId;

                return (
                  <label
                    key={address.id}
                    className={`block rounded-xl border p-4 cursor-pointer transition-colors ${isSelected ? 'border-gold-400/60 bg-gold-400/10' : 'border-navy-400/30 bg-navy-800/50'
                      }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <input
                          type="radio"
                          name="selectedAddress"
                          checked={isSelected}
                          onChange={() => setSelectedAddressId(address.id)}
                          className="mt-1"
                        />
                        <div>
                          <p className="font-medium">{fullName}</p>
                          <p className="text-sm text-slate-muted">{address.phone}</p>
                          <p className="text-sm text-slate-dim">
                            {address.line1}
                            {address.line2 ? `, ${address.line2}` : ''}
                            {`, ${address.city}, ${address.province} ${address.zip}, ${address.country}`}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-col gap-2">
                        {isDefault ? (
                          <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                            Default
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="text-xs text-slate-muted hover:text-slate-text"
                            onClick={() => handleSetDefault(address.id)}
                          >
                            Set default
                          </button>
                        )}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          )}

          {showAddressForm && (
            <form onSubmit={handleAddAddress} className="space-y-3 border-t border-navy-400/20 pt-4">
              <div className="grid gap-3 md:grid-cols-2">
                <Input
                  label="Full Name"
                  required
                  value={addressForm.fullName}
                  onChange={(event) => setAddressForm((prev) => ({ ...prev, fullName: event.target.value }))}
                />
                <Input
                  label="Phone"
                  required
                  value={addressForm.phone}
                  onChange={(event) => setAddressForm((prev) => ({ ...prev, phone: event.target.value }))}
                />
              </div>
              <Input
                label="Address Line 1"
                required
                value={addressForm.line1}
                onChange={(event) => setAddressForm((prev) => ({ ...prev, line1: event.target.value }))}
              />
              <Input
                label="Address Line 2 (Optional)"
                value={addressForm.line2}
                onChange={(event) => setAddressForm((prev) => ({ ...prev, line2: event.target.value }))}
              />
              <div className="grid gap-3 md:grid-cols-4">
                <Input
                  label="City"
                  required
                  value={addressForm.city}
                  onChange={(event) => setAddressForm((prev) => ({ ...prev, city: event.target.value }))}
                />
                <Input
                  label="Province"
                  required
                  value={addressForm.province}
                  onChange={(event) => setAddressForm((prev) => ({ ...prev, province: event.target.value }))}
                />
                <Input
                  label="ZIP"
                  required
                  value={addressForm.zip}
                  onChange={(event) => setAddressForm((prev) => ({ ...prev, zip: event.target.value }))}
                />
                <Input
                  label="Country"
                  value={addressForm.country}
                  onChange={(event) => setAddressForm((prev) => ({ ...prev, country: event.target.value }))}
                />
              </div>
              <label className="flex items-center gap-2 text-sm text-slate-muted">
                <input
                  type="checkbox"
                  checked={addressForm.isDefault}
                  onChange={(event) => setAddressForm((prev) => ({ ...prev, isDefault: event.target.checked }))}
                />
                Set as default address
              </label>
              <Button type="submit" loading={savingAddress}>
                Save Address
              </Button>
            </form>
          )}
        </article>

        <article className="glass rounded-2xl border border-navy-400/30 p-5">
          <h2 className="text-xl font-display font-semibold mb-4">Payment Method</h2>
          <div className="space-y-3">
            {[
              { value: 'CARD', title: 'Card Payment', note: 'Supports Stripe or mock mode in development.' },
              { value: 'BANK_TRANSFER', title: 'Bank Transfer', note: 'Order remains escrow-held until confirmed.' },
            ].map((option) => (
              <label key={option.value} className="flex items-start gap-3 rounded-xl border border-navy-400/30 bg-navy-800/50 p-4 cursor-pointer">
                <input
                  type="radio"
                  name="paymentMethod"
                  checked={paymentMethod === option.value}
                  onChange={() => setPaymentMethod(option.value)}
                  className="mt-1"
                />
                <span>
                  <p className="font-medium">{option.title}</p>
                  <p className="text-sm text-slate-dim">{option.note}</p>
                </span>
              </label>
            ))}
          </div>
        </article>
      </section>

      <aside className="glass rounded-2xl border border-navy-400/30 p-5 h-fit sticky top-20 space-y-4">
        <h2 className="text-xl font-display font-semibold">Order Summary</h2>
        <div className="space-y-2 text-sm">
          {items.map((item) => (
            <div key={item.key} className="flex items-start justify-between gap-3">
              <span className="text-slate-muted">
                {item.quantity} x {item.name}
              </span>
              <span>{formatInCurrency(item.price * item.quantity, item.currency)}</span>
            </div>
          ))}
          <div className="section-divider my-2" />
          <div className="flex items-center justify-between">
            <span className="text-slate-muted">Subtotal</span>
            <span>{formatRaw(subtotal)}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-muted">Escrow fees</span>
            <span>{formatRaw(escrowFees)}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-muted">Shipping</span>
            <span className="text-emerald-400">Free</span>
          </div>
          <div className="section-divider my-2" />
          <div className="flex items-center justify-between text-base font-semibold">
            <span>Total</span>
            <span className="text-gold-300">{formatRaw(total)}</span>
          </div>
          <p className="text-xs text-slate-dim mt-2">
            Individual item prices shown in sellers' original currencies
          </p>
        </div>

        <EscrowBadge size="lg" />

        <Button fullWidth size="lg" loading={placingOrder} onClick={handlePlaceOrder}>
          Place Order
        </Button>

        <Link to="/cart" className="block text-center text-sm text-slate-muted hover:text-slate-text">
          Back to cart
        </Link>
      </aside>
    </div>
  );
}
