import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useCart } from '../../context/CartContext';
import { useAuth } from '../../context/AuthContext';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import Spinner from '../../components/ui/Spinner';
import Avatar from '../../components/ui/Avatar';
import EscrowBadge, { TrustRow } from '../../components/buyer/EscrowBardge';
import TrustBadge from '../../components/ui/TrustBadge';
import { date } from '../../utils/formatters';
import { messagesAPI, productsAPI } from '../../services/api';
import { getPortalHome, isBuyerUser } from '../../utils/authSession';

function RatingStars({ rating }) {
  return (
    <div className="flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((value) => (
        <svg
          key={value}
          className={`w-4 h-4 ${value <= Math.round(rating) ? 'text-gold-400' : 'text-gray-200'}`}
          fill="currentColor"
          viewBox="0 0 20 20"
        >
          <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.286 3.96a1 1 0 00.95.69h4.162c.969 0 1.371 1.24.588 1.81l-3.37 2.448a1 1 0 00-.364 1.118l1.287 3.96c.3.921-.755 1.688-1.54 1.118l-3.37-2.448a1 1 0 00-1.175 0l-3.37 2.448c-.784.57-1.838-.197-1.539-1.118l1.287-3.96a1 1 0 00-.364-1.118L2.05 9.387c-.783-.57-.38-1.81.588-1.81h4.162a1 1 0 00.95-.69l1.286-3.96z" />
        </svg>
      ))}
    </div>
  );
}

