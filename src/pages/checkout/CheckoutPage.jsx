import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useCart } from '../../context/CartContext';
import { useAuth } from '../../context/AuthContext';
import { useCurrency } from '../../context/CurrencyContext';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import Modal from '../../components/ui/Modal';
import EscrowBadge from '../../components/buyer/EscrowBardge';
import Spinner from '../../components/ui/Spinner';
import { addressesAPI, ordersAPI, paymentsAPI } from '../../services/api';
import {
  getLocationMapEmbedUrl,
  requestCurrentPosition,
  resolveLocationString,
  reverseGeocode,
} from '../../utils/location';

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

const PAYMENT_METHODS = [
  { value: 'CARD', title: 'Card Payment', note: 'Pay securely through Stripe.' },
  { value: 'GCASH', title: 'GCash', note: 'Pay securely through Xendit.', logo: '/payment-methods/gcash.webp' },
  { value: 'MAYA', title: 'Maya', note: 'Pay securely through Xendit.', logo: '/payment-methods/maya.png' },
  { value: 'COD', title: 'Cash on Delivery', note: 'Pay in cash when your order arrives.' },
];

function newCheckoutKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `checkout-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function getItemPricing(item, includeEscrow = true) {
  const finalUnit = Number(item.price) || 0;
  const originalUnitRaw = Number(item.originalPrice);
  const originalUnit = Number.isFinite(originalUnitRaw) && originalUnitRaw > 0 ? originalUnitRaw : finalUnit;
  const quantity = Number(item.quantity) || 0;
  const discountPercent = Number(item.discountPercent) > 0 ? Number(item.discountPercent) : 0;
  const discountAmount = Math.max((originalUnit - finalUnit) * quantity, 0);
  const productPrice = finalUnit * quantity;
  const escrowPercent = includeEscrow ? Number(item.escrowFeePercent) || 0 : 0;
  const escrowFee = productPrice * (escrowPercent / 100);

  return {
    originalUnit,
    discountPercent,
    discountAmount,
    productPrice,
    escrowPercent,
    escrowFee,
    itemTotal: productPrice + escrowFee,
  };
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
  const { formatRaw } = useCurrency();
  const { items, subtotal, escrowFees, clearCart, isEmpty } = useCart();

  const [addresses, setAddresses] = useState([]);
  const [selectedAddressId, setSelectedAddressId] = useState('');
  const [addressForm, setAddressForm] = useState(EMPTY_ADDRESS);
  const [loadingAddresses, setLoadingAddresses] = useState(true);
  const [savingAddress, setSavingAddress] = useState(false);
  const [placingOrder, setPlacingOrder] = useState(false);
  const [confirmingPayment, setConfirmingPayment] = useState(false);
  const [paymentSession, setPaymentSession] = useState(null);
  const [paymentMethod, setPaymentMethod] = useState('CARD');
  const [showAddressForm, setShowAddressForm] = useState(false);
  const [locationModalOpen, setLocationModalOpen] = useState(false);
  const [locationLoading, setLocationLoading] = useState(false);
  const [locationError, setLocationError] = useState('');
  const [detectedLocation, setDetectedLocation] = useState(null);
  const [error, setError] = useState('');
  const stripeElementsRef = useRef(null);
  const checkoutKeyRef = useRef(null);

  const shipping = isEmpty ? 0 : SHIPPING_FEE;
  const checkoutEscrowFees = paymentMethod === 'COD' ? 0 : escrowFees;
  const total = subtotal + checkoutEscrowFees + shipping;
  const mapEmbedUrl = useMemo(
    () => getLocationMapEmbedUrl(detectedLocation),
    [detectedLocation]
  );

  const checkoutFingerprint = useMemo(
    () => JSON.stringify({
      items: items.map((item) => ({ productId: item.productId, quantity: item.quantity })),
      addressId: selectedAddressId,
      paymentMethod,
    }),
    [items, selectedAddressId, paymentMethod]
  );

  useEffect(() => {
    try {
      const savedFingerprint = sessionStorage.getItem('tn_checkout_fingerprint');
      if (savedFingerprint !== checkoutFingerprint || !sessionStorage.getItem('tn_checkout_key')) {
        sessionStorage.setItem('tn_checkout_fingerprint', checkoutFingerprint);
        sessionStorage.setItem('tn_checkout_key', newCheckoutKey());
      }
      checkoutKeyRef.current = sessionStorage.getItem('tn_checkout_key');
    } catch {
      checkoutKeyRef.current ??= newCheckoutKey();
    }
  }, [checkoutFingerprint]);

  useEffect(() => {
    if (!paymentSession || paymentSession.mock) return undefined;
    if (!paymentSession.clientSecret) {
      setError('Payment setup did not return a client secret.');
      return undefined;
    }
    if (!window.Stripe) {
      setError('Stripe checkout is unavailable. Configure the frontend Stripe publishable key.');
      return undefined;
    }
    const publishableKey = import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY;
    if (!publishableKey) {
      setError('Stripe checkout is unavailable. Configure the frontend Stripe publishable key.');
      return undefined;
    }

    const stripe = window.Stripe(publishableKey);
    const elements = stripe.elements({ clientSecret: paymentSession.clientSecret });
    const paymentElement = elements.create('payment');
    paymentElement.mount('#stripe-payment-element');
    stripeElementsRef.current = { stripe, elements, paymentElement };

    return () => {
      paymentElement.destroy();
      stripeElementsRef.current = null;
    };
  }, [paymentSession]);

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

  async function handleShareLocation() {
    setError('');
    setLocationError('');
    setDetectedLocation(null);
    setLocationModalOpen(true);
    setLocationLoading(true);

    try {
      const position = await requestCurrentPosition();
      const latitude = position.coords.latitude;
      const longitude = position.coords.longitude;
      let details = {};
      try {
        details = await reverseGeocode(latitude, longitude);
      } catch {
        // Coordinates still provide a useful map preview when address lookup is unavailable.
      }

      setDetectedLocation({
        latitude,
        longitude,
        ...details,
      });
    } catch (err) {
      setLocationError(err.message ?? 'Unable to detect your current address.');
    } finally {
      setLocationLoading(false);
    }
  }

  function applyDetectedLocation() {
    if (!detectedLocation) return;

    setAddressForm((prev) => ({
      ...prev,
      line1: detectedLocation.addressLine1 || prev.line1,
      city: detectedLocation.city || prev.city,
      province: detectedLocation.region || prev.province,
      zip: detectedLocation.postcode || prev.zip,
      country: detectedLocation.country || prev.country,
    }));

    setLocationModalOpen(false);
  }

  function finishCheckout(orderId) {
    try {
      sessionStorage.removeItem('tn_checkout_key');
      sessionStorage.removeItem('tn_checkout_fingerprint');
    } catch { /* session storage is optional */ }
    clearCart();
    navigate(`/orders/${orderId}`, { replace: true });
  }

  async function handleConfirmedPayment(orderId, paymentIntentId) {
    const data = await paymentsAPI.confirm({ orderId, paymentIntentId });
    if (data.status !== 'PAYMENT_HELD') throw new Error('Payment was not secured in escrow.');
    finishCheckout(orderId);
  }

  async function handlePlaceOrder() {
    if (paymentSession) {
      await handleConfirmPayment();
      return;
    }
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
        checkoutKey: checkoutKeyRef.current ?? newCheckoutKey(),
      };

      const data = await ordersAPI.create(payload);
      if (data.status === 'PAYMENT_HELD') {
        finishCheckout(data.orderId);
        return;
      }
      if (paymentMethod === 'COD') {
        finishCheckout(data.orderId);
        return;
      }

      if (paymentMethod === 'GCASH' || paymentMethod === 'MAYA') {
        const xendit = await paymentsAPI.createXendit(data.orderId);
        window.location.assign(xendit.redirectUrl);
        return;
      }
      const intent = await paymentsAPI.createIntent(data.orderId);
      if (intent.status === 'PAYMENT_HELD') {
        finishCheckout(data.orderId);
        return;
      }
      setPaymentSession({
        orderId: data.orderId,
        paymentIntentId: intent.paymentIntentId,
        clientSecret: intent.clientSecret,
        mock: Boolean(intent.mock),
      });
      if (intent.mock) await handleConfirmedPayment(data.orderId, intent.paymentIntentId);
    } catch (err) {
      setError(err.message ?? 'Failed to place order.');
    } finally {
      setPlacingOrder(false);
    }
  }

  async function handleConfirmPayment() {
    if (!paymentSession) return;
    try {
      setConfirmingPayment(true);
      setError('');
      if (paymentSession.mock) {
        await handleConfirmedPayment(paymentSession.orderId, paymentSession.paymentIntentId);
        return;
      }
      const current = stripeElementsRef.current;
      if (!current) throw new Error('Payment form is not ready yet.');
      const result = await current.stripe.confirmPayment({
        elements: current.elements,
        redirect: 'if_required',
      });
      if (result.error) throw new Error(result.error.message ?? 'Stripe payment confirmation failed.');
      if (result.paymentIntent?.status !== 'succeeded') throw new Error('Stripe payment was not completed.');
      await handleConfirmedPayment(paymentSession.orderId, result.paymentIntent.id);
    } catch (err) {
      setError(err.message ?? 'Payment confirmation failed.');
    } finally {
      setConfirmingPayment(false);
    }
  }

  async function handleCancelPayment() {
    if (!paymentSession) return;
    try {
      setConfirmingPayment(true);
      await paymentsAPI.cancel(paymentSession.orderId);
      setPaymentSession(null);
      navigate('/cart', { replace: true });
    } catch (err) {
      setError(err.message ?? 'Failed to cancel payment.');
    } finally {
      setConfirmingPayment(false);
    }
  }

  if (isEmpty) {
    return (
      <div className="glass rounded-2xl p-8 text-center max-w-2xl mx-auto">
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
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
            {error}
          </div>
        )}

        <article className="glass rounded-2xl p-5 space-y-4">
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
                    className={`block rounded-xl border p-4 cursor-pointer transition-colors ${isSelected ? 'border-gold-400 bg-gold-100' : 'border-gray-200 bg-gray-50'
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
                          <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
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
            <form onSubmit={handleAddAddress} className="space-y-3 border-t border-gray-200 pt-4">
              <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-sm font-medium text-slate-text">Add it manually or share your location</p>
                    <p className="text-xs text-slate-dim mt-1">
                      Use Share Location to auto-fill the address fields, then review house, unit, or landmark details before saving.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={handleShareLocation}
                    loading={locationLoading}
                    icon={<LocationPinIcon className="h-4 w-4" />}
                  >
                    Share Location
                  </Button>
                </div>
              </div>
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

        <article className="glass rounded-2xl p-5">
          <h2 className="text-xl font-display font-semibold mb-4">Payment Method</h2>
          <div className="space-y-3">
            {PAYMENT_METHODS.map((option) => (
              <label key={option.value} className="flex items-start gap-3 rounded-xl border border-gray-200 bg-gray-50 p-4 cursor-pointer">
                <input
                  type="radio"
                  name="paymentMethod"
                  checked={paymentMethod === option.value}
                  onChange={() => setPaymentMethod(option.value)}
                  disabled={Boolean(paymentSession)}
                  className="mt-1"
                />
                <span className="flex min-w-0 flex-1 items-center gap-3">
                  {option.logo ? (
                    <img
                      src={option.logo}
                      alt=""
                      aria-hidden="true"
                      className="h-7 w-24 shrink-0 rounded bg-white object-contain p-1"
                    />
                  ) : null}
                  <span>
                    <p className="font-medium">{option.title}</p>
                    <p className="text-sm text-slate-dim">{option.note}</p>
                  </span>
                </span>
              </label>
            ))}
          </div>
          {paymentMethod === 'COD' && !paymentSession ? (
            <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
              Pay the full order total in cash to the delivery partner when your order arrives. Please keep the exact amount ready when possible.
            </div>
          ) : null}
          {paymentSession && !paymentSession.mock ? (
            <div className="mt-5 space-y-3 border-t border-gray-200 pt-4">
              <p className="text-sm text-slate-muted">Complete the payment before the order is secured in escrow.</p>
              <div id="stripe-payment-element" className="rounded-xl border border-gray-200 bg-white p-4" />
            </div>
          ) : null}
        </article>
      </section>

      <aside className="glass rounded-2xl p-5 h-fit sticky top-20 space-y-4">
        <h2 className="text-xl font-display font-semibold">Order Summary</h2>
        <div className="space-y-2 text-sm">
          {items.map((item) => {
            const pricing = getItemPricing(item, paymentMethod !== 'COD');
            return (
              <div key={item.key} className="rounded-xl border border-gray-200 bg-gray-50 p-3 space-y-1.5">
                <div className="flex items-start justify-between gap-3">
                  <span className="text-slate-muted">
                    {item.quantity} x {item.name}
                  </span>
                  <span className="text-slate-text">{formatInCurrency(pricing.productPrice, item.currency)}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-dim">Original price</span>
                  <span>{formatInCurrency(pricing.originalUnit * item.quantity, item.currency)}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-dim">Discount ({pricing.discountPercent}%)</span>
                  <span className={pricing.discountAmount > 0 ? 'text-emerald-600' : 'text-slate-dim'}>
                    -{formatInCurrency(pricing.discountAmount, item.currency)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-dim">Escrow fee ({pricing.escrowPercent}%)</span>
                  <span>{formatInCurrency(pricing.escrowFee, item.currency)}</span>
                </div>
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span className="text-slate-muted">Item total</span>
                  <span className="text-slate-text">{formatInCurrency(pricing.itemTotal, item.currency)}</span>
                </div>
              </div>
            );
          })}
          <div className="section-divider my-2" />
          <div className="flex items-center justify-between">
            <span className="text-slate-muted">Product price</span>
            <span className="text-slate-text">{formatRaw(subtotal)}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-muted">Escrow fees</span>
            <span className="text-slate-text">{formatRaw(checkoutEscrowFees)}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-muted">Shipping</span>
            <span className="text-emerald-400">Free</span>
          </div>
          <div className="section-divider my-2" />
          <div className="flex items-center justify-between text-base font-semibold">
            <span>Total</span>
            <span className="text-slate-text">{formatRaw(total)}</span>
          </div>
          <p className="text-xs text-slate-dim mt-2">
            Individual item prices shown in sellers' original currencies
          </p>
        </div>

        {paymentMethod === 'COD' ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
            Cash on delivery selected. Payment is due when the order arrives.
          </div>
        ) : <EscrowBadge size="lg" />}

        <Button fullWidth size="lg" loading={placingOrder || confirmingPayment} onClick={handlePlaceOrder}>
          {paymentSession ? 'Pay securely' : paymentMethod === 'COD' ? 'Place order' : 'Continue to payment'}
        </Button>

        {paymentSession ? (
          <button type="button" onClick={handleCancelPayment} className="block w-full text-center text-sm text-slate-muted hover:text-slate-text">
            Cancel payment
          </button>
        ) : (
          <Link to="/cart" className="block text-center text-sm text-slate-muted hover:text-slate-text">
            Back to cart
          </Link>
        )}
      </aside>

      <Modal
        isOpen={locationModalOpen}
        onClose={() => setLocationModalOpen(false)}
        title="Use Current Location"
        size="xl"
        backdropClassName="bg-blue-950/75"
      >
        <div className="space-y-4">
          {locationLoading ? (
            <div className="flex items-center justify-center py-8">
              <Spinner />
            </div>
          ) : null}

          {!locationLoading && locationError ? (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">
              {locationError}
            </div>
          ) : null}

          {!locationLoading && !locationError && detectedLocation ? (
            <>
              {mapEmbedUrl ? (
                <div className="overflow-hidden rounded-xl border border-blue-200 bg-gray-50">
                  <iframe
                    title="Detected map"
                    src={mapEmbedUrl}
                    className="h-72 w-full"
                    loading="lazy"
                  />
                </div>
              ) : null}
              <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-3 text-sm text-blue-700 space-y-1.5">
                <p>
                  <span className="font-medium">Address Line 1:</span> {detectedLocation.addressLine1 || 'Unavailable'}
                </p>
                <p>
                  <span className="font-medium">Location:</span> {resolveLocationString(detectedLocation) || 'Unavailable'}
                </p>
                <p>
                  <span className="font-medium">ZIP:</span> {detectedLocation.postcode || 'Unavailable'}
                </p>
                <p>
                  <span className="font-medium">Coordinates:</span>{' '}
                  {Number(detectedLocation.latitude).toFixed(6)}, {Number(detectedLocation.longitude).toFixed(6)}
                </p>
              </div>
              <p className="text-xs text-slate-dim">
                We will fill the available address details automatically. Please review and adjust any house, unit, or landmark details before saving.
              </p>
              <div className="flex flex-wrap justify-end gap-2">
                <Button type="button" variant="ghost" onClick={() => setLocationModalOpen(false)}>
                  Cancel
                </Button>
                <Button type="button" onClick={applyDetectedLocation}>
                  Use This Location
                </Button>
              </div>
            </>
          ) : null}
        </div>
      </Modal>
    </div>
  );
}

function LocationPinIcon({ className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 21s7-4.35 7-11a7 7 0 1 0-14 0c0 6.65 7 11 7 11Z" />
      <circle cx="12" cy="10" r="2.5" />
    </svg>
  );
}
