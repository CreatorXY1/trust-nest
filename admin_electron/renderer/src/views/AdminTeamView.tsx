import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { AdminApi } from '../../../preload/index';
import type {
  AssignmentStatusUpdateRequest,
  AdminEnrollmentDto,
  AdminFunctionalRole,
  AdminTeam,
  AdminTeamMemberRecord,
  EnrollmentProvisionRequest,
  EnrollmentRevokeRequest,
} from '../../../shared/ipc-contracts';
import { ADMIN_FUNCTIONAL_ROLES, ADMIN_TEAMS, AppError } from '../../../shared/ipc-contracts';

interface AdminTeamViewProps {
  api: AdminApi;
  user: { assignmentContext?: { team?: AdminTeam | null; functionalRole?: AdminFunctionalRole | null; effectivePermissions?: string[] } };
  onAuthError: () => void;
  onForbidden: (msg?: string) => void;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'The governance request failed.';
}

function isAuthError(error: unknown): boolean {
  return error instanceof AppError && error.code === 'AUTH_ERROR';
}

function isForbidden(error: unknown): boolean {
  return error instanceof AppError && (
    error.code === 'FORBIDDEN' ||
    error.code === 'ASSIGNMENT_REQUIRED' ||
    error.code === 'ASSIGNMENT_SUSPENDED' ||
    error.code === 'ASSIGNMENT_REVOKED'
  );
}

function statusClass(status: string): string {
  if (status === 'ACTIVE') return 'badge-success';
  if (status === 'SUSPENDED') return 'badge-warning';
  if (status === 'REVOKED') return 'badge-danger';
  return 'badge-neutral';
}

