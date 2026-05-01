import { Link, useNavigate } from 'react-router-dom';
import { useCart } from '../../context/CartContext';
import { useAuth } from '../../context/AuthContext';
import { useCurrency } from '../../context/CurrencyContext';
import Button from '../../components/ui/Button';
import { getPortalHome, isBuyerUser } from '../../utils/authSession';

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

function getItemPricing(item) {
  const finalUnit = Number(item.price) || 0;
  const originalUnitRaw = Number(item.originalPrice);
  const originalUnit = Number.isFinite(originalUnitRaw) && originalUnitRaw > 0 ? originalUnitRaw : finalUnit;
  const quantity = Number(item.quantity) || 0;
  const discountPercent = Number(item.discountPercent) > 0 ? Number(item.discountPercent) : 0;
  const discountAmount = Math.max((originalUnit - finalUnit) * quantity, 0);
  const productPrice = finalUnit * quantity;
  const escrowPercent = Number(item.escrowFeePercent) || 0;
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

export default function CartPage() {
  const navigate = useNavigate();
  const { isAuthenticated, user } = useAuth();
  const { formatAmount, formatRaw } = useCurrency();
  const {
    items,
    updateQty,
    removeItem,
    clearCart,
    subtotal,
    escrowFees,
    isEmpty,
  } = useCart();

  const shipping = isEmpty ? 0 : SHIPPING_FEE;
  const total = subtotal + escrowFees + shipping;

  function handleCheckout() {
    if (isEmpty) return;
    if (!isAuthenticated) {
      navigate('/login', { state: { from: '/checkout' } });
      return;
    }
    if (!isBuyerUser(user)) {
      navigate(getPortalHome(user), { replace: true });
      return;
    }
    navigate('/checkout');
  }

  if (isEmpty) {
    return (
      <div className="glass rounded-2xl border border-navy-400/30 p-8 text-center max-w-2xl mx-auto">
        <h1 className="text-3xl font-display font-bold mb-2">Your cart is empty</h1>
        <p className="text-slate-muted mb-6">
          Add products first, then continue to escrow-secured checkout.
        </p>
        <Link to="/products">
          <Button size="lg">Browse Products</Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[2fr_1fr] pb-6">
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-3xl font-display font-bold">Your Cart</h1>
          <Button variant="ghost" size="sm" onClick={clearCart}>
            Clear Cart
          </Button>
        </div>

        {items.map((item) => (
          <article
            key={item.key}
            className="glass rounded-2xl border border-navy-400/30 p-4 md:p-5 flex gap-4"
          >
            <div className="w-20 h-20 md:w-24 md:h-24 rounded-lg overflow-hidden bg-navy-700 flex-shrink-0">
              {item.image ? (
                <img src={item.image} alt={item.name} className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-slate-dim text-xs">No image</div>
              )}
            </div>

            <div className="flex-1 min-w-0">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                <div>
                  <h2 className="font-semibold line-clamp-2">{item.name}</h2>
                  <p className="text-xs text-slate-dim mt-1">Seller: {item.sellerName || 'Unknown seller'}</p>
                  {item.variant ? (
                    <p className="text-xs text-slate-dim">Variant: {item.variant.name || 'Selected option'}</p>
                  ) : null}
                </div>
                <p className="text-lg font-semibold text-slate-text">{formatInCurrency(item.price, item.currency)}</p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 mt-4">
                <div className="inline-flex items-center rounded-lg border border-navy-400/30 overflow-hidden">
                  <button
                    type="button"
                    className="px-3 py-1.5 text-slate-muted hover:text-slate-text hover:bg-navy-500"
                    onClick={() => updateQty(item.key, item.quantity - 1)}
                  >
                    -
                  </button>
                  <span className="px-3 py-1.5 text-sm min-w-[40px] text-center">{item.quantity}</span>
                  <button
                    type="button"
                    className="px-3 py-1.5 text-slate-muted hover:text-slate-text hover:bg-navy-500"
                    onClick={() => updateQty(item.key, item.quantity + 1)}
                  >
                    +
                  </button>
                </div>

                <div className="flex items-center gap-4">
                  <p className="text-sm text-slate-muted">
                    Escrow fee ({getItemPricing(item).escrowPercent}%): {formatInCurrency(getItemPricing(item).escrowFee, item.currency)}
                  </p>
                  <button
                    type="button"
                    className="text-sm text-red-300 hover:text-red-200"
                    onClick={() => removeItem(item.key)}
                  >
                    Remove
                  </button>
                </div>
              </div>
            </div>
          </article>
        ))}
      </section>

      <aside className="glass rounded-2xl border border-navy-400/30 p-5 h-fit sticky top-20 space-y-4">
        <h2 className="text-xl font-display font-semibold">Order Summary</h2>

        <div className="space-y-2 text-sm">
          {/* Note: Prices shown are in sellers' original currencies */}
          <div className="space-y-3">
            {items.map((item) => {
              const pricing = getItemPricing(item);
              return (
                <div key={item.key} className="rounded-xl border border-navy-400/20 bg-navy-800/40 p-3 space-y-1.5">
                  <div className="flex items-start justify-between gap-3">
                    <span className="text-slate-muted">{item.quantity} x {item.name}</span>
                    <span className="text-slate-text">{formatInCurrency(pricing.productPrice, item.currency)}</span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-dim">Original price</span>
                    <span>{formatInCurrency(pricing.originalUnit * item.quantity, item.currency)}</span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-dim">Discount ({pricing.discountPercent}%)</span>
                    <span className={pricing.discountAmount > 0 ? 'text-emerald-300' : 'text-slate-dim'}>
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
          </div>
          <div className="section-divider my-2" />
          <div className="flex items-center justify-between">
            <span className="text-slate-muted">Product price</span>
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
            <span className="text-slate-text">{formatRaw(total)}</span>
          </div>
          <p className="text-xs text-slate-dim mt-2">
            Individual item prices shown in sellers' original currencies
          </p>
        </div>

        <p className="text-xs text-slate-dim">
          Payment is held in escrow until delivery is verified.
        </p>

        <Button fullWidth size="lg" onClick={handleCheckout}>
          Continue to Checkout
        </Button>

        <Link to="/products" className="block text-center text-sm text-slate-muted hover:text-slate-text transition-colors">
          Continue shopping
        </Link>
      </aside>
    </div>
  );
}
