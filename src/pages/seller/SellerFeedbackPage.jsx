import { useEffect, useState } from 'react';
import { feedbackAPI } from '../../services/api';
import { dateTime } from '../../utils/formatters';

const CATEGORIES = [
    'Bug Report',
    'Feature Request',
    'Product Listing Issue',
    'Order / Fulfilment Issue',
    'Payment Issue',
    'Account Issue',
    'General Feedback',
    'Other',
];

/* ── Status badge ── */
function StatusBadge({ status }) {
    const s = String(status ?? '').toLowerCase();
    const map = {
        open: { color: 'var(--sv-accent)', bg: 'var(--sv-accent-pale)', border: 'var(--sv-border-bright)' },
        in_review: { color: 'var(--status-warning)', bg: 'var(--status-warning-bg)', border: 'var(--status-warning-border)' },
        resolved: { color: 'var(--status-success)', bg: 'var(--status-success-bg)', border: 'var(--status-success-border)' },
        closed: { color: 'var(--status-neutral)', bg: 'var(--status-neutral-bg)', border: 'var(--status-neutral-border)' },
    };
    const c = map[s] ?? map.open;
    return (
        <span style={{ display: 'inline-block', padding: '2px 9px', borderRadius: 9999, fontSize: 10.5, fontWeight: 800, letterSpacing: '.06em', textTransform: 'uppercase', color: c.color, background: c.bg, border: `1px solid ${c.border}` }}>
            {s.replace('_', ' ')}
        </span>
    );
}

/* ── Card ── */
function Card({ title, subtitle, children }) {
    return (
        <div style={{ background: 'var(--sv-bg-card)', border: '1px solid var(--sv-border)', borderRadius: 18, overflow: 'hidden', boxShadow: 'var(--md-shadow-card)', transition: 'background .25s, border-color .25s' }}>
            <div style={{ padding: '16px 22px', background: 'var(--sv-surface-soft)', borderBottom: '1px solid var(--sv-border-dim)', transition: 'background .25s, border-color .25s' }}>
                <h2 style={{ fontFamily: 'var(--md-font-display)', fontSize: 17, fontWeight: 800, color: 'var(--sv-text)', margin: '0 0 3px' }}>{title}</h2>
                {subtitle && <p style={{ fontSize: 12.5, color: 'var(--sv-muted)', margin: 0 }}>{subtitle}</p>}
            </div>
            <div style={{ padding: '22px' }}>{children}</div>
        </div>
    );
}

/* ── Shared input styles ── */
const T = {
    label: { fontSize: 12, fontWeight: 600, color: 'var(--sv-label-color)', letterSpacing: '.04em', display: 'block', marginBottom: 5 },
    input: { width: '100%', background: 'var(--sv-input-bg)', border: '1px solid var(--sv-input-border)', borderRadius: 10, padding: '10px 14px', fontSize: 13.5, color: 'var(--sv-input-text)', fontFamily: 'var(--md-font-body)', outline: 'none', transition: 'border-color .18s, background .25s' },
    select: { width: '100%', background: 'var(--sv-input-bg)', border: '1px solid var(--sv-input-border)', borderRadius: 10, padding: '10px 36px 10px 14px', fontSize: 13.5, color: 'var(--sv-input-text)', fontFamily: 'var(--md-font-body)', outline: 'none', appearance: 'none', WebkitAppearance: 'none', backgroundImage: 'var(--sv-select-arrow)', backgroundRepeat: 'no-repeat', backgroundPosition: 'right 12px center', cursor: 'pointer', transition: 'border-color .18s, background .25s' },
    textarea: { width: '100%', background: 'var(--sv-input-bg)', border: '1px solid var(--sv-input-border)', borderRadius: 10, padding: '10px 14px', fontSize: 13.5, color: 'var(--sv-input-text)', fontFamily: 'var(--md-font-body)', outline: 'none', resize: 'vertical', minHeight: 120, lineHeight: 1.55, transition: 'border-color .18s, background .25s' },
};

function Field({ label, children }) {
    return (
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={T.label}>{label}</span>
            {children}
        </label>
    );
}