export const AdminTeamView: React.FC<AdminTeamViewProps> = ({ api, user, onAuthError, onForbidden }) => {
  const context = user.assignmentContext;
  const permissions = context?.effectivePermissions ?? [];
  const team = context?.team ?? null;
  const functionalRole = context?.functionalRole ?? null;
  const canManageAssignments = permissions.includes('admin.assignment.manage');
  const canProvisionEnrollment = permissions.includes('admin.enrollment.provision');
  const canRevokeEnrollment = permissions.includes('admin.enrollment.revoke');

  const [members, setMembers] = useState<AdminTeamMemberRecord[]>([]);
  const [enrollments, setEnrollments] = useState<AdminEnrollmentDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [enrollmentResult, setEnrollmentResult] = useState<{ enrollment: AdminEnrollmentDto; credential: string } | null>(null);
  const [enrollmentEmployeeId, setEnrollmentEmployeeId] = useState('');
  const [enrollmentTeam, setEnrollmentTeam] = useState<AdminTeam>(team ?? 'PLATFORM_GOVERNANCE');
  const [enrollmentRole, setEnrollmentRole] = useState<AdminFunctionalRole>('TEAM_MEMBER');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [memberQuery, setMemberQuery] = useState('');
  const [memberStatusFilter, setMemberStatusFilter] = useState('ALL');
  const [memberPage, setMemberPage] = useState(0);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const MEMBERS_PER_PAGE = 10;

  const allowedEnrollmentTeams = useMemo(
    () => functionalRole === 'TEAM_LEADER' && team ? [team] : ADMIN_TEAMS,
    [functionalRole, team]
  );
  const filteredMembers = useMemo(() => members.filter((member) => {
    const searchable = `${member.name} ${member.email} ${member.employeeId ?? ''} ${member.team ?? ''} ${member.functionalRole ?? ''}`.toLowerCase();
    return searchable.includes(memberQuery.trim().toLowerCase())
      && (memberStatusFilter === 'ALL' || member.assignmentStatus === memberStatusFilter);
  }), [members, memberQuery, memberStatusFilter]);

  const memberPageCount = Math.max(1, Math.ceil(filteredMembers.length / MEMBERS_PER_PAGE));
  const visibleMembers = filteredMembers.slice(memberPage * MEMBERS_PER_PAGE, (memberPage + 1) * MEMBERS_PER_PAGE);

  useEffect(() => { setMemberPage(0); }, [filteredMembers.length, memberQuery, memberStatusFilter]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [memberResult, enrollmentResultData] = await Promise.all([
        api.listAdminTeamMembers(),
        canProvisionEnrollment ? api.listEnrollments() : Promise.resolve({ enrollments: [] }),
      ]);
      setMembers(memberResult.members);
      setEnrollments(enrollmentResultData.enrollments);
      setLastUpdated(new Date().toISOString());
    } catch (err) {
      if (isAuthError(err)) { onAuthError(); return; }
      if (isForbidden(err)) { onForbidden(errorMessage(err)); return; }
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [api, canProvisionEnrollment, onAuthError, onForbidden]);

  useEffect(() => { void load(); }, [load]);

  const handleProvisionEnrollment = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canProvisionEnrollment) return;
    setBusyId(enrollmentEmployeeId);
    setError(null);
    setEnrollmentResult(null);
    try {
      const request: EnrollmentProvisionRequest = {
        employeeId: enrollmentEmployeeId.trim(),
        targetTeam: enrollmentTeam,
        targetFunctionalRole: enrollmentRole,
      };
      const result = await api.provisionEnrollment(request);
      setEnrollmentResult(result);
      setEnrollmentEmployeeId('');
      await load();
    } catch (err) {
      if (isAuthError(err)) { onAuthError(); return; }
      if (isForbidden(err)) { onForbidden(errorMessage(err)); return; }
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleRevokeEnrollment = async (enrollment: AdminEnrollmentDto) => {
    if (!canRevokeEnrollment) return;
    if (!window.confirm(`Revoke the redeemable enrollment credential for employee ${enrollment.employeeId}? This prevents it from being used to register an Admin account.`)) return;
    const request: EnrollmentRevokeRequest = { enrollmentId: enrollment.id };
    setBusyId(enrollment.id);
    setError(null);
    try {
      await api.revokeEnrollment(request);
      await load();
    } catch (err) {
      if (isAuthError(err)) { onAuthError(); return; }
      if (isForbidden(err)) { onForbidden(errorMessage(err)); return; }
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleAssignmentStatus = async (member: AdminTeamMemberRecord, status: AssignmentStatusUpdateRequest['status']) => {
    if (!canManageAssignments || !member.assignmentId) return;
    const action = status === 'REVOKED' ? 'revoke' : status === 'SUSPENDED' ? 'suspend' : 'reactivate';
    if (!window.confirm(`Confirm ${action} for ${member.name}'s administrative assignment? The server will enforce your assignment-management permission.`)) return;
    setBusyId(member.assignmentId);
    setError(null);
    try {
      await api.updateAdminAssignmentStatus({ assignmentId: member.assignmentId, status });
      await load();
    } catch (err) {
      if (isAuthError(err)) { onAuthError(); return; }
      if (isForbidden(err)) { onForbidden(errorMessage(err)); return; }
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  if (loading) return <div className="view-loading"><div className="spinner" aria-label="Loading admin team" /><span>Loading administrative workforce…</span></div>;

  return (
    <div className="view-container admin-workspace admin-team-workspace">
      <div className="view-header admin-team-header">
        <div>
          <p className="workspace-eyebrow">PLATFORM GOVERNANCE</p>
          <h1 className="view-title">Admin Team</h1>
          <p className="view-subtitle">Governed enrollment and assignment registry for your authorized scope.</p>
        </div>
        <div className="admin-team-header-meta"><span className="admin-registry-tag"><i aria-hidden="true" /> Scoped registry loaded</span><span className="admin-team-updated">{lastUpdated ? `Updated ${new Date(lastUpdated).toLocaleTimeString()}` : 'Not yet refreshed'}</span><button type="button" className="btn btn-secondary" disabled={loading} onClick={() => void load()}>{loading ? 'Refreshing…' : '↻ Refresh'}</button></div>
      </div>

      {error && <div className="alert alert-danger" role="alert">{error}</div>}
      <section className="workspace-stat-grid admin-team-summary-grid" aria-label="Administrative directory summary">
        <article className="workspace-stat"><span className="workspace-stat-label">Administrators in scope</span><strong className="workspace-stat-value">{members.length.toLocaleString()}</strong><small>Authorized directory response</small></article>
        <article className="workspace-stat workspace-stat--success"><span className="workspace-stat-label">Active assignments</span><strong className="workspace-stat-value">{members.filter((member) => member.assignmentStatus === 'ACTIVE').length.toLocaleString()}</strong><small>Current assignment state</small></article>
        <article className="workspace-stat workspace-stat--warning"><span className="workspace-stat-label">Non-active assignments</span><strong className="workspace-stat-value">{members.filter((member) => member.assignmentStatus !== 'ACTIVE').length.toLocaleString()}</strong><small>Suspended, revoked or unassigned</small></article>
      </section>
      <p className="admin-team-governance-note"><strong>Governance:</strong> Enrollment and assignment operations remain permission-checked by the Admin service. This view reflects returned records and does not indicate live synchronization or MFA status.</p>
      {canProvisionEnrollment ? (
        <section className="data-section admin-team-provision-card">
          <div className="workspace-section-heading"><div><p className="workspace-eyebrow">CONTROLLED ACCESS</p><h2 className="section-title">Provision enrollment credential</h2><p className="view-subtitle">Issue a one-time credential for an authorized team. The employee uses it to register their Admin account; server policy controls expiry.</p></div><span className="workspace-count">Permission checked</span></div>
          <form className="inline-form admin-team-enrollment-form" onSubmit={handleProvisionEnrollment}>
            <label className="form-group">
              <span className="form-label">Employee ID</span>
              <input className="input-field" inputMode="numeric" pattern="[0-9]{6}" required value={enrollmentEmployeeId} onChange={(event) => setEnrollmentEmployeeId(event.target.value.replace(/\D/g, '').slice(0, 6))} />
            </label>
            <label className="form-group">
              <span className="form-label">Target team</span>
              <select className="input-field" value={enrollmentTeam} onChange={(event) => {
                const nextTeam = event.target.value as AdminTeam;
                setEnrollmentTeam(nextTeam);
                if (enrollmentRole === 'PLATFORM_ADMINISTRATOR' && nextTeam !== 'PLATFORM_GOVERNANCE') {
                  setEnrollmentRole('TEAM_MEMBER');
                }
              }}>
                {allowedEnrollmentTeams.map((candidate) => <option key={candidate} value={candidate}>{candidate.replace(/_/g, ' ')}</option>)}
              </select>
            </label>
            <label className="form-group">
              <span className="form-label">Functional role</span>
              <select className="input-field" value={enrollmentRole} onChange={(event) => setEnrollmentRole(event.target.value as AdminFunctionalRole)}>
                {ADMIN_FUNCTIONAL_ROLES.filter((candidate) =>
                  (functionalRole !== 'TEAM_LEADER' || candidate === 'TEAM_MEMBER') &&
                  (candidate !== 'PLATFORM_ADMINISTRATOR' || enrollmentTeam === 'PLATFORM_GOVERNANCE')
                ).map((candidate) => <option key={candidate} value={candidate}>{candidate.replace(/_/g, ' ')}</option>)}
              </select>
            </label>
            <button type="submit" className="btn btn-primary" disabled={busyId === enrollmentEmployeeId}>Provision credential</button>
          </form>
        </section>
      ) : (
        <div className="alert alert-info" role="status">
          Enrollment creation is available to authorized Team Leaders and Platform Administrators. Sign out and back in after your assignment permissions are updated.
        </div>
      )}

      {enrollmentResult && (
        <div className="alert alert-success" role="status">
          <strong>Enrollment credential issued for {enrollmentResult.enrollment.employeeId}.</strong>{' '}
          Share this one-time credential securely: <span className="mono">{enrollmentResult.credential}</span>
        </div>
      )}

      <section className="data-section admin-team-directory-card">
        <div className="workspace-section-heading admin-team-directory-heading">
          <div><p className="workspace-eyebrow">GOVERNED PERSONNEL</p><h2 className="section-title">Administrative directory <span className="section-count">{members.length}</span></h2><p className="workspace-panel-caption">Assignments and available actions are scoped by your active administrative permissions.</p></div>
          <div className="admin-team-directory-filters">
            <label className="sr-only" htmlFor="admin-team-search">Search administrators</label>
            <input id="admin-team-search" className="filter-input" type="search" placeholder="Name, email, team or role" value={memberQuery} onChange={(event) => setMemberQuery(event.target.value)} />
            <label className="sr-only" htmlFor="admin-team-status-filter">Filter assignments by status</label>
            <select id="admin-team-status-filter" className="filter-input" value={memberStatusFilter} onChange={(event) => setMemberStatusFilter(event.target.value)}>
              <option value="ALL">All assignment states</option>
              <option value="ACTIVE">Active</option>
              <option value="SUSPENDED">Suspended</option>
              <option value="REVOKED">Revoked</option>
              <option value="UNASSIGNED">Unassigned</option>
            </select>
          </div>
        </div>
        {members.length === 0 ? <div className="empty-state">No administrators are visible within your governed scope.</div> : filteredMembers.length === 0 ? <div className="empty-state">No administrators match these filters.</div> : (
          <div className="table-scroll">
            <table className="data-table">
              <thead><tr><th>Administrator</th><th>Team</th><th>Functional role</th><th>Assignment</th><th>Actions</th></tr></thead>
              <tbody>
                {visibleMembers.map((member) => (
                  <tr key={member.id}>
                    <td><strong>{member.name}</strong><br /><span className="muted">{member.email}</span>{member.employeeId && <><br /><span className="mono admin-team-directory-id">ID {member.employeeId}</span></>}{member.department && <><br /><span className="muted admin-team-directory-meta">{member.department}</span></>}</td>
                    <td>{member.team?.replace(/_/g, ' ') ?? '—'}</td>
                    <td>{member.functionalRole?.replace(/_/g, ' ') ?? '—'}</td>
                    <td><span className={`badge ${statusClass(member.assignmentStatus)}`}>{member.assignmentStatus}</span></td>
                    <td>
                      {canManageAssignments && member.assignmentId && member.assignmentStatus !== 'REVOKED' && (
                        <div className="button-row">
                          {member.assignmentStatus === 'SUSPENDED' ? (
                          <button type="button" className="btn btn-secondary" disabled={busyId === member.assignmentId} onClick={() => void handleAssignmentStatus(member, 'ACTIVE')}>Reactivate</button>
                          ) : (
                            <button type="button" className="btn btn-secondary" disabled={busyId === member.assignmentId} onClick={() => void handleAssignmentStatus(member, 'SUSPENDED')}>Suspend</button>
                          )}
                          <button type="button" className="btn btn-danger" disabled={busyId === member.assignmentId} onClick={() => void handleAssignmentStatus(member, 'REVOKED')}>Revoke</button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {members.length > 0 && <div className="dashboard-pagination"><p className="dashboard-table-count" aria-live="polite">Showing {filteredMembers.length === 0 ? 0 : memberPage * MEMBERS_PER_PAGE + 1}–{Math.min((memberPage + 1) * MEMBERS_PER_PAGE, filteredMembers.length)} of {filteredMembers.length} matching administrators ({members.length} visible)</p><div><button type="button" className="btn btn-sm btn-secondary" disabled={memberPage === 0} onClick={() => setMemberPage((page) => Math.max(0, page - 1))}>Previous</button><span aria-live="polite">Page {Math.min(memberPage + 1, memberPageCount)} of {memberPageCount}</span><button type="button" className="btn btn-sm btn-secondary" disabled={memberPage + 1 >= memberPageCount} onClick={() => setMemberPage((page) => Math.min(memberPageCount - 1, page + 1))}>Next</button></div></div>}
      </section>

      {canProvisionEnrollment && (
        <section className="data-section admin-team-enrollment-directory-card">
          <h2 className="section-title">Enrollment credentials <span className="section-count">{enrollments.length}</span></h2>
          {enrollments.length === 0 ? <div className="empty-state">No enrollment credentials are visible within your governed scope.</div> : (
            <div className="table-scroll"><table className="data-table"><thead><tr><th>Employee ID</th><th>Target</th><th>Status</th><th>Expires</th><th>Actions</th></tr></thead><tbody>
              {enrollments.map((enrollment) => <tr key={enrollment.id}><td><span className="mono">{enrollment.employeeId}</span></td><td>{enrollment.targetTeam.replace(/_/g, ' ')} · {enrollment.targetFunctionalRole.replace(/_/g, ' ')}</td><td><span className={`badge ${statusClass(enrollment.status)}`}>{enrollment.status}</span></td><td>{new Date(enrollment.expiresAt).toLocaleString()}</td><td>{canRevokeEnrollment && enrollment.status === 'REDEEMABLE' && <button type="button" className="btn btn-danger" disabled={busyId === enrollment.id} onClick={() => void handleRevokeEnrollment(enrollment)}>Revoke</button>}</td></tr>)}
            </tbody></table></div>
          )}
        </section>
      )}
    </div>
  );
};
