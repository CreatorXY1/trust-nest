import React, { useState } from 'react';
import type { AdminApi } from '../../../preload/index';
import type { OpenDeliveryCompletionGateRequest } from '../../../shared/ipc-contracts';
import { AppError } from '../../../shared/ipc-contracts';

const EVIDENCE = [
  ['stable_business_identity', 'Delivery_Completion_Gate_Change_Record_2026-10-16.md#16'],
  ['approved_evidence_foundation', 'Delivery_Completion_Gate_Change_Record_2026-10-16.md#18; backend/src/storage/privateEvidenceStorage.cjs; Job 2.17/2.19 §16'],
  ['database_verification', 'Delivery_Completion_Gate_Change_Record_2026-10-16.md#16'],
  ['transaction_ownership', 'Delivery_Completion_Gate_Change_Record_2026-10-16.md#16'],
  ['task_assignment_attempt_state', 'Delivery_Completion_Gate_Change_Record_2026-10-16.md#16'],
  ['idempotency_and_fencing', 'Delivery_Completion_Gate_Change_Record_2026-10-16.md#16'],
  ['isolation_and_concurrency', 'Delivery_Completion_Gate_Change_Record_2026-10-16.md#16'],
  ['security_review', 'Delivery_Completion_Gate_Change_Record_2026-10-16.md#16; solo-review waiver §20'],
  ['regression_verification', 'CI run 38886339516; Delivery_Completion_Gate_Change_Record_2026-10-16.md#16'],
] as const;

const CHANGE_REASON = 'One-time user-authorized solo DELIVERY_COMPLETION gate opening during 2026-10-17 03:00–06:00 Asia/Manila window; see Delivery_Completion_Gate_Change_Record_2026-10-16.md §§16–22.';
const CHANGE_REFERENCE = 'Delivery/Delivery_Completion_Gate_Change_Record_2026-10-16.md#20-22';

interface Props {
  api: AdminApi;
  onAuthError: () => void;
  onForbidden: (message?: string) => void;
}

export const DeliveryCompletionGateView: React.FC<Props> = ({ api, onAuthError, onForbidden }) => {
  const [expectedVersion, setExpectedVersion] = useState('');
  const [confirmedPrerequisites, setConfirmedPrerequisites] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ version: number; changedAt: string | null } | null>(null);

  const allPrerequisitesConfirmed = confirmedPrerequisites.length === EVIDENCE.length;

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || !allPrerequisitesConfirmed) return;

    const version = Number(expectedVersion);
    if (!Number.isSafeInteger(version) || version < 1) {
      setError('Enter the current positive gate version from a fresh read-only gate snapshot.');
      return;
    }

    const accepted = window.confirm(
      `This will open DELIVERY_COMPLETION in production using expected version ${version}. ` +
      'The server will enforce your active Platform Governance assignment and write its audit record. Continue?'
    );
    if (!accepted) return;

    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const request: OpenDeliveryCompletionGateRequest = {
        expectedVersion: version,
        reason: CHANGE_REASON,
        evidenceReference: CHANGE_REFERENCE,
        prerequisiteEvidence: EVIDENCE.map(([id, evidenceReference]) => ({
          id,
          status: 'VERIFIED',
          evidenceReference,
        })),
      };
      const gate = await api.openDeliveryCompletionGate(request);
      setResult({ version: gate.version, changedAt: gate.changed_at ?? null });
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'The governed gate request failed.';
      if (caught instanceof AppError && caught.code === 'AUTH_ERROR') onAuthError();
      else if (caught instanceof AppError && ['FORBIDDEN', 'ASSIGNMENT_REQUIRED', 'ASSIGNMENT_SUSPENDED', 'ASSIGNMENT_REVOKED'].includes(caught.code)) {
        onForbidden(message);
      } else {
        setError(message);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="view-container" aria-labelledby="delivery-gate-title">
      <header>
        <h1 id="delivery-gate-title">Delivery Completion Gate</h1>
        <p>One-time, gate-specific production operation. This control can only request OPEN for DELIVERY_COMPLETION.</p>
      </header>

      <div className="alert alert-warning" role="note">
        The gate state is not fetched by this screen. Take a fresh read-only production snapshot immediately before submission and enter its version. A stale version is rejected by the server.
      </div>

      <form onSubmit={handleSubmit} className="delivery-gate-form">
        <div className="form-field">
          <label htmlFor="delivery-gate-version">Current gate version</label>
          <input
            id="delivery-gate-version"
            type="number"
            min="1"
            step="1"
            value={expectedVersion}
            onChange={(event) => setExpectedVersion(event.target.value)}
            required
          />
        </div>

        <h2>Prerequisite evidence attestation</h2>
        <p>Confirm each cited item supports its prerequisite. The server validates the required IDs and records these references in the audit metadata; it does not inspect the cited artifacts.</p>
        <div className="table-wrapper">
          <table>
            <thead><tr><th>Confirm</th><th>Prerequisite</th><th>Evidence reference</th></tr></thead>
            <tbody>
              {EVIDENCE.map(([id, reference]) => (
                <tr key={id}>
                  <td>
                    <input
                      type="checkbox"
                      checked={confirmedPrerequisites.includes(id)}
                      onChange={(event) => setConfirmedPrerequisites((current) => event.target.checked
                        ? [...current, id]
                        : current.filter((item) => item !== id))}
                      aria-label={`Attest ${id}`}
                    />
                  </td>
                  <th scope="row">{id}</th>
                  <td>{reference}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {error && <div className="alert alert-danger" role="alert">{error}</div>}
        {result && <div className="alert alert-success" role="status">
          Server accepted the gate change: DELIVERY_COMPLETION is OPEN at version {result.version}.
          {result.changedAt ? ` Changed at ${result.changedAt}.` : ''} Re-read the gate and audit record independently.
        </div>}

        <button type="submit" className="btn btn-primary" disabled={busy || !allPrerequisitesConfirmed}>
          {busy ? 'Submitting governed change…' : 'Open DELIVERY_COMPLETION'}
        </button>
      </form>
    </section>
  );
};