export default function SellerFeedbackPage() {
    const [form, setForm] = useState({ title: '', category: '', message: '' });
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');
    const [history, setHistory] = useState([]);
    const [loadingH, setLoadingH] = useState(true);

    /* Load past feedback */
    useEffect(() => {
        let ignore = false;
        (async () => {
            try {
                setLoadingH(true);
                const d = await feedbackAPI.mine();
                if (!ignore) setHistory(d.feedback ?? []);
            } catch { /* silent */ }
            finally { if (!ignore) setLoadingH(false); }
        })();
        return () => { ignore = true; };
    }, []);

    function setF(patch) { setForm((p) => ({ ...p, ...patch })); }

    async function handleSubmit(e) {
        e.preventDefault();
        if (!form.title.trim()) { setError('Title is required.'); return; }
        if (!form.message.trim()) { setError('Message is required.'); return; }
        try {
            setSaving(true); setError(''); setSuccess('');
            const d = await feedbackAPI.submit({ title: form.title.trim(), category: form.category || undefined, message: form.message.trim() });
            setHistory((prev) => [d.feedback, ...prev]);
            setForm({ title: '', category: '', message: '' });
            setSuccess('Thank you! Your feedback has been submitted.');
        } catch (e) { setError(e.message ?? 'Failed to submit feedback.'); }
        finally { setSaving(false); }
    }

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 22, paddingBottom: 32 }}>
            {/* Header */}
            <div>
                <h1 className="seller-portal-page-title">Feedback</h1>
                <p style={{ fontSize: 14, color: 'var(--sv-muted)', marginTop: 4 }}>
                    Share bugs, suggestions, or comments with the Home Essential & Tools Portal team.
                </p>
            </div>

            {/* Alert */}
            {(error || success) && (
                <div style={{ padding: '12px 16px', borderRadius: 12, fontSize: 13.5, background: error ? 'var(--status-danger-bg)' : 'var(--status-success-bg)', border: `1px solid ${error ? 'var(--status-danger-border)' : 'var(--status-success-border)'}`, color: error ? 'var(--status-danger)' : 'var(--status-success)' }}>
                    {error || success}
                </div>
            )}

            <div style={{ display: 'grid', gap: 22, gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))' }}>
                {/* Submit Form */}
                <Card title="Submit Feedback" subtitle="All fields marked * are required.">
                    <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                        <Field label="Title *">
                            <input
                                required
                                style={T.input}
                                placeholder="Brief summary of your feedback"
                                value={form.title}
                                onChange={(e) => setF({ title: e.target.value })}
                                maxLength={150}
                            />
                        </Field>

                        <Field label="Category">
                            <select style={T.select} value={form.category} onChange={(e) => setF({ category: e.target.value })}>
                                <option value="">Select a category (optional)</option>
                                {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                            </select>
                        </Field>

                        <Field label="Message *">
                            <textarea
                                required
                                style={T.textarea}
                                placeholder="Describe the issue or suggestion in detail…"
                                value={form.message}
                                onChange={(e) => setF({ message: e.target.value })}
                                maxLength={3000}
                            />
                            <span style={{ fontSize: 11, color: 'var(--sv-dim)', marginTop: 4, textAlign: 'right' }}>{form.message.length} / 3000</span>
                        </Field>

                        <button
                            type="submit"
                            disabled={saving}
                            style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 7, padding: '10px 20px', borderRadius: 10, fontSize: 13.5, fontWeight: 700, fontFamily: 'var(--md-font-display)', background: 'var(--sv-btn-primary-bg)', color: 'var(--sv-btn-primary-text)', border: 'none', cursor: saving ? 'not-allowed' : 'pointer', opacity: saving ? .65 : 1, boxShadow: 'var(--md-shadow-btn-cyan)', transition: 'all .15s', alignSelf: 'flex-start' }}
                        >
                            {saving ? <><i className="ti ti-loader-2" style={{ animation: 'spin 1s linear infinite' }} /> Submitting…</> : <><i className="ti ti-send-2" /> Submit Feedback</>}
                        </button>
                    </form>
                </Card>

                {/* History */}
                <Card title="Your Past Feedback" subtitle="Recent submissions from your seller account.">
                    {loadingH ? (
                        <div style={{ display: 'flex', justifyContent: 'center', padding: 24 }}>
                            <i className="ti ti-loader-2" style={{ fontSize: 26, color: 'var(--sv-accent)', animation: 'spin 1s linear infinite' }} />
                        </div>
                    ) : history.length === 0 ? (
                        <div style={{ textAlign: 'center', padding: '24px 0', color: 'var(--sv-muted)', fontSize: 13.5 }}>
                            <i className="ti ti-message-off" style={{ fontSize: 32, display: 'block', marginBottom: 8, color: 'var(--sv-dim)' }} />
                            No feedback submitted yet.
                        </div>
                    ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                            {history.slice(0, 12).map((item) => (
                                <div key={item.id} style={{ padding: '13px 15px', borderRadius: 12, border: '1px solid var(--sv-border-dim)', background: 'var(--sv-surface-soft)', transition: 'background .25s, border-color .25s' }}>
                                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
                                        <p style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--sv-text)', margin: 0, fontFamily: 'var(--md-font-display)', lineHeight: 1.3 }}>{item.title}</p>
                                        <StatusBadge status={item.status} />
                                    </div>
                                    {item.category && (
                                        <span style={{ display: 'inline-block', fontSize: 11, fontWeight: 700, color: 'var(--sv-accent)', background: 'var(--sv-accent-pale)', border: '1px solid var(--sv-border-bright)', borderRadius: 9999, padding: '1px 8px', marginBottom: 6 }}>{item.category}</span>
                                    )}
                                    <p style={{ fontSize: 12.5, color: 'var(--sv-muted)', margin: '0 0 6px', lineHeight: 1.5, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>{item.message}</p>
                                    <p style={{ fontSize: 11, color: 'var(--sv-dim)', margin: 0 }}>{dateTime(item.createdAt)}</p>
                                </div>
                            ))}
                            {history.length > 12 && (
                                <p style={{ fontSize: 12.5, color: 'var(--sv-dim)', textAlign: 'center', margin: 0 }}>Showing 12 most recent submissions.</p>
                            )}
                        </div>
                    )}
                </Card>
            </div>

            <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        </div>
    );
}
