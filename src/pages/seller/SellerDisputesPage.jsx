import { useEffect, useState } from 'react';
import { disputesAPI } from '../../services/api';
import { dateTime } from '../../utils/formatters';

/* ── Status badge — uses --sv-* tokens to respect dark/light theme ── */
const STATUS_META = {
  OPEN:              { label: 'Open',              color: 'var(--sv-accent)',   bg: 'var(--sv-accent-pale)',           border: 'var(--sv-border-bright)' },
  UNDER_REVIEW:      { label: 'Under Review',      color: 'var(--status-info)',    bg: 'var(--status-info-bg)',    border: 'var(--status-info-border)' },
  RESOLVED:          { label: 'Resolved',          color: 'var(--status-success)', bg: 'var(--status-success-bg)', border: 'var(--status-success-border)' },
  CLOSED:            { label: 'Closed',            color: 'var(--status-neutral)', bg: 'var(--status-neutral-bg)', border: 'var(--status-neutral-border)' },
  APPEALED:          { label: 'Appealed',          color: 'var(--status-warning)', bg: 'var(--status-warning-bg)', border: 'var(--status-warning-border)' },
};

function StatusBadge({ status }) {
  const m = STATUS_META[String(status ?? '').toUpperCase()] ?? { label: status, color: 'var(--status-neutral)', bg: 'var(--status-neutral-bg)', border: 'var(--status-neutral-border)' };
  return (
    <span style={{
      display: 'inline-block', padding: '2px 10px', borderRadius: 9999,
      fontSize: 10.5, fontWeight: 800, letterSpacing: '.05em', textTransform: 'uppercase',
      color: m.color, background: m.bg, border: `1px solid ${m.border}`,
    }}>
      {m.label}
    </span>
  );
}

/* ── Shared input style tokens ── */
const T = {
  card:     { background: 'var(--sv-bg-card)', border: '1px solid var(--sv-border)', borderRadius: 18, overflow: 'hidden', boxShadow: 'var(--md-shadow-card)' },
  head:     { padding: '14px 20px', background: 'var(--sv-surface-soft)', borderBottom: '1px solid var(--sv-border-dim)' },
  body:     { padding: 20 },
  select:   { width: '100%', background: 'var(--sv-input-bg)', border: '1px solid var(--sv-input-border)', borderRadius: 10, padding: '10px 36px 10px 14px', fontSize: 13.5, color: 'var(--sv-input-text)', fontFamily: 'var(--md-font-body)', outline: 'none', appearance: 'none', backgroundImage: 'var(--sv-select-arrow)', backgroundRepeat: 'no-repeat', backgroundPosition: 'right 12px center', cursor: 'pointer' },
  textarea: { width: '100%', background: 'var(--sv-input-bg)', border: '1px solid var(--sv-input-border)', borderRadius: 10, padding: '10px 14px', fontSize: 13.5, color: 'var(--sv-input-text)', fontFamily: 'var(--md-font-body)', outline: 'none', resize: 'vertical', minHeight: 100, lineHeight: 1.55 },
  label:    { fontSize: 12, fontWeight: 600, color: 'var(--sv-label-color)', letterSpacing: '.04em', display: 'block', marginBottom: 5 },
};

