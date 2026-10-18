import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { AdminApi } from '../../../preload/index';
import type { AdminStoreHubRegistrationDetail, StoreHubRegistrationRecord } from '../../../shared/ipc-contracts';
import { AppError } from '../../../shared/ipc-contracts';

interface Props {
  api: AdminApi;
  onAuthError: () => void;
  onForbidden: (message?: string) => void;
}

type RegistrationFilter = 'REVIEW_QUEUE' | 'VERIFIED' | 'ALL';

function field(row: StoreHubRegistrationRecord | undefined, key: string): string {
  const value = row?.[key];
  return value == null || value === '' ? '—' : String(value);
}

export const StoreHubRegistrationsView: React.FC<Props> = ({ api, onAuthError, onForbidden }) => {
  const [rows, setRows] = useState<StoreHubRegistrationRecord[]>([]);
  const [registrationFilter, setRegistrationFilter] = useState<RegistrationFilter>('REVIEW_QUEUE');
  const [selected, setSelected] = useState<AdminStoreHubRegistrationDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const requestSequence = useRef(0);
  const [openingDocument, setOpeningDocument] = useState<string | null>(null);
  const [decision, setDecision] = useState('UNDER_REVIEW');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [provisioning, setProvisioning] = useState(false);
  const [provisionResult, setProvisionResult] = useState<{ employeeId: string; email: string; expiresAt: string } | null>(null);
  const [reviewingDocId, setReviewingDocId] = useState<string | null>(null);
  const [docStatus, setDocStatus] = useState<'VERIFIED' | 'REJECTED' | 'NEEDS_RESUBMISSION'>('VERIFIED');
  const [docNote, setDocNote] = useState('');
  const [submittingDocReview, setSubmittingDocReview] = useState(false);
  const [deletingDocId, setDeletingDocId] = useState<string | null>(null);
  const [docDeleteReason, setDocDeleteReason] = useState('');
  const [submittingDocDelete, setSubmittingDocDelete] = useState(false);
  const [purgingDocId, setPurgingDocId] = useState<string | null>(null);
  const [purgeReason, setPurgeReason] = useState('');
  const [purgeConfirmation, setPurgeConfirmation] = useState('');
  const [submittingPurge, setSubmittingPurge] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const requestId = ++requestSequence.current;
    setLoading(true);
    setError(null);
    setRows([]);
    try {
      if (!api.listStoreHubRegistrations) throw new Error('Store Hub review is unavailable in this Admin build.');
      const result = await api.listStoreHubRegistrations(
        registrationFilter === 'VERIFIED' ? { status: 'VERIFIED' } : undefined,
      );
      const filteredRows = result.registrations.filter((row) => {
        const status = field(row, 'status').toUpperCase();
        if (registrationFilter === 'REVIEW_QUEUE') return ['PENDING', 'SUBMITTED', 'UNDER_REVIEW', 'NEEDS_RESUBMISSION'].includes(status);
        if (registrationFilter === 'VERIFIED') return status === 'VERIFIED';
        return true;
      });
      if (requestId === requestSequence.current) setRows(filteredRows);
    } catch (caught) {
      if (caught instanceof AppError) {
        if (caught.code === 'AUTH_ERROR') { onAuthError(); return; }
        if (caught.code === 'FORBIDDEN') { onForbidden(caught.message); return; }
      }
      if (requestId === requestSequence.current) setError(caught instanceof Error ? caught.message : 'Could not load Store Hub registrations.');
    } finally {
      if (requestId === requestSequence.current) setLoading(false);
    }
  }, [api, onAuthError, onForbidden, registrationFilter]);

  useEffect(() => { void load(); }, [load]);

  async function open(businessId: string) {
    setError(null);
    try {
      if (!api.getStoreHubRegistration) throw new Error('Store Hub review is unavailable in this Admin build.');
      setSelected(await api.getStoreHubRegistration({ businessId }));
    } catch (caught) {
      if (caught instanceof AppError) {
        if (caught.code === 'AUTH_ERROR') { onAuthError(); return; }
        if (caught.code === 'FORBIDDEN') { onForbidden(caught.message); return; }
      }
      setError(caught instanceof Error ? caught.message : 'Could not load registration details.');
    }
  }

  async function downloadDocument(businessId: string, documentId: string) {
    setOpeningDocument(documentId);
    setError(null);
    try {
      if (!api.downloadStoreHubRegistrationDocument) throw new Error('Store Hub evidence download is unavailable in this Admin build.');
      const file = await api.downloadStoreHubRegistrationDocument({ businessId, documentId });
      const objectUrl = URL.createObjectURL(new Blob([file.bytes], { type: file.contentType }));
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = file.fileName || 'store-hub-evidence';
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch (caught) {
      if (caught instanceof AppError) {
        if (caught.code === 'AUTH_ERROR') { onAuthError(); return; }
        if (caught.code === 'FORBIDDEN') { onForbidden(caught.message); return; }
      }
      setError(caught instanceof Error ? caught.message : 'Could not download the evidence file.');
    } finally {
      setOpeningDocument(null);
    }
  }

  async function submitDecision() {
    if (!registration) return;
    setSubmitting(true);
    setError(null);
    try {
      if (!api.reviewStoreHubRegistration) throw new Error('Store Hub business review is unavailable in this Admin build.');
      await api.reviewStoreHubRegistration({ businessId: field(registration, 'business_id'), status: decision as 'UNDER_REVIEW' | 'VERIFIED' | 'REJECTED' | 'NEEDS_RESUBMISSION' | 'SUSPENDED', reason: reason.trim() || undefined });
      setSelected(null);
      setReason('');
      await load();
    } catch (caught) {
      if (caught instanceof AppError) {
        if (caught.code === 'AUTH_ERROR') { onAuthError(); return; }
        if (caught.code === 'FORBIDDEN') { onForbidden(caught.message); return; }
      }
      setError(caught instanceof Error ? caught.message : 'Could not record the verification decision.');
    } finally {
      setSubmitting(false);
    }
  }

  async function provisionManager() {
    if (!registration) return;
    setProvisioning(true);
    setError(null);
    setProvisionResult(null);
    try {
      if (!api.provisionStoreHubManager) throw new Error('Manager provisioning is unavailable in this Admin build.');
      const result = await api.provisionStoreHubManager({ businessId: field(registration, 'business_id') });
      setProvisionResult({ employeeId: result.employeeId, email: result.email, expiresAt: result.expiresAt });
      await load();
      setSelected(await api.getStoreHubRegistration?.({ businessId: field(registration, 'business_id') }) ?? null);
    } catch (caught) {
      if (caught instanceof AppError) {
        if (caught.code === 'AUTH_ERROR') { onAuthError(); return; }
        if (caught.code === 'FORBIDDEN') { onForbidden(caught.message); return; }
      }
      setError(caught instanceof Error ? caught.message : 'Could not provision the Owner-designated Manager.');
    } finally {
      setProvisioning(false);
    }
  }

  async function submitDocumentReview(businessId: string, documentId: string) {
    setSubmittingDocReview(true);
    setError(null);
    try {
      if (!api.reviewStoreHubDocument) throw new Error('Document review is unavailable in this Admin build.');
      await api.reviewStoreHubDocument({
        businessId,
        documentId,
        status: docStatus,
        reason: docNote.trim() || undefined,
      });
      setReviewingDocId(null);
      setDocNote('');
      await open(businessId);
    } catch (caught) {
      if (caught instanceof AppError) {
        if (caught.code === 'AUTH_ERROR') { onAuthError(); return; }
        if (caught.code === 'FORBIDDEN') { onForbidden(caught.message); return; }
      }
      setError(caught instanceof Error ? caught.message : 'Could not review verification document.');
    } finally {
      setSubmittingDocReview(false);
    }
  }

  async function submitDocumentDelete(businessId: string, documentId: string) {
    if (!docDeleteReason.trim()) return;
    setSubmittingDocDelete(true);
    setError(null);
    try {
      if (!api.deleteStoreHubDocument) throw new Error('Document deletion is unavailable in this Admin build.');
      await api.deleteStoreHubDocument({
        businessId,
        documentId,
        reason: docDeleteReason.trim(),
      });
      setDeletingDocId(null);
      setDocDeleteReason('');
      await open(businessId);
    } catch (caught) {
      if (caught instanceof AppError) {
        if (caught.code === 'AUTH_ERROR') { onAuthError(); return; }
        if (caught.code === 'FORBIDDEN') { onForbidden(caught.message); return; }
      }
      setError(caught instanceof Error ? caught.message : 'Could not remove verification document.');
    } finally {
      setSubmittingDocDelete(false);
    }
  }

  async function submitDocumentPurge(businessId: string, documentId: string) {
    if (!purgeReason.trim() || purgeConfirmation !== 'PERMANENTLY DELETE TEST DOCUMENT') return;
    setSubmittingPurge(true);
    setError(null);
    try {
      if (!api.purgeStoreHubDocument) throw new Error('Permanent document deletion is unavailable in this Admin build.');
      await api.purgeStoreHubDocument({
        businessId,
        documentId,
        reason: purgeReason.trim(),
        confirmation: 'PERMANENTLY DELETE TEST DOCUMENT',
      });
      setPurgingDocId(null);
      setPurgeReason('');
      setPurgeConfirmation('');
      await open(businessId);
    } catch (caught) {
      if (caught instanceof AppError) {
        if (caught.code === 'AUTH_ERROR') { onAuthError(); return; }
        if (caught.code === 'FORBIDDEN') { onForbidden(caught.message); return; }
      }
      setError(caught instanceof Error ? caught.message : 'Could not permanently delete the test document.');
    } finally {
      setSubmittingPurge(false);
    }
  }

  const registration = selected?.registration;
  return (
    <div className="view-container">
      <div className="view-header">
        <div><h1 className="view-title">Store Hub Business Verification</h1><p>Review registered businesses and provision their designated Managers.</p></div>
        <button className="btn btn-secondary" type="button" onClick={() => void load()} disabled={loading}><i className="ti ti-refresh" aria-hidden="true" /> {loading ? 'Refreshing…' : 'Refresh'}</button>
      </div>
      {error && <div className="alert alert-danger" role="alert">{error}</div>}
      <div className="form-group" role="group" aria-label="Business registration list filter" style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
        <button className={`btn ${registrationFilter === 'REVIEW_QUEUE' ? 'btn-primary' : 'btn-secondary'}`} type="button" aria-pressed={registrationFilter === 'REVIEW_QUEUE'} onClick={() => { setSelected(null); setRegistrationFilter('REVIEW_QUEUE'); }}>Review queue</button>
        <button className={`btn ${registrationFilter === 'VERIFIED' ? 'btn-primary' : 'btn-secondary'}`} type="button" aria-pressed={registrationFilter === 'VERIFIED'} onClick={() => { setSelected(null); setRegistrationFilter('VERIFIED'); }}>Verified businesses</button>
        <button className={`btn ${registrationFilter === 'ALL' ? 'btn-primary' : 'btn-secondary'}`} type="button" aria-pressed={registrationFilter === 'ALL'} onClick={() => { setSelected(null); setRegistrationFilter('ALL'); }}>All registrations</button>
      </div>
      <div className="registration-list-context">
        {registrationFilter === 'REVIEW_QUEUE' && <p className="text-muted">Pending, submitted, under-review, and resubmission-needed registrations appear here. After verification, use Verified businesses to check Manager setup or provision the Owner-designated Manager.</p>}
        <span className="workspace-count" aria-live="polite">{loading ? 'Loading registrations…' : `${rows.length.toLocaleString()} ${registrationFilter === 'VERIFIED' ? 'verified ' : ''}registration${rows.length === 1 ? '' : 's'}`}</span>
      </div>
      <div className="table-container">
        <table className="data-table">
          <thead><tr><th>Store</th><th>Legal Owner</th><th>Owner-designated Manager / legacy registrant</th><th>City</th><th>Status</th><th>Submitted</th><th /></tr></thead>
          <tbody>
            {rows.map((row, index) => <tr key={field(row, 'business_id') || index}>
              <td>{field(row, 'display_name')}</td><td>{field(row, 'legal_owner_name')}<br />{field(row, 'legal_owner_email')}<br /><span className="text-sm">Owner email {field(row, 'legal_owner_email_verified_at')==='—'?'not verified':'verified'}</span></td>
              <td>{field(row, 'designated_manager_name') !== '—' ? field(row, 'designated_manager_name') : field(row, 'registrant_name')}<br />Employee ID: {field(row, 'manager_employee_id') !== '—' ? field(row, 'manager_employee_id') : field(row, 'registrant_employee_id')}<br />{field(row, 'designated_manager_email') !== '—' ? field(row, 'designated_manager_email') : field(row, 'registrant_email')}<br /><span className="text-sm">Setup {field(row, 'manager_invitation_status')}</span></td>
              <td>{field(row, 'business_city')}</td><td>{field(row, 'status')}</td><td>{field(row, 'created_at')}</td>
              <td><button className="btn btn-secondary" type="button" onClick={() => void open(field(row, 'business_id'))}>Review details</button></td>
            </tr>)}
            {loading && <tr><td colSpan={7} className="empty-cell">Loading registrations…</td></tr>}
            {!loading && rows.length === 0 && <tr><td colSpan={7} className="empty-cell">{registrationFilter === 'VERIFIED' ? 'No verified Store Hub registrations.' : registrationFilter === 'ALL' ? 'No Store Hub registrations found.' : 'No registrations currently need review.'}</td></tr>}
          </tbody>
        </table>
      </div>
      {registration && <section className="card" aria-labelledby="store-hub-registration-detail-title">
        <h2 id="store-hub-registration-detail-title">{field(registration, 'display_name')}</h2>
        <dl className="detail-grid">
          {['legal_name', 'business_type', 'business_address', 'barangay', 'business_city', 'business_region', 'business_country', 'business_contact_number', 'business_email', 'legal_owner_name', 'legal_owner_email', 'legal_owner_phone', 'legal_owner_email_verified_at', 'designated_manager_name', 'designated_manager_email', 'designated_manager_phone', 'manager_employee_id', 'manager_invitation_status', 'registrant_name', 'registrant_employee_id', 'registrant_email', 'status', 'business_verification_status'].map((key) => <React.Fragment key={key}><dt>{key.replaceAll('_', ' ')}</dt><dd>{field(registration, key)}</dd></React.Fragment>)}
        </dl>
        <h3>Evidence records</h3>
        <ul style={{ listStyle: 'none', paddingLeft: 0 }}>{(selected?.documents ?? []).map((document, index) => {
          const docId = field(document, 'id');
          const isReviewing = reviewingDocId === docId;
          const isDeleting = deletingDocId === docId;
          const isPurging = purgingDocId === docId;
          const isDeleted = field(document, 'status').toUpperCase() === 'DELETED';
          const purgeStatus = field(document, 'purge_status').toUpperCase();
          return (
            <li key={docId || index} style={{ marginBottom: '14px', padding: '12px', background: 'var(--bg-secondary)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-color)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                <div>
                  <strong>{field(document, 'document_type')}</strong> · {field(document, 'file_name')} · Status: <span className="model-a-badge">{field(document, 'status')}</span>
                  {isDeleted && <div className="text-muted text-sm">Permanent deletion: {purgeStatus === '—' ? 'NOT_REQUESTED' : purgeStatus}</div>}
                  {field(document, 'rejection_note') !== '—' && (
                    <div style={{ color: 'var(--accent-red)', fontSize: '0.8rem', marginTop: '2px' }}>
                      Note: {field(document, 'rejection_note')}
                    </div>
                  )}
                  {field(document, 'reviewed_at') !== '—' && (
                    <div className="text-muted text-sm">
                      Reviewed: {field(document, 'reviewed_at')}
                    </div>
                  )}
                </div>
                <div style={{ display: 'flex', gap: '6px' }}>
                  {!isDeleted && <>
                  <button className="btn btn-secondary" type="button" disabled={openingDocument === docId} onClick={() => void downloadDocument(field(registration, 'business_id'), docId)}>
                    {openingDocument === docId ? 'Downloading…' : 'Download evidence'}
                  </button>
                  <button className="btn btn-secondary" type="button" onClick={() => { setReviewingDocId(isReviewing ? null : docId); setDeletingDocId(null); }}>
                    {isReviewing ? 'Cancel Review' : 'Review'}
                  </button>
                  <button className="btn btn-secondary" type="button" style={{ color: 'var(--accent-red)' }} onClick={() => { setDeletingDocId(isDeleting ? null : docId); setReviewingDocId(null); }}>
                    {isDeleting ? 'Cancel Remove' : 'Remove from active review'}
                  </button>
                  </>}
                  {isDeleted && purgeStatus !== 'PURGED' && <button className="btn btn-danger" type="button" onClick={() => { setPurgingDocId(isPurging ? null : docId); setPurgeReason(''); setPurgeConfirmation(''); }}>
                    {isPurging ? 'Cancel permanent deletion' : purgeStatus === 'FAILED' || purgeStatus === 'PENDING' ? 'Retry permanent deletion' : 'Permanently delete test file'}
                  </button>}
                </div>
              </div>

              {isReviewing && (
                <div style={{ marginTop: '10px', paddingTop: '10px', borderTop: '1px solid var(--border-color)' }}>
                  <div style={{ display: 'flex', gap: '10px', alignItems: 'center', marginBottom: '8px' }}>
                    <label className="form-label" style={{ margin: 0 }}>Review Status:</label>
                    <select className="form-select" style={{ width: 'auto' }} value={docStatus} onChange={(e) => setDocStatus(e.target.value as 'VERIFIED' | 'REJECTED' | 'NEEDS_RESUBMISSION')}>
                      <option value="VERIFIED">Verified</option>
                      <option value="NEEDS_RESUBMISSION">Needs Resubmission</option>
                      <option value="REJECTED">Rejected</option>
                    </select>
                  </div>
                  <div style={{ marginBottom: '8px' }}>
                    <input className="form-input" type="text" placeholder="Review note or rejection reason (required for reject/resubmission)" value={docNote} onChange={(e) => setDocNote(e.target.value)} maxLength={500} />
                  </div>
                  <button className="btn btn-primary" type="button" disabled={submittingDocReview || (docStatus !== 'VERIFIED' && !docNote.trim())} onClick={() => void submitDocumentReview(field(registration, 'business_id'), docId)}>
                    {submittingDocReview ? 'Saving…' : 'Save Document Decision'}
                  </button>
                </div>
              )}

              {!isDeleted && isDeleting && (
                <div style={{ marginTop: '10px', paddingTop: '10px', borderTop: '1px solid var(--border-color)' }}>
                  <p className="text-muted text-sm">
                    This removes the document from active review. The private file remains stored until separately purged.
                  </p>
                  <div style={{ marginBottom: '8px' }}>
                    <input className="form-input" type="text" placeholder="Reason for removing it from active review (required)" value={docDeleteReason} onChange={(e) => setDocDeleteReason(e.target.value)} maxLength={500} />
                  </div>
                  <button className="btn btn-danger" type="button" disabled={submittingDocDelete || !docDeleteReason.trim()} onClick={() => void submitDocumentDelete(field(registration, 'business_id'), docId)}>
                    {submittingDocDelete ? 'Removing…' : 'Remove from active review'}
                  </button>
                </div>
              )}
              {isDeleted && purgeStatus === 'PURGED' && <p className="text-muted text-sm">The private file was permanently deleted. The minimal audit tombstone remains.</p>}
              {isDeleted && isPurging && purgeStatus !== 'PURGED' && <div style={{ marginTop: '10px', paddingTop: '10px', borderTop: '1px solid var(--border-color)' }}>
                <div className="alert alert-danger" role="alert">Irreversible: permanently deletes the private file object. Use only for documents you have confirmed are synthetic test uploads. The database tombstone and audit events remain.</div>
                <label className="form-label" htmlFor={`purge-reason-${docId}`}>Test purge reason</label>
                <input id={`purge-reason-${docId}`} className="form-input" type="text" value={purgeReason} onChange={(event) => setPurgeReason(event.target.value)} maxLength={500} />
                <label className="form-label" htmlFor={`purge-confirmation-${docId}`}>Type PERMANENTLY DELETE TEST DOCUMENT</label>
                <input id={`purge-confirmation-${docId}`} className="form-input" type="text" value={purgeConfirmation} onChange={(event) => setPurgeConfirmation(event.target.value)} autoComplete="off" />
                <button className="btn btn-danger" type="button" disabled={submittingPurge || !purgeReason.trim() || purgeConfirmation !== 'PERMANENTLY DELETE TEST DOCUMENT'} onClick={() => void submitDocumentPurge(field(registration, 'business_id'), docId)}>
                  {submittingPurge ? 'Deleting private file…' : 'Confirm permanent deletion'}
                </button>
              </div>}
            </li>
          );
        })}</ul>
        <p>Evidence downloads are served through the authenticated Admin API and are not retained by this view.</p>
        {field(registration, 'status').toUpperCase() === 'VERIFIED' && field(registration, 'legal_owner_email_verified_at') !== '—' && !['PENDING', 'REDEEMED'].includes(field(registration, 'manager_invitation_status').toUpperCase()) && <div className="form-group">
          <h3>Provision Owner-designated Manager</h3>
          <p>Creates a one-time setup invitation for the verified business’s designated Manager. The Manager receives an Employee ID and sets their own password after opening the setup email.</p>
          <button className="btn btn-primary" type="button" disabled={provisioning} onClick={() => void provisionManager()}>{provisioning ? 'Provisioning…' : 'Provision Manager account'}</button>
          {provisionResult && <p role="status">Manager setup sent to {provisionResult.email}. Employee ID: {provisionResult.employeeId}. Expires: {provisionResult.expiresAt}.</p>}
        </div>}
        <div className="form-group">
          <label className="form-label" htmlFor="store-hub-business-review-decision">Verification decision</label>
          <select id="store-hub-business-review-decision" className="form-select" value={decision} onChange={(event) => setDecision(event.target.value)}>
            <option value="UNDER_REVIEW">Mark under review</option><option value="VERIFIED">Verify business</option>
            <option value="NEEDS_RESUBMISSION">Request resubmission</option><option value="REJECTED">Reject</option><option value="SUSPENDED">Suspend</option>
          </select>
          <label className="form-label" htmlFor="store-hub-business-review-reason">Reason {decision === 'VERIFIED' || decision === 'UNDER_REVIEW' ? '(optional)' : '(required)'}</label>
          <textarea id="store-hub-business-review-reason" className="form-textarea" rows={3} value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} />
          <button className="btn btn-primary" type="button" disabled={submitting || (decision !== 'VERIFIED' && decision !== 'UNDER_REVIEW' && !reason.trim())} onClick={() => void submitDecision()}>{submitting ? 'Saving…' : 'Record business verification decision'}</button>
        </div>
      </section>}
    </div>
  );
};
