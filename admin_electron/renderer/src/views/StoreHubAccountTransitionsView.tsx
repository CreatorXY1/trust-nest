import React, { useCallback, useEffect, useState } from 'react';
import type { AdminApi } from '../../../preload/index';
import type {
  AdminStoreHubTransitionCaseDetail,
  AdminStoreHubTransitionCapabilities,
  AdminStoreHubTransitionCloseoutReport,
  StoreHubTransitionCaseRecord,
  StoreHubTransitionOutcome,
} from '../../../shared/ipc-contracts';
import { AppError } from '../../../shared/ipc-contracts';

interface Props { api: AdminApi; onAuthError: () => void; onForbidden: (message?: string) => void }
const OUTCOMES: StoreHubTransitionOutcome[] = ['KEEP_LEGACY', 'APPROVE_STORE_HUB_TRANSITION', 'REJECT_TRANSITION', 'BLOCKED_CONFLICT', 'UNRESOLVED'];
const field = (value: unknown) => value == null || value === '' ? '—' : String(value);

type IntakeForm = {
  datasetId: string; inventoryRunId: string; inventoryQuerySha256: string; sourceRevision: string;
  schemaRevision: string; scopeReference: string; inventoryCaseKey: string; subjectUserId: string;
  businessId: string; targetRelationshipType: 'MANAGER' | 'SELLER' | 'DELIVERY_WORKER';
  inventoryDisposition: 'BLOCKED_CONFLICT' | 'UNRESOLVED' | 'ELIGIBLE_AT_CREATION' | 'REVIEWED_INVITATION_REQUIRED' | 'REVIEW_REQUIRED_NO_AUTOMATIC_TRANSITION';
  inventoryReasonCodes: string; evidenceReferencesJson: string;
};
const EMPTY_INTAKE: IntakeForm = {
  datasetId: '', inventoryRunId: '', inventoryQuerySha256: '', sourceRevision: '', schemaRevision: '',
  scopeReference: '', inventoryCaseKey: '', subjectUserId: '', businessId: '',
  targetRelationshipType: 'MANAGER', inventoryDisposition: 'UNRESOLVED', inventoryReasonCodes: '', evidenceReferencesJson: '{}',
};

