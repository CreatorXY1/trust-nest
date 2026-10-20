import React, { useCallback, useEffect, useState } from 'react';
import type { AdminApi } from '../../../preload/index';
import type { AdminProductReviewDetail } from '../../../shared/ipc-contracts';
import { AppError } from '../../../shared/ipc-contracts';

interface Props {
  api: AdminApi;
  productId: string;
  onBack: () => void;
  onAuthError: () => void;
  onForbidden: (message?: string) => void;
  onFlagged: () => void;
}

function printable(value: unknown): string {
  if (value == null || value === '') return '—';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  try { return JSON.stringify(value); } catch { return String(value); }
}

function detailEntries(input: unknown): Array<{ label: string; value: string }> {
  let value = input;
  if (typeof value === 'string') {
    const text = value;
    try { value = JSON.parse(text); } catch { return text.trim() ? [{ label: 'Details', value: text }] : []; }
  }
  if (Array.isArray(value)) {
    return value.flatMap((entry, index) => {
      if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
        const row = entry as Record<string, unknown>;
        const label = row.name ?? row.label ?? row.key ?? row.specification ?? `Item ${index + 1}`;
        const itemValue = row.value ?? row.description ?? row.option ?? row.variant;
        if (itemValue != null) return [{ label: printable(label), value: printable(itemValue) }];
        return Object.entries(row).map(([key, item]) => ({ label: key, value: printable(item) }));
      }
      return [{ label: `Item ${index + 1}`, value: printable(entry) }];
    });
  }
  if (value && typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>).map(([label, item]) => ({ label, value: printable(item) }));
  }
  return value == null || value === '' ? [] : [{ label: 'Details', value: printable(value) }];
}

