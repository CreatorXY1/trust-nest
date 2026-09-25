import { useCallback, useEffect, useMemo, useState } from 'react';
import { deliveryAPI } from '../../services/api';
import './delivery-workspace.css';

const newIdempotencyKey = () => globalThis.crypto?.randomUUID?.()
  ?? `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;

function messageFor(error) {
  const code = error?.payload?.code;
  if (code === 'DELIVERY_COMPLETION_NOT_ENABLED') return 'Delivery completion is currently closed by the server gate. No order state was changed.';
  if (code === 'VERSION_CONFLICT') return 'This task changed while you were viewing it. Refresh the list and try again.';
  if (code === 'AUTHORIZATION_REVOKED' || code === 'DELIVERY_AUTHORIZATION_DENIED') return 'Your delivery assignment is no longer authorized. Refresh the list or contact the business owner.';
  if (code === 'CAPABILITY_MANAGEMENT_GATE_CLOSED') return 'Delivery capability management is currently closed.';
  return error?.message || 'The request could not be completed. Refresh the task and try again.';
}

function dateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
}

function addressLines(address = {}) {
  return [address.line1, address.line2, address.city, address.province,
    address.postalCode, address.country].filter(Boolean);
}

function StateLabel({ value }) {
  const text = String(value || 'UNKNOWN').replaceAll('_', ' ').toLowerCase()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
  return <span className={`delivery-state delivery-state--${String(value || '').toLowerCase()}`}>{text}</span>;
}

function AssignmentCard({ task, selected, onSelect }) {
  return (
    <button type="button" className={`delivery-task-row${selected ? ' is-selected' : ''}`}
      onClick={onSelect} aria-pressed={selected}>
      <span className="delivery-task-row__top">
        <span className="delivery-order-ref">{task.orderId ? `Order ${task.orderId}` : `Task ${task.taskId}`}</span>
        <StateLabel value={task.taskState} />
      </span>
      <span className="delivery-task-row__meta">
        <span>{task.canExecute ? (task.recipientName || task.businessName || 'Delivery task') : 'Assignment needs your response'}</span>
        <span>{task.assignmentState === 'ASSIGNED' ? 'Needs your response' : 'Assigned to you'}</span>
      </span>
      <span className="delivery-task-row__bottom">
        <span>{task.canExecute ? (task.address?.city || task.address?.province || 'Address unavailable') : 'Details hidden'}</span>
        <span>{task.canExecute ? `${task.items?.length || 0} ${task.items?.length === 1 ? 'item' : 'items'}` : 'Details hidden'}</span>
      </span>
    </button>
  );
}

function ActorTaskDetail({ task, onAction, busy }) {
  const [declineReason, setDeclineReason] = useState('');
  const [outcome, setOutcome] = useState('FAILED');
  const [outcomeReason, setOutcomeReason] = useState('');
  const [completionNote, setCompletionNote] = useState('');
  const address = addressLines(task.address);

  return (
    <section className="delivery-detail" aria-labelledby="delivery-detail-title">
      <div className="delivery-detail__header">
        <div>
          <p className="delivery-detail__eyebrow">Assigned delivery</p>
          <h2 id="delivery-detail-title">{task.orderId ? `Order ${task.orderId}` : 'Assignment details unavailable'}</h2>
          <p className="delivery-muted">Task {task.taskId}</p>
        </div>
        <div className="delivery-detail__states">
          <StateLabel value={task.taskState} />
          <StateLabel value={task.assignmentState} />
        </div>
      </div>

      <div className="delivery-detail__facts">
        <div className="delivery-fact">
          <span className="delivery-fact__label">Deliver to</span>
          <strong>{task.recipientName || 'Recipient name unavailable'}</strong>
          {address.length ? <address>{address.map((line) => <span key={line}>{line}</span>)}</address>
            : <span className="delivery-muted">Address unavailable. Contact the business owner before starting.</span>}
        </div>
        <div className="delivery-fact">
          <span className="delivery-fact__label">Business</span>
          <strong>{task.canExecute ? (task.businessName || 'TrustNest seller') : 'Business details hidden'}</strong>
          <span className="delivery-muted">Assigned {dateTime(task.assignedAt)}</span>
        </div>
      </div>

      <div className="delivery-items">
        <h3>Order items</h3>
        {task.items?.length ? <ul>{task.items.map((item, index) => (
          <li key={`${item.name}-${index}`}><span>{item.name || 'Item'}</span><span>Qty {item.quantity}</span></li>
        ))}</ul> : <p className="delivery-muted">Item summary unavailable.</p>}
      </div>

      <div className="delivery-detail__meta">
        <span>Started {dateTime(task.startedAt)}</span>
        <span>{task.canExecute ? <>Order status <StateLabel value={task.orderState} /></> : 'Order details hidden'}</span>
      </div>

      {task.assignmentState === 'ASSIGNED' && (
        <div className="delivery-actions">
          <p className="delivery-callout">Review the address and item summary before responding to this assignment.</p>
          <div className="delivery-action-buttons">
            <button className="seller-btn-primary" type="button" disabled={busy || !task.canExecute || !address.length}
              onClick={() => onAction(task, 'accept')}>Accept assignment</button>
            <button className="seller-btn-secondary" type="button" disabled={busy}
              onClick={() => setDeclineReason((value) => value ? '' : ' ') }>
              {declineReason ? 'Cancel decline' : 'Decline'}
            </button>
          </div>
          {task.canExecute && !address.length && <p className="delivery-muted">Accept is unavailable because this task has no delivery address.</p>}
          {!task.canExecute && <p className="delivery-callout">Your Delivery Actor capability is inactive. The order address is hidden; you may decline this offer or contact the business owner.</p>}
          {declineReason && <form className="delivery-inline-form" onSubmit={(event) => {
            event.preventDefault(); onAction(task, 'decline', declineReason.trim());
          }}>
            <label htmlFor={`decline-${task.assignmentId}`}>Reason for declining</label>
            <textarea id={`decline-${task.assignmentId}`} value={declineReason.trim()}
              onChange={(event) => setDeclineReason(event.target.value)} maxLength={1024} required />
            <button className="seller-btn-primary" type="submit" disabled={busy || !declineReason.trim()}>Submit decline</button>
          </form>}
        </div>
      )}

      {task.assignmentState === 'ACCEPTED' && task.taskState === 'NOT_STARTED' && (
        <div className="delivery-actions">
          <p className="delivery-callout">Starting records this delivery attempt. Confirm the task details before continuing.</p>
          <button className="seller-btn-primary" type="button" disabled={busy || !task.canExecute || !address.length}
            onClick={() => onAction(task, 'start')}>Start delivery</button>
        </div>
      )}

      {task.assignmentState === 'ACCEPTED' && task.taskState === 'IN_PROGRESS' && (
        <div className="delivery-actions">
          <h3>Record an outcome</h3>
          <form className="delivery-inline-form" onSubmit={(event) => {
            event.preventDefault(); onAction(task, 'outcome', { outcome, reason: outcomeReason.trim() });
          }}>
            <label htmlFor={`outcome-${task.taskId}`}>Outcome</label>
            <select id={`outcome-${task.taskId}`} value={outcome} onChange={(event) => setOutcome(event.target.value)}>
              <option value="FAILED">Delivery failed</option>
              <option value="RETURNED">Return to seller</option>
              <option value="CANCELLED">Cancel task</option>
            </select>
            <label htmlFor={`outcome-reason-${task.taskId}`}>Reason</label>
            <textarea id={`outcome-reason-${task.taskId}`} value={outcomeReason}
              onChange={(event) => setOutcomeReason(event.target.value)} maxLength={1024} required />
            <button className="seller-btn-secondary" type="submit" disabled={busy || !outcomeReason.trim()}>
              Save outcome
            </button>
          </form>
          <div className="delivery-inline-form delivery-complete-form">
            <label htmlFor={`completion-note-${task.taskId}`}>Completion note</label>
            <textarea id={`completion-note-${task.taskId}`} value={completionNote}
              onChange={(event) => setCompletionNote(event.target.value)} maxLength={1024}
              placeholder="Add a short delivery handoff note" />
            <button className="seller-btn-primary" type="button" disabled={busy || !completionNote.trim()}
              onClick={() => onAction(task, 'complete', completionNote.trim())}>Complete delivery</button>
            <p className="delivery-muted">The server checks the completion gate and order version before any state change.</p>
          </div>
        </div>
      )}

      {task.taskState === 'FAILED' && (
        <p className="delivery-callout">This task has failed. A retry route is not currently available in the portal; keep this task identity for any governed retry.</p>
      )}
    </section>
  );
}

function SellerTaskManagement({ tasks, capabilities, loading, error, onRefresh, onPropose, onActivate, busy }) {
  const activeCapabilities = capabilities.filter((item) => item.status === 'ACTIVE');
  const [targets, setTargets] = useState({});
  const predecessorStatuses = new Set(['DECLINED', 'REVOKED', 'CANCELLED', 'CLOSED']);

  if (error) return <section className="delivery-panel"><h2>Business delivery tasks</h2>
    <p className="delivery-alert delivery-alert--error">{error}</p>
    <button className="seller-btn-secondary" type="button" onClick={onRefresh}>Try again</button>
  </section>;

  return (
    <section className="delivery-management">
      <div className="delivery-section-heading">
        <div><h2>Business delivery tasks</h2><p>Review task and assignment history for this business.</p></div>
        <button className="seller-btn-secondary" type="button" onClick={onRefresh} disabled={loading}>Refresh</button>
      </div>
      {activeCapabilities.length === 0 && <p className="delivery-callout">
        No active Delivery Actor capability is available for assignment. Capability changes remain controlled by the server gate.
      </p>}
      {loading ? <p className="delivery-empty">Loading business tasks…</p> : tasks.length === 0
        ? <p className="delivery-empty">No delivery tasks are available for this business yet.</p>
        : <div className="delivery-management-list">{tasks.map((task) => {
          const assignments = task.assignments ?? [];
          const linkedPredecessors = new Set(assignments.map((assignment) => assignment.predecessorAssignmentId).filter(Boolean));
          const predecessor = [...assignments].reverse().find((assignment) => predecessorStatuses.has(assignment.status)
            && !linkedPredecessors.has(assignment.assignmentId));
          const hasAssignmentHistory = assignments.length > 0;
          const hasActivePrimaryAssignment = assignments.some((assignment) => assignment.isPrimary
            && ['PROPOSED', 'ASSIGNED', 'ACCEPTED'].includes(assignment.status));
          const canPropose = activeCapabilities.length > 0
            && ['NOT_STARTED', 'IN_PROGRESS'].includes(task.taskState)
            && !hasActivePrimaryAssignment && (!hasAssignmentHistory || predecessor);
          return (
            <article className="delivery-management-row" key={task.taskId}>
            <div className="delivery-management-row__summary">
              <div><span className="delivery-order-ref">Order {task.orderId}</span>
                <span className="delivery-muted">Task {task.taskId}</span></div>
              <StateLabel value={task.taskState} />
            </div>
            <div className="delivery-assignment-history">
              {task.assignments?.length ? task.assignments.map((assignment) => (
                <div className="delivery-assignment-entry" key={assignment.assignmentId}>
                  <span>{assignment.actorSubjectType === 'INTERNAL_USER' ? `Actor …${String(assignment.actorUserId || '').slice(-6)}` : 'External provider'}</span>
                  <StateLabel value={assignment.status} />
                  {assignment.status === 'PROPOSED' && <button className="seller-btn-primary seller-btn-primary--small"
                    type="button" disabled={busy} onClick={() => onActivate(task, assignment)}>Activate assignment</button>}
                </div>
              )) : <span className="delivery-muted">No assignment history</span>}
            </div>
            {canPropose && (
              <form className="delivery-assign-form" onSubmit={(event) => {
                event.preventDefault(); onPropose(task, targets[task.taskId], predecessor?.assignmentId ?? null);
              }}>
                <label htmlFor={`target-${task.taskId}`}>Assign an active Delivery Actor</label>
                <select id={`target-${task.taskId}`} value={targets[task.taskId] || ''}
                  onChange={(event) => setTargets((current) => ({ ...current, [task.taskId]: event.target.value }))}>
                  <option value="">Choose an actor</option>
                  {activeCapabilities.map((capability) => <option key={capability.id} value={capability.user_id}>
                    Internal actor …{String(capability.user_id).slice(-6)}
                  </option>)}
                </select>
                <button className="seller-btn-secondary" type="submit" disabled={busy || !targets[task.taskId]}>
                  Propose assignment
                </button>
              </form>
            )}
            {!hasActivePrimaryAssignment && activeCapabilities.length > 0 && hasAssignmentHistory
              && !predecessor && ['NOT_STARTED', 'IN_PROGRESS'].includes(task.taskState)
              && <p className="delivery-muted">A valid predecessor assignment is unavailable. Refresh the task history before assigning again.</p>}
            </article>
          );
        })}</div>}
    </section>
  );
}

export default function DeliveryWorkspacePage() {
  const [view, setView] = useState('actor');
  const [actorTasks, setActorTasks] = useState([]);
  const [sellerTasks, setSellerTasks] = useState([]);
  const [capabilities, setCapabilities] = useState([]);
  const [selectedTaskId, setSelectedTaskId] = useState(null);
  const [actorLoading, setActorLoading] = useState(true);
  const [managementLoading, setManagementLoading] = useState(false);
  const [managementError, setManagementError] = useState('');
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);
  const selectedTask = useMemo(() => actorTasks.find((task) => task.taskId === selectedTaskId)
    ?? actorTasks[0] ?? null, [actorTasks, selectedTaskId]);

  const refreshActor = useCallback(async () => {
    setActorLoading(true);
    try {
      const result = await deliveryAPI.listActorTasks();
      setActorTasks(result?.tasks ?? []);
      setSelectedTaskId((current) => current && result?.tasks?.some((task) => task.taskId === current)
        ? current : result?.tasks?.[0]?.taskId ?? null);
    } catch (error) {
      setActorTasks([]);
      setSelectedTaskId(null);
      setNotice({ kind: 'error', text: messageFor(error) });
    } finally { setActorLoading(false); }
  }, []);

  const refreshManagement = useCallback(async () => {
    setManagementLoading(true);
    setManagementError('');
    const [taskResult, capabilityResult] = await Promise.allSettled([
      deliveryAPI.listSellerTasks(), deliveryAPI.listCapabilities(),
    ]);
    let nextError = '';
    if (taskResult.status === 'fulfilled') setSellerTasks(taskResult.value?.tasks ?? []);
    else nextError = taskResult.reason?.payload?.code === 'SELLER_MANAGEMENT_DENIED'
      || taskResult.reason?.status === 403
      ? 'Business task management is available to authorized business Owners.'
      : messageFor(taskResult.reason);
    if (capabilityResult.status === 'fulfilled') setCapabilities(capabilityResult.value?.capabilities ?? []);
    else if (!nextError) nextError = messageFor(capabilityResult.reason);
    setManagementError(nextError);
    setManagementLoading(false);
  }, []);

  const refreshCurrentView = useCallback(() => view === 'actor' ? refreshActor() : refreshManagement(),
    [view, refreshActor, refreshManagement]);

  useEffect(() => { refreshActor(); }, [refreshActor]);

  const runActorAction = async (task, action, value) => {
    setBusy(true); setNotice(null);
    const common = { expectedTaskVersion: task.taskVersion,
      expectedAssignmentVersion: task.assignmentVersion, idempotencyKey: newIdempotencyKey() };
    try {
      if (action === 'accept') await deliveryAPI.acceptAssignment(task.taskId, common);
      if (action === 'decline') await deliveryAPI.declineAssignment(task.taskId, { ...common, reason: value });
      if (action === 'start') await deliveryAPI.startTask(task.taskId, common);
      if (action === 'outcome') await deliveryAPI.recordOutcome(task.taskId, { ...common,
        outcome: value.outcome, reason: value.reason });
      if (action === 'complete') await deliveryAPI.completeTask(task.taskId, { ...common,
        expectedOrderVersion: task.orderVersion, evidence: [{ kind: 'NOTE', note: value }] });
      setNotice({ kind: 'success', text: 'Delivery task updated.' });
      await refreshActor();
    } catch (error) {
      setNotice({ kind: 'error', text: messageFor(error) });
      if (error?.payload?.code === 'VERSION_CONFLICT') await refreshActor();
    } finally { setBusy(false); }
  };

  const proposeAssignment = async (task, targetUserId, predecessorAssignmentId) => {
    if (!targetUserId) return;
    setBusy(true); setNotice(null);
    try {
      await deliveryAPI.proposeAssignment(task.taskId, {
        targetUserId, predecessorAssignmentId: predecessorAssignmentId ?? undefined,
        expectedTaskVersion: task.taskVersion, idempotencyKey: newIdempotencyKey(),
      });
      setNotice({ kind: 'success', text: 'Assignment proposal created. Activate it after reviewing the task history.' });
      await refreshManagement();
    } catch (error) { setNotice({ kind: 'error', text: messageFor(error) }); }
    finally { setBusy(false); }
  };

  const activateAssignment = async (task, assignment) => {
    setBusy(true); setNotice(null);
    try {
      await deliveryAPI.activateAssignment(assignment.assignmentId, {
        expectedTaskVersion: task.taskVersion,
        expectedAssignmentVersion: assignment.version,
        idempotencyKey: newIdempotencyKey(),
      });
      setNotice({ kind: 'success', text: 'Assignment activated.' });
      await Promise.all([refreshActor(), refreshManagement()]);
    } catch (error) { setNotice({ kind: 'error', text: messageFor(error) }); }
    finally { setBusy(false); }
  };

  return (
    <main className="delivery-workspace">
      <header className="delivery-page-header">
        <div><h1 className="seller-portal-page-title">Delivery</h1>
          <p>Assigned deliveries and business task oversight.</p></div>
        <button className="seller-btn-secondary" type="button" onClick={refreshCurrentView} disabled={view === 'actor' ? actorLoading : managementLoading}>
          <i className="ti ti-refresh" aria-hidden="true" /> Refresh
        </button>
      </header>

      {notice && <div className={`delivery-alert delivery-alert--${notice.kind}`} role="status">{notice.text}</div>}

      <div className="delivery-view-tabs" role="group" aria-label="Delivery workspace views">
        <button type="button" aria-pressed={view === 'actor'} className={view === 'actor' ? 'is-active' : ''}
          onClick={() => setView('actor')}>My deliveries <span>{actorTasks.length}</span></button>
        <button type="button" aria-pressed={view === 'management'} className={view === 'management' ? 'is-active' : ''}
          onClick={() => { setView('management'); refreshManagement(); }}>Business tasks <span>{sellerTasks.length}</span></button>
      </div>

      {view === 'actor' ? (
        <div className="delivery-actor-layout">
          <section className="delivery-task-list" aria-label="Assigned deliveries">
            <div className="delivery-list-heading"><h2>Assigned to me</h2><span>{actorTasks.length} active</span></div>
            {actorLoading ? <p className="delivery-empty">Loading assigned deliveries…</p>
              : actorTasks.length === 0 ? <div className="delivery-empty-state">
                <i className="ti ti-truck-delivery" aria-hidden="true" />
                <h3>No assigned deliveries</h3>
                <p>New assignments from your business will appear here.</p>
              </div> : actorTasks.map((task) => <AssignmentCard key={task.assignmentId} task={task}
                selected={selectedTask?.taskId === task.taskId} onSelect={() => setSelectedTaskId(task.taskId)} />)}
          </section>
          {selectedTask ? <ActorTaskDetail key={selectedTask.assignmentId} task={selectedTask} onAction={runActorAction} busy={busy} />
            : <section className="delivery-detail delivery-detail--empty"><h2>Select a delivery</h2>
              <p>Assignment details and available actions will appear here.</p></section>}
        </div>
      ) : <SellerTaskManagement tasks={sellerTasks} capabilities={capabilities}
        loading={managementLoading} error={managementError} onRefresh={refreshManagement}
        onPropose={proposeAssignment} onActivate={activateAssignment} busy={busy} />}
    </main>
  );
}
