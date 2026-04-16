import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import Button from '../../components/ui/Button';
import Input, { Select, Textarea } from '../../components/ui/Input';
import Spinner from '../../components/ui/Spinner';
import { feedbackAPI } from '../../services/api';
import { dateTime } from '../../utils/formatters';

const FEEDBACK_CATEGORIES = [
  'General Suggestion',
  'UI / UX',
  'Bug Report',
  'Performance',
  'Feature Request',
  'Security / Trust',
  'Seller / Reseller Workflow',
  'Buyer Experience',
];

function roleLabel(roleRaw) {
  const role = String(roleRaw ?? '').toLowerCase();
  if (role === 'reseller') return 'Reseller';
  if (role === 'seller') return 'Seller';
  if (role === 'admin') return 'Admin';
  return 'Buyer';
}

export default function FeedbackPage() {
  const location = useLocation();
  const { user } = useAuth();
  const [form, setForm] = useState({
    title: '',
    category: FEEDBACK_CATEGORIES[0],
    message: '',
  });
  const [feedbackItems, setFeedbackItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const portalRole = useMemo(() => {
    const role = String(user?.role ?? '').toLowerCase();
    if (role === 'seller') {
      return String(user?.seller_type ?? '').toLowerCase() === 'reseller' ? 'reseller' : 'seller';
    }
    return role || 'buyer';
  }, [user]);

  const backLink = portalRole === 'seller'
    ? '/seller/dashboard'
    : portalRole === 'reseller'
      ? '/reseller/dashboard'
      : '/';
  const isSellerRoute = location.pathname.startsWith('/seller/');
  const isResellerRoute = location.pathname.startsWith('/reseller/');
  const showBackToPortalButton = !isSellerRoute && !isResellerRoute;
  const titleClassName = isSellerRoute
    ? 'seller-portal-page-title'
    : isResellerRoute
      ? 'reseller-portal-page-title'
      : 'text-3xl font-display font-bold';

  useEffect(() => {
    let ignore = false;

    async function loadFeedback() {
      try {
        setLoading(true);
        setError('');
        const data = await feedbackAPI.mine();
        if (!ignore) setFeedbackItems(data.feedback ?? []);
      } catch (err) {
        if (!ignore) setError(err.message ?? 'Failed to load your feedback history.');
      } finally {
        if (!ignore) setLoading(false);
      }
    }

    loadFeedback();
    return () => { ignore = true; };
  }, []);

  async function handleSubmit(event) {
    event.preventDefault();
    if (!form.title.trim() || !form.message.trim()) {
      setError('Please complete the title and details fields.');
      return;
    }

    try {
      setSaving(true);
      setError('');
      setSuccess('');
      const data = await feedbackAPI.submit({
        title: form.title.trim(),
        category: form.category,
        message: form.message.trim(),
      });
      const entry = data.feedback;
      if (entry) {
        setFeedbackItems((prev) => [entry, ...prev]);
      }
      setForm({ title: '', category: FEEDBACK_CATEGORIES[0], message: '' });
      setSuccess('Feedback submitted. Thank you for helping improve TrustNest.');
    } catch (err) {
      setError(err.message ?? 'Failed to submit feedback.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className={titleClassName}>Feedback</h1>
          <p className="text-slate-muted">
            Share ideas and suggestions to improve TrustNest for buyers, sellers, and resellers.
          </p>
        </div>
        {showBackToPortalButton ? (
          <Link to={backLink}>
            <Button variant="secondary">Back to {roleLabel(portalRole)} Portal</Button>
          </Link>
        ) : null}
      </div>

      {(error || success) && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            error
              ? 'border-red-500/30 bg-red-500/10 text-red-300'
              : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
          }`}
        >
          {error || success}
        </div>
      )}

      <section className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
        <article className="glass rounded-2xl border border-navy-400/30 p-5">
          <h2 className="text-xl font-display font-semibold mb-4">Send New Feedback</h2>
          <form onSubmit={handleSubmit} className="space-y-3">
            <Input
              label="Title"
              required
              maxLength={150}
              value={form.title}
              onChange={(event) => setForm((prev) => ({ ...prev, title: event.target.value }))}
              placeholder="Short summary of your idea"
            />
            <Select
              label="Category"
              value={form.category}
              onChange={(event) => setForm((prev) => ({ ...prev, category: event.target.value }))}
            >
              {FEEDBACK_CATEGORIES.map((category) => (
                <option key={category} value={category}>{category}</option>
              ))}
            </Select>
            <Textarea
              label="Details"
              required
              rows={6}
              maxLength={3000}
              value={form.message}
              onChange={(event) => setForm((prev) => ({ ...prev, message: event.target.value }))}
              placeholder="Explain what should be improved and why it helps users."
            />
            <Button type="submit" loading={saving}>Submit Feedback</Button>
          </form>
        </article>

        <article className="glass rounded-2xl border border-navy-400/30 p-5">
          <h2 className="text-xl font-display font-semibold mb-4">Your Feedback History</h2>

          {loading ? (
            <div className="py-8 flex items-center justify-center">
              <Spinner />
            </div>
          ) : feedbackItems.length === 0 ? (
            <p className="text-sm text-slate-muted">No feedback submitted yet.</p>
          ) : (
            <div className="space-y-3 max-h-[480px] overflow-auto pr-1">
              {feedbackItems.map((entry) => (
                <div key={entry.id} className="rounded-xl border border-navy-400/25 bg-navy-800/50 p-3">
                  <div className="flex flex-wrap items-center gap-2 justify-between mb-1">
                    <p className="text-sm font-semibold">{entry.title}</p>
                    <span className="text-[11px] rounded-full border border-navy-400/35 bg-navy-700/70 px-2 py-0.5 text-slate-dim">
                      {String(entry.status ?? 'open').toUpperCase()}
                    </span>
                  </div>
                  <p className="text-xs text-gold-300">{entry.category || 'General'}</p>
                  <p className="text-sm text-slate-muted mt-2 whitespace-pre-wrap break-words">{entry.message}</p>
                  <p className="text-[11px] text-slate-dim mt-2">{dateTime(entry.createdAt || entry.created_at)}</p>
                </div>
              ))}
            </div>
          )}
        </article>
      </section>
    </div>
  );
}
