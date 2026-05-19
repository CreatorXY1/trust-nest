import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Spinner from '../../components/ui/Spinner';
import { sellerAPI } from '../../services/api';

function Card({ title, caption, children, style }) {
  return (
    <section
      style={{
        background: 'var(--sv-bg-card)',
        border: '1px solid var(--sv-border-light)',
        borderRadius: 16,
        boxShadow: '0 1px 4px rgba(15,23,42,0.06)',
        overflow: 'hidden',
        ...style,
      }}
    >
      <div style={{ padding: 16, background: 'var(--sv-bg-section)', borderBottom: '1px solid var(--sv-row-divider)' }}>
        <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 18, fontWeight: 800, color: 'var(--sv-text)' }}>
          {title}
        </h2>
        {caption ? <p style={{ marginTop: 8, fontSize: 13, color: 'var(--sv-text-secondary)' }}>{caption}</p> : null}
      </div>
      <div style={{ padding: 16 }}>{children}</div>
    </section>
  );
}

function EmptyState({ title, description }) {
  return (
    <div style={{ padding: 16, borderRadius: 14, border: '1px dashed var(--sv-border)', background: 'var(--sv-bg-section)' }}>
      <p style={{ fontSize: 14, fontWeight: 800, color: 'var(--sv-text)' }}>{title}</p>
      <p style={{ marginTop: 8, fontSize: 13, color: 'var(--sv-text-secondary)' }}>{description}</p>
    </div>
  );
}

