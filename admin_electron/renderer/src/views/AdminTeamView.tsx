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

function getInitials(name: string): string {
  return name.split(' ').map((w) => w[0] ?? '').slice(0, 2).join('').toUpperCase();
}

function AssignmentStatusBadge({ status }: { status: string }) {
  const cls = status === 'ACTIVE'
    ? 'bento-status-badge--active'
    : status === 'SUSPENDED'
      ? 'bento-status-badge--pending'
      : status === 'REVOKED'
        ? 'bento-status-badge--disputed'
        : 'bento-status-badge--neutral';
  return (
    <span className={`bento-status-badge ${cls}`}>
      <span className="bento-status-dot" aria-hidden="true" />
      {status}
    </span>
  );
}

function EnrollmentStatusBadge({ status }: { status: string }) {
  const cls = status === 'REDEEMABLE' ? 'bento-status-badge--active' : 'bento-status-badge--neutral';
  return <span className={`bento-status-badge ${cls}`}>{status}</span>;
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
  const [copiedToken, setCopiedToken] = useState(false);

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

  const activeCount = members.filter((m) => m.assignmentStatus === 'ACTIVE').length;
  const nonActiveCount = members.filter((m) => m.assignmentStatus !== 'ACTIVE').length;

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
    if (!window.confirm(`Revoke the redeemable enrollment credential for employee ${enrollment.employeeId}?`)) return;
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
    if (!window.confirm(`Confirm ${action} for ${member.name}'s administrative assignment?`)) return;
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

  const copyCredential = async (token: string) => {
    try {
      await navigator.clipboard.writeText(token);
      setCopiedToken(true);
      setTimeout(() => setCopiedToken(false), 2000);
    } catch { /* clipboard unavailable */ }
  };

  if (loading) {
    return (
      <div className="bento-view">
        <div className="bento-loading">
          <div className="bento-spinner" aria-label="Loading admin team" />
          <span>Loading administrative workforce…</span>
        </div>
      </div>
    );
  }

  return (
    <div className="bento-view">
      {/* ── Topbar ── */}
      <header className="bento-topbar">
        <div className="bento-topbar-left">
          <span style={{ fontSize: '1.25rem', color: 'var(--bento-primary-container)', display: 'flex', alignItems: 'center' }}>
            <i className="ti ti-shield-lock" />
          </span>
          <div className="bento-topbar-breadcrumb">
            <span className="bento-topbar-breadcrumb-system">Home Essential &amp; Tools Admin Portal</span>
            <span className="bento-topbar-breadcrumb-sep">/</span>
            <span className="bento-topbar-breadcrumb-page">Admin Team</span>
          </div>
        </div>
        <div className="bento-topbar-right">
          <span style={{ fontFamily: 'var(--bento-font-mono)', fontSize: '0.6875rem', color: 'var(--bento-text-muted)' }}>
            {lastUpdated ? `Updated ${new Date(lastUpdated).toLocaleTimeString()}` : ''}
          </span>
          <button type="button" className="bento-refresh-btn" disabled={loading} onClick={() => void load()}>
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

        {/* ── Error Banner ── */}
        {error && (
          <div className="bento-connectivity-banner" role="alert">
            <i className="ti ti-alert-triangle" />
            {error}
          </div>
        )}

        {/* ── Header Grid: Title + 3 Stat Pillars ── */}
        <section className="bento-admin-team-header-grid" aria-label="Administrative directory summary">
          {/* Title card */}
          <div className="bento-admin-team-title-card">
            <div>
              <div className="bento-admin-team-title-row">
                <h1 className="bento-admin-team-title">Admin Team</h1>
                <span className="bento-active-registry-badge">Active Registry</span>
              </div>
              <p className="bento-admin-team-desc">
                Governed administrative workforce and assignment state.
                Audit-grade controls for operator credential issuance and
                privilege revocation.
              </p>
            </div>
            <div className="bento-admin-team-footer-meta">
              <span className="bento-admin-team-meta-item">
                <i className="ti ti-shield-check bento-admin-team-meta-icon" style={{ color: 'var(--bento-tertiary)' }} />
                Security Policy: Multi-Factor Enforced
              </span>
              <span className="bento-admin-team-meta-item">
                <i className="ti ti-refresh bento-admin-team-meta-icon bento-admin-team-meta-icon--primary" />
                Sync: Real-Time
              </span>
            </div>
          </div>

          {/* Stat: Total Admins */}
          <div className="bento-stat-pillar">
            <div className="bento-stat-pillar-top">
              <span className="bento-stat-pillar-label">TOTAL ADMINS</span>
              <div className="bento-stat-pillar-icon-wrap">
                <i className="ti ti-users" />
              </div>
            </div>
            <div className="bento-stat-pillar-value">{members.length.toLocaleString()}</div>
            <p className="bento-stat-pillar-sub">Authorized seats</p>
          </div>

          {/* Stat: Active Status */}
          <div className="bento-stat-pillar">
            <div className="bento-stat-pillar-top">
              <span className="bento-stat-pillar-label">ACTIVE STATUS</span>
              <div className="bento-stat-pillar-icon-wrap bento-stat-pillar-icon-wrap--success">
                <i className="ti ti-circle-check" />
              </div>
            </div>
            <div className="bento-stat-pillar-value bento-stat-pillar-value--success">{activeCount.toLocaleString()}</div>
            <span className="bento-stat-pillar-tag bento-stat-pillar-tag--success">
              {members.length > 0 ? `${Math.round((activeCount / members.length) * 100)}%` : '0%'} Operational
            </span>
          </div>

          {/* Stat: Revoked */}
          <div className={`bento-stat-pillar${nonActiveCount > 0 ? ' bento-stat-pillar--danger' : ''}`}>
            <div className="bento-stat-pillar-top">
              <span className="bento-stat-pillar-label">REVOKED</span>
              <div className={`bento-stat-pillar-icon-wrap${nonActiveCount > 0 ? ' bento-stat-pillar-icon-wrap--danger' : ''}`}>
                <i className="ti ti-circle-x" />
              </div>
            </div>
            <div className={`bento-stat-pillar-value${nonActiveCount > 0 ? ' bento-stat-pillar-value--danger' : ''}`}>
              {nonActiveCount.toLocaleString()}
            </div>
            {nonActiveCount > 0 ? (
              <span className="bento-stat-pillar-tag bento-stat-pillar-tag--danger">
                Immediate freeze
              </span>
            ) : (
              <p className="bento-stat-pillar-sub">All assignments active</p>
            )}
          </div>
        </section>

        {/* ── Enrollment Credential Provisioning ── */}
        {canProvisionEnrollment ? (
          <div className="bento-provision-card">
            <div className="bento-provision-header">
              <div className="bento-provision-header-left">
                <div className="bento-provision-icon-wrap">
                  <i className="ti ti-key" />
                </div>
                <div>
                  <p className="bento-provision-title">Provision enrollment credential</p>
                  <p className="bento-provision-desc">
                    Issue a one-time credential for an authorized team. The employee uses it to register their Admin account.
                  </p>
                </div>
              </div>
              <span className="bento-ttl-badge">
                <i className="ti ti-clock bento-ttl-icon" />
                TTL: 24h Expiry
              </span>
            </div>

            <form className="bento-provision-form" onSubmit={(e) => void handleProvisionEnrollment(e)}>
              <div className="bento-form-field">
                <label className="bento-form-label" htmlFor="enrollment-employee-id">Employee ID</label>
                <div className="bento-form-input-wrap">
                  <i className="bento-form-input-icon ti ti-id-badge" />
                  <input
                    id="enrollment-employee-id"
                    className="bento-form-input bento-form-input--icon"
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    placeholder="e.g. TN-EMP-9042"
                    required
                    value={enrollmentEmployeeId}
                    onChange={(e) => setEnrollmentEmployeeId(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  />
                </div>
              </div>

              <div className="bento-form-field">
                <label className="bento-form-label" htmlFor="enrollment-team">Target team</label>
                <div className="bento-select-wrap">
                  <select
                    id="enrollment-team"
                    className="bento-form-select"
                    value={enrollmentTeam}
                    onChange={(e) => {
                      const nextTeam = e.target.value as AdminTeam;
                      setEnrollmentTeam(nextTeam);
                      if (enrollmentRole === 'PLATFORM_ADMINISTRATOR' && nextTeam !== 'PLATFORM_GOVERNANCE') {
                        setEnrollmentRole('TEAM_MEMBER');
                      }
                    }}
                  >
                    {allowedEnrollmentTeams.map((t) => (
                      <option key={t} value={t}>{t.replace(/_/g, ' ')}</option>
                    ))}
                  </select>
                  <i className="bento-select-icon ti ti-chevron-down" />
                </div>
              </div>

              <div className="bento-form-field">
                <label className="bento-form-label" htmlFor="enrollment-role">Functional role</label>
                <div className="bento-select-wrap">
                  <select
                    id="enrollment-role"
                    className="bento-form-select"
                    value={enrollmentRole}
                    onChange={(e) => setEnrollmentRole(e.target.value as AdminFunctionalRole)}
                  >
                    {ADMIN_FUNCTIONAL_ROLES.filter((r) =>
                      (functionalRole !== 'TEAM_LEADER' || r === 'TEAM_MEMBER') &&
                      (r !== 'PLATFORM_ADMINISTRATOR' || enrollmentTeam === 'PLATFORM_GOVERNANCE')
                    ).map((r) => (
                      <option key={r} value={r}>{r.replace(/_/g, ' ')}</option>
                    ))}
                  </select>
                  <i className="bento-select-icon ti ti-chevron-down" />
                </div>
              </div>

              <button
                type="submit"
                className="bento-provision-submit-btn"
                disabled={busyId === enrollmentEmployeeId || !enrollmentEmployeeId.trim()}
              >
                <i className="ti ti-send" />
                {busyId === enrollmentEmployeeId ? 'Provisioning…' : 'Provision credential'}
              </button>
            </form>

            {/* Enrollment result */}
            {enrollmentResult && (
              <div className="bento-provision-alert" role="status">
                <div className="bento-provision-alert-left">
                  <i className="ti ti-circle-check" style={{ color: 'var(--bento-tertiary)', fontSize: '1rem' }} />
                  <span>
                    Enrollment credential issued for {enrollmentResult.enrollment.employeeId}. Share securely:
                  </span>
                  <span className="bento-provision-alert-token">{enrollmentResult.credential}</span>
                </div>
                <button
                  type="button"
                  className="bento-btn-secondary"
                  style={{ padding: '0.25rem 0.75rem', whiteSpace: 'nowrap' }}
                  onClick={() => void copyCredential(enrollmentResult.credential)}
                >
                  {copiedToken ? <><i className="ti ti-check" /> Copied!</> : <><i className="ti ti-copy" /> Copy</>}
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="bento-connectivity-banner" role="status" style={{ background: 'var(--bento-surface-low)', borderColor: 'var(--bento-border-muted)', color: 'var(--bento-text-body)' }}>
            <i className="ti ti-info-circle" />
            Enrollment creation is available to authorized Team Leaders and Platform Administrators.
          </div>
        )}

        {/* ── Administrative Directory ── */}
        <div className="bento-directory-section">
          {/* Table header */}
          <div className="bento-table-header">
            <div>
              <div className="bento-table-title-row">
                <h2 className="bento-table-title">Administrative directory</h2>
                <span className="bento-table-count-badge">{members.length}</span>
              </div>
              <p className="bento-table-desc">
                Enrolled personnel with delegated system rights and team authority scopes.
              </p>
            </div>
            <div className="bento-table-controls">
              <div className="bento-search-wrap">
                <span className="bento-search-icon"><i className="ti ti-search" /></span>
                <input
                  id="admin-team-search"
                  className="bento-search-input"
                  type="search"
                  placeholder="Search administrator..."
                  value={memberQuery}
                  onChange={(e) => setMemberQuery(e.target.value)}
                  aria-label="Search administrators"
                />
              </div>
              <div className="bento-filter-select-wrap">
                <i className="ti ti-filter bento-filter-select-icon" />
                <label className="sr-only" htmlFor="admin-team-status-filter">Filter by assignment status</label>
                <select
                  id="admin-team-status-filter"
                  className="bento-filter-select"
                  value={memberStatusFilter}
                  onChange={(e) => setMemberStatusFilter(e.target.value)}
                >
                  <option value="ALL">All states</option>
                  <option value="ACTIVE">Active</option>
                  <option value="SUSPENDED">Suspended</option>
                  <option value="REVOKED">Revoked</option>
                  <option value="UNASSIGNED">Unassigned</option>
                </select>
              </div>
            </div>
          </div>

          {/* Table */}
          {members.length === 0 ? (
            <div className="bento-empty">
              <span className="bento-empty-icon"><i className="ti ti-users-off" /></span>
              No administrators visible within your governed scope.
            </div>
          ) : filteredMembers.length === 0 ? (
            <div className="bento-empty">
              <span className="bento-empty-icon"><i className="ti ti-search-off" /></span>
              No administrators match these filters.
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="bento-data-table">
                <thead>
                  <tr>
                    <th>ADMINISTRATOR</th>
                    <th>TEAM</th>
                    <th>FUNCTIONAL ROLE</th>
                    <th>ASSIGNMENT</th>
                    {canManageAssignments && <th className="text-right">ACTIONS</th>}
                  </tr>
                </thead>
                <tbody>
                  {visibleMembers.map((member) => (
                    <tr
                      key={member.id}
                      className={member.assignmentStatus === 'REVOKED' ? 'bento-table-revoked-row' : ''}
                    >
                      <td>
                        <div className="bento-admin-cell">
                          <div className={`bento-admin-avatar${member.assignmentStatus === 'REVOKED' ? ' bento-admin-avatar--revoked' : member.assignmentStatus !== 'ACTIVE' ? ' bento-admin-avatar--secondary' : ''}`}>
                            {getInitials(member.name)}
                          </div>
                          <div>
                            <p className="bento-admin-name">{member.name}</p>
                            <p className="bento-admin-email">{member.email}</p>
                            {member.employeeId && (
                              <p style={{ fontFamily: 'var(--bento-font-mono)', fontSize: '0.6875rem', color: 'var(--bento-text-muted)', marginTop: '0.0625rem' }}>
                                ID {member.employeeId}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className="bento-role-chip">
                          {member.team?.replace(/_/g, ' ') ?? '—'}
                        </span>
                      </td>
                      <td>
                        <span className="bento-role-chip">
                          {member.functionalRole?.replace(/_/g, ' ') ?? '—'}
                        </span>
                      </td>
                      <td>
                        <AssignmentStatusBadge status={member.assignmentStatus} />
                      </td>
                      {canManageAssignments && (
                        <td className="text-right">
                          {member.assignmentId && member.assignmentStatus !== 'REVOKED' ? (
                            <div className="bento-admin-actions">
                              {member.assignmentStatus === 'SUSPENDED' ? (
                                <button
                                  type="button"
                                  className="bento-action-btn-reactivate"
                                  disabled={busyId === member.assignmentId}
                                  onClick={() => void handleAssignmentStatus(member, 'ACTIVE')}
                                >
                                  {busyId === member.assignmentId ? '…' : 'Reactivate'}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  className="bento-action-btn-suspend"
                                  disabled={busyId === member.assignmentId}
                                  onClick={() => void handleAssignmentStatus(member, 'SUSPENDED')}
                                >
                                  {busyId === member.assignmentId ? '…' : 'Suspend'}
                                </button>
                              )}
                              <button
                                type="button"
                                className={`bento-action-btn-revoke${busyId === member.assignmentId ? ' bento-action-btn-revoke--disabled' : ''}`}
                                disabled={busyId === member.assignmentId}
                                onClick={() => void handleAssignmentStatus(member, 'REVOKED')}
                              >
                                {busyId === member.assignmentId ? '…' : 'Revoke'}
                              </button>
                            </div>
                          ) : (
                            <span style={{ fontFamily: 'var(--bento-font-mono)', fontSize: '0.6875rem', color: 'var(--bento-text-muted)' }}>
                              {member.assignmentStatus === 'REVOKED' ? 'Revoked' : '—'}
                            </span>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination */}
          {members.length > 0 && (
            <div className="bento-table-footer">
              <p className="bento-table-showing" aria-live="polite">
                Showing <strong>
                  {filteredMembers.length === 0 ? 0 : memberPage * MEMBERS_PER_PAGE + 1}–{Math.min((memberPage + 1) * MEMBERS_PER_PAGE, filteredMembers.length)}
                </strong> of <strong>{filteredMembers.length}</strong> administrators
              </p>
              <div className="bento-pagination">
                <button
                  type="button"
                  className="bento-page-btn"
                  disabled={memberPage === 0}
                  onClick={() => setMemberPage((p) => Math.max(0, p - 1))}
                >
                  ← Prev
                </button>
                <button type="button" className="bento-page-btn bento-page-btn--active" aria-current="page">
                  {memberPage + 1} / {memberPageCount}
                </button>
                <button
                  type="button"
                  className="bento-page-btn"
                  disabled={memberPage + 1 >= memberPageCount}
                  onClick={() => setMemberPage((p) => Math.min(memberPageCount - 1, p + 1))}
                >
                  Next →
                </button>
              </div>
            </div>
          )}
        </div>

        {/* ── Enrollment Credentials Directory ── */}
        {canProvisionEnrollment && (
          <div className="bento-directory-section">
            <div className="bento-table-header">
              <div>
                <div className="bento-table-title-row">
                  <h2 className="bento-table-title">Enrollment credentials</h2>
                  <span className="bento-table-count-badge">{enrollments.length}</span>
                </div>
                <p className="bento-table-desc">
                  One-time credentials issued under your governed scope. Redeemable credentials can be revoked.
                </p>
              </div>
            </div>

            {enrollments.length === 0 ? (
              <div className="bento-empty">
                <span className="bento-empty-icon"><i className="ti ti-key-off" /></span>
                No enrollment credentials visible within your governed scope.
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="bento-data-table">
                  <thead>
                    <tr>
                      <th>Employee ID</th>
                      <th>Target Team</th>
                      <th>Functional Role</th>
                      <th>Status</th>
                      <th>Expires</th>
                      {canRevokeEnrollment && <th className="text-right">Actions</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {enrollments.map((enrollment) => (
                      <tr key={enrollment.id}>
                        <td>
                          <span style={{ fontFamily: 'var(--bento-font-mono)', fontWeight: 600, fontSize: '0.875rem' }}>
                            {enrollment.employeeId}
                          </span>
                        </td>
                        <td>
                          <span className="bento-role-chip">
                            {enrollment.targetTeam.replace(/_/g, ' ')}
                          </span>
                        </td>
                        <td>
                          <span className="bento-role-chip">
                            {enrollment.targetFunctionalRole.replace(/_/g, ' ')}
                          </span>
                        </td>
                        <td><EnrollmentStatusBadge status={enrollment.status} /></td>
                        <td style={{ fontFamily: 'var(--bento-font-mono)', fontSize: '0.75rem', color: 'var(--bento-text-body)' }}>
                          {new Date(enrollment.expiresAt).toLocaleString()}
                        </td>
                        {canRevokeEnrollment && (
                          <td className="text-right">
                            {enrollment.status === 'REDEEMABLE' ? (
                              <button
                                type="button"
                                className="bento-action-btn-revoke"
                                disabled={busyId === enrollment.id}
                                onClick={() => void handleRevokeEnrollment(enrollment)}
                              >
                                {busyId === enrollment.id ? '…' : 'Revoke'}
                              </button>
                            ) : (
                              <span style={{ fontFamily: 'var(--bento-font-mono)', fontSize: '0.6875rem', color: 'var(--bento-text-muted)' }}>—</span>
                            )}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
