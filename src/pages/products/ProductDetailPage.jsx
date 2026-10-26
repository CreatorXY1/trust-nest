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
import { commentsAPI, messagesAPI, productsAPI } from '../../services/api';
import { getPortalHome, isBuyerUser } from '../../utils/authSession';

// ─── Shared Helpers ────────────────────────────────────────────────────────────

function RatingStars({ rating, size = 'sm' }) {
  const dim = size === 'lg' ? 'w-6 h-6' : size === 'md' ? 'w-5 h-5' : 'w-4 h-4';
  return (
    <div className="flex items-center gap-0.5" role="img" aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((value) => (
        <svg
          key={value}
          className={`${dim} ${value <= Math.round(rating) ? 'text-amber-400' : 'text-gray-300 rating-star-empty'}`}
          fill="currentColor"
          viewBox="0 0 20 20"
          aria-hidden="true"
        >
          <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.286 3.96a1 1 0 00.95.69h4.162c.969 0 1.371 1.24.588 1.81l-3.37 2.448a1 1 0 00-.364 1.118l1.287 3.96c.3.921-.755 1.688-1.54 1.118l-3.37-2.448a1 1 0 00-1.175 0l-3.37 2.448c-.784.57-1.838-.197-1.539-1.118l1.287-3.96a1 1 0 00-.364-1.118L2.05 9.387c-.783-.57-.38-1.81.588-1.81h4.162a1 1 0 00.95-.69l1.286-3.96z" />
        </svg>
      ))}
    </div>
  );
}

// ─── Review Stats Component ────────────────────────────────────────────────────

