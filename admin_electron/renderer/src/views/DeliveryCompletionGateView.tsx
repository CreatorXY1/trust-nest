import React, { useMemo, useState } from 'react';
import type { AdminApi } from '../../../preload/index';
import type { CloseDeliveryCompletionGateRequest, OpenDeliveryCompletionGateRequest } from '../../../shared/ipc-contracts';
import { ApiError, AppError, DeliveryCompletionPrerequisiteIdSchema } from '../../../shared/ipc-contracts';

const PREREQUISITES = DeliveryCompletionPrerequisiteIdSchema.options;
const CONFIRMATION_PHRASE = 'OPEN DELIVERY_COMPLETION';
const CLOSE_CONFIRMATION_PHRASE = 'CLOSE DELIVERY_COMPLETION';

// Human-readable labels for each prerequisite
const PREREQ_LABELS: Record<string, string> = {
  stable_business_identity: 'stable_business_identity',
  approved_evidence_foundation: 'approved_evidence_foundation',
  database_verification: 'database_verification',
  transaction_ownership: 'transaction_ownership',
  task_assignment_attempt_state: 'task_assignment_attempt_state',
  idempotency_and_fencing: 'idempotency_and_fencing',
  isolation_and_concurrency: 'isolation_and_concurrency',
  security_review: 'security_review',
  regression_verification: 'regression_verification',
};

interface Props {
  api: AdminApi;
  onAuthError: () => void;
  onForbidden: (message?: string) => void;
}

