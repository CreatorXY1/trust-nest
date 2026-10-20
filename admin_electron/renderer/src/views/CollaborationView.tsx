import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AdminApi,
} from '../../../preload/index';
import type { AdminUser, CaseDocketDto, CaseType, MerchantBusinessLookupDto, OperationalTeam, RfiDto, RfiPriority } from '../../../shared/ipc-contracts';
import { AppError, OPERATIONAL_TEAMS } from '../../../shared/ipc-contracts';
import { CaseDocketGuidelinesView } from './CaseDocketGuidelinesView';

interface CollaborationViewProps {
  api: AdminApi;
  user: AdminUser;
  onAuthError: () => void;
  onForbidden: (message?: string) => void;
}

const CASE_TYPES: CaseType[] = ['ORDER_EXCEPTION', 'HANDOVER_FAILURE', 'DISPUTE_INVESTIGATION', 'MERCHANT_CATALOG_INVESTIGATION'];
const PRIORITIES: RfiPriority[] = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];

const CASE_TYPE_GUIDANCE: Record<CaseType, { identifier: string; placeholder: string; qualification: string; owner: OperationalTeam }> = {
  ORDER_EXCEPTION: {
    identifier: 'Enter the complete order reference (for example, ORD-…). The order must have a dispute, a terminal exception state, or matching exception evidence.',
    placeholder: 'Order reference (ORD-…)',
    qualification: 'Order exceptions require a disputed, cancelled, or refunded order, a linked dispute, or exception evidence in tracking.',
    owner: 'TRUST_SAFETY_AND_RESOLUTION',
  },
  HANDOVER_FAILURE: {
    identifier: 'Enter the complete order reference (ORD-…). A normal order is not a handover failure.',
    placeholder: 'Order reference (ORD-…)',
    qualification: 'Handover cases require an expired or failed handover, or an overdue delivery that meets the server’s qualification rule.',
    owner: 'TRUST_SAFETY_AND_RESOLUTION',
  },
  DISPUTE_INVESTIGATION: {
    identifier: 'Enter the dispute record UUID, not the related order reference (ORD-…).',
    placeholder: 'Dispute UUID',
    qualification: 'Dispute investigations require the dispute record UUID and a dispute in an eligible active state.',
    owner: 'TRUST_SAFETY_AND_RESOLUTION',
  },
  MERCHANT_CATALOG_INVESTIGATION: {
    identifier: 'Search for the registered business name and select the matching business. The business UUID is used in the background.',
    placeholder: 'Search for a registered business',
    qualification: 'Merchant investigations require a business with qualifying verification, risk, administrative, or catalog evidence.',
    owner: 'MARKETPLACE_AND_CATALOG',
  },
};

function otherTeam(team: string | null | undefined): OperationalTeam {
  return OPERATIONAL_TEAMS.find((candidate) => candidate !== team) ?? OPERATIONAL_TEAMS[0];
}

function displayDate(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
}

function looksCompleteIdentifier(caseType: CaseType, caseId: string): boolean {
  const value = caseId.trim();
  if (caseType === 'DISPUTE_INVESTIGATION' || caseType === 'MERCHANT_CATALOG_INVESTIGATION') {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
  }
  return /^ORD-.{20,}$/i.test(value);
}

