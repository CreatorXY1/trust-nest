import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { sellerAPI } from '../../services/api';
import { currency, dateTime } from '../../utils/formatters';

const T = {
  card: {
    background: 'var(--sv-bg-card)',
    border: '1px solid var(--sv-border)',
    borderRadius: 18,
    overflow: 'hidden',
    boxShadow: 'var(--md-shadow-card)',
    transition: 'background .25s, border-color .25s',
  },
  cardHeader: {
    padding: '16px 22px',
    borderBottom: '1px solid var(--sv-border-dim)',
    background: 'var(--sv-surface-soft)',
    display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
    transition: 'background .25s, border-color .25s',
  },
  cardBody: { padding: '22px' },
};

function StarRating({ rating }) {
  const stars = [];
  for (let i = 1; i <= 5; i++) {
    stars.push(
      <svg
        key={i}
        className="w-4 h-4 inline-block"
        fill={i <= rating ? 'var(--md-amber)' : 'var(--sv-border)'}
        viewBox="0 0 24 24"
        style={{ marginRight: 2 }}
      >
        <path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z" />
      </svg>
    );
  }
  return <div className="flex items-center">{stars}</div>;
}

export default function SellerCustomersPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get('tab') || 'list';

  const [customers, setCustomers] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let ignore = false;
    async function loadData() {
      try {
        setLoading(true);
        setError('');
        
        const [custData, revData] = await Promise.all([
          sellerAPI.listCustomers(),
          sellerAPI.listReviews()
        ]);

        if (ignore) return;
        setCustomers(custData?.customers ?? []);
        setReviews(revData?.reviews ?? []);
      } catch (err) {
        if (!ignore) setError(err.message ?? 'Failed to load customer information.');
      } finally {
        if (!ignore) setLoading(false);
      }
    }

    loadData();
    return () => { ignore = true; };
  }, []);

  const tabs = [
    { id: 'list', label: 'Customers Directory', icon: 'ti-users' },
    { id: 'reviews', label: 'Product Reviews & Ratings', icon: 'ti-star' },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22, paddingBottom: 32 }}>
      {/* Page Header */}
      <div>
        <h1 className="seller-portal-page-title">Customers & Reviews</h1>
        <p style={{ fontSize: 14, color: 'var(--sv-muted)', marginTop: 4 }}>
          Analyze buyer relationships, review ratings, and monitor feedback on your listings.
        </p>
      </div>

      {/* Tabs Header */}
      <div className="flex gap-2 border-b pb-4 mb-2" style={{ borderColor: 'var(--sv-border-dim)' }}>
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`seller-tab ${activeTab === t.id ? 'active' : ''}`}
            onClick={() => setSearchParams({ tab: t.id })}
          >
            <i className={`ti ${t.icon}`} style={{ marginRight: 6 }} />
            {t.label}
          </button>
        ))}
      </div>

      {/* Alerts */}
      {error && (
        <div style={{
          padding: '12px 16px', borderRadius: 12, fontSize: 13.5,
          background: 'var(--status-danger-bg)',
          border: '1px solid var(--status-danger-border)',
          color: 'var(--sv-danger-text-color)',
        }}>
          {error}
        </div>
      )}

      {loading ? (
        <div style={{ minHeight: '45vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <i className="ti ti-loader-2" style={{ fontSize: 32, color: 'var(--sv-accent)', animation: 'spin 1s linear infinite' }} />
          <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
        </div>
      ) : (
        <>
          {activeTab === 'list' && (
            <section style={T.card}>
              <div style={T.cardHeader}>
                <div className="flex items-center gap-2">
                  <i className="ti ti-users text-lg text-[var(--sv-accent)]" />
                  <span className="font-bold text-sm text-[var(--sv-text)]">Buyers ({customers.length})</span>
                </div>
              </div>
              <div style={T.cardBody}>
                {customers.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--sv-muted)' }}>
                    <i className="ti ti-users-minus" style={{ fontSize: 40, color: 'var(--sv-dim)', display: 'block', marginBottom: 12 }} />
                    <p style={{ margin: '0 0 6px', fontWeight: 700, color: 'var(--sv-text)' }}>No customers yet</p>
                    <p style={{ margin: 0, fontSize: 13 }}>Buyers will appear here once they complete purchases from your store.</p>
                  </div>
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0, fontSize: 13.5 }}>
                      <thead>
                        <tr style={{ borderBottom: '1px solid var(--sv-row-divider)' }}>
                          {['Customer', 'Email', 'Phone', 'Orders Count', 'Total Spent', 'Last Purchase'].map((h, idx) => (
                            <th key={h} style={{
                              textAlign: idx >= 3 ? 'right' : 'left',
                              padding: '10px 14px',
                              color: 'var(--sv-dim)',
                              fontWeight: 700,
                              textTransform: 'uppercase',
                              fontSize: 11,
                              letterSpacing: '.06em',
                              borderBottom: '1px solid var(--sv-row-divider)'
                            }}>{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {customers.map((c, idx) => (
                          <tr key={c.id} style={{
                            transition: 'background .15s',
                            borderBottom: idx < customers.length - 1 ? '1px solid var(--sv-row-divider)' : 'none'
                          }}
                            onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--sv-row-hover)'; }}
                            onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
                          >
                            <td style={{ padding: '12px 14px', borderBottom: '1px solid var(--sv-row-divider)' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                <div style={{
                                  width: 32, height: 32, borderRadius: '50%', overflow: 'hidden',
                                  background: 'var(--sv-accent-pale)', border: '1px solid var(--sv-border-bright)',
                                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                                  color: 'var(--sv-accent)', fontWeight: 700, fontSize: 12
                                }}>
                                  {c.avatarUrl ? (
                                    <img src={c.avatarUrl} alt={c.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                  ) : (
                                    c.name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()
                                  )}
                                </div>
                                <span style={{ fontWeight: 700, color: 'var(--sv-text)' }}>{c.name}</span>
                              </div>
                            </td>
                            <td style={{ padding: '12px 14px', color: 'var(--sv-muted)', borderBottom: '1px solid var(--sv-row-divider)' }}>{c.email}</td>
                            <td style={{ padding: '12px 14px', color: 'var(--sv-muted)', borderBottom: '1px solid var(--sv-row-divider)' }}>{c.phone || '—'}</td>
                            <td style={{ padding: '12px 14px', textAlign: 'right', fontWeight: 700, color: 'var(--sv-text)', borderBottom: '1px solid var(--sv-row-divider)' }}>{c.ordersCount}</td>
                            <td style={{ padding: '12px 14px', textAlign: 'right', fontWeight: 800, color: 'var(--sv-money)', borderBottom: '1px solid var(--sv-row-divider)' }}>{currency(c.totalSpent, 'PHP')}</td>
                            <td style={{ padding: '12px 14px', textAlign: 'right', color: 'var(--sv-muted)', borderBottom: '1px solid var(--sv-row-divider)' }}>{dateTime(c.lastOrderDate)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>
          )}

          {activeTab === 'reviews' && (
            <section style={T.card}>
              <div style={T.cardHeader}>
                <div className="flex items-center gap-2">
                  <i className="ti ti-star text-lg text-[var(--sv-accent)]" />
                  <span className="font-bold text-sm text-[var(--sv-text)]">Ratings Feed ({reviews.length})</span>
                </div>
              </div>
              <div style={T.cardBody}>
                {reviews.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--sv-muted)' }}>
                    <i className="ti ti-star-off" style={{ fontSize: 40, color: 'var(--sv-dim)', display: 'block', marginBottom: 12 }} />
                    <p style={{ margin: '0 0 6px', fontWeight: 700, color: 'var(--sv-text)' }}>No reviews yet</p>
                    <p style={{ margin: 0, fontSize: 13 }}>Ratings and reviews from buyers will be displayed in this feed.</p>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    {reviews.map((r) => (
                      <div key={r.id} style={{
                        padding: '16px', borderRadius: 12, border: '1px solid var(--sv-border-dim)',
                        background: 'var(--sv-surface-soft)', display: 'flex', flexDirection: 'column', gap: 8
                      }}>
                        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <div style={{
                              width: 32, height: 32, borderRadius: '50%', overflow: 'hidden',
                              background: 'var(--sv-accent-pale)', border: '1px solid var(--sv-border-bright)',
                              display: 'flex', alignItems: 'center', justifyContent: 'center',
                              color: 'var(--sv-accent)', fontWeight: 700, fontSize: 11
                            }}>
                              {r.buyerAvatar ? (
                                <img src={r.buyerAvatar} alt={r.buyerName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                              ) : (
                                r.buyerName.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()
                              )}
                            </div>
                            <div>
                              <p style={{ margin: 0, fontSize: 13.5, fontWeight: 700, color: 'var(--sv-text)' }}>{r.buyerName}</p>
                              <p style={{ margin: 0, fontSize: 11, color: 'var(--sv-dim)' }}>{dateTime(r.createdAt)}</p>
                            </div>
                          </div>
                          <StarRating rating={r.rating} />
                        </div>

                        <div style={{ fontSize: 12, color: 'var(--sv-accent)', fontWeight: 700, fontFamily: 'var(--md-font-display)', background: 'var(--sv-accent-pale)', padding: '4px 8px', borderRadius: 6, width: 'fit-content' }}>
                          Product: {r.productName}
                        </div>

                        <p style={{ margin: 0, fontSize: 13, color: 'var(--sv-muted)', lineHeight: 1.5 }}>
                          {r.body || <span style={{ fontStyle: 'italic', color: 'var(--sv-dim)' }}>No written comment provided.</span>}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