export default function SellerInventoryPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [products, setProducts] = useState([]);
  const [search, setSearch] = useState('');

  useEffect(() => {
    let ignore = false;

    async function load() {
      try {
        setLoading(true);
        setError('');
        const data = await sellerAPI.listProducts();
        if (!ignore) setProducts(data.products ?? []);
      } catch (err) {
        if (!ignore) setError(err.message ?? 'Failed to load inventory.');
      } finally {
        if (!ignore) setLoading(false);
      }
    }

    load();
    return () => { ignore = true; };
  }, []);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return products;
    return products.filter((product) => {
      const name = String(product.name ?? '').toLowerCase();
      const category = String(product.category ?? '').toLowerCase();
      return name.includes(query) || category.includes(query);
    });
  }, [products, search]);

  const lowStock = useMemo(() => {
    return filtered
      .filter((product) => Boolean(product.is_active) && Number(product.stock) <= 5)
      .sort((a, b) => Number(a.stock) - Number(b.stock))
      .slice(0, 10);
  }, [filtered]);

  const stockCounts = useMemo(() => {
    const total = filtered.length;
    const active = filtered.filter((product) => Boolean(product.is_active) && !product.archived_at).length;
    const low = filtered.filter((product) => Boolean(product.is_active) && Number(product.stock) <= 5).length;
    return { total, active, low };
  }, [filtered]);

  if (loading) {
    return (
      <div style={{ minHeight: '45vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Spinner size="lg" />
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ borderRadius: 12, padding: 16, background: 'rgba(239,68,68,0.06)', border: '1px solid rgba(239,68,68,0.2)' }}>
        <p style={{ color: 'var(--sv-danger-text-color)', fontSize: 14 }}>{error}</p>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, paddingBottom: 32 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16 }}>
        <div>
          <h1 className="seller-portal-page-title">Inventory</h1>
          <p style={{ marginTop: 8, fontSize: 14, color: 'var(--sv-text-secondary)' }}>
            Track stock levels and act on low-stock alerts before they impact sales.
          </p>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <p style={{ fontSize: 12, fontWeight: 800, color: 'var(--sv-dim)', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
            Search
          </p>
          <input
            className="form-input"
            placeholder="Search by product or category…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
      </div>

      <div style={{ display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
        <div style={{ background: 'var(--sv-bg-card)', border: '1px solid var(--sv-border-light)', borderRadius: 16, padding: 16 }}>
          <p style={{ fontSize: 13, fontWeight: 700, color: 'var(--sv-text-secondary)' }}>Total Products</p>
          <p style={{ marginTop: 6, fontFamily: 'var(--font-display)', fontSize: 28, fontWeight: 900, color: 'var(--sv-text)' }}>
            {stockCounts.total}
          </p>
        </div>
        <div style={{ background: 'var(--sv-bg-card)', border: '1px solid var(--sv-border-light)', borderRadius: 16, padding: 16 }}>
          <p style={{ fontSize: 13, fontWeight: 700, color: 'var(--sv-text-secondary)' }}>Active Products</p>
          <p style={{ marginTop: 6, fontFamily: 'var(--font-display)', fontSize: 28, fontWeight: 900, color: 'var(--sv-money)' }}>
            {stockCounts.active}
          </p>
        </div>
        <div style={{ background: 'var(--sv-bg-card)', border: '1px solid var(--sv-border-light)', borderRadius: 16, padding: 16 }}>
          <p style={{ fontSize: 13, fontWeight: 700, color: 'var(--sv-text-secondary)' }}>Low Stock Alerts</p>
          <p style={{ marginTop: 6, fontFamily: 'var(--font-display)', fontSize: 28, fontWeight: 900, color: stockCounts.low ? 'var(--sv-warn)' : 'var(--sv-success)' }}>
            {stockCounts.low}
          </p>
        </div>
      </div>

      <div style={{ display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))' }}>
        <Card
          title="Stock Levels"
          caption="Live product stock across your active listings."
          style={{ minHeight: 420 }}
        >
          {filtered.length === 0 ? (
            <EmptyState
              title="No products found."
              description="Create your first product to start tracking inventory levels."
            />
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0 }}>
                <thead>
                  <tr>
                    <th style={{ textAlign: 'left', fontSize: 12, color: 'var(--sv-dim)', padding: '10px 0', borderBottom: '1px solid var(--sv-row-divider)' }}>Product</th>
                    <th style={{ textAlign: 'left', fontSize: 12, color: 'var(--sv-dim)', padding: '10px 0', borderBottom: '1px solid var(--sv-row-divider)' }}>Category</th>
                    <th style={{ textAlign: 'right', fontSize: 12, color: 'var(--sv-dim)', padding: '10px 0', borderBottom: '1px solid var(--sv-row-divider)' }}>Stock</th>
                    <th style={{ textAlign: 'right', fontSize: 12, color: 'var(--sv-dim)', padding: '10px 0', borderBottom: '1px solid var(--sv-row-divider)' }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.slice(0, 20).map((product) => {
                    const stockValue = Number(product.stock) || 0;
                    const isLow = Boolean(product.is_active) && stockValue <= 5;
                    const status = product.archived_at ? 'Archived' : (product.is_active ? 'Active' : 'Inactive');
                    return (
                      <tr key={product.id}>
                        <td style={{ padding: '12px 0', borderBottom: '1px solid var(--sv-row-divider)', fontSize: 14, fontWeight: 700, color: 'var(--sv-text)' }}>
                          {product.name}
                        </td>
                        <td style={{ padding: '12px 0', borderBottom: '1px solid var(--sv-row-divider)', fontSize: 13, color: 'var(--sv-text-secondary)' }}>
                          {product.category || 'Uncategorized'}
                        </td>
                        <td style={{ padding: '12px 0', borderBottom: '1px solid var(--sv-row-divider)', fontSize: 14, fontWeight: 800, textAlign: 'right', color: isLow ? 'var(--sv-warn)' : 'var(--sv-text)' }}>
                          {stockValue}
                        </td>
                        <td style={{ padding: '12px 0', borderBottom: '1px solid var(--sv-row-divider)', textAlign: 'right' }}>
                          <Badge color={status === 'Archived' ? 'gray' : (isLow ? 'yellow' : 'green')}>
                            {status}
                          </Badge>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {filtered.length > 20 ? (
                <p style={{ marginTop: 12, fontSize: 12, color: 'var(--sv-text-secondary)' }}>
                  Showing first 20 results. Refine your search to find specific products.
                </p>
              ) : null}
            </div>
          )}

          <div style={{ marginTop: 16 }}>
            <Link to="/seller/products">
              <Button variant="secondary">Manage Products</Button>
            </Link>
          </div>
        </Card>

        <Card
          title="Low Stock Alerts"
          caption="Prioritize restocking on items with 5 or fewer units left."
          style={{ minHeight: 420 }}
        >
          {stockCounts.low === 0 ? (
            <EmptyState
              title="No low stock alerts right now."
              description="You’ll see alerts here when an active product drops to 5 units or below."
            />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {lowStock.map((product) => (
                <div
                  key={product.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    padding: 12,
                    borderRadius: 14,
                    border: '1px solid var(--sv-row-divider)',
                    background: 'var(--sv-bg-section)',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <p style={{ fontSize: 14, fontWeight: 800, color: 'var(--sv-text)' }}>{product.name}</p>
                    <p style={{ marginTop: 4, fontSize: 13, color: 'var(--sv-text-secondary)' }}>{product.category || 'Uncategorized'}</p>
                  </div>
                  <Badge color={Number(product.stock) <= 2 ? 'red' : 'yellow'}>
                    {Number(product.stock) || 0} left
                  </Badge>
                </div>
              ))}
            </div>
          )}

          <div style={{ marginTop: 16 }}>
            <Link to="/seller/products">
              <Button>Update Listings</Button>
            </Link>
          </div>
        </Card>
      </div>
    </div>
  );
}