export const StoreHubAccountTransitionsView: React.FC<Props> = ({ api, onAuthError, onForbidden }) => {
  const [rows, setRows] = useState<StoreHubTransitionCaseRecord[]>([]);
  const [selected, setSelected] = useState<AdminStoreHubTransitionCaseDetail | null>(null);
  const [capabilities, setCapabilities] = useState<AdminStoreHubTransitionCapabilities | null>(null);
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [showIntake, setShowIntake] = useState(false);
  const [form, setForm] = useState<IntakeForm>(EMPTY_INTAKE);
  const [outcome, setOutcome] = useState<StoreHubTransitionOutcome>('UNRESOLVED');
  const [rationale, setRationale] = useState('');
  const [conflictClear, setConflictClear] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [closeout, setCloseout] = useState<AdminStoreHubTransitionCloseoutReport | null>(null);
  const [closeoutLoading, setCloseoutLoading] = useState(false);

  const handleError = (caught: unknown, fallback: string) => {
    if (caught instanceof AppError) {
      if (caught.code === 'AUTH_ERROR') { onAuthError(); return; }
      if (caught.code === 'FORBIDDEN') { onForbidden(caught.message); return; }
    }
    setError(caught instanceof Error ? caught.message : fallback);
  };

  const load = useCallback(async () => {
    setLoading(true); setError(null); setCapabilities(null); setRows([]); setSelected(null); setShowIntake(false);
    try {
      if (!api.listStoreHubTransitionCases) throw new Error('Account-transition review is unavailable in this Admin build.');
      const result = await api.listStoreHubTransitionCases(status ? { status: status as StoreHubTransitionCaseRecord['status'] } : undefined);
      setRows(result.cases); setCapabilities(result.capabilities);
    } catch (caught) { handleError(caught, 'Could not load account-transition cases.'); }
    finally { setLoading(false); }
  }, [api, onAuthError, onForbidden, status]);

  useEffect(() => { void load(); }, [load]);

  async function openCase(caseId: string) {
    setError(null); setNotice(null);
    try {
      if (!api.getStoreHubTransitionCase) throw new Error('Case details are unavailable in this Admin build.');
      setSelected(await api.getStoreHubTransitionCase({ caseId }));
      setRationale(''); setConflictClear(false);
    } catch (caught) { handleError(caught, 'Could not open the case.'); }
  }

  async function createCase(event: React.FormEvent) {
    event.preventDefault(); setSubmitting(true); setError(null); setNotice(null);
    try {
      if (!api.createStoreHubTransitionCase) throw new Error('Case intake is unavailable in this Admin build.');
      const evidenceReferences = JSON.parse(form.evidenceReferencesJson) as Record<string, string[]>;
      const result = await api.createStoreHubTransitionCase({
        datasetId: form.datasetId.trim(), inventoryRunId: form.inventoryRunId.trim(),
        inventoryQuerySha256: form.inventoryQuerySha256.trim(), sourceRevision: form.sourceRevision.trim(),
        schemaRevision: form.schemaRevision.trim(), scopeReference: form.scopeReference.trim(),
        inventoryCaseKey: form.inventoryCaseKey.trim(), subjectUserId: form.subjectUserId.trim(),
        businessId: form.businessId.trim() || null, targetRelationshipType: form.targetRelationshipType,
        inventoryDisposition: form.inventoryDisposition,
        inventoryReasonCodes: form.inventoryReasonCodes.split(',').map((item) => item.trim()).filter(Boolean),
        evidenceReferences,
      });
      setShowIntake(false); setForm(EMPTY_INTAKE); setNotice('Case intake recorded. No account transition was applied.');
      await load();
      if (result.case?.id) await openCase(result.case.id);
    } catch (caught) { handleError(caught, 'Could not intake the case. Check the evidence-reference JSON and required fields.'); }
    finally { setSubmitting(false); }
  }

  async function decide(stage: 'primary' | 'appeal') {
    if (!selected) return;
    setSubmitting(true); setError(null); setNotice(null);
    try {
      const request = { caseId: selected.case.id, outcome, rationale: rationale.trim(), conflictCheck: 'CLEAR' as const };
      const result = stage === 'primary'
        ? await api.decideStoreHubTransitionCase?.(request)
        : await api.decideStoreHubTransitionAppeal?.(request);
      if (!result) throw new Error('Decision recording is unavailable in this Admin build.');
      const caseId = selected.case.id;
      setNotice('Decision recorded. It does not change the account, relationship, or session.');
      setRationale(''); setConflictClear(false); await load(); await openCase(caseId);
    } catch (caught) { handleError(caught, 'Could not record the decision.'); }
    finally { setSubmitting(false); }
  }

  async function recuse(stage: 'primary' | 'appeal') {
    if (!selected) return;
    setSubmitting(true); setError(null); setNotice(null);
    try {
      if (!api.recuseStoreHubTransitionReviewer) throw new Error('Reviewer recusal is unavailable in this Admin build.');
      await api.recuseStoreHubTransitionReviewer({ caseId: selected.case.id, stage });
      const caseId = selected.case.id;
      setNotice('Recusal recorded. The case remains unchanged.');
      await load(); await openCase(caseId);
    } catch (caught) { handleError(caught, 'Could not record reviewer recusal.'); }
    finally { setSubmitting(false); }
  }

  async function loadCloseout() {
    setCloseoutLoading(true); setError(null); setNotice(null); setCloseout(null);
    try {
      if (!api.getStoreHubTransitionCloseout) throw new Error('Reconciliation closeout is unavailable in this Admin build.');
      setCloseout(await api.getStoreHubTransitionCloseout());
    } catch (caught) { handleError(caught, 'Could not build the reconciliation closeout report.'); }
    finally { setCloseoutLoading(false); }
  }

  function downloadCloseout() {
    if (!closeout) return;
    const blob = new Blob([JSON.stringify(closeout, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.download = `store-hub-transition-closeout-${closeout.generatedAt.slice(0, 10)}.json`;
    link.click(); URL.revokeObjectURL(url);
  }

  const activeCase = selected?.case;
  return <div className="view-container">
    <div className="view-header">
      <div><h1 className="view-title">Existing-account transition cases</h1><p>Case review is separate from Store Hub business verification. Decisions record evidence-based outcomes; they do not apply account changes.</p></div>
      <div className="modal-actions">
        {capabilities?.canIntake && <button className="btn btn-secondary" type="button" onClick={() => setShowIntake((value) => !value)}>{showIntake ? 'Close intake' : 'Intake case'}</button>}
        {capabilities?.canIntake && <button className="btn btn-secondary" type="button" onClick={() => void loadCloseout()} disabled={closeoutLoading}>{closeoutLoading ? 'Building report…' : 'Reconciliation closeout'}</button>}
        <button className="btn btn-secondary" type="button" onClick={() => void load()} disabled={loading}>{loading ? 'Refreshing…' : '↻ Refresh'}</button>
      </div>
    </div>
    <div className="alert alert-warning" role="status">Phase C authorization and readiness are required by the server. If either is missing, this workflow remains unavailable. No decision here converts an account.</div>
    {error && <div className="alert alert-danger" role="alert">{error}</div>}
    {notice && <div className="alert alert-success" role="status">{notice}</div>}

    {closeout && <section className="card" aria-labelledby="transition-closeout-title">
      <div className="view-header"><div><h2 id="transition-closeout-title">Reconciliation closeout: {closeout.status}</h2><p>Report {closeout.reportSha256} · generated {closeout.generatedAt}</p></div><div className="modal-actions"><button className="btn btn-secondary" type="button" onClick={downloadCloseout}>Download JSON</button><button className="btn btn-secondary" type="button" onClick={() => setCloseout(null)}>Close report</button></div></div>
      <p>Inventory rows: {closeout.summary.inventoryRows} · in scope: {closeout.summary.inScopeRows} · excluded: {closeout.summary.excludedRows} · cases: {closeout.summary.cases} · settled appeals: {closeout.summary.settledAppeals} · pending appeals: {closeout.summary.pendingAppeals}</p>
      <p>Account unchanged: {String(closeout.accountUnchanged)} · transition applied: {String(closeout.transitionApplied)}</p>
      {closeout.issues.length > 0 && <><h3>Evidence gaps</h3><ul>{closeout.issues.map((issue, index) => <li key={`${issue.code}-${index}`}>{issue.code}{issue.caseKeyHash ? ` · case key hash ${issue.caseKeyHash}` : ''}{issue.keyHash ? ` · key hash ${issue.keyHash}` : ''}</li>)}</ul></>}
    </section>}

    {showIntake && <section className="card" aria-labelledby="transition-intake-title">
      <h2 id="transition-intake-title">Intake a case from the authorized inventory</h2>
      <p>Enter only the inventory row references and opaque evidence IDs. The server verifies that the run, checksum, revisions, and scope match its active written authorization.</p>
      <form onSubmit={(event) => void createCase(event)}>
        <div className="detail-grid">
          {([
            ['datasetId', 'Dataset ID'], ['inventoryRunId', 'Inventory run ID'], ['inventoryQuerySha256', 'Inventory query SHA-256'],
            ['sourceRevision', 'Source revision'], ['schemaRevision', 'Schema revision'], ['scopeReference', 'Authorized scope reference'],
            ['inventoryCaseKey', 'Inventory case key'], ['subjectUserId', 'Restricted account ID'], ['businessId', 'Business ID (optional)'],
          ] as const).map(([key, label]) => <div className="form-group" key={key}>
            <label className="form-label" htmlFor={`transition-intake-${key}`}>{label}</label>
            <input id={`transition-intake-${key}`} className="form-input" value={form[key]} onChange={(event) => setForm((previous) => ({ ...previous, [key]: event.target.value }))} required={key !== 'businessId'} maxLength={key === 'scopeReference' ? 500 : 200} />
          </div>)}
          <div className="form-group"><label className="form-label" htmlFor="transition-intake-relationship">Target relationship</label><select id="transition-intake-relationship" className="form-select" value={form.targetRelationshipType} onChange={(event) => setForm((previous) => ({ ...previous, targetRelationshipType: event.target.value as IntakeForm['targetRelationshipType'] }))}><option>MANAGER</option><option>SELLER</option><option>DELIVERY_WORKER</option></select></div>
          <div className="form-group"><label className="form-label" htmlFor="transition-intake-disposition">Inventory disposition</label><select id="transition-intake-disposition" className="form-select" value={form.inventoryDisposition} onChange={(event) => setForm((previous) => ({ ...previous, inventoryDisposition: event.target.value as IntakeForm['inventoryDisposition'] }))}><option>UNRESOLVED</option><option>BLOCKED_CONFLICT</option><option>ELIGIBLE_AT_CREATION</option><option>REVIEWED_INVITATION_REQUIRED</option><option>REVIEW_REQUIRED_NO_AUTOMATIC_TRANSITION</option></select></div>
          <div className="form-group"><label className="form-label" htmlFor="transition-intake-reasons">Inventory reason codes (comma-separated)</label><input id="transition-intake-reasons" className="form-input" value={form.inventoryReasonCodes} onChange={(event) => setForm((previous) => ({ ...previous, inventoryReasonCodes: event.target.value }))} /></div>
          <div className="form-group"><label className="form-label" htmlFor="transition-intake-evidence">Evidence references (JSON object of arrays)</label><textarea id="transition-intake-evidence" className="form-textarea" rows={4} value={form.evidenceReferencesJson} onChange={(event) => setForm((previous) => ({ ...previous, evidenceReferencesJson: event.target.value }))} required /></div>
        </div>
        <div className="modal-actions"><button className="btn btn-primary" type="submit" disabled={submitting}>{submitting ? 'Recording…' : 'Record case intake'}</button><button className="btn btn-secondary" type="button" onClick={() => setForm(EMPTY_INTAKE)} disabled={submitting}>Clear form</button></div>
      </form>
    </section>}

    <div className="form-group" style={{ maxWidth: 260 }}><label className="form-label" htmlFor="transition-status-filter">Case status</label><select id="transition-status-filter" className="form-select" value={status} onChange={(event) => setStatus(event.target.value)}><option value="">All statuses</option><option>OPEN</option><option>DECIDED</option><option>APPEAL_OPEN</option><option>APPEALED</option><option>CLOSED</option></select></div>
    <div className="table-container"><table className="data-table">
      <thead><tr><th>Case</th><th>Account ref</th><th>Business ref</th><th>Relationship</th><th>Inventory finding</th><th>Primary outcome</th><th>Appeal</th><th>Status</th><th /></tr></thead>
      <tbody>{rows.map((row) => <tr key={row.id}>
        <td>{row.inventory_case_key}</td><td>{row.subject_user_id}</td><td>{field(row.business_id)}</td><td>{row.target_relationship_type}</td>
        <td>{row.inventory_disposition}</td><td>{field(row.primary_outcome)}</td><td>{row.appeal_requested ? field(row.appeal_outcome ?? 'Pending review') : '—'}</td><td>{row.status}</td>
        <td><button className="btn btn-secondary" type="button" onClick={() => void openCase(row.id)}>Open case</button></td>
      </tr>)}{!loading && rows.length === 0 && <tr><td colSpan={9} className="empty-cell">No transition cases are available for this assignment.</td></tr>}</tbody>
    </table></div>

    {activeCase && <section className="card" aria-labelledby="transition-case-detail-title">
      <div className="view-header"><div><h2 id="transition-case-detail-title">Case {activeCase.inventory_case_key}</h2><p>{activeCase.status} · {activeCase.id}</p></div><button type="button" className="btn btn-secondary" onClick={() => setSelected(null)}>Close</button></div>
      <dl className="detail-grid">
        {([
          ['dataset_id', 'Dataset'], ['inventory_run_id', 'Inventory run'], ['inventory_query_sha256', 'Query SHA-256'],
          ['source_revision', 'Source revision'], ['schema_revision', 'Schema revision'], ['scope_reference', 'Scope reference'],
          ['subject_user_id', 'Restricted account ID'], ['business_id', 'Business ID'], ['target_relationship_type', 'Target relationship'],
          ['inventory_disposition', 'Inventory disposition'], ['primary_outcome', 'Primary outcome'], ['primary_reviewer_id', 'Primary reviewer'],
          ['primary_authority_reference', 'Primary reviewer authority'], ['appeal_requested', 'Appeal requested'], ['appeal_reviewer_id', 'Appeal reviewer'],
          ['appeal_outcome', 'Appeal outcome'], ['appeal_rationale', 'Appeal rationale'],
        ] as const).map(([key, label]) => <React.Fragment key={key}><dt>{label}</dt><dd>{field(activeCase[key])}</dd></React.Fragment>)}
      </dl>
      <h3>Primary rationale</h3><p>{field(activeCase.primary_rationale)}</p>
      <h3>Evidence references</h3><pre className="transition-evidence">{JSON.stringify(activeCase.evidence_references, null, 2)}</pre>
      <h3>Inventory reason codes</h3><p>{activeCase.inventory_reason_codes.join(', ') || '—'}</p>
      {activeCase.appeal_requested && <><h3>Appeal reason and evidence references</h3><p>{field(activeCase.appeal_reason)}</p><pre className="transition-evidence">{JSON.stringify(activeCase.appeal_evidence_references, null, 2)}</pre></>}

      {((activeCase.status === 'OPEN' && capabilities?.canDecidePrimary) || (activeCase.status === 'APPEAL_OPEN' && capabilities?.canDecideAppeal)) && <section aria-labelledby="transition-review-actions-title">
        <h3 id="transition-review-actions-title">{activeCase.status === 'OPEN' ? 'Primary decision' : 'Senior appeal decision'}</h3>
        <p>Choose a documented outcome and a fact-based rationale. Confirm the conflict check is clear. Any conflict must be handled by recusal; do not submit a decision.</p>
        <div className="form-group"><label className="form-label" htmlFor="transition-decision-outcome">Outcome</label><select id="transition-decision-outcome" className="form-select" value={outcome} onChange={(event) => setOutcome(event.target.value as StoreHubTransitionOutcome)}>{OUTCOMES.map((item) => <option key={item} value={item}>{item}</option>)}</select></div>
        <div className="form-group"><label className="form-label" htmlFor="transition-decision-rationale">Evidence-based rationale</label><textarea id="transition-decision-rationale" className="form-textarea" rows={4} maxLength={2000} value={rationale} onChange={(event) => setRationale(event.target.value)} /></div>
        <label className="form-label"><input type="checkbox" checked={conflictClear} onChange={(event) => setConflictClear(event.target.checked)} /> I completed the conflict-of-interest check and have no conflict for this case.</label>
        <div className="modal-actions">
          <button className="btn btn-primary" type="button" disabled={submitting || !rationale.trim() || !conflictClear} onClick={() => void decide(activeCase.status === 'OPEN' ? 'primary' : 'appeal')}>{submitting ? 'Recording…' : 'Record decision'}</button>
          <button className="btn btn-secondary" type="button" disabled={submitting} onClick={() => void recuse(activeCase.status === 'OPEN' ? 'primary' : 'appeal')}>Recuse from this review</button>
        </div>
      </section>}

      <h3>Case audit events</h3><ol>{selected.events.map((event, index) => <li key={`${event.event_type}-${event.created_at}-${index}`}><strong>{event.event_type}</strong> · {event.created_at} · actor {event.actor_user_id} · authority {field(event.authority_reference)}</li>)}</ol>
      <p role="note">Case decisions and appeals leave the account, Store Hub relationship, Buyer access, legacy Seller access, and session state unchanged. A later, separately authorized migration step is required to apply any transition.</p>
    </section>}
  </div>;
};
