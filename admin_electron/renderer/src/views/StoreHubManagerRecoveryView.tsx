import React, { useCallback, useEffect, useState } from 'react';
import type { AdminApi } from '../../../preload/index';
import type {
  AdminUser,
  AdminStoreHubRecoveryCaseDetail,
  StoreHubRecoveryCaseRecord,
} from '../../../shared/ipc-contracts';
import { AppError } from '../../../shared/ipc-contracts';

interface Props {
  api: AdminApi;
  user: AdminUser;
  onAuthError: () => void;
  onForbidden: (message?: string) => void;
}

function field(row: Record<string, unknown> | undefined, key: string): string {
  const value = row?.[key];
  return value == null || value === '' ? '—' : String(value);
}

export const StoreHubManagerRecoveryView: React.FC<Props> = ({
  api,
  user,
  onAuthError,
  onForbidden,
}) => {
  const [cases, setCases] = useState<StoreHubRecoveryCaseRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('OPEN');
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [detail, setDetail] = useState<AdminStoreHubRecoveryCaseDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [decisionAction, setDecisionAction] = useState<'APPROVED' | 'REJECTED'>('APPROVED');
  const [decisionReason, setDecisionReason] = useState('');
  const [submittingDecision, setSubmittingDecision] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Modal for opening an Admin-verified recovery case
  const [showOpenModal, setShowOpenModal] = useState(false);
  const [openBusinessId, setOpenBusinessId] = useState('');
  const [openManagerUserId, setOpenManagerUserId] = useState('');
  const [openProofReference, setOpenProofReference] = useState('');
  const [submittingOpen, setSubmittingOpen] = useState(false);

  const loadCases = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (!api.listStoreHubRecoveryCases) {
        throw new Error('Manager recovery review is unavailable in this Admin build.');
      }
      const query = statusFilter === 'ALL'
        ? undefined
        : { status: statusFilter as 'OPEN' | 'APPROVED' | 'REJECTED' | 'CANCELLED' };
      const result = await api.listStoreHubRecoveryCases(query);
      setCases(result.cases || []);
    } catch (caught) {
      if (caught instanceof AppError) {
        if (caught.code === 'AUTH_ERROR') { onAuthError(); return; }
        if (caught.code === 'FORBIDDEN') { onForbidden(caught.message); return; }
      }
      setError(caught instanceof Error ? caught.message : 'Could not load recovery cases.');
    } finally {
      setLoading(false);
    }
  }, [api, statusFilter, onAuthError, onForbidden]);

  useEffect(() => {
    void loadCases();
  }, [loadCases]);

  const loadCaseDetail = useCallback(async (caseId: string) => {
    setSelectedCaseId(caseId);
    setLoadingDetail(true);
    setError(null);
    setSuccessMsg(null);
    try {
      if (!api.getStoreHubRecoveryCase) {
        throw new Error('Recovery case detail is unavailable in this Admin build.');
      }
      const result = await api.getStoreHubRecoveryCase({ caseId });
      setDetail(result);
      setDecisionReason('');
    } catch (caught) {
      if (caught instanceof AppError) {
        if (caught.code === 'AUTH_ERROR') { onAuthError(); return; }
        if (caught.code === 'FORBIDDEN') { onForbidden(caught.message); return; }
      }
      setError(caught instanceof Error ? caught.message : 'Could not load case details.');
      setDetail(null);
    } finally {
      setLoadingDetail(false);
    }
  }, [api, onAuthError, onForbidden]);

  async function handleDecisionSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedCaseId || !decisionReason.trim()) return;
    setSubmittingDecision(true);
    setError(null);
    setSuccessMsg(null);
    try {
      if (!api.decideStoreHubRecoveryCase) {
        throw new Error('Recovery decision is unavailable in this Admin build.');
      }
      const result = await api.decideStoreHubRecoveryCase({
        caseId: selectedCaseId,
        status: decisionAction,
        reason: decisionReason.trim(),
      });
      setSuccessMsg(result.status === 'APPROVED'
        ? 'Recovery case approved. The Manager relationship transfer was finalized.'
        : `Recovery case marked as ${result.status}. No Manager relationship transfer was performed.`);
      await loadCaseDetail(selectedCaseId);
      await loadCases();
    } catch (caught) {
      if (caught instanceof AppError) {
        if (caught.code === 'AUTH_ERROR') { onAuthError(); return; }
        if (caught.code === 'FORBIDDEN') { onForbidden(caught.message); return; }
      }
      setError(caught instanceof Error ? caught.message : 'Could not record recovery decision.');
    } finally {
      setSubmittingDecision(false);
    }
  }

  async function handleOpenAdminRecovery(e: React.FormEvent) {
    e.preventDefault();
    if (!openBusinessId.trim() || !openManagerUserId.trim() || !openProofReference.trim()) return;
    setSubmittingOpen(true);
    setError(null);
    try {
      if (!api.openAdminStoreHubRecoveryCase) {
        throw new Error('Initiating admin recovery is unavailable in this Admin build.');
      }
      const result = await api.openAdminStoreHubRecoveryCase({
        businessId: openBusinessId.trim(),
        requestedManagerUserId: openManagerUserId.trim(),
        proofReference: openProofReference.trim(),
      });
      setShowOpenModal(false);
      setOpenBusinessId('');
      setOpenManagerUserId('');
      setOpenProofReference('');
      setSuccessMsg(`Admin recovery case ${result.id} created successfully.`);
      await loadCases();
      await loadCaseDetail(result.id);
    } catch (caught) {
      if (caught instanceof AppError) {
        if (caught.code === 'AUTH_ERROR') { onAuthError(); return; }
        if (caught.code === 'FORBIDDEN') { onForbidden(caught.message); return; }
      }
      setError(caught instanceof Error ? caught.message : 'Could not create recovery case.');
    } finally {
      setSubmittingOpen(false);
    }
  }

  const selectedCase = detail?.case;
  const conflict = detail?.conflict;

  return (
    <div className="view-container admin-workspace">
      <div className="view-header">
        <div>
          <p className="workspace-eyebrow">TRUST, SAFETY &amp; RESOLUTION</p>
          <h1 className="view-title">Store Hub Manager Recovery Cases</h1>
          <p className="text-muted">
            Governed by Trust, Safety &amp; Resolution. Adjudicates Store Hub designated Manager transfer when an Owner issues recovery credentials or provides verified identity evidence.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            className="btn btn-secondary"
            type="button"
            onClick={() => void loadCases()}
            disabled={loading}
          >
            ↻ Refresh Queue
          </button>
          <button
            className="btn btn-primary"
            type="button"
            onClick={() => setShowOpenModal(true)}
          >
            + Intake Admin-Verified Case
          </button>
        </div>
      </div>

      <section className="workspace-stat-grid" aria-label="Manager recovery cases matching the selected filter">
        <article className="workspace-stat workspace-stat--icon"><span className="workspace-stat-icon" aria-hidden="true"><i className="ti ti-folder" /></span><span className="workspace-stat-label">Cases in current view</span><strong className="workspace-stat-value">{cases.length.toLocaleString()}</strong></article>
        <article className="workspace-stat workspace-stat--icon workspace-stat--warning"><span className="workspace-stat-icon" aria-hidden="true"><i className="ti ti-clock" /></span><span className="workspace-stat-label">Open in current view</span><strong className="workspace-stat-value">{cases.filter((item) => item.status === 'OPEN').length.toLocaleString()}</strong></article>
        <article className="workspace-stat workspace-stat--icon workspace-stat--success"><span className="workspace-stat-icon" aria-hidden="true"><i className="ti ti-circle-check" /></span><span className="workspace-stat-label">Approved in current view</span><strong className="workspace-stat-value">{cases.filter((item) => item.status === 'APPROVED').length.toLocaleString()}</strong></article>
        <article className="workspace-stat workspace-stat--icon workspace-stat--subtle"><span className="workspace-stat-icon" aria-hidden="true"><i className="ti ti-filter" /></span><span className="workspace-stat-label">Status filter</span><strong className="workspace-stat-value workspace-stat-value--text">{statusFilter}</strong></article>
      </section>

      {error && <div className="alert alert-danger" role="alert">{error}</div>}
      {successMsg && <div className="alert alert-success" role="status">{successMsg}</div>}

      {/* Filter Toolbar */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '14px' }}>
        <label htmlFor="recovery-status-filter" style={{ fontWeight: 600, fontSize: '0.85rem' }}>
          Queue Status:
        </label>
        <select
          id="recovery-status-filter"
          className="form-select"
          style={{ width: 'auto', minWidth: '160px' }}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="ALL">All Cases</option>
          <option value="OPEN">Open (Pending Review)</option>
          <option value="APPROVED">Approved (Transferred)</option>
          <option value="REJECTED">Rejected</option>
          <option value="CANCELLED">Cancelled</option>
        </select>
        <span className="text-muted text-sm">
          Showing {cases.length} case{cases.length === 1 ? '' : 's'}
        </span>
      </div>

      {/* Cases Queue Table */}
      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>Case ID / Created</th>
              <th>Business</th>
              <th>Authorization Path</th>
              <th>Replacement Manager Candidate</th>
              <th>Current Active Manager</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {cases.map((c) => {
              const isSelected = selectedCaseId === c.id;
              return (
                <tr
                  key={c.id}
                  style={isSelected ? { backgroundColor: 'var(--bg-card-hover)' } : undefined}
                >
                  <td>
                    <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>
                      {c.id.slice(0, 8)}…
                    </span>
                    <br />
                    <span className="text-muted text-sm">{field(c as unknown as Record<string, unknown>, 'created_at')}</span>
                  </td>
                  <td>
                    <strong>{field(c as unknown as Record<string, unknown>, 'display_name')}</strong>
                    <br />
                    <span className="text-muted text-sm">{c.business_id.slice(0, 8)}…</span>
                  </td>
                  <td>
                    <span
                      className={`model-a-badge ${
                        c.authorization_path === 'OWNER_CODE' ? '' : 'nav-item-badge--active'
                      }`}
                      style={{ fontSize: '0.72rem' }}
                    >
                      {c.authorization_path === 'OWNER_CODE'
                        ? '🔑 Verified Owner Code'
                        : '🛡 Admin Verified Proof'}
                    </span>
                  </td>
                  <td>
                    {c.requested_manager_name ? <strong>{c.requested_manager_name}<br /></strong> : null}
                    <span>{c.requested_manager_email}</span>
                  </td>
                  <td>
                    {c.current_manager_name ? <strong>{c.current_manager_name}<br /></strong> : null}
                    <span>{c.current_manager_email || '—'}</span>
                  </td>
                  <td>
                    <span
                      style={{
                        padding: '3px 8px',
                        borderRadius: 'var(--radius-pill)',
                        fontSize: '0.75rem',
                        fontWeight: 600,
                        backgroundColor:
                          c.status === 'OPEN'
                            ? 'rgba(212, 136, 58, 0.2)'
                            : c.status === 'APPROVED'
                            ? 'rgba(46, 204, 138, 0.2)'
                            : 'rgba(201, 69, 69, 0.2)',
                        color:
                          c.status === 'OPEN'
                            ? 'var(--accent-amber)'
                            : c.status === 'APPROVED'
                            ? 'var(--accent-green)'
                            : 'var(--accent-red)',
                      }}
                    >
                      {c.status}
                    </span>
                  </td>
                  <td>
                    <button
                      className="btn btn-secondary"
                      type="button"
                      style={{ padding: '4px 10px', fontSize: '0.8rem' }}
                      onClick={() => void loadCaseDetail(c.id)}
                    >
                      {isSelected ? 'Viewing' : 'Inspect Case'}
                    </button>
                  </td>
                </tr>
              );
            })}
            {!loading && cases.length === 0 && (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: '32px' }}>
                  No recovery cases found for status &ldquo;{statusFilter}&rdquo;.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Case Details Drawer / Card */}
      {selectedCase && (
        <section
          className="card"
          style={{ marginTop: '24px' }}
          aria-labelledby="recovery-case-detail-title"
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
              borderBottom: '1px solid var(--border-color)',
              paddingBottom: '14px',
              marginBottom: '16px',
            }}
          >
            <div>
              <h2 id="recovery-case-detail-title" style={{ fontSize: '1.25rem', marginBottom: '4px' }}>
                Case Docket: {field(selectedCase as unknown as Record<string, unknown>, 'display_name')} (ID: {selectedCase.id})
              </h2>
              <p className="text-muted text-sm">
                Initiated: {selectedCase.created_at} · Status: <strong>{selectedCase.status}</strong>
              </p>
            </div>
            <button
              className="btn btn-secondary"
              type="button"
              onClick={() => setSelectedCaseId(null)}
            >
              ✕ Close Detail
            </button>
          </div>

          {loadingDetail && <p>Loading docket details…</p>}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '20px' }}>
            {/* Business & Legal Owner Details */}
            <div className="card" style={{ background: 'var(--bg-secondary)', margin: 0 }}>
              <h3 style={{ fontSize: '0.95rem', marginBottom: '10px', color: 'var(--text-main)' }}>
                🏢 Business &amp; Legal Owner Record
              </h3>
              <dl className="detail-grid">
                <dt>Business Legal Name</dt>
                <dd>{field(selectedCase as unknown as Record<string, unknown>, 'legal_name')}</dd>
                <dt>Business Type</dt>
                <dd>{field(selectedCase as unknown as Record<string, unknown>, 'business_type')}</dd>
                <dt>Business Address</dt>
                <dd>
                  {field(selectedCase as unknown as Record<string, unknown>, 'business_address')},{' '}
                  {field(selectedCase as unknown as Record<string, unknown>, 'business_city')}
                </dd>
                <dt>Business Verification</dt>
                <dd>{field(selectedCase as unknown as Record<string, unknown>, 'business_verification_status')}</dd>
                <dt>Legal Owner Name</dt>
                <dd>{field(selectedCase as unknown as Record<string, unknown>, 'legal_owner_name')}</dd>
                <dt>Legal Owner Email</dt>
                <dd>{field(selectedCase as unknown as Record<string, unknown>, 'legal_owner_email')}</dd>
                <dt>Owner Email Verified</dt>
                <dd>{field(selectedCase as unknown as Record<string, unknown>, 'legal_owner_email_verified_at')}</dd>
              </dl>
              <div
                style={{
                  marginTop: '10px',
                  padding: '8px 12px',
                  background: 'rgba(79, 126, 245, 0.08)',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid rgba(79, 126, 245, 0.2)',
                  fontSize: '0.75rem',
                }}
              >
                ℹ <strong>Store Hub Governance Rule:</strong> The legal Owner has no Store Hub operating account and cannot directly sign in, create operating managers, or transfer business relationships. Manager changes require Trust &amp; Safety case adjudication.
              </div>
            </div>

            {/* Workforce Transfer Details */}
            <div className="card" style={{ background: 'var(--bg-secondary)', margin: 0 }}>
              <h3 style={{ fontSize: '0.95rem', marginBottom: '10px', color: 'var(--text-main)' }}>
                🔄 Workforce &amp; Manager Transfer
              </h3>
              <dl className="detail-grid">
                <dt>Authorization Path</dt>
                <dd>
                  <strong>{selectedCase.authorization_path}</strong>
                  {selectedCase.proof_reference && (
                    <div style={{ marginTop: '4px', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                      Proof: {selectedCase.proof_reference}
                    </div>
                  )}
                </dd>
                <dt>Replacement Manager</dt>
                <dd>
                  <strong>{selectedCase.requested_manager_name || '—'}</strong><br />
                  {selectedCase.requested_manager_email}<br />
                  <span className="text-sm">User ID: {selectedCase.requested_manager_user_id}</span>
                </dd>
                <dt>Current Active Manager</dt>
                <dd>
                  {selectedCase.current_manager_name ? (
                    <>
                      <strong>{selectedCase.current_manager_name}</strong><br />
                      {selectedCase.current_manager_email}<br />
                      <span className="text-sm">User ID: {selectedCase.current_manager_user_id}</span>
                    </>
                  ) : (
                    <span className="text-muted">No currently active Store Hub Manager relationship</span>
                  )}
                </dd>
                {selectedCase.decided_by && (
                  <>
                    <dt>Decided By</dt>
                    <dd>{selectedCase.decided_by_name || selectedCase.decided_by_email || selectedCase.decided_by}</dd>
                    <dt>Decided At</dt>
                    <dd>{selectedCase.decided_at}</dd>
                    <dt>Decision Rationale</dt>
                    <dd>{selectedCase.decision_reason}</dd>
                  </>
                )}
              </dl>
            </div>
          </div>

          {/* Reviewer Separation & Conflict of Interest Assessment */}
          <div
            style={{
              marginTop: '20px',
              padding: '16px',
              borderRadius: 'var(--radius-md)',
              border: `1px solid ${
                conflict?.hasConflict ? 'var(--accent-red)' : 'var(--border-highlight)'
              }`,
              background: conflict?.hasConflict
                ? 'rgba(201, 69, 69, 0.08)'
                : 'rgba(13, 20, 34, 0.6)',
            }}
          >
            <h3 style={{ fontSize: '0.95rem', marginBottom: '8px' }}>
              🛡 Separation of Duties &amp; Reviewer Conflict Assessment
            </h3>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '10px' }}>
              Reviewing as: <strong>{user.name}</strong> ({user.email})
            </div>
            <ul style={{ listStyle: 'none', paddingLeft: 0, fontSize: '0.82rem', lineHeight: 1.8 }}>
              <li>
                {conflict?.isBusinessReviewer ? (
                  <span style={{ color: 'var(--accent-red)', fontWeight: 600 }}>
                    ✕ CONFLICT: You reviewed/verified this business&rsquo;s registration. Separation-of-duties forbids business verification reviewers from adjudicating Manager recovery.
                  </span>
                ) : (
                  <span style={{ color: 'var(--accent-green)' }}>
                    ✓ Independent from business registration reviewer ({selectedCase.registration_reviewed_by ? `Admin ${selectedCase.registration_reviewed_by.slice(0, 8)}…` : 'None'})
                  </span>
                )}
              </li>
              <li>
                {conflict?.isOpener ? (
                  <span style={{ color: 'var(--accent-red)', fontWeight: 600 }}>
                    ✕ CONFLICT: You opened this recovery case. The case opener cannot adjudicate the outcome.
                  </span>
                ) : (
                  <span style={{ color: 'var(--accent-green)' }}>
                    ✓ Independent from case intake opener ({selectedCase.opened_by_user_id ? `Admin ${selectedCase.opened_by_user_id.slice(0, 8)}…` : 'Self-serve Owner credential'})
                  </span>
                )}
              </li>
              <li>
                {conflict?.isTargetManager ? (
                  <span style={{ color: 'var(--accent-red)', fontWeight: 600 }}>
                    ✕ CONFLICT: You are designated as the replacement Manager candidate. Self-designation is prohibited.
                  </span>
                ) : (
                  <span style={{ color: 'var(--accent-green)' }}>
                    ✓ You are not the replacement Manager candidate
                  </span>
                )}
              </li>
            </ul>

            {conflict?.hasConflict ? (
              <div
                style={{
                  marginTop: '10px',
                  color: 'var(--accent-red)',
                  fontWeight: 600,
                  fontSize: '0.82rem',
                }}
              >
                🚫 You have an active conflict of interest on this case. Adjudication controls are disabled. Another authorized Trust, Safety &amp; Resolution team member must review this case.
              </div>
            ) : selectedCase.status === 'OPEN' ? (
              <div
                style={{
                  marginTop: '10px',
                  color: 'var(--accent-green)',
                  fontWeight: 600,
                  fontSize: '0.82rem',
                }}
              >
                ✓ Conflict checks clear. You are authorized to record the adjudication decision for this case.
              </div>
            ) : null}
          </div>

          {/* Adjudication Decision Form (OPEN cases only) */}
          {selectedCase.status === 'OPEN' && (
            <form onSubmit={handleDecisionSubmit} style={{ marginTop: '20px' }}>
              <div className="card" style={{ background: 'var(--bg-secondary)', margin: 0 }}>
                <h3 style={{ fontSize: '0.95rem', marginBottom: '12px' }}>
                  ⚖ Adjudicate Recovery Case
                </h3>

                <div className="form-group" style={{ marginBottom: '14px' }}>
                  <label className="form-label" htmlFor="recovery-decision-action">
                    Adjudication Outcome
                  </label>
                  <select
                    id="recovery-decision-action"
                    className="form-select"
                    value={decisionAction}
                    onChange={(e) => setDecisionAction(e.target.value as 'APPROVED' | 'REJECTED')}
                    disabled={Boolean(conflict?.hasConflict) || submittingDecision}
                  >
                    <option value="APPROVED">Approve Transfer &amp; Revoke Prior Manager</option>
                    <option value="REJECTED">Reject Recovery Request</option>
                  </select>
                </div>

                <div className="form-group" style={{ marginBottom: '14px' }}>
                  <label className="form-label" htmlFor="recovery-decision-reason">
                    Decision Rationale (Required)
                  </label>
                  <textarea
                    id="recovery-decision-reason"
                    className="form-textarea"
                    rows={3}
                    placeholder="Document evidence verification notes, Owner confirmation, and rationale for this decision…"
                    value={decisionReason}
                    onChange={(e) => setDecisionReason(e.target.value)}
                    disabled={Boolean(conflict?.hasConflict) || submittingDecision}
                    required
                    maxLength={1000}
                  />
                  <span className="text-muted text-sm">
                    {1000 - decisionReason.length} characters remaining.
                  </span>
                </div>

                {decisionAction === 'APPROVED' && (
                  <div
                    style={{
                      padding: '10px 14px',
                      background: 'rgba(46, 204, 138, 0.08)',
                      borderRadius: 'var(--radius-sm)',
                      border: '1px solid rgba(46, 204, 138, 0.2)',
                      fontSize: '0.78rem',
                      marginBottom: '14px',
                    }}
                  >
                    <strong>Atomic Action on Approval:</strong>
                    <ul style={{ paddingLeft: '18px', marginTop: '4px' }}>
                      <li>Revokes previous Manager relationship membership for this business.</li>
                      <li>Invalidates active sessions of previous and new managers via token version increment.</li>
                      <li>Revokes pending setup invitations and active recovery credentials for this business.</li>
                      <li>Ensures replacement manager has role <code>store_hub</code> and an allocated Employee ID.</li>
                      <li>Records append-only audit event with request and reviewer correlation.</li>
                    </ul>
                  </div>
                )}

                <button
                  type="submit"
                  className={`btn ${decisionAction === 'APPROVED' ? 'btn-primary' : 'btn-danger'}`}
                  disabled={Boolean(conflict?.hasConflict) || !decisionReason.trim() || submittingDecision}
                >
                  {submittingDecision
                    ? 'Recording Decision…'
                    : decisionAction === 'APPROVED'
                    ? 'Confirm & Transfer Management'
                    : 'Confirm Rejection'}
                </button>
              </div>
            </form>
          )}

          {/* Audit Events Timeline */}
          {selectedCase.events && selectedCase.events.length > 0 && (
            <div style={{ marginTop: '24px' }}>
              <h3 style={{ fontSize: '0.95rem', marginBottom: '12px' }}>
                📜 Docket Event History (Append-Only Audit Trail)
              </h3>
              <div className="table-container">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Timestamp</th>
                      <th>Action</th>
                      <th>Actor</th>
                      <th>Reason / Note</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedCase.events.map((evt) => (
                      <tr key={evt.id}>
                        <td style={{ whiteSpace: 'nowrap', fontSize: '0.8rem' }}>{evt.created_at}</td>
                        <td>
                          <code style={{ fontSize: '0.78rem' }}>{evt.action}</code>
                        </td>
                        <td style={{ fontSize: '0.8rem' }}>
                          {evt.actor_user_id ? `${evt.actor_user_id.slice(0, 8)}…` : 'System / Owner'}
                        </td>
                        <td style={{ fontSize: '0.82rem' }}>{evt.reason || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Modal: Intake Admin-Verified Case */}
      {showOpenModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="intake-modal-title"
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'var(--bg-modal-overlay)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
          }}
        >
          <div
            className="card"
            style={{
              width: '560px',
              maxWidth: '92vw',
              background: 'var(--bg-card)',
              border: '1px solid var(--border-highlight)',
              boxShadow: 'var(--shadow-modal)',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '16px',
              }}
            >
              <h2 id="intake-modal-title" style={{ fontSize: '1.15rem' }}>
                Intake Admin-Verified Recovery Case
              </h2>
              <button
                className="btn btn-secondary"
                type="button"
                onClick={() => setShowOpenModal(false)}
                disabled={submittingOpen}
              >
                ✕
              </button>
            </div>
            <p className="text-muted text-sm" style={{ marginBottom: '16px' }}>
              Used when the verified legal Owner cannot access the automated recovery code. A verifiable case docket or signed physical proof reference is strictly required.
            </p>

            <form onSubmit={handleOpenAdminRecovery}>
              <div className="form-group" style={{ marginBottom: '12px' }}>
                <label className="form-label" htmlFor="intake-business-id">
                  Target Business ID (UUID)
                </label>
                <input
                  id="intake-business-id"
                  className="form-input"
                  type="text"
                  placeholder="e.g. 550e8400-e29b-41d4-a716-446655440000"
                  value={openBusinessId}
                  onChange={(e) => setOpenBusinessId(e.target.value)}
                  required
                />
              </div>

              <div className="form-group" style={{ marginBottom: '12px' }}>
                <label className="form-label" htmlFor="intake-manager-id">
                  Replacement Manager User ID (UUID)
                </label>
                <input
                  id="intake-manager-id"
                  className="form-input"
                  type="text"
                  placeholder="Active Home Essential & Tools Admin Portal user ID to become Manager"
                  value={openManagerUserId}
                  onChange={(e) => setOpenManagerUserId(e.target.value)}
                  required
                />
              </div>

              <div className="form-group" style={{ marginBottom: '16px' }}>
                <label className="form-label" htmlFor="intake-proof-ref">
                  Legal Owner Proof / Case Docket Reference (Required)
                </label>
                <textarea
                  id="intake-proof-ref"
                  className="form-textarea"
                  rows={3}
                  placeholder="Reference verified government identity records, physical notary confirmation, or escalated docket ID…"
                  value={openProofReference}
                  onChange={(e) => setOpenProofReference(e.target.value)}
                  required
                  maxLength={500}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowOpenModal(false)}
                  disabled={submittingOpen}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={
                    submittingOpen ||
                    !openBusinessId.trim() ||
                    !openManagerUserId.trim() ||
                    !openProofReference.trim()
                  }
                >
                  {submittingOpen ? 'Opening Case…' : 'Open Case for Review'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
