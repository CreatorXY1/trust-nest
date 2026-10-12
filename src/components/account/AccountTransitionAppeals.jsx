import { useState } from 'react';
import { authAPI } from '../../services/api';
import Button from '../ui/Button';

const formatOutcome = (value) => value ? String(value).replaceAll('_', ' ') : 'Pending';

export default function AccountTransitionAppeals({ sellerTheme = false }) {
  const [cases, setCases] = useState(null);
  const [loading, setLoading] = useState(false);
  const [submittingCaseId, setSubmittingCaseId] = useState('');
  const [drafts, setDrafts] = useState({});
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const palette = sellerTheme
    ? { card: 'var(--sv-surface-card)', text: 'var(--sv-text)', muted: 'var(--sv-muted)', border: 'var(--sv-border-dim)' }
    : { card: 'white', text: '#1f2937', muted: '#64748b', border: '#e2e8f0' };

  async function loadCases() {
    setLoading(true); setError(''); setNotice('');
    try {
      const result = await authAPI.listMyAccountTransitionCases();
      setCases(Array.isArray(result?.cases) ? result.cases : []);
    } catch (caught) {
      setError(caught?.status === 503
        ? 'Account case review is not currently authorized or ready. No account changes have been made.'
        : caught?.message ?? 'Could not check for account case updates.');
    } finally { setLoading(false); }
  }

  async function submitAppeal(caseItem) {
    const draft = drafts[caseItem.caseId] ?? { reason: '', references: '' };
    const evidenceReferences = draft.references.split(/\r?\n/).map((value) => value.trim()).filter(Boolean);
    if (!draft.reason.trim() || evidenceReferences.length === 0) {
      setError('Enter an appeal reason and at least one evidence reference.'); return;
    }
    setSubmittingCaseId(caseItem.caseId); setError(''); setNotice('');
    try {
      await authAPI.appealMyAccountTransitionCase(caseItem.caseId, draft.reason.trim(), evidenceReferences);
      setNotice('Your appeal was recorded. This does not change your account or Store Hub access.');
      setDrafts((previous) => ({ ...previous, [caseItem.caseId]: { reason: '', references: '' } }));
      await loadCases();
    } catch (caught) {
      setError(caught?.status === 503
        ? 'Account case review is not currently authorized or ready. Your account remains unchanged.'
        : caught?.message ?? 'Could not submit the appeal.');
    } finally { setSubmittingCaseId(''); }
  }

  return (
    <article className="rounded-2xl border p-5" style={{ background: palette.card, color: palette.text, borderColor: palette.border }} aria-labelledby="account-transition-appeals-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="account-transition-appeals-title" className="text-lg font-semibold">Account transition case review</h2>
          <p className="mt-1 text-sm" style={{ color: palette.muted }}>Check for a case-specific decision or submit the single permitted appeal with supporting evidence references.</p>
        </div>
        <Button type="button" variant="secondary" loading={loading} onClick={loadCases}>Check case status</Button>
      </div>
      <p className="mt-3 text-xs" style={{ color: palette.muted }}>This process records a review only. It does not change your account role, business relationship, Buyer access, legacy Seller access, or sign-in session.</p>
      {error && <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p>}
      {notice && <p className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700" role="status">{notice}</p>}
      {cases && cases.length === 0 && <p className="mt-4 text-sm" style={{ color: palette.muted }} role="status">No account transition cases are available for your account.</p>}
      {cases?.map((caseItem) => {
        const draft = drafts[caseItem.caseId] ?? { reason: '', references: '' };
        return (
          <section key={caseItem.caseId} className="mt-4 rounded-xl border p-4" style={{ borderColor: palette.border }} aria-label={`Account case ${caseItem.caseReference}`}>
            <h3 className="font-semibold">Case {caseItem.caseReference}</h3>
            <dl className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
              <div><dt className="inline" style={{ color: palette.muted }}>Status: </dt><dd className="inline">{formatOutcome(caseItem.status)}</dd></div>
              <div><dt className="inline" style={{ color: palette.muted }}>Decision: </dt><dd className="inline">{formatOutcome(caseItem.appealOutcome ?? caseItem.primaryOutcome)}</dd></div>
            </dl>
            <p className="mt-2 whitespace-pre-wrap text-sm" style={{ color: palette.muted }}>{caseItem.appealRationale ?? caseItem.primaryRationale ?? 'A decision rationale is not available yet.'}</p>
            {caseItem.canAppeal && <div className="mt-4 space-y-3">
              <label className="block text-sm font-medium" htmlFor={`appeal-reason-${caseItem.caseId}`}>Appeal reason
                <textarea id={`appeal-reason-${caseItem.caseId}`} className="mt-1 min-h-24 w-full rounded-lg border p-2" maxLength={2000} value={draft.reason} onChange={(event) => setDrafts((previous) => ({ ...previous, [caseItem.caseId]: { ...draft, reason: event.target.value } }))} />
              </label>
              <label className="block text-sm font-medium" htmlFor={`appeal-evidence-${caseItem.caseId}`}>Evidence references, one opaque reference per line
                <textarea id={`appeal-evidence-${caseItem.caseId}`} className="mt-1 min-h-20 w-full rounded-lg border p-2" maxLength={3000} value={draft.references} onChange={(event) => setDrafts((previous) => ({ ...previous, [caseItem.caseId]: { ...draft, references: event.target.value } }))} />
              </label>
              <Button type="button" variant="primary" loading={submittingCaseId === caseItem.caseId} disabled={Boolean(submittingCaseId)} onClick={() => void submitAppeal(caseItem)}>Submit one appeal</Button>
            </div>}
            {caseItem.appealRequested && <p className="mt-3 text-sm" style={{ color: palette.muted }} role="status">Appeal status: {formatOutcome(caseItem.status)}. {caseItem.appealReason}</p>}
          </section>
        );
      })}
    </article>
  );
}
