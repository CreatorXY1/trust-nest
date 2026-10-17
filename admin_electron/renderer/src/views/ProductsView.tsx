import React, { useEffect, useState, useCallback } from 'react';
import type { AdminApi } from '../../../preload/index';
import type { AdminProductRecord, AdminProductsEscrowFeePolicy, AdminProductsSummary } from '../../../shared/ipc-contracts';
import { AppError } from '../../../shared/ipc-contracts';

interface ProductsViewProps {
  api: AdminApi;
  onAuthError: () => void;
  onForbidden: (msg?: string) => void;
}

interface ReviewModalState {
  product: AdminProductRecord;
  action: 'FLAG';
  reason: string;
  submitting: boolean;
  error: string | null;
}

export const ProductsView: React.FC<ProductsViewProps> = ({ api, onAuthError, onForbidden }) => {
  const [summary, setSummary] = useState<AdminProductsSummary | null>(null);
  const [products, setProducts] = useState<AdminProductRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [modal, setModal] = useState<ReviewModalState | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [feePolicy, setFeePolicy] = useState<AdminProductsEscrowFeePolicy | null>(null);
  const [feeDraft, setFeeDraft] = useState('');
  const [feeLoading, setFeeLoading] = useState(true);
  const [feeSaving, setFeeSaving] = useState(false);
  const [feeError, setFeeError] = useState<string | null>(null);
  const [feeSuccess, setFeeSuccess] = useState<string | null>(null);

  const handleError = useCallback((err: unknown) => {
    if (err instanceof AppError) {
      if (err.code === 'AUTH_ERROR') { onAuthError(); return true; }
      if (['FORBIDDEN', 'ASSIGNMENT_REQUIRED', 'ASSIGNMENT_SUSPENDED', 'ASSIGNMENT_REVOKED'].includes(err.code)) { onForbidden(err.message); return true; }
    }
    return false;
  }, [onAuthError, onForbidden]);

  const load = useCallback(async (q?: string, status?: string) => {
    setLoading(true);
    setError(null);
    try {
      const [summaryData, productsData] = await Promise.all([
        api.getProductsSummary(),
        api.listProducts({ ...(q ? { q } : {}), ...(status ? { status } : {}), limit: 150 }),
      ]);
      setSummary(summaryData);
      setProducts(productsData.products);
    } catch (err) {
      if (handleError(err)) return;
      setError(err instanceof Error ? err.message : 'Failed to load products');
    } finally {
      setLoading(false);
    }
  }, [api, handleError]);

  useEffect(() => { load(); }, [load]);

  const loadFeePolicy = useCallback(async () => {
    setFeeLoading(true);
    setFeeError(null);
    try {
      const result = await api.getProductsEscrowFeePolicy();
      setFeePolicy(result);
      setFeeDraft(String(result.policy.fee_percent));
    } catch (err) {
      if (handleError(err)) return;
      setFeeError(err instanceof Error ? err.message : 'Failed to load Store Hub escrow fee policy');
    } finally {
      setFeeLoading(false);
    }
  }, [api, handleError]);

  useEffect(() => { loadFeePolicy(); }, [loadFeePolicy]);

  const saveFeePolicy = async (event: React.FormEvent) => {
    event.preventDefault();
    const feePercent = Number(feeDraft);
    if (!Number.isFinite(feePercent) || feePercent < 0 || feePercent > 100 || Math.round(feePercent * 100) !== feePercent * 100) {
      setFeeError('Enter a rate from 0 to 100 with no more than two decimal places.');
      return;
    }
    setFeeSaving(true);
    setFeeError(null);
    setFeeSuccess(null);
    try {
      const result = await api.updateProductsEscrowFeePolicy({ feePercent });
      setFeePolicy(result);
      setFeeDraft(String(result.policy.fee_percent));
      setFeeSuccess('Global Store Hub escrow fee rate updated. Existing orders are unchanged.');
    } catch (err) {
      if (handleError(err)) return;
      setFeeError(err instanceof Error ? err.message : 'Failed to update Store Hub escrow fee policy');
    } finally {
      setFeeSaving(false);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    load(search, statusFilter);
  };

  const openReviewModal = (product: AdminProductRecord, action: ReviewModalState['action']) => {
    setModal({ product, action, reason: '', submitting: false, error: null });
  };

  const handleReview = async () => {
    if (!modal) return;
    setModal((m) => m ? { ...m, submitting: true, error: null } : m);
    try {
      await api.reviewProduct({ productId: modal.product.id, action: modal.action, reason: modal.reason || undefined });
      setModal(null);
      setSuccessMsg(`Product "${modal.product.name}" flagged for review.`);
      setTimeout(() => setSuccessMsg(null), 3000);
      load(search, statusFilter);
    } catch (err) {
      const msg = err instanceof AppError ? err.message : 'Review failed';
      if (handleError(err)) { setModal(null); return; }
      setModal((m) => m ? { ...m, submitting: false, error: msg } : m);
    }
  };

  const fmt = (n: number) => n.toLocaleString();

  return (
    <div className="view-container">
      <div className="view-header">
        <h1 className="view-title">Product Catalog</h1>
        <button id="products-refresh-btn" type="button" className="btn btn-secondary" onClick={() => load(search, statusFilter)}>↻ Refresh</button>
      </div>

      <section className="metric-card" aria-labelledby="store-hub-fee-title" style={{ marginBottom: '1.5rem', padding: '1.25rem' }}>
        <h2 id="store-hub-fee-title" className="metric-label">Global Store Hub escrow fee</h2>
        <p className="text-sm">Applies to Store Hub catalog products and linked seller listings. Existing orders are not changed.</p>
        {feeLoading ? <p className="text-sm">Loading current rate…</p> : feePolicy && (
          <form onSubmit={saveFeePolicy} style={{ display: 'flex', alignItems: 'end', gap: '0.75rem', flexWrap: 'wrap', marginTop: '0.75rem' }}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label htmlFor="store-hub-escrow-fee" className="form-label">Fee rate (%)</label>
              <input id="store-hub-escrow-fee" className="filter-input" type="number" min="0" max="100" step="0.01" value={feeDraft} onChange={(event) => setFeeDraft(event.target.value)} disabled={!feePolicy.canUpdate || feeSaving} />
            </div>
            {feePolicy.canUpdate && <button className="btn btn-primary" type="submit" disabled={feeSaving}>{feeSaving ? 'Saving…' : 'Update global rate'}</button>}
            {!feePolicy.canUpdate && <span className="text-sm">Only a Marketplace &amp; Catalog Team Leader can change this rate.</span>}
          </form>
        )}
        {feeError && <div className="alert alert-danger" role="alert">{feeError} <button type="button" className="btn btn-secondary" onClick={loadFeePolicy}>Retry</button></div>}
        {feeSuccess && <div className="alert alert-success" role="status">{feeSuccess}</div>}
      </section>

      {summary && (
        <div className="metrics-grid" style={{ marginBottom: '1.5rem' }}>
          <div className="metric-card"><div className="metric-value">{fmt(summary.metrics.totalProducts)}</div><div className="metric-label">Total Products</div></div>
          <div className="metric-card"><div className="metric-value">{fmt(summary.metrics.activeProducts)}</div><div className="metric-label">Active</div></div>
          <div className="metric-card"><div className="metric-value" style={{ color: 'var(--color-warning)' }}>{fmt(summary.metrics.incompleteProducts)}</div><div className="metric-label">Incomplete</div></div>
          <div className="metric-card"><div className="metric-value" style={{ color: 'var(--color-danger)' }}>{fmt(summary.metrics.lowStockProducts)}</div><div className="metric-label">Low Stock</div></div>
          <div className="metric-card"><div className="metric-value">{fmt(summary.metrics.hiddenOrArchivedProducts)}</div><div className="metric-label">Hidden or Archived</div></div>
          <div className="metric-card"><div className="metric-value">{fmt(summary.metrics.recentlyCreatedProducts)}</div><div className="metric-label">Recently Created</div></div>
        </div>
      )}

      <form className="filter-bar" onSubmit={handleSearchSubmit}>
        <select id="products-status-filter" className="filter-select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter by status">
          <option value="">All Statuses</option>
          <option value="active">Active</option>
          <option value="flagged">Flagged</option>
          <option value="inactive">Inactive</option>
          <option value="archived">Archived</option>
        </select>
        <input
          id="products-search"
          type="search"
          className="filter-input"
          placeholder="Search by product name…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search products"
        />
        <button type="submit" className="btn btn-secondary">Search</button>
      </form>

      {successMsg && <div className="alert alert-success">{successMsg}</div>}
      {error && <div className="alert alert-danger">{error} <button type="button" className="btn btn-secondary" onClick={() => load(search, statusFilter)}>Retry</button></div>}

      {loading ? (
        <div className="view-loading"><div className="spinner" /><span>Loading products…</span></div>
      ) : (
        <div className="table-wrapper">
          <table className="data-table">
            <thead>
              <tr>
                <th>Product</th>
                <th>Seller</th>
                <th>Category</th>
                <th>Price</th>
                <th>Stock</th>
                <th>Status</th>
                <th>Customer feedback</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {products.length === 0 ? (
                <tr><td colSpan={8} className="empty-cell">No products found</td></tr>
              ) : (
                products.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        {p.images.length > 0 ? <img src={p.images[0]} alt={`${p.name} product`} style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: '6px', flexShrink: 0 }} /> : <div aria-label="No product image" style={{ width: 64, height: 64, display: 'grid', placeItems: 'center', background: 'var(--color-surface)', borderRadius: '6px', flexShrink: 0 }}>📦</div>}
                        <div><span>{p.name}</span><div className="text-sm">{p.images.length} image{p.images.length === 1 ? '' : 's'}</div></div>
                      </div>
                    </td>
                    <td className="text-sm">{p.sellerName}</td>
                    <td className="text-sm">{p.category}</td>
                    <td className="text-sm">{p.currency} {p.price.toFixed(2)}</td>
                    <td className="text-sm">{p.stockQuantity} {p.stockQuantity === 1 ? 'unit' : 'units'}</td>
                    <td>
                      <span className={`badge ${p.isActive && !p.isArchived ? 'badge-success' : 'badge-neutral'}`}>{p.isArchived ? 'Archived' : p.isActive ? 'Active' : 'Inactive'}</span>
                      {p.moderationFlag && <div><span className="badge badge-danger" title={p.moderationFlag.reason}>Flagged</span></div>}
                    </td>
                    <td className="text-sm" style={{ minWidth: 220, maxWidth: 360, whiteSpace: 'normal' }}>
                      <strong>{p.averageRating.toFixed(1)} / 5</strong> · {p.reviewCount} review{p.reviewCount === 1 ? '' : 's'}
                      {p.reviews.length ? <ul style={{ margin: '0.4rem 0 0', paddingLeft: '1rem' }}>{p.reviews.map((review) => <li key={review.id}><strong>{review.buyerName}</strong> ({review.rating}/5): {review.body || 'No written comment'}</li>)}</ul> : <div>No customer comments yet.</div>}
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '4px' }}>
                        {!p.moderationFlag && (
                          <button id={`product-flag-${p.id.slice(-6)}`} type="button" className="btn btn-sm btn-danger" onClick={() => openReviewModal(p, 'FLAG')}>Flag</button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {modal && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="product-review-title">
          <div className="modal-card">
            <h2 id="product-review-title" className="modal-title">Flag Product for Review</h2>
            <p className="modal-subtitle">"{modal.product.name}" by {modal.product.sellerName}</p>
            <p className="text-sm">Flagging records a concern for follow-up and does not approve, hide, or remove the listing.</p>
            <div className="form-group">
              <label htmlFor="product-review-reason" className="form-label">Reason (required)</label>
              <textarea
                id="product-review-reason"
                className="form-textarea"
                rows={3}
                value={modal.reason}
                onChange={(e) => setModal((m) => m ? { ...m, reason: e.target.value } : m)}
                placeholder="Describe the suspected issue or anomaly…"
              />
            </div>
            {modal.error && <div className="alert alert-danger">{modal.error}</div>}
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setModal(null)} disabled={modal.submitting}>Cancel</button>
              <button
                id="confirm-product-review-btn"
                type="button"
                className="btn btn-danger"
                onClick={handleReview}
                disabled={modal.submitting || !modal.reason.trim()}
                aria-busy={modal.submitting}
              >
                {modal.submitting ? 'Processing…' : 'Flag product'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