export default function SellerDisputesPage() {
  const [disputes, setDisputes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [activeDispute, setActiveDispute] = useState(null);
  const [form, setForm] = useState({ response: '', note: '' });
  const [submitting, setSubmitting] = useState(false);

  async function loadDisputes() {
    try {
      setLoading(true);
      setError('');
      // Pass role=seller so the backend returns only this seller's disputes
      const res = await disputesAPI.list({ role: 'seller' });
      setDisputes(res.disputes ?? []);
    } catch (err) {
      setError(err.message ?? 'Failed to load disputes.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let ignore = false;
    (async () => {
      try {
        setLoading(true);
        setError('');
        const res = await disputesAPI.list({ role: 'seller' });
        if (!ignore) setDisputes(res.disputes ?? []);
      } catch (err) {
        if (!ignore) setError(err.message ?? 'Failed to load disputes.');
      } finally {
        if (!ignore) setLoading(false);
      }
    })();
    return () => { ignore = true; };
  }, []);

  async function handleResponseSubmit(e) {
    e.preventDefault();
    if (!form.response || !form.note.trim()) {
      setError('Please select a response action and provide an explanation note.');
      return;
    }
    try {
      setSubmitting(true);
      setError('');
      setSuccess('');
      await disputesAPI.submitResponse(activeDispute.id, {
        sellerResponse: form.response,
        note: form.note.trim(),
      });
      setSuccess('Response submitted successfully.');
      setActiveDispute(null);
      setForm({ response: '', note: '' });
      // Reload disputes to reflect new status
      await loadDisputes();
    } catch (err) {
      setError(err.message ?? 'Failed to submit response.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22, paddingBottom: 32 }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <h1 className="seller-portal-page-title">Dispute Center</h1>
          <p style={{ fontSize: 14, color: 'var(--sv-muted)', marginTop: 4 }}>
            Manage buyer disputes and respond to claims on your orders.
          </p>
        </div>
        <button
          type="button"
          onClick={loadDisputes}
          disabled={loading}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 16px', borderRadius: 10, fontSize: 13, fontWeight: 700, fontFamily: 'var(--md-font-display)', cursor: loading ? 'not-allowed' : 'pointer', background: 'var(--sv-btn-secondary-bg)', color: 'var(--sv-btn-secondary-text)', border: '1px solid var(--sv-btn-secondary-border)', opacity: loading ? .65 : 1, transition: 'all .15s' }}
        >
          <i className="ti ti-refresh" /> Refresh
        </button>
      </div>

      {/* Alert */}
      {(error || success) && (
        <div style={{ padding: '12px 16px', borderRadius: 12, fontSize: 13.5, background: error ? 'var(--status-danger-bg)' : 'var(--status-success-bg)', border: `1px solid ${error ? 'var(--status-danger-border)' : 'var(--status-success-border)'}`, color: error ? 'var(--status-danger)' : 'var(--status-success)' }}>
          {error || success}
        </div>
      )}

      {/* Loading */}
      {loading && (
        <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}>
          <i className="ti ti-loader-2" style={{ fontSize: 28, color: 'var(--sv-accent)', animation: 'spin 1s linear infinite' }} />
        </div>
      )}

      {/* Empty */}
      {!loading && !error && disputes.length === 0 && (
        <div style={{ ...T.card, padding: '40px 20px', textAlign: 'center' }}>
          <i className="ti ti-shield-check" style={{ fontSize: 36, color: 'var(--sv-dim)', display: 'block', marginBottom: 10 }} />
          <p style={{ fontSize: 15, fontWeight: 700, color: 'var(--sv-text)', margin: '0 0 6px' }}>No active disputes</p>
          <p style={{ fontSize: 13, color: 'var(--sv-muted)', margin: 0 }}>All disputes on your orders will appear here.</p>
        </div>
      )}

      {/* Main layout */}
      {!loading && disputes.length > 0 && (
        <div style={{ display: 'grid', gap: 20, gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))' }}>
          {/* Disputes list */}
          <div style={T.card}>
            <div style={T.head}>
              <h2 style={{ fontFamily: 'var(--md-font-display)', fontSize: 15, fontWeight: 800, color: 'var(--sv-text)', margin: 0 }}>
                Active Disputes <span style={{ fontWeight: 500, color: 'var(--sv-muted)', fontSize: 13 }}>({disputes.length})</span>
              </h2>
            </div>
            <div style={{ ...T.body, display: 'flex', flexDirection: 'column', gap: 10 }}>
              {disputes.map((dispute) => (
                <div
                  key={dispute.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => { setActiveDispute(dispute); setForm({ response: '', note: '' }); setError(''); setSuccess(''); }}
                  onKeyDown={(e) => e.key === 'Enter' && setActiveDispute(dispute)}
                  style={{
                    padding: '12px 14px', borderRadius: 12, cursor: 'pointer', transition: 'background .15s, border-color .15s',
                    border: activeDispute?.id === dispute.id ? '1px solid var(--sv-accent)' : '1px solid var(--sv-border-dim)',
                    background: activeDispute?.id === dispute.id ? 'var(--sv-accent-pale)' : 'var(--sv-surface-soft)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
                    <span style={{ fontSize: 11.5, fontFamily: 'var(--font-mono, monospace)', color: 'var(--sv-muted)' }}>
                      {String(dispute.id).split('-')[0]}…
                    </span>
                    <StatusBadge status={dispute.status} />
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--sv-text)', display: 'flex', flexDirection: 'column', gap: 3 }}>
                    <span><span style={{ color: 'var(--sv-muted)' }}>Order:</span> <strong>{dispute.order_id}</strong></span>
                    <span><span style={{ color: 'var(--sv-muted)' }}>Category:</span> {String(dispute.category ?? '').replace(/_/g, ' ')}</span>
                    <span style={{ fontSize: 11.5, color: 'var(--sv-dim)' }}>{dateTime(dispute.created_at)}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Detail / response panel */}
          <div style={T.card}>
            <div style={T.head}>
              <h2 style={{ fontFamily: 'var(--md-font-display)', fontSize: 15, fontWeight: 800, color: 'var(--sv-text)', margin: 0 }}>
                {activeDispute ? 'Dispute Details' : 'Select a Dispute'}
              </h2>
            </div>
            {activeDispute ? (
              <div style={{ ...T.body, display: 'flex', flexDirection: 'column', gap: 16 }}>
                {/* Metadata */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {[
                    ['Order', activeDispute.order_id],
                    ['Status', <StatusBadge key="s" status={activeDispute.status} />],
                    ['Category', String(activeDispute.category ?? '').replace(/_/g, ' ')],
                    ['Opened', dateTime(activeDispute.created_at)],
                  ].map(([label, value]) => (
                    <div key={label} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                      <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--sv-muted)', minWidth: 90 }}>{label}</span>
                      <span style={{ fontSize: 13, color: 'var(--sv-text)' }}>{value}</span>
                    </div>
                  ))}
                </div>

                {/* Buyer description */}
                {activeDispute.description && (
                  <div>
                    <p style={T.label}>Buyer&apos;s Description</p>
                    <p style={{ margin: 0, padding: '10px 14px', borderRadius: 10, background: 'var(--sv-surface-soft)', border: '1px solid var(--sv-border-dim)', fontSize: 13.5, color: 'var(--sv-text)', lineHeight: 1.6 }}>
                      {activeDispute.description}
                    </p>
                  </div>
                )}

                {/* Requested resolution */}
                {activeDispute.requested_resolution && (
                  <div>
                    <p style={T.label}>Requested Resolution</p>
                    <p style={{ margin: 0, padding: '10px 14px', borderRadius: 10, background: 'var(--sv-surface-soft)', border: '1px solid var(--sv-border-dim)', fontSize: 13.5, color: 'var(--sv-text)', lineHeight: 1.6 }}>
                      {activeDispute.requested_resolution}
                    </p>
                  </div>
                )}

                {/* Seller's existing response (if any) */}
                {activeDispute.seller_response && (
                  <div style={{ padding: '12px 14px', borderRadius: 10, background: 'var(--sv-accent-pale)', border: '1px solid var(--sv-border-bright)' }}>
                    <p style={{ margin: '0 0 4px', fontSize: 12, fontWeight: 800, color: 'var(--sv-accent)', letterSpacing: '.04em' }}>
                      YOUR RESPONSE
                    </p>
                    <p style={{ margin: '0 0 4px', fontSize: 13, fontWeight: 700, color: 'var(--sv-text)' }}>
                      {String(activeDispute.seller_response).replace(/_/g, ' ')}
                    </p>
                    {activeDispute.seller_response_note && (
                      <p style={{ margin: 0, fontSize: 13, color: 'var(--sv-muted)', lineHeight: 1.55 }}>
                        {activeDispute.seller_response_note}
                      </p>
                    )}
                  </div>
                )}

                {/* Response form — only for OPEN disputes */}
                {activeDispute.status === 'OPEN' && (
                  <form onSubmit={handleResponseSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14, paddingTop: 12, borderTop: '1px solid var(--sv-border-dim)' }}>
                    <p style={{ margin: 0, fontFamily: 'var(--md-font-display)', fontSize: 14, fontWeight: 800, color: 'var(--sv-text)' }}>Submit Response</p>

                    <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <span style={T.label}>Your Action *</span>
                      <select
                        style={T.select}
                        required
                        value={form.response}
                        onChange={(e) => setForm((p) => ({ ...p, response: e.target.value }))}
                      >
                        <option value="">Select an action</option>
                        <option value="ACCEPT_CLAIM">Accept Claim</option>
                        <option value="REJECT_CLAIM">Reject Claim</option>
                        <option value="OFFER_PARTIAL_REFUND">Offer Partial Refund</option>
                        <option value="OFFER_FULL_REFUND">Offer Full Refund</option>
                        <option value="PROVIDE_EXPLANATION">Provide Explanation</option>
                      </select>
                    </label>

                    <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <span style={T.label}>Response Note *</span>
                      <textarea
                        style={T.textarea}
                        required
                        placeholder="Explain your decision to the buyer and admin…"
                        value={form.note}
                        onChange={(e) => setForm((p) => ({ ...p, note: e.target.value }))}
                        maxLength={2000}
                      />
                      <span style={{ fontSize: 11, color: 'var(--sv-dim)', textAlign: 'right' }}>{form.note.length} / 2000</span>
                    </label>

                    <button
                      type="submit"
                      disabled={submitting}
                      style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 7, padding: '10px 20px', borderRadius: 10, fontSize: 13.5, fontWeight: 700, fontFamily: 'var(--md-font-display)', background: 'var(--sv-btn-primary-bg)', color: 'var(--sv-btn-primary-text)', border: 'none', cursor: submitting ? 'not-allowed' : 'pointer', opacity: submitting ? .65 : 1, boxShadow: 'var(--md-shadow-btn-cyan)', transition: 'all .15s' }}
                    >
                      {submitting ? <><i className="ti ti-loader-2" style={{ animation: 'spin 1s linear infinite' }} /> Submitting…</> : <><i className="ti ti-send-2" /> Submit Response</>}
                    </button>
                  </form>
                )}
              </div>
            ) : (
              <div style={{ ...T.body, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: 300, gap: 10 }}>
                <i className="ti ti-arrow-left" style={{ fontSize: 28, color: 'var(--sv-dim)' }} />
                <p style={{ fontSize: 13.5, color: 'var(--sv-muted)', margin: 0 }}>Select a dispute from the list to view details and respond.</p>
              </div>
            )}
          </div>
        </div>
      )}

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