export const ProductReviewDetailView: React.FC<Props> = ({
  api, productId, onBack, onAuthError, onForbidden, onFlagged,
}) => {
  const [product, setProduct] = useState<AdminProductReviewDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedImage, setSelectedImage] = useState(0);
  const [brokenImages, setBrokenImages] = useState<Set<string>>(() => new Set());
  const [flagReason, setFlagReason] = useState('');
  const [flagCategory, setFlagCategory] = useState<'LISTING_DELIVERED_MISMATCH' | 'DESCRIPTION_INACCURATE' | 'IMAGE_MISMATCH' | 'SPECIFICATION_MISMATCH' | 'REPEATED_BUYER_DISPUTES' | 'OTHER'>('LISTING_DELIVERED_MISMATCH');
  const [disputeId, setDisputeId] = useState('');
  const [flagError, setFlagError] = useState<string | null>(null);
  const [flagging, setFlagging] = useState(false);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const detail = await api.getProductReviewDetail({ productId });
      setProduct(detail);
      setSelectedImage(0);
      setBrokenImages(new Set());
    } catch (caught) {
      if (caught instanceof AppError) {
        if (caught.code === 'AUTH_ERROR') { onAuthError(); return; }
        if (['FORBIDDEN', 'ASSIGNMENT_REQUIRED', 'ASSIGNMENT_SUSPENDED', 'ASSIGNMENT_REVOKED'].includes(caught.code)) {
          onForbidden(caught.message);
          return;
        }
      }
      setError(caught instanceof Error ? caught.message : 'Could not load product review details.');
    } finally {
      setLoading(false);
    }
  }, [api, onAuthError, onForbidden, productId]);

  useEffect(() => { void loadDetail(); }, [loadDetail]);

  const submitFlag = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!product || !flagReason.trim()) return;
    setFlagging(true);
    setFlagError(null);
    try {
      await api.reviewProduct({ productId: product.id, action: 'FLAG', category: flagCategory, reason: flagReason.trim(), disputeId: disputeId.trim() });
      setFlagReason('');
      setDisputeId('');
      await loadDetail();
      onFlagged();
    } catch (caught) {
      if (caught instanceof AppError) {
        if (caught.code === 'AUTH_ERROR') { onAuthError(); return; }
        if (['FORBIDDEN', 'ASSIGNMENT_REQUIRED', 'ASSIGNMENT_SUSPENDED', 'ASSIGNMENT_REVOKED'].includes(caught.code)) {
          onForbidden(caught.message);
          return;
        }
      }
      setFlagError(caught instanceof Error ? caught.message : 'Could not flag this product.');
    } finally {
      setFlagging(false);
    }
  };

  const specificationEntries = detailEntries(product?.specifications);
  const variantEntries = detailEntries(product?.variants);
  const image = product?.images[selectedImage];

  return (
    <div className="view-container">
      <div className="view-header">
        <div>
          <button type="button" className="btn btn-secondary" onClick={onBack} style={{ marginBottom: '0.75rem' }}>← Back to products</button>
          <h1 className="view-title">Product review</h1>
          {product && <p className="text-sm">Review the listing details and buyer feedback. This page does not approve or change the listing.</p>}
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => { void loadDetail(); }} disabled={loading}>↻ Refresh</button>
      </div>

      {loading && <div className="view-loading"><div className="spinner" /><span>Loading product review details…</span></div>}
      {error && <div className="alert alert-danger" role="alert">{error} <button type="button" className="btn btn-secondary" onClick={() => { void loadDetail(); }}>Retry</button></div>}

      {!loading && product && (
        <>
          <section className="metric-card" aria-labelledby="product-review-heading" style={{ padding: '1.25rem', marginBottom: '1rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(220px, 360px) minmax(0, 1fr)', gap: '1.5rem', alignItems: 'start' }}>
              <div>
                <div style={{ width: '100%', aspectRatio: '1 / 1', background: 'var(--color-surface)', borderRadius: 10, overflow: 'hidden', display: 'grid', placeItems: 'center' }}>
                  {image && !brokenImages.has(image)
                    ? <img src={image} alt={`${product.name} product`} onError={() => setBrokenImages((current) => new Set(current).add(image))} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                    : <span className="text-sm">{product.images.length ? 'Image unavailable' : 'No product image'}</span>}
                </div>
                {product.images.length > 1 && (
                  <div aria-label="Product images" style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingTop: 10 }}>
                    {product.images.map((url, index) => (
                      <button key={`${url}-${index}`} type="button" onClick={() => setSelectedImage(index)} aria-label={`Show product image ${index + 1}`} aria-pressed={selectedImage === index} className="btn btn-secondary" style={{ padding: 3, borderColor: selectedImage === index ? 'var(--color-primary)' : undefined }}>
                        {brokenImages.has(url)
                          ? <span style={{ width: 58, height: 58, display: 'grid', placeItems: 'center' }}>📦</span>
                          : <img src={url} alt="" onError={() => setBrokenImages((current) => new Set(current).add(url))} style={{ width: 58, height: 58, objectFit: 'cover', display: 'block', borderRadius: 4 }} />}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div style={{ display: 'flex', gap: 12, alignItems: 'start', justifyContent: 'space-between', flexWrap: 'wrap' }}>
                  <div>
                    <h2 id="product-review-heading" className="view-title" style={{ marginBottom: 6 }}>{product.name}</h2>
                    <div className="text-sm">Business: {product.sellerName}</div>
                  </div>
                  <span className={`badge ${product.isArchived ? 'badge-neutral' : product.isActive ? 'badge-success' : 'badge-neutral'}`}>
                    {product.isArchived ? 'Archived' : product.isActive ? 'Active' : 'Inactive'}
                  </span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(155px, 1fr))', gap: 12, marginTop: '1.25rem' }}>
                  <div className="metric-card"><div className="metric-label">Listing price</div><div className="metric-value" style={{ fontSize: '1.25rem' }}>{product.currency} {product.price.toFixed(2)}</div></div>
                  <div className="metric-card"><div className="metric-label">Stock</div><div className="metric-value" style={{ fontSize: '1.25rem' }}>{product.stockQuantity} units</div></div>
                  <div className="metric-card"><div className="metric-label">Buyer rating</div><div className="metric-value" style={{ fontSize: '1.25rem' }}>{product.averageRating.toFixed(1)} / 5</div><div className="text-sm">{product.reviewCount} review{product.reviewCount === 1 ? '' : 's'}</div></div>
                </div>
                <dl style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem 1.25rem', marginTop: '1.25rem' }}>
                  <div><dt className="metric-label">Category</dt><dd>{product.category || '—'}</dd></div>
                  <div><dt className="metric-label">Condition</dt><dd>{product.condition}{product.conditionNote ? ` · ${product.conditionNote}` : ''}</dd></div>
                  <div><dt className="metric-label">SKU</dt><dd>{product.sku || '—'}</dd></div>
                  <div><dt className="metric-label">Barcode / GTIN</dt><dd>{product.barcode || product.gtin || '—'}</dd></div>
                  <div><dt className="metric-label">Catalog status</dt><dd>{product.catalogStatus || '—'}</dd></div>
                  <div><dt className="metric-label">Listing updated</dt><dd>{new Date(product.updatedAt).toLocaleString()}</dd></div>
                </dl>
                <div style={{ marginTop: '1.25rem' }}>
                  <div className="typeset typeset-docs">
                    <h3 className="metric-label">Description</h3>
                    <p style={{ whiteSpace: 'pre-wrap' }}>{product.description || 'No product description provided.'}</p>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1rem', marginBottom: '1rem' }}>
            <section className="metric-card" style={{ padding: '1.25rem' }}>
              <h2 className="metric-label">Specifications</h2>
              {specificationEntries.length
                ? <dl>{specificationEntries.map((entry, index) => <div key={`${entry.label}-${index}`} style={{ display: 'grid', gridTemplateColumns: 'minmax(100px, 0.7fr) minmax(0, 1.3fr)', gap: 12, padding: '0.5rem 0', borderBottom: '1px solid var(--color-border)' }}><dt className="text-sm">{entry.label}</dt><dd style={{ overflowWrap: 'anywhere' }}>{entry.value}</dd></div>)}</dl>
                : <p className="text-sm">No specifications provided.</p>}
            </section>
            <section className="metric-card" style={{ padding: '1.25rem' }}>
              <h2 className="metric-label">Variants</h2>
              {variantEntries.length
                ? <dl>{variantEntries.map((entry, index) => <div key={`${entry.label}-${index}`} style={{ display: 'grid', gridTemplateColumns: 'minmax(100px, 0.7fr) minmax(0, 1.3fr)', gap: 12, padding: '0.5rem 0', borderBottom: '1px solid var(--color-border)' }}><dt className="text-sm">{entry.label}</dt><dd style={{ overflowWrap: 'anywhere' }}>{entry.value}</dd></div>)}</dl>
                : <p className="text-sm">No variants provided.</p>}
            </section>
          </div>

          <section className="metric-card" style={{ padding: '1.25rem', marginBottom: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
              <div><h2 className="metric-label">Buyer ratings and comments</h2><p className="text-sm">Average {product.averageRating.toFixed(1)} / 5 from {product.reviewCount} review{product.reviewCount === 1 ? '' : 's'}.</p></div>
              {product.reviewsTruncated && <span className="text-sm">Showing the 100 most recent reviews.</span>}
            </div>
            {product.reviews.length
              ? <div style={{ display: 'grid', gap: 12, marginTop: 12 }}>{product.reviews.map((review) => <article key={review.id} style={{ padding: '0.9rem', border: '1px solid var(--color-border)', borderRadius: 8 }}><div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}><strong>{review.buyerName} · {review.rating}/5</strong><time className="text-sm" dateTime={review.createdAt}>{new Date(review.createdAt).toLocaleString()}</time></div><p style={{ marginBottom: 0, whiteSpace: 'pre-wrap' }}>{review.body || 'No written comment.'}</p></article>)}</div>
              : <p className="text-sm">No buyer reviews have been submitted for this product.</p>}
          </section>

          <section className="metric-card" style={{ padding: '1.25rem' }}>
            <h2 className="metric-label">Marketplace &amp; Catalog review</h2>
            <p className="text-sm">Review the product and buyer feedback. Flagging records an anomaly for follow-up; it does not approve, hide, or remove the listing.</p>
            {product.moderationFlag
              ? <div className="alert alert-danger" role="status"><strong>Flagged</strong> · {product.moderationFlag.category.replaceAll('_', ' ')} · Dispute {product.moderationFlag.disputeId || 'not linked'} · {product.moderationFlag.reason}</div>
              : <form onSubmit={submitFlag}>
                  <div className="form-group">
                    <label htmlFor="product-review-flag-category" className="form-label">Concern type</label>
                    <select id="product-review-flag-category" className="filter-select" value={flagCategory} onChange={(event) => setFlagCategory(event.target.value as typeof flagCategory)}>
                      <option value="LISTING_DELIVERED_MISMATCH">Listing may differ from item received</option>
                      <option value="DESCRIPTION_INACCURATE">Description may be inaccurate</option>
                      <option value="IMAGE_MISMATCH">Images may not match the item</option>
                      <option value="SPECIFICATION_MISMATCH">Specifications may be inconsistent</option>
                      <option value="REPEATED_BUYER_DISPUTES">Repeated buyer disputes about this product</option>
                      <option value="OTHER">Other product concern</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label htmlFor="product-review-dispute-id" className="form-label">Buyer dispute ID (required)</label>
                    <input id="product-review-dispute-id" className="filter-input" value={disputeId} onChange={(event) => setDisputeId(event.target.value)} placeholder="Enter the TSR dispute linked to this product" required />
                  </div>
                  <div className="form-group">
                    <label htmlFor="product-review-flag-reason" className="form-label">Flag reason (required)</label>
                    <textarea id="product-review-flag-reason" className="filter-input" rows={3} maxLength={500} value={flagReason} onChange={(event) => setFlagReason(event.target.value)} placeholder="Describe the suspected issue or anomaly…" />
                  </div>
                  {flagError && <div className="alert alert-danger" role="alert">{flagError}</div>}
                  <button type="submit" className="btn btn-danger product-review-flag-submit" disabled={flagging || !flagReason.trim() || !disputeId.trim()}>{flagging ? 'Flagging…' : 'Flag product'}</button>
                </form>}
          </section>
        </>
      )}
    </div>
  );
};