export default function ProductDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { addItem } = useCart();
  const { isAuthenticated, user, storeHubContext } = useAuth();

  const [product, setProduct] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [selectedImage, setSelectedImage] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [added, setAdded] = useState(false);
  const [startingChat, setStartingChat] = useState(false);

  useEffect(() => {
    let ignore = false;

    async function loadProduct() {
      try {
        setLoading(true);
        setError('');
        const [detailData, reviewData] = await Promise.all([
          productsAPI.detail(id),
          productsAPI.reviews(id),
        ]);

        if (ignore) return;
        const loadedProduct = detailData.product;
        setProduct(loadedProduct);
        setReviews(reviewData.reviews ?? []);
        setSelectedImage(loadedProduct.images?.[0] ?? loadedProduct.image ?? '');
        setQuantity(1);
      } catch (err) {
        if (!ignore) setError(err.message ?? 'Failed to load product.');
      } finally {
        if (!ignore) setLoading(false);
      }
    }

    loadProduct();
    return () => { ignore = true; };
  }, [id]);

  const specs = useMemo(() => {
    if (!Array.isArray(product?.specs)) return [];
    return product.specs
      .map((entry, index) => {
        if (typeof entry === 'string') {
          return { key: `Spec ${index + 1}`, value: entry };
        }
        if (entry && typeof entry === 'object') {
          const [key, value] = Object.entries(entry)[0] ?? ['Detail', ''];
          return { key, value: String(value) };
        }
        return null;
      })
      .filter(Boolean);
  }, [product]);

  function handleAddToCart() {
    if (!product || product.stock < 1) return;
    if (!isAuthenticated) {
      navigate('/login', { state: { from: `/products/${product.id}` } });
      return;
    }
    if (!isBuyerUser(user, storeHubContext)) {
      navigate(getPortalHome(user, storeHubContext), { replace: true });
      return;
    }
    addItem(product, quantity);
    setAdded(true);
    window.setTimeout(() => setAdded(false), 1500);
  }

  function handleBuyNow() {
    if (!product || product.stock < 1) return;
    if (!isAuthenticated) {
      navigate('/login', { state: { from: `/products/${product.id}` } });
      return;
    }
    if (!isBuyerUser(user, storeHubContext)) {
      navigate(getPortalHome(user, storeHubContext), { replace: true });
      return;
    }
    addItem(product, quantity);
    navigate('/checkout');
  }

  async function handleMessageSeller() {
    if (!product) return;
    if (!isAuthenticated) {
      navigate('/login', { state: { from: `/products/${product.id}` } });
      return;
    }
    if (!isBuyerUser(user, storeHubContext)) {
      navigate(getPortalHome(user, storeHubContext), { replace: true });
      return;
    }

    try {
      setStartingChat(true);
      const data = await messagesAPI.createConversation({
        sellerId: product.sellerId,
        productId: product.id,
      });
      navigate(`/messages?conversation=${encodeURIComponent(data.conversationId)}`);
    } catch (err) {
      setError(err.message ?? 'Could not start conversation with seller.');
    } finally {
      setStartingChat(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-[50vh] flex items-center justify-center">
        <Spinner size="lg" />
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="glass rounded-2xl border border-red-200 bg-red-50 p-6">
        <h1 className="text-xl font-display font-semibold mb-2">Product unavailable</h1>
        <p className="text-red-600 text-sm mb-4">{error || 'Product not found.'}</p>
        <Link to="/products">
          <Button variant="secondary">Back to Products</Button>
        </Link>
      </div>
    );
  }

  const images = product.images?.length ? product.images : [product.image].filter(Boolean);
  const maxQty = Math.max(Math.min(product.stock ?? 0, 10), 1);
  // Use explicit discount from seller only if set (> 0)
  const discount = product.discount > 0 ? product.discount : null;

  return (
    <div className="space-y-8 pb-6">
      <div className="text-sm text-slate-dim">
        <Link to="/products" className="hover:text-gold-500 transition-colors">Products</Link>
        <span className="mx-2">/</span>
        <span className="text-slate-muted">{product.name}</span>
      </div>

      <section className="grid gap-6 lg:grid-cols-[1fr_1fr]">
        <div className="space-y-3">
          <div className="glass rounded-2xl overflow-hidden">
            {selectedImage ? (
              <img
                src={selectedImage}
                alt={product.name}
                className="w-full aspect-square object-cover"
              />
            ) : (
              <div className="w-full aspect-square bg-gray-100 flex items-center justify-center text-gray-400">
                No image available
              </div>
            )}
          </div>

          {images.length > 1 && (
            <div className="grid grid-cols-5 gap-2">
              {images.map((image) => (
                <button
                  key={image}
                  type="button"
                  onClick={() => setSelectedImage(image)}
                  className={`rounded-lg overflow-hidden border ${image === selectedImage ? 'border-gold-400' : 'border-gray-200'
                    }`}
                >
                  <img src={image} alt={product.name} className="w-full aspect-square object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        <article className="space-y-4">
          <div className="products-detail__badges flex flex-wrap items-center gap-2" aria-label="Product badges">
            <Badge color="green" dot={product.sellerVerified}>Verified Seller</Badge>
            <Badge color="blue">{product.category}</Badge>
            <Badge color={product.condition === 'USED' ? 'orange' : 'green'}>
              {product.condition === 'USED'
                ? (product.conditionNote ? `Used - ${product.conditionNote}` : 'Used')
                : 'Brand New'}
            </Badge>
            {discount ? <Badge color="red">-{discount}%</Badge> : null}
          </div>

          <h1 className="text-3xl font-display font-bold">{product.name}</h1>

          <div className="flex items-center gap-2 text-sm">
            <RatingStars rating={product.rating} />
            <span className="text-slate-muted">{product.rating.toFixed(1)}</span>
            <span className="text-slate-dim">({product.reviewCount} reviews)</span>
          </div>

          {/* Price - show seller's original price in their currency */}
          <div className="flex items-baseline gap-3">
            <span className="text-3xl font-bold text-navy-950">
              {new Intl.NumberFormat('en', {
                style: 'currency',
                currency: product.sellerCurrency || 'PHP',
                minimumFractionDigits: 0,
                maximumFractionDigits: 2
              }).format(product.sellerPrice ?? product.price)}
            </span>
            {product.sellerOriginalPrice > 0 && product.sellerOriginalPrice > (product.sellerPrice ?? product.price) && (
              <span className="text-slate-dim line-through">
                {new Intl.NumberFormat('en', {
                  style: 'currency',
                  currency: product.sellerCurrency || 'PHP',
                  minimumFractionDigits: 0,
                  maximumFractionDigits: 2
                }).format(product.sellerOriginalPrice)}
              </span>
            )}
          </div>

          <p className="text-slate-muted leading-relaxed">
            {product.description || 'No additional description provided by the seller.'}
          </p>

          <div className="glass rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm text-slate-muted">Sold by</p>
              <button
                type="button"
                className="text-sm text-gold-500 hover:text-gold-600 transition-colors"
                onClick={handleMessageSeller}
                disabled={startingChat}
              >
                {startingChat ? 'Opening chat...' : 'Message seller'}
              </button>
            </div>
            <p className="font-semibold">{product.businessName || 'Verified business'}</p>
            <div className="flex items-center gap-4 text-sm">
              <span className="text-slate-muted">Seller rating: {product.sellerRating?.toFixed?.(1) ?? '0.0'}</span>
              <span className="text-slate-muted">Orders: {product.sellerOrders ?? 0}</span>
            </div>
            {(
              <div className="flex items-center gap-3 text-sm mt-2">
                <TrustBadge isVerified={product.sellerVerified} score={product.sellerTrustScore} category={product.sellerTrustCategory} size="md" />
              </div>
            )}
            <EscrowBadge size="lg" />
          </div>

          <div className="flex items-center gap-3">
            <label className="text-sm text-slate-muted" htmlFor="quantity">Quantity</label>
            <select
              id="quantity"
              value={quantity}
              onChange={(event) => setQuantity(parseInt(event.target.value, 10))}
              className="form-input max-w-[110px]"
            >
              {Array.from({ length: maxQty }).map((_, index) => (
                <option key={index + 1} value={index + 1}>{index + 1}</option>
              ))}
            </select>
            {product.stock > 0 ? (
              <span className="text-xs text-slate-dim">{product.stock} in stock</span>
            ) : (
              <span className="text-xs text-red-500">Out of stock</span>
            )}
          </div>

          <div className="flex flex-wrap gap-3">
            <Button onClick={handleAddToCart} disabled={product.stock < 1}>
              {added ? 'Added to cart' : 'Add to Cart'}
            </Button>
            <Button variant="outline" onClick={handleBuyNow} disabled={product.stock < 1}>
              Buy Now
            </Button>
          </div>
          <TrustRow />
        </article>
      </section>

      {specs.length > 0 && (
        <section className="glass rounded-2xl p-5">
          <h2 className="text-xl font-display font-semibold mb-4">Specifications</h2>
          <dl className="grid gap-3 md:grid-cols-2">
            {specs.map((spec) => (
              <div key={`${spec.key}-${spec.value}`} className="rounded-lg bg-gray-50 border border-gray-200 p-3">
                <dt className="text-xs uppercase tracking-wide text-slate-dim">{spec.key}</dt>
                <dd className="text-sm text-slate-text mt-1">{spec.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      <section className="glass rounded-2xl p-5">
        <h2 className="text-xl font-display font-semibold mb-4">Recent Reviews</h2>
        {reviews.length === 0 ? (
          <p className="text-sm text-slate-muted">No reviews yet for this product.</p>
        ) : (
          <div className="space-y-4">
            {reviews.map((review) => (
              <article key={review.id} className="rounded-xl border border-gray-200 bg-gray-50 p-4">
                <div className="flex items-start gap-3">
                  <Avatar
                    src={review.avatar_url}
                    alt={review.userName}
                    size="md"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <p className="text-sm font-semibold">{review.userName}</p>
                      <span className="text-xs text-slate-dim">{date(review.date)}</span>
                    </div>
                    <div className="mb-2">
                      <RatingStars rating={review.rating} />
                    </div>
                    <p className="text-sm text-slate-muted">{review.body || 'No written feedback.'}</p>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