function ReviewStats({ stats }) {
  const { average = 0, totalCount = 0, distribution = {} } = stats ?? {};

  return (
    <div className="flex flex-col sm:flex-row gap-8 items-start mb-8 p-6 rounded-2xl review-stats-card">
      {/* Big score */}
      <div className="flex flex-col items-center justify-center min-w-[120px]">
        <span className="text-6xl font-bold text-amber-500 leading-none">{average.toFixed(1)}</span>
        <RatingStars rating={average} size="md" />
        <span className="text-xs text-slate-muted mt-1">{totalCount.toLocaleString()} {totalCount === 1 ? 'review' : 'reviews'}</span>
      </div>

      {/* Distribution bars */}
      <div className="flex-1 space-y-2 w-full">
        {[5, 4, 3, 2, 1].map((star) => {
          const count = distribution[star] ?? 0;
          const pct = totalCount > 0 ? Math.round((count / totalCount) * 100) : 0;
          return (
            <div key={star} className="flex items-center gap-3 text-sm">
              <span className="w-4 text-right text-slate-text font-medium">{star}</span>
              <svg className="w-3.5 h-3.5 text-amber-400 shrink-0" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true">
                <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.286 3.96a1 1 0 00.95.69h4.162c.969 0 1.371 1.24.588 1.81l-3.37 2.448a1 1 0 00-.364 1.118l1.287 3.96c.3.921-.755 1.688-1.54 1.118l-3.37-2.448a1 1 0 00-1.175 0l-3.37 2.448c-.784.57-1.838-.197-1.539-1.118l1.287-3.96a1 1 0 00-.364-1.118L2.05 9.387c-.783-.57-.38-1.81.588-1.81h4.162a1 1 0 00.95-.69l1.286-3.96z" />
              </svg>
              <div className="flex-1 h-2.5 rounded-full review-bar-track overflow-hidden">
                <div
                  className="h-full rounded-full bg-amber-400 transition-all duration-500"
                  style={{ width: `${pct}%` }}
                  role="progressbar"
                  aria-valuenow={pct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                />
              </div>
              <span className="w-8 text-xs text-slate-muted tabular-nums">{pct}%</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── Review Card ───────────────────────────────────────────────────────────────

function ReviewCard({ review }) {
  return (
    <article className="review-article-card rounded-xl p-5 transition hover:shadow-sm">
      <div className="flex items-start gap-3">
        <Avatar src={review.avatarUrl} alt={review.userName} size="md" />
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <p className="text-sm font-semibold text-slate-text truncate">{review.userName}</p>
            <time className="text-xs text-slate-dim shrink-0">{date(review.date)}</time>
          </div>
          <div className="mb-2">
            <RatingStars rating={review.rating} />
          </div>
          {review.body ? (
            <p className="text-sm text-slate-text leading-relaxed">{review.body}</p>
          ) : (
            <p className="text-sm text-slate-dim italic">No written feedback.</p>
          )}
        </div>
      </div>
    </article>
  );
}

// ─── Comment Card ──────────────────────────────────────────────────────────────

function CommentCard({ comment, currentUserId, onDelete }) {
  const isOwner = currentUserId && String(comment.userId) === String(currentUserId);
  const [confirming, setConfirming] = useState(false);

  function handleDelete() {
    if (!confirming) { setConfirming(true); return; }
    onDelete(comment.id);
  }

  return (
    <article className="comment-article-card rounded-xl p-4 transition hover:shadow-sm">
      <div className="flex items-start gap-3">
        <Avatar src={comment.avatarUrl} alt={comment.userName} size="sm" />
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2 mb-1">
            <p className="text-sm font-semibold text-slate-text truncate">{comment.userName}</p>
            <div className="flex items-center gap-2 shrink-0">
              <time className="text-xs text-slate-dim">{date(comment.createdAt)}</time>
              {isOwner && (
                <button
                  type="button"
                  onClick={handleDelete}
                  className={`text-xs px-2.5 py-0.5 rounded-full border transition-colors ${
                    confirming
                      ? 'border-red-500 bg-red-500 text-white hover:bg-red-600'
                      : 'border-gray-300 comment-delete-btn text-slate-muted hover:text-red-500 hover:border-red-400'
                  }`}
                  aria-label={confirming ? 'Confirm delete comment' : 'Delete comment'}
                >
                  {confirming ? 'Confirm?' : 'Delete'}
                </button>
              )}
            </div>
          </div>
          <p className="text-sm text-slate-text leading-relaxed break-words">{comment.content}</p>
        </div>
      </div>
    </article>
  );
}

// ─── Comment Composer ──────────────────────────────────────────────────────────

function CommentComposer({ productId, user, isAuthenticated, onCommentPosted }) {
  const navigate = useNavigate();
  const [content, setContent] = useState('');
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState('');
  const MAX = 1000;

  async function handleSubmit(e) {
    e.preventDefault();
    const trimmed = content.trim();
    if (!trimmed) return;

    if (!isAuthenticated) {
      navigate('/login');
      return;
    }

    try {
      setPosting(true);
      setError('');
      const data = await commentsAPI.create(productId, trimmed);
      setContent('');
      onCommentPosted(data.comment);
    } catch (err) {
      setError(err.message ?? 'Failed to post comment.');
    } finally {
      setPosting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div className="flex items-start gap-3">
        <Avatar src={user?.avatarUrl} alt={user?.name ?? 'You'} size="sm" />
        <div className="flex-1">
          <textarea
            id="comment-input"
            value={content}
            onChange={(e) => setContent(e.target.value.slice(0, MAX))}
            placeholder={isAuthenticated ? 'Ask a question or leave a comment…' : 'Sign in to leave a comment…'}
            rows={3}
            disabled={!isAuthenticated || posting}
            className="form-input w-full rounded-xl px-4 py-3 text-sm resize-none disabled:opacity-60 disabled:cursor-not-allowed transition"
          />
          <div className="flex items-center justify-between mt-1.5">
            <span className={`text-xs ${content.length >= MAX ? 'text-red-500' : 'text-slate-dim'}`}>
              {content.length}/{MAX}
            </span>
            {error && <p className="text-xs text-red-500">{error}</p>}
          </div>
        </div>
      </div>
      <div className="flex justify-end">
        {isAuthenticated ? (
          <Button
            type="submit"
            disabled={!content.trim() || posting}
            size="sm"
          >
            {posting ? 'Posting…' : 'Post Comment'}
          </Button>
        ) : (
          <Link to="/login">
            <Button type="button" variant="outline" size="sm">Sign in to comment</Button>
          </Link>
        )}
      </div>
    </form>
  );
}

// ─── Tab Navigation ────────────────────────────────────────────────────────────

const TABS = [
  { id: 'description',    label: 'Description' },
  { id: 'specifications', label: 'Additional Information' },
  { id: 'reviews',        label: 'Reviews' },
];

function TabNav({ activeTab, onTabChange, reviewCount }) {
  return (
    <nav
      className="flex border-b border-gray-200 bg-transparent rounded-t-2xl overflow-x-auto"
      role="tablist"
      aria-label="Product information tabs"
    >
      {TABS.map((tab) => {
        const isActive = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            role="tab"
            id={`tab-${tab.id}`}
            aria-selected={isActive}
            aria-controls={`tabpanel-${tab.id}`}
            onClick={() => onTabChange(tab.id)}
            className={`relative px-6 py-4 text-sm font-medium whitespace-nowrap transition-colors ${
              isActive
                ? 'text-amber-500'
                : 'text-slate-muted hover:text-slate-text'
            }`}
          >
            {tab.label}
            {tab.id === 'reviews' && reviewCount > 0 && (
              <span className="ml-1.5 inline-flex items-center justify-center rounded-full bg-amber-500/15 text-amber-500 text-xs font-semibold px-1.5 py-0.5">
                {reviewCount}
              </span>
            )}
            {isActive && (
              <span
                className="absolute bottom-0 left-0 right-0 h-0.5 bg-amber-500 rounded-full"
                aria-hidden="true"
              />
            )}
          </button>
        );
      })}
    </nav>
  );
}

// ─── Main Page ─────────────────────────────────────────────────────────────────

export default function ProductDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { addItem } = useCart();
  const { isAuthenticated, user, storeHubContext } = useAuth();

  // Product & core state
  const [product, setProduct]       = useState(null);
  const [selectedImage, setSelectedImage] = useState('');
  const [quantity, setQuantity]     = useState(1);
  const [loading, setLoading]       = useState(true);
  const [error, setError]           = useState('');
  const [added, setAdded]           = useState(false);
  const [startingChat, setStartingChat] = useState(false);

  // Tab
  const [activeTab, setActiveTab] = useState('description');

  // Reviews
  const [reviews, setReviews]           = useState([]);
  const [reviewStats, setReviewStats]   = useState(null);
  const [reviewSort, setReviewSort]     = useState('newest');
  const [reviewsLoading, setReviewsLoading] = useState(false);

  // Comments
  const [comments, setComments]         = useState([]);

  const specs = useMemo(() => {
    if (!Array.isArray(product?.specs)) return [];
    return product.specs
      .map((entry, index) => {
        if (typeof entry === 'string') return { key: `Spec ${index + 1}`, value: entry };
        if (entry && typeof entry === 'object') {
          const [key, value] = Object.entries(entry)[0] ?? ['Detail', ''];
          return { key, value: String(value) };
        }
        return null;
      })
      .filter(Boolean);
  }, [product]);

  // ── Load product + stats + comments on mount
  useEffect(() => {
    let ignore = false;

    async function load() {
      try {
        setLoading(true);
        setError('');
        const [detailData, statsData, commentsData] = await Promise.all([
          productsAPI.detail(id),
          productsAPI.reviewStats(id),
          commentsAPI.list(id),
        ]);

        if (ignore) return;
        const p = detailData.product;
        setProduct(p);
        setReviewStats(statsData.stats ?? null);
        setComments(commentsData.comments ?? []);
        setSelectedImage(p.images?.[0] ?? p.image ?? '');
        setQuantity(1);
      } catch (err) {
        if (!ignore) setError(err.message ?? 'Failed to load product.');
      } finally {
        if (!ignore) setLoading(false);
      }
    }

    load();
    return () => { ignore = true; };
  }, [id]);

  // ── Load reviews whenever tab opens or sort changes
  useEffect(() => {
    if (activeTab !== 'reviews') return;
    let ignore = false;

    async function loadReviews() {
      try {
        setReviewsLoading(true);
        const data = await productsAPI.reviews(id, { sort: reviewSort, limit: 20, offset: 0 });
        if (!ignore) setReviews(data.reviews ?? []);
      } catch {
        if (!ignore) setReviews([]);
      } finally {
        if (!ignore) setReviewsLoading(false);
      }
    }

    loadReviews();
    return () => { ignore = true; };
  }, [id, activeTab, reviewSort]);

  // ── Cart / navigation handlers
  function handleAddToCart() {
    if (!product || product.stock < 1) return;
    if (!isAuthenticated) { navigate('/login', { state: { from: `/products/${product.id}` } }); return; }
    if (!isBuyerUser(user, storeHubContext)) { navigate(getPortalHome(user, storeHubContext), { replace: true }); return; }
    addItem(product, quantity);
    setAdded(true);
    window.setTimeout(() => setAdded(false), 1500);
  }

  function handleBuyNow() {
    if (!product || product.stock < 1) return;
    if (!isAuthenticated) { navigate('/login', { state: { from: `/products/${product.id}` } }); return; }
    if (!isBuyerUser(user, storeHubContext)) { navigate(getPortalHome(user, storeHubContext), { replace: true }); return; }
    addItem(product, quantity);
    navigate('/checkout');
  }

  async function handleMessageSeller() {
    if (!product) return;
    if (!isAuthenticated) { navigate('/login', { state: { from: `/products/${product.id}` } }); return; }
    if (!isBuyerUser(user, storeHubContext)) { navigate(getPortalHome(user, storeHubContext), { replace: true }); return; }
    try {
      setStartingChat(true);
      const data = await messagesAPI.createConversation({ sellerId: product.sellerId, productId: product.id });
      navigate(`/messages?conversation=${encodeURIComponent(data.conversationId)}`);
    } catch (err) {
      setError(err.message ?? 'Could not start conversation with seller.');
    } finally {
      setStartingChat(false);
    }
  }

  // ── Comment handlers
  function handleCommentPosted(newComment) {
    setComments((prev) => [newComment, ...prev]);
  }

  async function handleDeleteComment(commentId) {
    try {
      await commentsAPI.delete(commentId);
      setComments((prev) => prev.filter((c) => c.id !== commentId));
    } catch (err) {
      alert(err.message ?? 'Could not delete comment.');
    }
  }

  // ── Loading / error states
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
        <Link to="/products"><Button variant="secondary">Back to Products</Button></Link>
      </div>
    );
  }

  const images  = product.images?.length ? product.images : [product.image].filter(Boolean);
  const maxQty  = Math.max(Math.min(product.stock ?? 0, 10), 1);
  const discount = product.discount > 0 ? product.discount : null;
  const reviewCount = reviewStats?.totalCount ?? product.reviewCount ?? 0;

  return (
    <div className="space-y-8 pb-10">
      {/* Breadcrumb */}
      <nav className="text-sm text-slate-dim" aria-label="Breadcrumb">
        <Link to="/products" className="hover:text-amber-500 transition-colors">Products</Link>
        <span className="mx-2">/</span>
        <span className="text-slate-muted">{product.name}</span>
      </nav>

      {/* ── Hero: image + details ── */}
      <section className="grid gap-6 lg:grid-cols-[1fr_1fr]" aria-labelledby="product-title">
        {/* Image gallery */}
        <div className="space-y-3">
          <div className="glass rounded-2xl overflow-hidden">
            {selectedImage ? (
              <img src={selectedImage} alt={product.name} className="w-full aspect-square object-cover" />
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
                  className={`rounded-lg overflow-hidden border-2 transition-colors ${image === selectedImage ? 'border-amber-400' : 'border-transparent hover:border-amber-200'}`}
                  aria-label={`View image`}
                >
                  <img src={image} alt={product.name} className="w-full aspect-square object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Product info */}
        <article className="space-y-4">
          <div className="flex flex-wrap items-center gap-2" aria-label="Product badges">
            <Badge color="green" dot={product.sellerVerified}>Verified Seller</Badge>
            <Badge color="blue">{product.category}</Badge>
            <Badge color={product.condition === 'USED' ? 'orange' : 'green'}>
              {product.condition === 'USED'
                ? (product.conditionNote ? `Used – ${product.conditionNote}` : 'Used')
                : 'Brand New'}
            </Badge>
            {discount ? <Badge color="red">-{discount}%</Badge> : null}
          </div>

          <h1 id="product-title" className="text-3xl font-display font-bold">{product.name}</h1>

          <div className="flex items-center gap-2 text-sm">
            <RatingStars rating={product.rating} />
            <span className="text-slate-muted">{product.rating?.toFixed(1)}</span>
            <span className="text-slate-dim">({reviewCount} reviews)</span>
          </div>

          <div className="flex items-baseline gap-3">
            <span className="text-3xl font-bold text-navy-950">
              {new Intl.NumberFormat('en', {
                style: 'currency',
                currency: product.sellerCurrency || 'PHP',
                minimumFractionDigits: 0,
                maximumFractionDigits: 2,
              }).format(product.sellerPrice ?? product.price)}
            </span>
            {product.sellerOriginalPrice > 0 && product.sellerOriginalPrice > (product.sellerPrice ?? product.price) && (
              <span className="text-slate-dim line-through">
                {new Intl.NumberFormat('en', {
                  style: 'currency',
                  currency: product.sellerCurrency || 'PHP',
                  minimumFractionDigits: 0,
                  maximumFractionDigits: 2,
                }).format(product.sellerOriginalPrice)}
              </span>
            )}
          </div>

          <p className="text-slate-muted leading-relaxed">
            {product.description || 'No additional description provided by the seller.'}
          </p>

          {/* Seller card */}
          <div className="glass rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm text-slate-muted">Sold by</p>
              <button
                type="button"
                className="text-sm text-amber-500 hover:text-amber-600 transition-colors"
                onClick={handleMessageSeller}
                disabled={startingChat}
              >
                {startingChat ? 'Opening chat…' : 'Message seller'}
              </button>
            </div>
            <p className="font-semibold">{product.businessName || 'Verified business'}</p>
            <div className="flex items-center gap-4 text-sm">
              <span className="text-slate-muted">Rating: {product.sellerRating?.toFixed?.(1) ?? '0.0'}</span>
              <span className="text-slate-muted">Orders: {product.sellerOrders ?? 0}</span>
            </div>
            <div className="flex items-center gap-3 text-sm mt-2">
              <TrustBadge isVerified={product.sellerVerified} score={product.sellerTrustScore} category={product.sellerTrustCategory} size="md" />
            </div>
            <EscrowBadge size="lg" />
          </div>

          {/* Quantity & CTA */}
          <div className="flex items-center gap-3">
            <label className="text-sm text-slate-muted" htmlFor="quantity">Quantity</label>
            <select
              id="quantity"
              value={quantity}
              onChange={(e) => setQuantity(parseInt(e.target.value, 10))}
              className="form-input max-w-[110px]"
            >
              {Array.from({ length: maxQty }).map((_, i) => (
                <option key={i + 1} value={i + 1}>{i + 1}</option>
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
              {added ? '✓ Added to Cart' : 'Add to Cart'}
            </Button>
            <Button variant="outline" onClick={handleBuyNow} disabled={product.stock < 1}>Buy Now</Button>
          </div>
          <TrustRow />
        </article>
      </section>

      {/* ── Tabbed content section ── */}
      <section className="glass rounded-2xl overflow-hidden shadow-sm" aria-label="Product details tabs">
        <TabNav activeTab={activeTab} onTabChange={setActiveTab} reviewCount={reviewCount} />

        <div className="p-6">
          {/* Description tab */}
          {activeTab === 'description' && (
            <div
              id="tabpanel-description"
              role="tabpanel"
              aria-labelledby="tab-description"
            >
              <h2 className="text-xl font-display font-semibold mb-4">Product Description</h2>
              <p className="text-slate-600 leading-relaxed whitespace-pre-wrap">
                {product.description || 'No additional description provided by the seller.'}
              </p>
            </div>
          )}

          {/* Additional Information tab */}
          {activeTab === 'specifications' && (
            <div
              id="tabpanel-specifications"
              role="tabpanel"
              aria-labelledby="tab-specifications"
            >
              <h2 className="text-xl font-display font-semibold mb-4">Additional Information</h2>
              {specs.length > 0 ? (
                <dl className="grid gap-3 md:grid-cols-2">
                  {specs.map((spec) => (
                    <div key={`${spec.key}-${spec.value}`} className="rounded-lg bg-gray-50 border border-gray-200 p-3">
                      <dt className="text-xs uppercase tracking-wide text-slate-dim">{spec.key}</dt>
                      <dd className="text-sm text-slate-text mt-1">{spec.value}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="text-sm text-slate-muted">No additional information available.</p>
              )}
            </div>
          )}

          {/* Reviews tab */}
          {activeTab === 'reviews' && (
            <div
              id="tabpanel-reviews"
              role="tabpanel"
              aria-labelledby="tab-reviews"
            >
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xl font-display font-semibold">Customer Reviews</h2>

                {reviewCount > 0 && (
                  <div className="flex items-center gap-2">
                    <label htmlFor="review-sort" className="text-sm text-slate-muted whitespace-nowrap">Sort by</label>
                    <select
                      id="review-sort"
                      value={reviewSort}
                      onChange={(e) => setReviewSort(e.target.value)}
                      className="form-input py-1.5 text-sm max-w-[160px]"
                    >
                      <option value="newest">Newest first</option>
                      <option value="highest">Highest rating</option>
                      <option value="lowest">Lowest rating</option>
                    </select>
                  </div>
                )}
              </div>

              {/* Rating summary */}
              {reviewStats && <ReviewStats stats={reviewStats} />}

              {/* Review list */}
              {reviewsLoading ? (
                <div className="flex justify-center py-8"><Spinner size="md" /></div>
              ) : reviews.length === 0 ? (
                <div className="text-center py-10">
                  <div className="text-4xl mb-3" aria-hidden="true">⭐</div>
                  <p className="text-slate-text font-medium">No reviews yet</p>
                  <p className="text-sm text-slate-muted mt-1">Be the first to review this product after purchasing.</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {reviews.map((review) => (
                    <ReviewCard key={review.id} review={review} />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* ── Comment Section ── */}
      <section className="glass rounded-2xl overflow-hidden shadow-sm" aria-labelledby="comments-heading">
        <div className="px-6 pt-6 pb-2 border-b border-gray-200">
          <div className="flex items-center gap-2">
            <h2 id="comments-heading" className="text-xl font-display font-semibold">
              Discussion
            </h2>
            {comments.length > 0 && (
              <span className="discussion-count-badge inline-flex items-center justify-center rounded-full border text-xs font-semibold px-2 py-0.5">
                {comments.length}
              </span>
            )}
          </div>
          <p className="text-sm text-slate-muted mt-0.5">
            Ask questions or share your thoughts about this product.
          </p>
        </div>

        <div className="p-6 space-y-6">
          {/* Composer */}
          <CommentComposer
            productId={id}
            user={user}
            isAuthenticated={isAuthenticated}
            onCommentPosted={handleCommentPosted}
          />

          {/* Comment list */}
          {comments.length === 0 ? (
            <div className="text-center py-8">
              <div className="text-3xl mb-2" aria-hidden="true">💬</div>
              <p className="text-slate-text font-medium">No comments yet</p>
              <p className="text-sm text-slate-muted mt-1">Be the first to start the discussion.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {comments.map((comment) => (
                <CommentCard
                  key={comment.id}
                  comment={comment}
                  currentUserId={user?.id}
                  onDelete={handleDeleteComment}
                />
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
