import { useState } from 'react';
import { Link } from 'react-router-dom';
import { authAPI } from '../../services/api';
import BrandLogo from '../../components/layout/BrandLogo';
import './store-hub-setup-account.css';

export default function StoreHubManagerRecoveryPage() {
  const [form, setForm] = useState({ businessId: '', requestedManagerEmail: '', code: '' });
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showCode, setShowCode] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setResult(null);
    try {
      const response = await authAPI.requestStoreHubManagerRecovery(
        form.businessId.trim(),
        form.requestedManagerEmail.trim(),
        form.code.trim(),
      );
      setResult(response);
      setForm((current) => ({ ...current, code: '' }));
    } catch (requestError) {
      setError(requestError.message ?? 'The recovery request could not be accepted.');
    } finally {
      setBusy(false);
    }
  }

  return <div className="store-hub-setup store-hub-recovery">
    <header className="store-hub-setup__header">
      <BrandLogo
        to="/store-hub/login"
        aria-label="Home Essential & Tools Portal Store Hub"
        className="store-hub-setup__brand inline-flex items-center gap-3"
        imageClassName="store-hub-setup__brand-mark"
        nameClassName="store-hub-setup__brand-name"
      />
      <Link className="store-hub-setup__back" to="/store-hub/login">
        <i className="ti ti-arrow-left" aria-hidden="true" />
        <span>Back to Store Hub</span>
      </Link>
    </header>
    <main className="store-hub-setup__main">
      <div className="store-hub-setup__grid">
        <section className="store-hub-setup__intro" aria-labelledby="store-hub-recovery-title">
          <p className="store-hub-setup__eyebrow">Manager account recovery</p>
          <h1 id="store-hub-recovery-title">Request a Manager transfer</h1>
          <p className="store-hub-setup__lede">Use the one-time recovery code delivered to the verified legal Owner. It opens a Home Essential & Tools Portal Admin review case; it cannot sign in or transfer Manager access by itself.</p>
          <div className="store-hub-setup__guide" aria-label="Manager recovery steps">
            <div className="store-hub-setup__guide-item"><span className="store-hub-setup__guide-mark">1</span><span><strong>Verify the Owner code</strong>Enter the recovery code delivered to the verified legal Owner.</span></div>
            <div className="store-hub-setup__guide-item"><span className="store-hub-setup__guide-mark">2</span><span><strong>Name the replacement Manager</strong>Use the Home Essential & Tools Portal email for the eligible replacement account.</span></div>
            <div className="store-hub-setup__guide-item"><span className="store-hub-setup__guide-mark">3</span><span><strong>Wait for Admin review</strong>Manager access changes only after the Home Essential & Tools Portal Admin decision.</span></div>
          </div>
        </section>
        <section className="store-hub-setup__card" aria-labelledby="store-hub-recovery-form-title">
          <h2 id="store-hub-recovery-form-title" className="store-hub-setup__card-heading"><i className="ti ti-shield-check" aria-hidden="true" /> Open recovery request</h2>
          {error && <p className="store-hub-setup__alert" role="alert">{error}</p>}
          {result && <p className="store-hub-setup__success store-hub-setup__success--blue" role="status">The request was accepted for Admin review. Case ID: <strong>{result.caseId}</strong>. Manager access changes only after Admin approval.</p>}
          <form className="store-hub-setup__form" onSubmit={submit}>
            <label className="store-hub-setup__field" htmlFor="store-hub-recovery-business-id"><span className="store-hub-setup__label"><i className="ti ti-building-store" aria-hidden="true" />Business ID</span>
              <input id="store-hub-recovery-business-id" required value={form.businessId} onChange={(event) => setForm((value) => ({ ...value, businessId: event.target.value }))} autoComplete="off" />
            </label>
            <label className="store-hub-setup__field" htmlFor="store-hub-recovery-email"><span className="store-hub-setup__label"><i className="ti ti-mail" aria-hidden="true" />Replacement Manager Home Essential & Tools Portal email</span>
              <input id="store-hub-recovery-email" required type="email" value={form.requestedManagerEmail} onChange={(event) => setForm((value) => ({ ...value, requestedManagerEmail: event.target.value }))} autoComplete="email" />
            </label>
            <label className="store-hub-setup__field" htmlFor="store-hub-recovery-code"><span className="store-hub-setup__label"><i className="ti ti-key" aria-hidden="true" />One-time Owner recovery code</span>
              <span className="store-hub-setup__password">
                <input id="store-hub-recovery-code" required type={showCode ? 'text' : 'password'} autoComplete="off" value={form.code} onChange={(event) => setForm((value) => ({ ...value, code: event.target.value }))} maxLength={128} />
                <button type="button" onClick={() => setShowCode((current) => !current)} aria-label={showCode ? 'Hide recovery code' : 'Show recovery code'} aria-pressed={showCode} className="store-hub-setup__password-toggle">
                  <i className={`ti ${showCode ? 'ti-eye-off' : 'ti-eye'}`} aria-hidden="true" />
                </button>
              </span>
              <span className="store-hub-setup__helper">Keep this code private. It can only open an Admin review case.</span>
            </label>
            <button type="submit" disabled={busy} className="store-hub-setup__submit">{busy ? 'Submitting…' : 'Submit for Admin review'} <i className="ti ti-arrow-up-right" aria-hidden="true" /></button>
          </form>
        </section>
      </div>
    </main>
  </div>;
}
