import React, { useMemo, useState } from 'react';
import type { AdminApi } from '../../../preload/index';
import type { OpenDeliveryCompletionGateRequest } from '../../../shared/ipc-contracts';
import { ApiError, AppError, DeliveryCompletionPrerequisiteIdSchema } from '../../../shared/ipc-contracts';

const PREREQUISITES = DeliveryCompletionPrerequisiteIdSchema.options;

const CONFIRMATION_PHRASE = 'OPEN DELIVERY_COMPLETION';

interface Props {
  api: AdminApi;
  onAuthError: () => void;
  onForbidden: (message?: string) => void;
}

export const DeliveryCompletionGateView: React.FC<Props> = ({ api, onAuthError, onForbidden }) => {
  const [expectedVersion, setExpectedVersion] = useState('');
  const [freshSnapshotConfirmed, setFreshSnapshotConfirmed] = useState(false);
  const [changeReason, setChangeReason] = useState('');
  const [changeReference, setChangeReference] = useState('');
  const [evidenceReferences, setEvidenceReferences] = useState<Record<string, string>>({});
  const [attested, setAttested] = useState<string[]>([]);
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ version: number; changedAt: string | null } | null>(null);

  const completeEvidence = useMemo(() => PREREQUISITES.filter((id) =>
    attested.includes(id) && Boolean(evidenceReferences[id]?.trim())
  ), [attested, evidenceReferences]);
  const versionValue = Number(expectedVersion);
  const hasValidVersion = expectedVersion.trim().length > 0 && Number.isSafeInteger(versionValue) && versionValue >= 1;
  const canSubmit = hasValidVersion
    && completeEvidence.length === PREREQUISITES.length
    && freshSnapshotConfirmed
    && confirmation === CONFIRMATION_PHRASE
    && changeReason.trim().length > 0
    && changeReference.trim().length > 0
    && !busy;
  const allAttested = attested.length === PREREQUISITES.length;

  const copyEvidenceReferences = async () => {
    const references = PREREQUISITES.map((id) => `${id}\t${evidenceReferences[id]?.trim() ?? ''}`).join('\n');
    try { await navigator.clipboard.writeText(references); }
    catch { setError('Clipboard access is unavailable. Select and copy the evidence references manually.'); }
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSubmit) return;

    const version = Number(expectedVersion);
    if (!Number.isSafeInteger(version) || version < 1) {
      setError('Enter a positive gate version from a fresh read-only production snapshot.');
      return;
    }

    const accepted = window.confirm(
      `You are requesting an audited production state change from CLOSED to OPEN for DELIVERY_COMPLETION using expected version ${version}. Delivery completion may then be accepted by runtime commands. The server will revalidate assignment, current version, and evidence identifiers. Continue?`
    );
    if (!accepted) return;

    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const request: OpenDeliveryCompletionGateRequest = {
        expectedVersion: version,
        reason: changeReason.trim(),
        evidenceReference: changeReference.trim(),
        prerequisiteEvidence: PREREQUISITES.map((id) => ({
          id,
          status: 'VERIFIED',
          evidenceReference: evidenceReferences[id].trim(),
        })),
      };
      const gate = await api.openDeliveryCompletionGate(request);
      setResult({ version: gate.version, changedAt: gate.changed_at ?? null });
      setConfirmation('');
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'The governed gate request failed.';
      if (caught instanceof AppError && caught.code === 'AUTH_ERROR') onAuthError();
      else if (caught instanceof AppError && ['FORBIDDEN', 'ASSIGNMENT_REQUIRED', 'ASSIGNMENT_SUSPENDED', 'ASSIGNMENT_REVOKED'].includes(caught.code)) {
        onForbidden(message);
      } else if (caught instanceof ApiError && caught.backendCode === 'RUNTIME_GATE_VERSION_CONFLICT') {
        setError('Version conflict: the server reports that the gate changed after your snapshot. No retry was made. Obtain a new read-only snapshot and review the current state before deciding whether to submit again.');
      } else {
        setError(message);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="view-container admin-workspace delivery-gate-workspace" aria-labelledby="delivery-gate-title">
      <header className="view-header delivery-gate-header">
        <div>
          <p className="workspace-eyebrow">GOVERNED DEPLOYMENT / PRODUCTION</p>
          <h1 id="delivery-gate-title" className="view-title">Delivery Completion Gate</h1>
          <p className="view-subtitle">Controlled state change for delivery completion runtime commands. Server authorization and row-version checks remain authoritative.</p>
        </div>
        <div className="delivery-gate-header-meta"><span className="delivery-gate-audit-mode">AUDIT METADATA RECORDED</span><span className="delivery-gate-state-tag">Gate · DELIVERY_COMPLETION</span></div>
      </header>

      <section className="delivery-gate-warning" role="note" aria-label="Critical production concurrency warning">
        <span className="delivery-gate-warning-icon" aria-hidden="true">!</span><div>
          <strong>Critical production change · fresh state required</strong>
          <p>This screen cannot read the current gate state or create a snapshot. Use the approved read-only process immediately before submission, confirm the gate is CLOSED, and enter its authoritative version. The server rejects stale versions; this screen will not retry.</p>
        </div>
      </section>

      <form onSubmit={handleSubmit} className="delivery-gate-form">
        <div className="delivery-gate-control-column">
        <section className="data-section delivery-gate-version-card" aria-labelledby="delivery-gate-version-title">
          <div className="workspace-section-heading">
            <div><p className="workspace-eyebrow">CONCURRENCY CONTROL</p><h2 id="delivery-gate-version-title" className="section-title">Gate version</h2><p className="workspace-panel-caption">Target identifier: <code className="mono">DELIVERY_COMPLETION</code></p></div>
            <div className="delivery-gate-snapshot-control"><span className="workspace-readonly">Snapshot action unavailable</span><button type="button" className="btn btn-secondary" disabled title="No read-only snapshot operation is available in the current API contract">Take snapshot</button></div>
          </div>
          <div className="delivery-gate-fields">
            <div className="form-field">
              <label className="form-label" htmlFor="delivery-gate-version">Authoritative version from fresh snapshot</label>
              <div className="delivery-gate-version-input-row"><input id="delivery-gate-version" className="input-field mono" type="number" min="1" step="1" inputMode="numeric" value={expectedVersion} onChange={(event) => { setExpectedVersion(event.target.value); setFreshSnapshotConfirmed(false); }} required aria-describedby="delivery-gate-version-help" /><div className="delivery-gate-version-stepper"><button type="button" aria-label="Decrease version" disabled={!hasValidVersion || versionValue <= 1} onClick={() => { setExpectedVersion(String(versionValue - 1)); setFreshSnapshotConfirmed(false); }}>−</button><button type="button" aria-label="Increase version" disabled={!hasValidVersion || versionValue >= Number.MAX_SAFE_INTEGER} onClick={() => { setExpectedVersion(String(versionValue + 1)); setFreshSnapshotConfirmed(false); }}>+</button></div></div>
              <p id="delivery-gate-version-help" className="form-hint">The server locks the gate row and compares this version before changing state. Snapshot retrieval is not available in the current API contract; obtain this version using the approved read-only process.</p>
            </div>
            <label className="delivery-gate-snapshot-attestation"><input type="checkbox" checked={freshSnapshotConfirmed} onChange={(event) => setFreshSnapshotConfirmed(event.target.checked)} /><span>I just obtained a fresh read-only snapshot through the approved operational process and confirmed DELIVERY_COMPLETION is CLOSED. This is my attestation; the client cannot verify the snapshot.</span></label>
            <div className="form-field"><label className="form-label" htmlFor="delivery-gate-reason">Change reason</label><textarea id="delivery-gate-reason" className="input-field delivery-gate-textarea" maxLength={1024} value={changeReason} onChange={(event) => setChangeReason(event.target.value)} required /><p className="form-hint">Ledger note recorded as the required audit reason, up to 1,024 characters.</p></div>
            <div className="form-field delivery-gate-reference-field">
              <label className="form-label" htmlFor="delivery-gate-reference">Change record reference</label>
              <input id="delivery-gate-reference" className="input-field mono" type="text" maxLength={512} value={changeReference} onChange={(event) => setChangeReference(event.target.value)} required />
              <p className="form-hint">The server records this reference in gate audit metadata. It does not inspect the referenced artifact.</p>
            </div>
          </div>
        </section>

        <section className="data-section delivery-gate-execution-card" aria-labelledby="delivery-gate-execution-title">
          <div className="workspace-section-heading"><div><p className="workspace-eyebrow">CHANGE EXECUTION</p><h2 id="delivery-gate-execution-title" className="section-title">Readiness &amp; attestation</h2></div><span className="delivery-gate-progress-label">{completeEvidence.length}/{PREREQUISITES.length}</span></div>
          <div className="delivery-gate-progress" role="progressbar" aria-label="Completed prerequisite evidence" aria-valuemin={0} aria-valuemax={PREREQUISITES.length} aria-valuenow={completeEvidence.length}><span style={{ width: `${(completeEvidence.length / PREREQUISITES.length) * 100}%` }} /></div>
          <dl className="delivery-gate-operation-facts"><div><dt>Target state</dt><dd>OPEN · requires fresh CLOSED snapshot</dd></div><div><dt>Current state</dt><dd>Unavailable from this client</dd></div><div><dt>Execution status</dt><dd>{busy ? 'Submitting one governed request…' : result ? 'Accepted by server' : 'Awaiting operator attestations'}</dd></div><div><dt>Operator identity</dt><dd>Session-enforced · not surfaced here</dd></div></dl>
          <div className="delivery-gate-zero-trust"><strong>Zero-trust prerequisite</strong><span>References are operator attestations. The backend validates IDs and records references; it does not inspect artifact contents.</span></div>
        </section>

        <section className="data-section delivery-gate-support-card"><p className="workspace-eyebrow">GOVERNED OPERATION</p><h2 className="section-title">Before opening the gate</h2><ul><li>Verify production state and version independently.</li><li>Attach the approved change record and all nine evidence references.</li><li>Confirm the action with the exact phrase below.</li></ul><p>Audit metadata is returned by the service; cryptographic ledger verification is not exposed in this client.</p></section>
        </div>

        <section className="data-section delivery-gate-evidence-card" aria-labelledby="delivery-gate-evidence-title">
          <div className="workspace-section-heading">
            <div><p className="workspace-eyebrow">OPERATOR ATTESTATION</p><h2 id="delivery-gate-evidence-title" className="section-title">Prerequisite evidence</h2><p className="workspace-panel-caption">Provide one reference per requirement and attest that it supports the prerequisite. The service validates IDs, not artifact contents.</p></div>
            <span className="workspace-count" aria-live="polite">{completeEvidence.length} of {PREREQUISITES.length} complete</span>
          </div>
          <div className="delivery-gate-evidence-toolbar"><label><input type="checkbox" checked={allAttested} ref={(element) => { if (element) element.indeterminate = attested.length > 0 && !allAttested; }} onChange={(event) => setAttested(event.target.checked ? [...PREREQUISITES] : [])} /> Select all attestations</label><button type="button" className="btn btn-secondary" onClick={() => void copyEvidenceReferences()}>Copy evidence list</button></div>
          <div className="delivery-gate-evidence-list" role="list">
            {PREREQUISITES.map((id) => {
              const checked = attested.includes(id);
              return (
                <div className={`delivery-gate-evidence-row${checked ? ' is-attested' : ''}`} key={id} role="listitem">
                  <label className="delivery-gate-attestation">
                    <input type="checkbox" checked={checked} onChange={(event) => setAttested((current) => event.target.checked ? [...current, id] : current.filter((item) => item !== id))} />
                    <span className="sr-only">Attest that the reference supports {id.replace(/_/g, ' ')}</span>
                  </label>
                  <div className="delivery-gate-evidence-detail">
                    <label className="delivery-gate-prerequisite mono" htmlFor={`evidence-reference-${id}`}>{id}</label>
                    <div className="delivery-gate-evidence-input-row">
                      <input id={`evidence-reference-${id}`} className="input-field mono" type="text" maxLength={512} placeholder="Enter evidence reference" value={evidenceReferences[id] ?? ''} onChange={(event) => setEvidenceReferences((current) => ({ ...current, [id]: event.target.value }))} />
                      <button type="button" className="btn btn-secondary delivery-gate-copy" disabled={!evidenceReferences[id]?.trim()} onClick={() => { void navigator.clipboard.writeText(evidenceReferences[id] ?? '').catch(() => setError('Clipboard access is unavailable. You can still select and copy the reference manually.')); }}>Copy</button>
                    </div>
                    {checked && !evidenceReferences[id]?.trim() && <span className="delivery-gate-inline-hint">Add a reference before this attestation counts toward submission.</span>}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="delivery-gate-final-card" aria-labelledby="delivery-gate-final-title">
          <div>
            <p className="workspace-eyebrow">EXPLICIT FINAL CONFIRMATION</p>
            <h2 id="delivery-gate-final-title">Request gate opening</h2>
            <p>Type <code>{CONFIRMATION_PHRASE}</code> to enable the request. This submits one request only; permission, state, version, and audit writes are checked by the backend.</p>
          </div>
          <label className="form-field delivery-gate-confirm-field" htmlFor="delivery-gate-confirmation">
            <span className="form-label">Confirmation phrase</span>
            <input id="delivery-gate-confirmation" className="input-field mono" autoComplete="off" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} />
          </label>
          {error && <div className="alert alert-danger delivery-gate-feedback" role="alert">{error}</div>}
          {result && <div className="alert alert-success delivery-gate-feedback" role="status">The server accepted the gate change: DELIVERY_COMPLETION is OPEN at version {result.version}.{result.changedAt ? ` Changed at ${result.changedAt}.` : ''} Confirm the resulting gate and audit record through the approved read-only process.</div>}
          <button type="submit" className="btn btn-danger delivery-gate-submit" disabled={!canSubmit}>
            {busy ? 'Submitting governed change…' : 'Open DELIVERY_COMPLETION'}
          </button>
        </section>
      </form>
      <section className="delivery-gate-audit-footer" aria-label="Gate audit and runtime details"><span><small>AUDIT RECORD</small><strong>{result ? `Gate version ${result.version} accepted` : 'No change requested'}</strong></span><span><small>CRYPTOGRAPHIC LEDGER</small><strong>Verification unavailable in client</strong></span><span><small>RUNTIME STATE</small><strong>Not exposed by current API</strong></span><span><small>LAST CHANGE</small><strong>{result?.changedAt ? new Date(result.changedAt).toLocaleString() : 'Not available'}</strong></span></section>
      <div className="delivery-gate-runtime-strip"><span><i aria-hidden="true" /> Runtime telemetry not exposed</span><span>Gate state unavailable</span><span>Production snapshot unavailable</span></div>
    </div>
  );
};