export const CollaborationView: React.FC<CollaborationViewProps> = ({ api, user, onAuthError, onForbidden }) => {
  const [caseType, setCaseType] = useState<CaseType>('ORDER_EXCEPTION');
  const [caseId, setCaseId] = useState('');
  const [docket, setDocket] = useState<CaseDocketDto | null>(null);
  const [rfis, setRfis] = useState<RfiDto[]>([]);
  const [teamInbox, setTeamInbox] = useState<RfiDto[]>([]);
  const [inboxLoading, setInboxLoading] = useState(false);
  const [businessQuery, setBusinessQuery] = useState('');
  const [businessMatches, setBusinessMatches] = useState<MerchantBusinessLookupDto[]>([]);
  const [selectedBusiness, setSelectedBusiness] = useState<MerchantBusinessLookupDto | null>(null);
  const [businessSearchLoading, setBusinessSearchLoading] = useState(false);
  const [businessSearchError, setBusinessSearchError] = useState<string | null>(null);
  const [showGuidelines, setShowGuidelines] = useState(false);
  const [selectedRfi, setSelectedRfi] = useState<RfiDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [rfiForm, setRfiForm] = useState({ targetTeam: otherTeam(user.assignmentContext?.team), subject: '', question: '', priority: 'MEDIUM' as RfiPriority, dueHours: 168 });
  const [responseText, setResponseText] = useState('');
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [reason, setReason] = useState('');
  const [businessActionReason, setBusinessActionReason] = useState('');
  const [businessContactOutcome, setBusinessContactOutcome] = useState<'NO_RESPONSE' | 'IGNORED' | 'ISSUE_RESOLVED'>('NO_RESPONSE');
  const [businessActionBusy, setBusinessActionBusy] = useState(false);
  const requestSequence = useRef(0);
  const pendingRfiId = useRef<string | null>(null);
  const autoLoadTimer = useRef<number | null>(null);
  const businessSearchTimer = useRef<number | null>(null);
  const businessSearchSequence = useRef(0);

  const permissions = useMemo(() => new Set(user.assignmentContext?.effectivePermissions ?? []), [user.assignmentContext?.effectivePermissions]);
  const can = useCallback((permission: string) => permissions.has(permission), [permissions]);
  const canShowRfiForm = can('cases.rfi.create') && (
    !can('cases.docket.view') || (docket?.caseType === caseType && docket.caseId === caseId.trim())
  );
  const currentDocketLoaded = docket?.caseType === caseType && docket.caseId === caseId.trim();
  const business = docket?.sections.business && typeof docket.sections.business === 'object'
    ? docket.sections.business as Record<string, unknown>
    : null;

  const handleError = useCallback((err: unknown) => {
    if (err instanceof AppError) {
      if (err.code === 'AUTH_ERROR') { onAuthError(); return; }
      if (['FORBIDDEN', 'PERMISSION_DENIED', 'MODULE_ACCESS_DENIED', 'ASSIGNMENT_REQUIRED', 'ASSIGNMENT_SUSPENDED', 'ASSIGNMENT_REVOKED'].includes(err.code)) { onForbidden(err.message); return; }
      if (err.backendCode === 'MALFORMED') {
        setError(`${err.message}. ${CASE_TYPE_GUIDANCE[caseType].identifier}`);
        return;
      }
      if (err.backendCode === 'CASE_NOT_QUALIFIED') {
        setError(`${err.message} ${CASE_TYPE_GUIDANCE[caseType].qualification}`);
        return;
      }
      if (err.backendCode === 'CASE_NOT_FOUND') {
        setError(`${err.message}. Confirm the identifier matches the selected case type. If it does, your team may not have access to this case; contact its owning team.`);
        return;
      }
      setError(err.message);
      return;
    }
    setError(err instanceof Error ? err.message : 'Collaboration request failed');
  }, [caseType, onAuthError, onForbidden]);

  const refreshTeamInbox = useCallback(async () => {
    if (!api.listTeamRfiInbox) return;
    setInboxLoading(true);
    try { setTeamInbox(await api.listTeamRfiInbox()); }
    catch (err) { handleError(err); }
    finally { setInboxLoading(false); }
  }, [api, handleError]);

  useEffect(() => { void refreshTeamInbox(); }, [refreshTeamInbox]);

  useEffect(() => {
    const query = businessQuery.trim();
    const sequence = ++businessSearchSequence.current;
    if (caseType !== 'MERCHANT_CATALOG_INVESTIGATION' || query.length < 2 || !api.searchMerchantBusinesses) {
      setBusinessMatches([]);
      setBusinessSearchError(null);
      setBusinessSearchLoading(false);
      return undefined;
    }
    setBusinessMatches([]);
    setBusinessSearchError(null);
    businessSearchTimer.current = window.setTimeout(() => {
      businessSearchTimer.current = null;
      setBusinessSearchLoading(true);
      void api.searchMerchantBusinesses!(query).then((matches) => {
        if (sequence === businessSearchSequence.current) {
          setBusinessMatches(matches);
          setBusinessSearchError(null);
          if (caseId.trim() && matches.some((business) => business.id === caseId.trim())) {
            setSelectedBusiness(matches.find((business) => business.id === caseId.trim()) ?? null);
          }
        }
      }).catch((err: unknown) => {
        if (sequence !== businessSearchSequence.current) return;
        setBusinessMatches([]);
        setBusinessSearchError(err instanceof Error ? err.message : 'Business search failed.');
      }).finally(() => {
        if (sequence === businessSearchSequence.current) setBusinessSearchLoading(false);
      });
    }, 250);
    return () => {
      if (businessSearchTimer.current !== null) {
        window.clearTimeout(businessSearchTimer.current);
        businessSearchTimer.current = null;
      }
    };
  }, [api, caseId, caseType, businessQuery]);

  const loadCase = useCallback(async () => {
    if (!caseId.trim()) {
      setError('Enter a case identifier to load the case docket and information requests.');
      return;
    }
    if (autoLoadTimer.current !== null) {
      window.clearTimeout(autoLoadTimer.current);
      autoLoadTimer.current = null;
    }
    const sequence = ++requestSequence.current;
    setLoading(true); setError(null); setNotice(null);
    try {
      const [docketResult, rfiResult] = await Promise.allSettled([
        can('cases.docket.view') && api.getCaseDocket ? api.getCaseDocket(caseType, caseId.trim()) : Promise.resolve(null),
        can('cases.rfi.view') && api.listCaseRfis ? api.listCaseRfis(caseType, caseId.trim()) : Promise.resolve([]),
      ]);
      if (sequence !== requestSequence.current) return;
      if (docketResult.status === 'rejected') throw docketResult.reason;
      const nextDocket = docketResult.value;
      if (nextDocket) {
        setDocket(nextDocket);
        const businessSection = nextDocket.sections.business;
        setBusinessContactOutcome(businessSection && typeof businessSection === 'object' && (businessSection as Record<string, unknown>).business_status === 'SUSPENDED' ? 'ISSUE_RESOLVED' : 'NO_RESPONSE');
      }
      if (rfiResult.status === 'fulfilled') {
        setRfis(rfiResult.value);
        const preferred = pendingRfiId.current
          ? rfiResult.value.find((item) => item.id === pendingRfiId.current)
          : undefined;
        setSelectedRfi(preferred ?? rfiResult.value[0] ?? null);
        pendingRfiId.current = null;
      }
      if (rfiResult.status === 'rejected') setError('The case docket loaded, but information requests could not be refreshed.');
    } catch (err) { if (sequence === requestSequence.current) handleError(err); }
    finally { if (sequence === requestSequence.current) setLoading(false); }
  }, [api, can, caseId, caseType, handleError]);

  const refreshPage = async () => {
    await refreshTeamInbox();
    if (currentDocketLoaded) await loadCase();
  };

  useEffect(() => {
    if (!looksCompleteIdentifier(caseType, caseId)) return undefined;
    autoLoadTimer.current = window.setTimeout(() => {
      autoLoadTimer.current = null;
      void loadCase();
    }, 500);
    return () => {
      if (autoLoadTimer.current !== null) {
        window.clearTimeout(autoLoadTimer.current);
        autoLoadTimer.current = null;
      }
    };
  }, [caseId, caseType, loadCase]);

  useEffect(() => {
    const team = user.assignmentContext?.team;
    setRfiForm((current) => current.targetTeam === team
      ? { ...current, targetTeam: otherTeam(team) }
      : current);
  }, [user.assignmentContext?.team]);

  const refreshRfi = async (rfiId: string) => {
    try {
      if (!api.getRfi) return;
      const updated = await api.getRfi(rfiId);
      setSelectedRfi(updated);
      setRfis((items) => items.map((item) => item.id === updated.id ? updated : item));
    } catch (err) { handleError(err); }
  };

  const openInboxCase = (rfi: RfiDto) => {
    pendingRfiId.current = rfi.id;
    setSelectedRfi(rfi);
    setError(null);
    setNotice(null);
    setCaseType(rfi.caseType);
    setCaseId(rfi.caseId);
    setSelectedBusiness(null);
    setBusinessQuery(rfi.caseType === 'MERCHANT_CATALOG_INVESTIGATION' ? rfi.caseId : '');
  };

  const createRfi = async () => {
    try {
      if (!api.createRfi) return;
      const created = await api.createRfi({ caseType, caseId: caseId.trim(), ...rfiForm });
      setRfis((items) => [created, ...items]); setSelectedRfi(created); setNotice('RFI created.');
      setTeamInbox((items) => [created, ...items.filter((item) => item.id !== created.id)].slice(0, 100));
      setRfiForm((current) => ({ ...current, subject: '', question: '' }));
    } catch (err) { handleError(err); }
  };

  const updateBusinessStatus = async (status: 'ACTIVE' | 'SUSPENDED') => {
    if (!api.updateDisputedBusinessStatus || !caseId.trim()) return;
    setBusinessActionBusy(true); setError(null); setNotice(null);
    try {
      const result = await api.updateDisputedBusinessStatus({ caseId: caseId.trim(), status, contactOutcome: businessContactOutcome, reason: businessActionReason.trim() });
      setNotice(`${result.businessName} is now ${result.status.toLowerCase()}. The action was recorded in the audit trail.`);
      setBusinessActionReason('');
      setBusinessContactOutcome(status === 'SUSPENDED' ? 'ISSUE_RESOLVED' : 'NO_RESPONSE');
      await loadCase();
    } catch (err) { handleError(err); }
    finally { setBusinessActionBusy(false); }
  };

  const transition = async (action: 'acknowledge' | 'respond' | 'resolve' | 'reject' | 'cancel') => {
    if (!selectedRfi) return;
    try {
      let updated: RfiDto;
      if (action === 'acknowledge') { if (!api.acknowledgeRfi) return; updated = await api.acknowledgeRfi(selectedRfi.id); }
      else if (action === 'respond') { if (!api.respondRfi) return; updated = await api.respondRfi({ rfiId: selectedRfi.id, responseText }); }
      else if (action === 'resolve') { if (!api.resolveRfi) return; updated = await api.resolveRfi({ rfiId: selectedRfi.id, resolutionNotes }); }
      else if (action === 'reject') { if (!api.rejectRfi) return; updated = await api.rejectRfi({ rfiId: selectedRfi.id, reason }); }
      else { if (!api.cancelRfi) return; updated = await api.cancelRfi({ rfiId: selectedRfi.id, reason }); }
      setSelectedRfi(updated); setRfis((items) => items.map((item) => item.id === updated.id ? updated : item)); setTeamInbox((items) => items.map((item) => item.id === updated.id ? updated : item)); setNotice(`RFI ${action}d.`);
      setResponseText(''); setResolutionNotes(''); setReason('');
    } catch (err) { handleError(err); }
  };

  const download = async (promise: Promise<{ bytes: ArrayBuffer; contentType: string; fileName?: string }>, fallback: string) => {
    try {
      const file = await promise;
      const url = URL.createObjectURL(new Blob([file.bytes], { type: file.contentType }));
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = file.fileName || fallback; anchor.click(); URL.revokeObjectURL(url);
    } catch (err) { handleError(err); }
  };

  if (showGuidelines) {
    return <CaseDocketGuidelinesView onBack={() => setShowGuidelines(false)} />;
  }

  return (
    <div className="view-container collaboration-view admin-workspace">
      <div className="view-header"><div><p className="workspace-eyebrow">CROSS-TEAM COLLABORATION</p><h1 className="view-title">Case Dockets &amp; RFIs</h1><p className="view-subtitle">Read-only dockets and governed cross-team information requests for Trust, Safety &amp; Resolution, Marketplace &amp; Catalog, Store Hub &amp; Account Operations, and Finance &amp; Escrow.</p></div><div className="collaboration-page-actions"><button className="btn btn-secondary" type="button" onClick={() => setShowGuidelines(true)}>Guidelines</button><button className="btn btn-secondary" type="button" onClick={() => void refreshPage()} aria-busy={loading || inboxLoading}>{loading || inboxLoading ? 'Refreshing…' : 'Refresh'}</button></div></div>
      <div className="filter-bar collaboration-case-picker">
        <label className="form-field"><span className="form-label">Case type</span><select className="filter-select" value={caseType} onChange={(event) => { requestSequence.current += 1; setLoading(false); setCaseType(event.target.value as CaseType); setCaseId(''); setBusinessQuery(''); setSelectedBusiness(null); setDocket(null); setRfis([]); setSelectedRfi(null); setError(null); setNotice(null); }}>{CASE_TYPES.map((type) => <option key={type} value={type}>{type.replaceAll('_', ' ')}</option>)}</select></label>
        {caseType !== 'MERCHANT_CATALOG_INVESTIGATION' && <label className="form-field"><span className="form-label">Case identifier</span><input className="filter-input" aria-describedby="collaboration-case-id-help" value={caseId} onChange={(event) => { requestSequence.current += 1; setLoading(false); setCaseId(event.target.value); setDocket(null); setRfis([]); setSelectedRfi(null); setError(null); setNotice(null); }} placeholder={CASE_TYPE_GUIDANCE[caseType].placeholder} /></label>}
      </div>
      {caseType === 'MERCHANT_CATALOG_INVESTIGATION' && can('cases.docket.view') && <section className="collaboration-seller-lookup" aria-label="Find an eligible business">
        {!selectedBusiness && !caseId.trim() && <label className="form-field"><span className="form-label">Find business</span><input className="filter-input" value={businessQuery} onChange={(event) => { setBusinessQuery(event.target.value); setCaseId(''); setDocket(null); setRfis([]); setSelectedRfi(null); setError(null); setNotice(null); }} placeholder="Search by registered business name" autoComplete="off" /></label>}
        {!selectedBusiness && caseId.trim() && <p className="text-muted" role="status">Resolving the business linked to this request…</p>}
        {selectedBusiness && <div className="collaboration-selected-business"><strong>Selected business</strong><span>{selectedBusiness.displayName}</span><button type="button" className="btn btn-secondary btn-sm" onClick={() => { setSelectedBusiness(null); setCaseId(''); setBusinessQuery(''); setDocket(null); setRfis([]); setSelectedRfi(null); }}>Choose another business</button></div>}
        <p className="text-muted">Search registered businesses with qualifying verification, risk, administrative, or catalog evidence. Select a business to load its investigation; personal seller account identifiers remain internal.</p>
        {businessSearchLoading && <p className="empty-cell" role="status">Searching businesses…</p>}
        {businessSearchError && <p className="alert alert-danger" role="alert">{businessSearchError}</p>}
        {!businessSearchLoading && businessQuery.trim().length >= 2 && !businessSearchError && businessMatches.length === 0 && <p className="empty-cell">No eligible businesses matched that search.</p>}
        {businessMatches.length > 0 && !selectedBusiness && <div className="collaboration-seller-results" role="list" aria-label="Eligible businesses">{businessMatches.map((business) => <button key={business.id} type="button" className="collaboration-seller-result" role="listitem" onClick={() => { setSelectedBusiness(business); setCaseId(business.id); setBusinessQuery(''); setBusinessMatches([]); }}>
          <span><strong>{business.displayName || 'Unnamed business'}</strong></span>
          <small>Eligible for Merchant Catalog Investigation</small>
        </button>)}</div>}
      </section>}
      <section className="collaboration-case-guidance" id="collaboration-case-id-help" aria-label="Case identifier requirements">
        <div className="collaboration-case-guidance__current"><strong>{caseType.replaceAll('_', ' ')}</strong><span>{CASE_TYPE_GUIDANCE[caseType].identifier}</span><span>Case owner: {CASE_TYPE_GUIDANCE[caseType].owner.replaceAll('_', ' ')}.</span></div>
        <div className="collaboration-identifier-guide"><strong>Accepted case identifier formats</strong><ul>{CASE_TYPES.map((type) => <li key={type}><strong>{type.replaceAll('_', ' ')}:</strong> {type === 'DISPUTE_INVESTIGATION' ? 'dispute record UUID' : type === 'MERCHANT_CATALOG_INVESTIGATION' ? 'registered business UUID (select by business name above)' : 'complete ORD-… order reference'}</li>)}</ul><p>Complete identifiers load automatically. Access is limited to the owning team, active authorized case grants, or participating teams.</p></div>
      </section>
      {can('cases.rfi.view') && <section className="collaboration-card" aria-labelledby="team-rfi-inbox-title">
        <div className="collaboration-card-header">
          <div><h2 id="team-rfi-inbox-title" className="section-title">Team RFI inbox</h2><p className="text-muted">Requests sent to or created by {user.assignmentContext?.team?.replaceAll('_', ' ') ?? 'your team'}.</p></div>
          <div className="collaboration-inbox-header-actions"><span className="text-muted">{teamInbox.length} request{teamInbox.length === 1 ? '' : 's'}</span><button type="button" className="btn btn-secondary btn-sm" onClick={() => void refreshTeamInbox()} disabled={inboxLoading}>{inboxLoading ? 'Refreshing…' : 'Refresh inbox'}</button></div>
        </div>
        {inboxLoading && teamInbox.length === 0 ? <p className="empty-cell">Loading team requests…</p> : teamInbox.length === 0 ? <p className="empty-cell">No team requests found.</p> : <div className="collaboration-rfi-list">{teamInbox.map((rfi) => <article className="collaboration-inbox-item" key={rfi.id}>
          <div className="collaboration-inbox-item__main"><strong>{rfi.subject}</strong><span>{rfi.requestingTeam.replaceAll('_', ' ')} → {rfi.targetTeam.replaceAll('_', ' ')}</span><small>{rfi.caseType.replaceAll('_', ' ')}</small></div>
          <div className="collaboration-inbox-item__actions"><span className="badge badge-neutral">{rfi.status}</span><button type="button" className="btn btn-primary btn-sm" onClick={() => openInboxCase(rfi)} disabled={!['OPEN', 'ACKNOWLEDGED', 'RESPONDED'].includes(rfi.status)}>Open case</button></div>
        </article>)}</div>}
      </section>}
      {notice && <div className="alert alert-success" role="status">{notice}</div>}
      {error && <div className="alert alert-danger" role="alert">{error}</div>}
      {docket && <section className="collaboration-card" aria-labelledby="docket-title"><div className="collaboration-card-header"><div><h2 id="docket-title" className="section-title">Case docket</h2><p className="text-muted">{docket.owningTeam.replaceAll('_', ' ')} · {docket.accessBasis.replaceAll('_', ' ')}</p></div><span className="badge badge-info">Read only</span></div><div className="detail-row"><span className="detail-label">Access expires</span><span>{docket.accessExpiresAt ? displayDate(docket.accessExpiresAt) : 'No contextual expiry'}</span></div><pre className="collaboration-json">{JSON.stringify(docket.sections, null, 2)}</pre></section>}
      {business && docket?.caseType === 'DISPUTE_INVESTIGATION' && <section className="collaboration-card" aria-labelledby="disputed-business-title"><h2 id="disputed-business-title" className="section-title">Business follow-up</h2><dl className="collaboration-business-details"><dt>Business</dt><dd>{String(business.display_name ?? '—')}</dd><dt>Legal name</dt><dd>{String(business.legal_name ?? '—')}</dd><dt>Business status</dt><dd>{String(business.business_status ?? '—')}</dd><dt>Registered manager</dt><dd>{String(business.designated_manager_name ?? '—')}</dd><dt>Manager email</dt><dd>{String(business.designated_manager_email ?? business.business_email ?? '—')}</dd><dt>Manager phone</dt><dd>{String(business.designated_manager_phone ?? business.business_contact_number ?? '—')}</dd></dl>{can('store_hub.business_incident.manage') && <><p className="text-sm">Contact the business using its registered details. Suspension requires a no-response or ignored outcome; reactivation requires a resolved issue. Contact is manual; this action does not send a message.</p><label className="form-field"><span className="form-label">Contact outcome (required)</span><select className="filter-select" value={businessContactOutcome} onChange={(event) => setBusinessContactOutcome(event.target.value as typeof businessContactOutcome)}>{String(business.business_status) === 'SUSPENDED' ? <option value="ISSUE_RESOLVED">Issue resolved</option> : <><option value="NO_RESPONSE">No response</option><option value="IGNORED">Business ignored the contact</option></>}</select></label><label className="form-field"><span className="form-label">Contact and decision notes (required)</span><textarea className="filter-input" rows={3} maxLength={500} minLength={10} value={businessActionReason} onChange={(event) => setBusinessActionReason(event.target.value)} placeholder="Record the contact attempt, business response, and basis for this action" /></label>{String(business.business_status) === 'SUSPENDED' ? <button type="button" className="btn btn-primary" disabled={businessActionBusy || businessContactOutcome !== 'ISSUE_RESOLVED' || businessActionReason.trim().length < 10} onClick={() => void updateBusinessStatus('ACTIVE')}>{businessActionBusy ? 'Saving…' : 'Reactivate business'}</button> : <button type="button" className="btn btn-danger" disabled={businessActionBusy || !['NO_RESPONSE', 'IGNORED'].includes(businessContactOutcome) || businessActionReason.trim().length < 10} onClick={() => void updateBusinessStatus('SUSPENDED')}>{businessActionBusy ? 'Saving…' : 'Suspend business'}</button>}</>}</section>}
      {canShowRfiForm && caseId.trim() && <section className="collaboration-card" aria-labelledby="create-rfi-title"><h2 id="create-rfi-title" className="section-title">Request information</h2><div className="collaboration-form-grid"><label className="form-field"><span className="form-label">Target team</span><select className="filter-select" value={rfiForm.targetTeam} onChange={(event) => setRfiForm({ ...rfiForm, targetTeam: event.target.value as OperationalTeam })}>{OPERATIONAL_TEAMS.filter((team) => team !== user.assignmentContext?.team).map((team) => <option key={team} value={team}>{team.replaceAll('_', ' ')}</option>)}</select></label><label className="form-field"><span className="form-label">Priority</span><select className="filter-select" value={rfiForm.priority} onChange={(event) => setRfiForm({ ...rfiForm, priority: event.target.value as RfiPriority })}>{PRIORITIES.map((priority) => <option key={priority}>{priority}</option>)}</select></label></div><label className="form-field"><span className="form-label">Subject</span><input className="filter-input" value={rfiForm.subject} maxLength={120} onChange={(event) => setRfiForm({ ...rfiForm, subject: event.target.value })} /></label><label className="form-field"><span className="form-label">Question</span><textarea className="filter-input" rows={4} maxLength={2000} onChange={(event) => setRfiForm({ ...rfiForm, question: event.target.value })} value={rfiForm.question} /></label><button className="btn btn-primary collaboration-rfi-create-button" type="button" onClick={createRfi}>Create RFI</button></section>}
      {can('cases.rfi.view') && (!can('cases.docket.view') || currentDocketLoaded) && <section className="collaboration-card" aria-labelledby="rfi-list-title"><div className="collaboration-card-header"><h2 id="rfi-list-title" className="section-title">Information requests</h2><span className="text-muted">{rfis.length} request{rfis.length === 1 ? '' : 's'}</span></div>{rfis.length === 0 ? <p className="empty-cell">No information requests are associated with this case.</p> : <div className="collaboration-rfi-list">{rfis.map((rfi) => <button type="button" className={`collaboration-rfi-item${selectedRfi?.id === rfi.id ? ' is-selected' : ''}`} key={rfi.id} onClick={() => refreshRfi(rfi.id)}><span>{rfi.subject}</span><span className="badge badge-neutral">{rfi.status}</span><small>{rfi.requestingTeam.replaceAll('_', ' ')} → {rfi.targetTeam.replaceAll('_', ' ')}</small></button>)}</div>}</section>}
      {selectedRfi && <section className="collaboration-card" aria-labelledby="rfi-detail-title"><div className="collaboration-card-header"><div><h2 id="rfi-detail-title" className="section-title">{selectedRfi.subject}</h2><p className="text-muted">{selectedRfi.status} · due {displayDate(selectedRfi.dueAt)}</p></div><span className="badge badge-info">{selectedRfi.priority}</span></div><div className="typeset typeset-docs"><p>{selectedRfi.question}</p></div>{selectedRfi.responseText && <div className="collaboration-note"><strong>Response</strong><div className="typeset typeset-docs"><p>{selectedRfi.responseText}</p></div></div>}{selectedRfi.attachments.map((attachment) => <button className="btn btn-secondary btn-sm" type="button" key={attachment.id} disabled={!api.downloadRfiAttachment} onClick={() => api.downloadRfiAttachment && download(api.downloadRfiAttachment(selectedRfi.id, attachment.id), attachment.fileName)}>Download {attachment.fileName}</button>)}<div className="collaboration-actions">{selectedRfi.status === 'OPEN' && can('cases.rfi.respond') && selectedRfi.targetTeam === user.assignmentContext?.team && <button className="btn btn-primary" type="button" onClick={() => transition('acknowledge')}>Acknowledge</button>}{selectedRfi.status === 'ACKNOWLEDGED' && can('cases.rfi.respond') && selectedRfi.targetTeam === user.assignmentContext?.team && <><textarea className="filter-input" value={responseText} onChange={(event) => setResponseText(event.target.value)} placeholder="Response" /><button className="btn btn-primary" type="button" onClick={() => transition('respond')}>Respond</button></>}{selectedRfi.status === 'RESPONDED' && can('cases.rfi.resolve') && selectedRfi.requestingTeam === user.assignmentContext?.team && <><textarea className="filter-input" value={resolutionNotes} onChange={(event) => setResolutionNotes(event.target.value)} placeholder="Resolution notes" /><button className="btn btn-primary" type="button" onClick={() => transition('resolve')}>Resolve</button></>}{['OPEN', 'ACKNOWLEDGED'].includes(selectedRfi.status) && selectedRfi.targetTeam === user.assignmentContext?.team && can('cases.rfi.respond') && <><input className="filter-input" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Reason for rejection" /><button className="btn btn-secondary" type="button" onClick={() => transition('reject')}>Reject</button></>}{['OPEN', 'ACKNOWLEDGED'].includes(selectedRfi.status) && selectedRfi.requestingTeam === user.assignmentContext?.team && can('cases.rfi.resolve') && <><input className="filter-input" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Reason for cancellation" /><button className="btn btn-secondary" type="button" onClick={() => transition('cancel')}>Cancel</button></>}</div></section>}
    </div>
  );
};
