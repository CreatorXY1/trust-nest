import { useCallback, useEffect, useMemo, useState } from 'react';
import { deliveryAPI } from '../../services/api';
import { AssignmentCard, ActorTaskDetail } from '../../components/delivery/DeliveryTaskViews';
import '../seller/delivery-workspace.css';
import './delivery-portal.css';

const createIdempotencyKey = () => globalThis.crypto?.randomUUID?.()
  ?? `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;

function errorText(error) {
  const code = error?.payload?.code;
  if (code === 'VERSION_CONFLICT') return 'This delivery changed while it was open. Refresh and review the latest details.';
  if (code === 'AUTHORIZATION_REVOKED' || code === 'DELIVERY_AUTHORIZATION_DENIED') {
    return 'Your access to this delivery has changed. Refresh the queue or contact your business coordinator.';
  }
  if (code === 'DELIVERY_COMPLETION_NOT_ENABLED') return 'Delivery completion is currently unavailable. No order state was changed.';
  return error?.message || 'We could not load or update this delivery. Please try again.';
}

function OutcomeNotice({ notice }) {
  if (!notice) return null;
  return <div className={`delivery-alert delivery-alert--${notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'}>{notice.text}</div>;
}

export default function DeliveryWorkerPortalPage() {
  const [tasks, setTasks] = useState([]);
  const [selectedTaskId, setSelectedTaskId] = useState(null);
  const [filter, setFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [loadError, setLoadError] = useState('');

  const refreshTasks = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const result = await deliveryAPI.listActorTasks();
      const nextTasks = Array.isArray(result?.tasks) ? result.tasks : [];
      setTasks(nextTasks);
      setSelectedTaskId((current) => current && nextTasks.some((task) => task.taskId === current)
        ? current : nextTasks[0]?.taskId ?? null);
    } catch (error) {
      setTasks([]);
      setSelectedTaskId(null);
      setLoadError(errorText(error));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { refreshTasks(); }, [refreshTasks]);

  const filteredTasks = useMemo(() => tasks.filter((task) => {
    if (filter === 'OFFERS') return task.assignmentState === 'ASSIGNED';
    if (filter === 'ACTIVE') return task.assignmentState === 'ACCEPTED'
      && ['NOT_STARTED', 'IN_PROGRESS'].includes(task.taskState);
    if (filter === 'FAILED') return task.taskState === 'FAILED';
    return true;
  }), [tasks, filter]);

  const selectedTask = filteredTasks.find((task) => task.taskId === selectedTaskId) ?? filteredTasks[0] ?? null;

  async function runAction(task, action, value) {
    setBusy(true);
    setNotice(null);
    const common = {
      expectedTaskVersion: task.taskVersion,
      expectedAssignmentVersion: task.assignmentVersion,
      idempotencyKey: createIdempotencyKey(),
    };

    try {
      if (action === 'accept') await deliveryAPI.acceptAssignment(task.taskId, common);
      if (action === 'decline') await deliveryAPI.declineAssignment(task.taskId, { ...common, reason: value });
      if (action === 'start') await deliveryAPI.startTask(task.taskId, common);
      if (action === 'outcome') {
        const form = new FormData();
        form.append('expectedTaskVersion', String(common.expectedTaskVersion));
        form.append('expectedAssignmentVersion', String(common.expectedAssignmentVersion));
        form.append('idempotencyKey', common.idempotencyKey);
        form.append('outcome', value.outcome);
        form.append('reason', value.reason);
        const evidence = [];
        if (value.evidenceNote) evidence.push({ kind: 'NOTE', note: value.evidenceNote });
        (value.evidenceFiles ?? []).forEach((file, fileIndex) => {
          evidence.push({ kind: value.evidenceKind, fileIndex, capturedAt: new Date().toISOString() });
          form.append('files', file);
        });
        form.append('evidence', JSON.stringify(evidence));
        await deliveryAPI.recordOutcome(task.taskId, form);
      }
      if (action === 'complete') {
        const form = new FormData();
        form.append('expectedTaskVersion', String(common.expectedTaskVersion));
        form.append('expectedAssignmentVersion', String(common.expectedAssignmentVersion));
        form.append('expectedOrderVersion', String(task.orderVersion));
        form.append('idempotencyKey', common.idempotencyKey);
        const evidence = [];
        if (value.evidenceNote) evidence.push({ kind: 'NOTE', note: value.evidenceNote });
        (value.evidenceFiles ?? []).forEach((file, fileIndex) => {
          evidence.push({ kind: value.evidenceKind, fileIndex, capturedAt: new Date().toISOString() });
          form.append('files', file);
        });
        form.append('evidence', JSON.stringify(evidence));
        await deliveryAPI.completeTask(task.taskId, form);
      }

      setNotice({ kind: 'success', text: action === 'outcome' ? 'Outcome and evidence saved.'
        : action === 'complete' ? 'Delivery completed and the buyer order was updated.' : 'Delivery updated.' });
      await refreshTasks();
    } catch (error) {
      setNotice({ kind: 'error', text: errorText(error) });
      if (error?.payload?.code === 'VERSION_CONFLICT') await refreshTasks();
    } finally {
      setBusy(false);
    }
  }

  const filters = [
    { id: 'ALL', label: 'All tasks', count: tasks.length },
    { id: 'OFFERS', label: 'Needs response', count: tasks.filter((task) => task.assignmentState === 'ASSIGNED').length },
    { id: 'ACTIVE', label: 'In progress', count: tasks.filter((task) => task.assignmentState === 'ACCEPTED'
      && ['NOT_STARTED', 'IN_PROGRESS'].includes(task.taskState)).length },
    { id: 'FAILED', label: 'Failed', count: tasks.filter((task) => task.taskState === 'FAILED').length },
  ];

  return (
    <main className="delivery-workspace delivery-worker-workspace">
      <header className="delivery-page-header">
        <div>
          <h1 className="seller-portal-page-title">Your deliveries</h1>
          <p>Review each assignment, then record the work you complete.</p>
        </div>
        <button className="delivery-button delivery-button--secondary" type="button"
          onClick={refreshTasks} disabled={loading || busy}>
          <i className="ti ti-refresh" aria-hidden="true" /> Refresh
        </button>
      </header>

      <OutcomeNotice notice={notice} />

      <nav className="delivery-queue-filters" aria-label="Filter assigned deliveries">
        {filters.map((item) => (
          <button key={item.id} type="button" aria-pressed={filter === item.id}
            className={filter === item.id ? 'is-active' : ''}
            onClick={() => setFilter(item.id)}>
            {item.label}<span>{item.count}</span>
          </button>
        ))}
      </nav>

      {loadError ? (
        <section className="delivery-queue-message delivery-queue-message--error" role="alert">
          <span className="delivery-queue-message__icon" aria-hidden="true"><i className="ti ti-alert-triangle" /></span>
          <h2>Deliveries could not be loaded</h2>
          <p>{loadError}</p>
          <button className="delivery-button delivery-button--primary" type="button" onClick={refreshTasks} disabled={loading}>
            Try again
          </button>
        </section>
      ) : loading ? (
        <section className="delivery-queue-message" aria-live="polite">
          <span className="delivery-loading-indicator" aria-hidden="true" />
          <h2>Loading your assignments</h2>
          <p>Your work queue is being checked securely.</p>
        </section>
      ) : tasks.length === 0 ? (
        <section className="delivery-queue-message">
          <span className="delivery-queue-message__icon" aria-hidden="true"><i className="ti ti-truck-delivery" /></span>
          <h2>No deliveries assigned yet</h2>
          <p>When your business assigns a delivery to you, it will appear here.</p>
        </section>
      ) : filteredTasks.length === 0 ? (
        <section className="delivery-queue-message delivery-queue-message--compact">
          <h2>No tasks in this view</h2>
          <p>Choose another filter to see your assigned work.</p>
        </section>
      ) : (
        <div className="delivery-actor-layout">
          <section className="delivery-task-list" aria-label="Your assigned deliveries">
            <div className="delivery-list-heading">
              <h2>Assigned to you</h2><span>{filteredTasks.length} shown</span>
            </div>
            {filteredTasks.map((task) => (
              <AssignmentCard key={task.assignmentId} task={task}
                selected={selectedTask?.taskId === task.taskId}
                onSelect={() => setSelectedTaskId(task.taskId)} />
            ))}
          </section>
          {selectedTask ? (
            <ActorTaskDetail key={selectedTask.assignmentId} task={selectedTask}
              onAction={runAction} busy={busy} />
          ) : (
            <section className="delivery-detail delivery-detail--empty">
              <h2>Select a delivery</h2><p>Details and available actions will appear here.</p>
            </section>
          )}
        </div>
      )}

      <p className="delivery-worker-privacy-note">
        You only see work assigned to your account. Raw customer phone numbers and payment details are not shown in this portal.
      </p>
    </main>
  );
}