export const DeliveryCompletionGateView: React.FC<Props> = ({ api, onAuthError, onForbidden }) => {
  const [mode, setMode] = useState<'OPEN' | 'CLOSED'>('OPEN');
  const [expectedVersion, setExpectedVersion] = useState('');
  const [freshSnapshotConfirmed, setFreshSnapshotConfirmed] = useState(false);
  const [changeReason, setChangeReason] = useState('');
  const [changeReference, setChangeReference] = useState('');
  const [evidenceReferences, setEvidenceReferences] = useState<Record<string, string>>({});
  const [attested, setAttested] = useState<string[]>([]);
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ state: 'OPEN' | 'CLOSED'; version: number; changedAt: string | null } | null>(null);
  const [copiedIds, setCopiedIds] = useState<Record<string, boolean>>({});

  const completeEvidence = useMemo(() => PREREQUISITES.filter((id) =>
    attested.includes(id) && Boolean(evidenceReferences[id]?.trim())
  ), [attested, evidenceReferences]);

  const versionValue = Number(expectedVersion);
  const hasValidVersion = expectedVersion.trim().length > 0 && Number.isSafeInteger(versionValue) && versionValue >= 1;

  const isClosing = mode === 'CLOSED';
  const confirmationPhrase = isClosing ? CLOSE_CONFIRMATION_PHRASE : CONFIRMATION_PHRASE;
  const canSubmit = hasValidVersion
    && (isClosing || completeEvidence.length === PREREQUISITES.length)
    && freshSnapshotConfirmed
    && confirmation === confirmationPhrase
    && changeReason.trim().length > 0
    && changeReference.trim().length > 0
    && !busy;

  const allAttested = attested.length === PREREQUISITES.length;
  const checkedPercent = Math.round((completeEvidence.length / PREREQUISITES.length) * 100);

  const toggleAllAttestations = () => {
    if (allAttested) {
      setAttested([]);
    } else {
      setAttested([...PREREQUISITES]);
    }
  };

  const copyRef = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIds((prev) => ({ ...prev, [id]: true }));
      setTimeout(() => setCopiedIds((prev) => ({ ...prev, [id]: false })), 1500);
    } catch { /* clipboard unavailable */ }
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSubmit) return;

    const version = Number(expectedVersion);
    if (!Number.isSafeInteger(version) || version < 1) {
      setError('Enter a positive gate version from a fresh read-only production snapshot.');
      return;
    }

    const accepted = window.confirm(isClosing
      ? `You are requesting an audited production state change from OPEN to CLOSED for DELIVERY_COMPLETION using expected version ${version}. Delivery completion will be disabled. Continue?`
      : `You are requesting an audited production state change from CLOSED to OPEN for DELIVERY_COMPLETION using expected version ${version}. Continue?`);
    if (!accepted) return;

    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const gate = isClosing
        ? await api.closeDeliveryCompletionGate({
          expectedVersion: version,
          reason: changeReason.trim(),
          evidenceReference: changeReference.trim(),
        } satisfies CloseDeliveryCompletionGateRequest)
        : await api.openDeliveryCompletionGate({
          expectedVersion: version,
          reason: changeReason.trim(),
          evidenceReference: changeReference.trim(),
          prerequisiteEvidence: PREREQUISITES.map((id) => ({
            id,
            status: 'VERIFIED',
            evidenceReference: evidenceReferences[id].trim(),
          })),
        } satisfies OpenDeliveryCompletionGateRequest);
      setResult({ state: gate.state, version: gate.version, changedAt: gate.changed_at ?? null });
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
    <div className="bento-view" aria-labelledby="delivery-gate-title">
      {/* ── Topbar ── */}
      <header className="bento-topbar">
        <div className="bento-topbar-left">
          <span style={{ fontSize: '1.25rem', color: 'var(--bento-primary-container)', display: 'flex', alignItems: 'center' }}>
            <i className="ti ti-lock" />
          </span>
          <div className="bento-topbar-breadcrumb">
            <span className="bento-topbar-breadcrumb-system">Delivery Runtime Gate</span>
          </div>
          <span className="bento-topbar-env-badge">PROD-ZONE-01</span>
        </div>
        <div className="bento-topbar-right">
          <button
            type="button"
            className="bento-refresh-btn"
            onClick={() => window.location.reload()}
            title="Refresh State"
          >
            <span className="bento-refresh-btn-icon"><i className="ti ti-refresh" /></span>
            Refresh
          </button>
          <div className="bento-topbar-divider" />
          <div className="bento-role-badge">
            <span className="bento-role-dot" />
            PLATFORM_ADMINISTRATOR
          </div>
        </div>
      </header>

      {/* ── Canvas ── */}
      <div className="bento-canvas">

        {/* ── Page Header ── */}
        <section className="bento-page-header">
          <div>
            <h1 id="delivery-gate-title" className="bento-page-title">Delivery Completion Gate</h1>
            <p className="bento-page-desc">
              Governed, version-checked production operation for{' '}
              <span style={{ fontFamily: 'var(--bento-font-mono)', fontWeight: 600, color: 'var(--bento-text-strong)' }}>DELIVERY_COMPLETION</span>.
            </p>
          </div>
          <div className="bento-page-header-meta">
            <span className="bento-audit-mode-badge">
              <i className="bento-audit-mode-icon ti ti-shield-check" />
              Immutable Audit Mode Active
            </span>
          </div>
        </section>

        <div role="group" aria-label="Delivery completion gate action" style={{ display: 'flex', gap: '0.75rem', marginBottom: '1rem' }}>
          {(['OPEN', 'CLOSED'] as const).map((state) => (
            <button
              key={state}
              type="button"
              aria-pressed={mode === state}
              onClick={() => {
                if (mode === state) return;
                setMode(state);
                setFreshSnapshotConfirmed(false);
                setConfirmation('');
                setError(null);
                setResult(null);
              }}
              style={{
                border: '1px solid var(--bento-border-strong)',
                borderRadius: '0.5rem',
                padding: '0.625rem 1rem',
                background: mode === state ? 'var(--bento-primary-container)' : 'var(--bento-surface-low)',
                color: mode === state ? '#fff' : 'var(--bento-text-body)',
                cursor: 'pointer',
                fontWeight: 700,
              }}
            >
              {state === 'OPEN' ? 'Request opening' : 'Request closure'}
            </button>
          ))}
        </div>

        {/* ── Concurrency Warning Banner ── */}
        <section
          className="bento-warning-banner"
          role="note"
          aria-label="Critical production concurrency warning"
        >
          <div className="bento-warning-icon-wrap">
            <i className="ti ti-alert-triangle" />
          </div>
          <div className="bento-warning-content">
            <p className="bento-warning-title">Critical Production Concurrency Rule</p>
            <p className="bento-warning-desc">
              The client cannot read the current gate state or create a snapshot. Immediately before submitting, obtain a fresh read-only production snapshot that confirms the gate is {isClosing ? 'OPEN' : 'CLOSED'}, then enter its exact gate version. A stale version is rejected by the server.
            </p>
          </div>
          <button
            type="button"
            className="bento-warning-action"
            disabled
            title="Snapshot action unavailable in current API contract"
          >
            Take Snapshot
          </button>
        </section>

        {/* ── 2-Column Gate Layout ── */}
        <form onSubmit={(e) => void handleSubmit(e)}>
          <div className="bento-gate-grid">

            {/* ── LEFT COLUMN ── */}
            <div className="bento-gate-left">

              {/* Gate Version Input Card */}
              <div className="bento-gate-version-card">
                <div className="bento-gate-version-header">
                  <div className="bento-gate-version-header-left">
                    <div className="bento-gate-version-icon">
                      <i className="ti ti-hash" />
                    </div>
                    <div>
                      <h2 className="bento-gate-version-title">Gate Version Input</h2>
                      <p className="bento-gate-version-sub">Target sync identifier</p>
                    </div>
                  </div>
                  <span className="bento-required-badge">Required</span>
                </div>

                {/* Version input field */}
                <div className="bento-version-field">
                  <div className="bento-version-label-row">
                    <label className="bento-version-label" htmlFor="delivery-gate-version">
                      Authoritative version from fresh snapshot
                    </label>
                    <span className="bento-fetch-cluster-btn" title="Fetch from cluster not available in current API contract">
                      Fetch from cluster
                    </span>
                  </div>
                  <div className="bento-version-input-wrap">
                    <input
                      id="delivery-gate-version"
                      className="bento-version-input"
                      type="number"
                      min="1"
                      step="1"
                      inputMode="numeric"
                      placeholder="e.g. 24890"
                      value={expectedVersion}
                      onChange={(e) => { setExpectedVersion(e.target.value); setFreshSnapshotConfirmed(false); }}
                      required
                      aria-describedby="delivery-gate-version-help"
                    />
                    <div className="bento-version-stepper">
                      <button
                        type="button"
                        className="bento-stepper-btn"
                        aria-label="Decrease version"
                        disabled={!hasValidVersion || versionValue <= 1}
                        onClick={() => { setExpectedVersion(String(versionValue - 1)); setFreshSnapshotConfirmed(false); }}
                      >
                        <i className="ti ti-minus" />
                      </button>
                      <button
                        type="button"
                        className="bento-stepper-btn"
                        aria-label="Increase version"
                        disabled={!hasValidVersion || versionValue >= Number.MAX_SAFE_INTEGER}
                        onClick={() => { setExpectedVersion(String(versionValue + 1)); setFreshSnapshotConfirmed(false); }}
                      >
                        <i className="ti ti-plus" />
                      </button>
                    </div>
                  </div>
                  <p id="delivery-gate-version-help" className="bento-version-hint">
                    <i className="bento-version-hint-icon ti ti-info-circle" />
                    Must match delivery_runtime_gates.version in the fresh snapshot.
                  </p>
                </div>

                {/* Status Meta Box */}
                <div className="bento-status-meta-box">
                  <div className="bento-status-meta-row">
                    <span className="bento-status-meta-key">State Transition</span>
                    <span className="bento-status-meta-val">{isClosing ? 'OPEN → CLOSED' : 'CLOSED → OPEN'}</span>
                  </div>
                  <div className="bento-status-meta-row">
                    <span className="bento-status-meta-key">Scope</span>
                    <span className="bento-status-meta-val bento-status-meta-val--primary">DELIVERY_COMPLETION</span>
                  </div>
                  <div className="bento-status-meta-row">
                    <span className="bento-status-meta-key">Operator</span>
                    <span className="bento-status-meta-val bento-status-meta-val--plain">Session-enforced</span>
                  </div>
                </div>
              </div>

              {/* Execution Status Card */}
              <div className="bento-execution-card">
                <div className="bento-execution-header">
                  <span className="bento-execution-label">Execution Status</span>
                  {isClosing ? (
                    <span className="bento-attestation-badge bento-attestation-badge--ready">
                      <span className="bento-attestation-dot bento-attestation-dot--ready" />
                      CLOSURE DOES NOT OPEN GATE
                    </span>
                  ) : completeEvidence.length === PREREQUISITES.length ? (
                    <span className="bento-attestation-badge bento-attestation-badge--ready">
                      <span className="bento-attestation-dot bento-attestation-dot--ready" />
                      ALL VERIFIED
                    </span>
                  ) : (
                    <span className="bento-attestation-badge">
                      <span className="bento-attestation-dot" />
                      REQUIRES ATTESTATION
                    </span>
                  )}
                </div>

                {!isClosing && <div className="bento-checklist-box">
                  <div className="bento-checklist-row">
                    <span className="bento-checklist-label">Checklist Completion</span>
                    <span className="bento-checklist-count" id="completion-counter">
                      {completeEvidence.length} / {PREREQUISITES.length} verified
                    </span>
                  </div>
                  <div className="bento-progress-track" role="progressbar" aria-label="Completed prerequisite evidence" aria-valuemin={0} aria-valuemax={PREREQUISITES.length} aria-valuenow={completeEvidence.length}>
                    <div
                      className={`bento-progress-fill${completeEvidence.length === PREREQUISITES.length ? ' bento-progress-fill--complete' : ''}`}
                      id="progress-bar-fill"
                      style={{ width: `${checkedPercent}%` }}
                    />
                  </div>
                </div>}

                {/* Snapshot confirmation */}
                <label className="delivery-gate-snapshot-attestation" style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem', cursor: 'pointer', fontSize: '0.75rem', fontFamily: 'var(--bento-font-body)', color: 'var(--bento-text-body)', lineHeight: 1.5 }}>
                  <input
                    type="checkbox"
                    checked={freshSnapshotConfirmed}
                    onChange={(e) => setFreshSnapshotConfirmed(e.target.checked)}
                    style={{ marginTop: '0.125rem', accentColor: 'var(--bento-primary-container)', cursor: 'pointer' }}
                  />
                  <span>
                    I just obtained a fresh read-only snapshot through the approved operational process and confirmed DELIVERY_COMPLETION is {isClosing ? 'OPEN' : 'CLOSED'}. This is my attestation; the client cannot verify the snapshot.
                  </span>
                </label>

                {/* Change reason */}
                <div className="bento-confirmation-area">
                  <label className="bento-confirmation-label" htmlFor="delivery-gate-reason">Change reason</label>
                  <textarea
                    id="delivery-gate-reason"
                    maxLength={1024}
                    placeholder="Ledger note for the audit record…"
                    value={changeReason}
                    onChange={(e) => setChangeReason(e.target.value)}
                    required
                    rows={3}
                    style={{
                      width: '100%',
                      padding: '0.625rem 0.75rem',
                      border: '1px solid var(--bento-border-strong)',
                      borderRadius: '0.5rem',
                      background: 'var(--bg-input)',
                      fontFamily: 'var(--bento-font-body)',
                      fontSize: '0.875rem',
                      color: 'var(--bento-text-strong)',
                      outline: 'none',
                      resize: 'vertical',
                      transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
                    }}
                    onFocus={(e) => { e.target.style.borderColor = 'var(--bento-primary-container)'; e.target.style.boxShadow = '0 0 0 2px rgba(37, 99, 235, 0.2)'; }}
                    onBlur={(e) => { e.target.style.borderColor = 'var(--bento-border-strong)'; e.target.style.boxShadow = 'none'; }}
                  />
                </div>

                {/* Change record reference */}
                <div className="bento-confirmation-area">
                  <label className="bento-confirmation-label" htmlFor="delivery-gate-reference">Change record reference</label>
                  <input
                    id="delivery-gate-reference"
                    className="bento-confirmation-input"
                    type="text"
                    maxLength={512}
                    placeholder="e.g. Delivery_Completion_Gate_Change_Record_2026-10-16.md#16"
                    value={changeReference}
                    onChange={(e) => setChangeReference(e.target.value)}
                    required
                  />
                  <p className="bento-confirmation-hint">
                    The server records this reference in audit metadata. It does not inspect the artifact.
                  </p>
                </div>
              </div>

              {/* Open Gate Button Card */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                {/* Confirmation phrase input */}
                <div className="bento-confirmation-area">
                  <label className="bento-confirmation-label" htmlFor="delivery-gate-confirmation">
                    Confirmation phrase
                  </label>
                  <input
                    id="delivery-gate-confirmation"
                    className="bento-confirmation-input"
                    type="text"
                    autoComplete="off"
                    placeholder={confirmationPhrase}
                    value={confirmation}
                    onChange={(e) => setConfirmation(e.target.value)}
                  />
                  <p className="bento-confirmation-hint">
                    Type exactly: <strong style={{ fontFamily: 'var(--bento-font-mono)' }}>{confirmationPhrase}</strong>
                  </p>
                </div>

                {/* Submit button */}
                <button
                  id="submit-gate-btn"
                  type="submit"
                  className="bento-open-gate-btn"
                  disabled={!canSubmit}
                >
                  <i className={isClosing ? 'ti ti-lock' : 'ti ti-lock-open'} />
                  {busy ? 'Submitting governed change…' : `${isClosing ? 'Close' : 'Open'} DELIVERY_COMPLETION`}
                </button>

                <p className="bento-gate-warning-text">
                  {isClosing ? 'Closing disables delivery completion until a separately governed opening.' : 'Opening enables delivery completion within the approved scope.'}
                </p>

                {/* Error / Result feedback */}
                {error && (
                  <div className="bento-connectivity-banner" role="alert">
                    <i className="ti ti-alert-triangle" />
                    {error}
                  </div>
                )}
                {result && (
                  <div className="bento-gate-result" role="status">
                    <p className="bento-gate-result-title">
                      ✓ Gate change accepted by server
                    </p>
                    <p className="bento-gate-result-detail">
                      DELIVERY_COMPLETION is {result.state} at version {result.version}.
                      {result.changedAt ? ` Changed at ${new Date(result.changedAt).toLocaleString()}.` : ''}
                    </p>
                    <p className="bento-gate-result-detail">
                      Confirm the gate and audit record through the approved read-only process.
                    </p>
                  </div>
                )}
              </div>

              {/* Zero-Trust Info Card */}
              <div className="bento-zero-trust-card">
                <div className="bento-zero-trust-icon">
                  <i className="ti ti-shield" />
                </div>
                <div>
                  <p className="bento-zero-trust-title">Zero-Trust Enforcement</p>
                  <p className="bento-zero-trust-desc">
                    The backend requires an active Platform Governance assignment and records each accepted state change in the operational audit table.
                  </p>
                </div>
              </div>
            </div>

            {/* ── RIGHT COLUMN: Attestation Table ── */}
            {isClosing ? (
              <section className="bento-attestation-section" aria-labelledby="delivery-gate-close-title">
                <div className="bento-attestation-header">
                  <div>
                    <h2 id="delivery-gate-close-title" className="bento-attestation-title">Governed closure</h2>
                    <p className="bento-attestation-desc">
                      Closing requires a fresh snapshot confirming the gate is OPEN, the exact current version, a reason, and a supporting change record reference. The backend checks assignment, permission, and version, then records the transition and audit entry transactionally.
                    </p>
                  </div>
                </div>
                <div className="bento-checklist-box">
                  <p className="bento-checklist-label" style={{ margin: 0 }}>
                    Closure does not require the nine opening attestations. Do not use this action to reopen the gate.
                  </p>
                </div>
              </section>
            ) : (
            <div className="bento-attestation-section" aria-labelledby="delivery-gate-evidence-title">
              {/* Table Header */}
              <div className="bento-attestation-header">
                <div>
                  <div className="bento-attestation-title-row">
                    <h2 id="delivery-gate-evidence-title" className="bento-attestation-title">
                      Prerequisite evidence attestation
                    </h2>
                    <span className="bento-audit-proofs-badge">{completeEvidence.length} of {PREREQUISITES.length} complete</span>
                  </div>
                  <p className="bento-attestation-desc">
                    Confirm each cited item supports its prerequisite. The server validates the required IDs
                    and records these references in the audit metadata; it does not inspect the cited artifacts.
                  </p>
                </div>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.375rem', cursor: 'pointer', fontSize: '0.75rem', fontFamily: 'var(--bento-font-body)', fontWeight: 500, color: 'var(--bento-text-body)' }}>
                  <input
                    type="checkbox"
                    checked={allAttested}
                    onChange={toggleAllAttestations}
                    aria-label="Select all attestations"
                    style={{ accentColor: 'var(--bento-primary-container)', cursor: 'pointer' }}
                  />
                  <span>Select all attestations</span>
                </label>
              </div>

              {/* Attestation Table */}
              <div className="bento-attestation-table-wrap">
                <table className="bento-attestation-table">
                  <thead>
                    <tr>
                      <th className="col-confirm">Confirm</th>
                      <th>Prerequisite</th>
                      <th>Evidence reference</th>
                      <th className="col-action">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {PREREQUISITES.map((id) => {
                      const checked = attested.includes(id);
                      const hasRef = Boolean(evidenceReferences[id]?.trim());
                      const isComplete = checked && hasRef;

                      return (
                        <tr
                          key={id}
                          className={`delivery-gate-attestation ${checked ? 'is-checked' : ''}`}
                        >
                          <td className="col-confirm">
                            <input
                              type="checkbox"
                              className="bento-attest-checkbox attestation-checkbox"
                              checked={checked}
                              onChange={(e) => setAttested((cur) =>
                                e.target.checked ? [...cur, id] : cur.filter((item) => item !== id)
                              )}
                              aria-label={`Attest that reference supports ${id.replace(/_/g, ' ')}`}
                            />
                          </td>
                          <td>
                            <span className="bento-prereq-chip">{PREREQ_LABELS[id] ?? id}</span>
                          </td>
                          <td>
                            <div className="bento-evidence-ref-cell">
                              <input
                                id={`evidence-reference-${id}`}
                                aria-label={id}
                                type="text"
                                maxLength={512}
                                placeholder="Enter evidence reference…"
                                value={evidenceReferences[id] ?? ''}
                                onChange={(e) => setEvidenceReferences((cur) => ({ ...cur, [id]: e.target.value }))}
                                style={{
                                  flex: 1,
                                  height: '1.875rem',
                                  padding: '0 0.5rem',
                                  border: '1px solid var(--bento-border-strong)',
                                  borderRadius: '0.375rem',
                                  background: 'var(--bento-surface-low)',
                                  fontFamily: 'var(--bento-font-mono)',
                                  fontSize: '0.6875rem',
                                  color: 'var(--bento-text-strong)',
                                  outline: 'none',
                                  minWidth: 0,
                                  transition: 'border-color 0.12s ease',
                                }}
                                onFocus={(e) => { e.target.style.borderColor = 'var(--bento-primary-container)'; }}
                                onBlur={(e) => { e.target.style.borderColor = 'var(--bento-border-strong)'; }}
                              />
                              <button
                                type="button"
                                className="bento-evidence-copy-btn"
                                disabled={!hasRef}
                                onClick={() => void copyRef(evidenceReferences[id] ?? '', id)}
                                title="Copy reference"
                              >
                                {copiedIds[id]
                                  ? <i className="ti ti-check" style={{ color: 'var(--bento-tertiary)' }} />
                                  : <i className="ti ti-copy" />
                                }
                              </button>
                            </div>
                            {checked && !hasRef && (
                              <p style={{ fontSize: '0.625rem', color: '#b45309', marginTop: '0.25rem', fontFamily: 'var(--bento-font-body)' }}>
                                Add a reference before this attestation counts.
                              </p>
                            )}
                          </td>
                          <td className="col-action">
                            <span
                              className={`bento-status-dot-indicator status-indicator${isComplete ? ' bento-status-dot-indicator--checked' : ''}`}
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Table footer */}
              <div className="bento-attestation-footer">
                <div className="bento-attestation-footer-left">
                  <i className="bento-attestation-footer-icon ti ti-archive" />
                  <span>The backend records these references; it does not inspect the cited artifacts.</span>
                </div>
                <span className="bento-attestation-record-id">Record ID: TN-RTG-{new Date().getFullYear()}-{String(new Date().getMonth() + 1).padStart(2, '0')}-{String(new Date().getDate()).padStart(2, '0')}</span>
              </div>
            </div>
            )}
          </div>
        </form>

        {/* ── Runtime Status Strip ── */}
        <section className="bento-runtime-strip" aria-label="Runtime and gate daemon status">
          <div className="bento-runtime-strip-left">
            <span className={`bento-runtime-strip-dot${result ? '' : ' bento-runtime-strip-dot--unknown'}`} />
            <span className="bento-runtime-strip-text">
              {result
                ? 'Gate change accepted by the authoritative server.'
                : 'Gate state is not loaded in this client. Use a fresh read-only production snapshot before any change.'}
            </span>
          </div>
          <div className="bento-runtime-strip-right">
            <span>GATE_STATE: {result?.state ?? 'NOT_LOADED'}</span>
            <span>SNAPSHOT: {freshSnapshotConfirmed ? 'OPERATOR_ATTESTED' : 'NOT_CONFIRMED'}</span>
          </div>
        </section>
      </div>
    </div>
  );
};
