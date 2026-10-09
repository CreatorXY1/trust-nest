import React, { useEffect, useState, useCallback } from 'react';
import type { AdminApi } from '../../../preload/index';
import type { AdminProductRecord, AdminProductsSummary } from '../../../shared/ipc-contracts';
import { AppError } from '../../../shared/ipc-contracts';

interface ProductsViewProps {
  api: AdminApi;
  onAuthError: () => void;
  onForbidden: (msg?: string) => void;
}

interface ReviewModalState {
  product: AdminProductRecord;
  action: 'APPROVE' | 'REJECT' | 'FLAG';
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
      setSuccessMsg(`Product "${modal.product.name}" ${modal.action.toLowerCase()}d successfully.`);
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
          <option value="pending">Pending Review</option>
          <option value="flagged">Flagged</option>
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
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {products.length === 0 ? (
                <tr><td colSpan={7} className="empty-cell">No products found</td></tr>
              ) : (
                products.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        {p.imageUrl && <img src={p.imageUrl} alt="" style={{ width: 32, height: 32, objectFit: 'cover', borderRadius: '4px' }} />}
                        <span>{p.name}</span>
                      </div>
                    </td>
                    <td className="text-sm">{p.sellerName}</td>
                    <td className="text-sm">{p.category}</td>
                    <td className="text-sm">{p.currency} {p.price.toFixed(2)}</td>
                    <td className="text-sm">{p.stockQuantity}</td>
                    <td>
                      <span className={`badge ${p.status === 'active' ? 'badge-success' : p.status === 'flagged' ? 'badge-danger' : 'badge-neutral'}`}>
                        {p.status}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '4px' }}>
                        {p.status !== 'active' && (
                          <button id={`product-approve-${p.id.slice(-6)}`} type="button" className="btn btn-sm btn-primary" onClick={() => openReviewModal(p, 'APPROVE')}>Approve</button>
                        )}
                        {p.status !== 'flagged' && (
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
            <h2 id="product-review-title" className="modal-title">{modal.action} Product</h2>
            <p className="modal-subtitle">"{modal.product.name}" by {modal.product.sellerName}</p>
            <div className="form-group">
              <label htmlFor="product-review-reason" className="form-label">Reason (optional)</label>
              <textarea
                id="product-review-reason"
                className="form-textarea"
                rows={3}
                value={modal.reason}
                onChange={(e) => setModal((m) => m ? { ...m, reason: e.target.value } : m)}
                placeholder="Provide a reason for this moderation action…"
              />
            </div>
            {modal.error && <div className="alert alert-danger">{modal.error}</div>}
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setModal(null)} disabled={modal.submitting}>Cancel</button>
              <button
                id="confirm-product-review-btn"
                type="button"
                className={`btn ${modal.action === 'APPROVE' ? 'btn-primary' : 'btn-danger'}`}
                onClick={handleReview}
                disabled={modal.submitting}
                aria-busy={modal.submitting}
              >
                {modal.submitting ? 'Processing…' : `Confirm ${modal.action}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
