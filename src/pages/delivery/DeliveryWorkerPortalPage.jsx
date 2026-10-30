import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowRight, Check, Clock3, PackageCheck, RefreshCw, Search, Sun, Moon, Truck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useDeliveryTheme } from '../../context/DeliveryThemeContext';
import { deliveryAPI } from '../../services/api';
import { AssignmentCard, ActorTaskDetail } from '../../components/delivery/DeliveryTaskViews';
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

function getTaskCounts(tasks) {
  return tasks.reduce((counts, task) => {
    counts.total += 1;
    if (task.taskState === 'COMPLETED') counts.completed += 1;
    else if (task.assignmentState === 'ACCEPTED'
      && ['NOT_STARTED', 'IN_PROGRESS'].includes(task.taskState)) counts.active += 1;
    else if (task.assignmentState === 'ASSIGNED') counts.pending += 1;
    return counts;
  }, { total: 0, completed: 0, active: 0, pending: 0 });
}

function TaskCards({ tasks, selectedTask, onSelect }) {
  return <div className="delivery-task-cards" aria-label="Your assigned deliveries">
    {tasks.map((task) => <AssignmentCard key={task.assignmentId} task={task}
      selected={selectedTask?.taskId === task.taskId} onSelect={() => onSelect(task.taskId)} />)}
  </div>;
}

export default function DeliveryWorkerPortalPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const view = ['dashboard', 'tasks', 'settings'].includes(searchParams.get('view'))
    ? searchParams.get('view') : 'dashboard';
  const { user } = useAuth();
  const { theme, toggleTheme } = useDeliveryTheme();
  const [tasks, setTasks] = useState([]);
  const [selectedTaskId, setSelectedTaskId] = useState(null);
  const [filter, setFilter] = useState('ALL');
  const [query, setQuery] = useState('');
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
    const matchesFilter = filter === 'ALL'
      || (filter === 'PENDING' && task.assignmentState === 'ASSIGNED')
      || (filter === 'ACTIVE' && task.assignmentState === 'ACCEPTED'
        && ['NOT_STARTED', 'IN_PROGRESS'].includes(task.taskState))
      || (filter === 'COMPLETED' && task.taskState === 'COMPLETED')
      || (filter === 'FAILED' && task.taskState === 'FAILED');
    if (!matchesFilter) return false;
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) return true;
    const safeSearchValues = [task.orderId, task.taskId, task.canExecute ? task.recipientName : '',
      task.canExecute ? task.address?.city : '', task.canExecute ? task.address?.province : ''];
    return safeSearchValues.some((value) => String(value || '').toLowerCase().includes(normalizedQuery));
  }), [tasks, filter, query]);

  const selectedTask = filteredTasks.find((task) => task.taskId === selectedTaskId)
    ?? filteredTasks[0] ?? null;
  const counts = useMemo(() => getTaskCounts(tasks), [tasks]);
  const filters = [
    { id: 'ALL', label: 'All tasks', count: tasks.length },
    { id: 'PENDING', label: 'Needs response', count: tasks.filter((task) => task.assignmentState === 'ASSIGNED').length },
    { id: 'ACTIVE', label: 'In progress', count: tasks.filter((task) => task.assignmentState === 'ACCEPTED'
      && ['NOT_STARTED', 'IN_PROGRESS'].includes(task.taskState)).length },
    { id: 'COMPLETED', label: 'Completed', count: counts.completed },
    { id: 'FAILED', label: 'Failed', count: tasks.filter((task) => task.taskState === 'FAILED').length },
  ];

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
      return { ok: true };
    } catch (error) {
      const text = errorText(error);
      setNotice({ kind: 'error', text });
      if (error?.payload?.code === 'VERSION_CONFLICT') await refreshTasks();
      return { ok: false, error: text };
    } finally {
      setBusy(false);
    }
  }

  function openTasks(nextFilter = 'ALL') {
    setFilter(nextFilter);
    setSearchParams({ view: 'tasks' });
  }

  const displayName = user?.name?.trim().split(/\s+/)[0] || 'there';

  if (view === 'settings') return <main className="delivery-workspace delivery-worker-workspace delivery-settings-page">
    <header className="delivery-page-header"><div><h1 className="seller-portal-page-title">Settings</h1>
      <p>Manage the appearance of your Delivery Portal.</p></div></header>
    <OutcomeNotice notice={notice} />
    <section className="delivery-panel delivery-settings-card" aria-labelledby="delivery-settings-title">
      <div className="delivery-settings-card__heading"><div><h2 id="delivery-settings-title">Appearance</h2>
        <p>Choose the display that feels comfortable for your route.</p></div></div>
      <button type="button" className="delivery-settings-row" onClick={toggleTheme} aria-pressed={theme === 'dark'}>
        <span className="delivery-settings-row__icon">{theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</span>
        <span><strong>Dark mode</strong><small>Applies your saved Home Essential & Tools Portal theme preference.</small></span>
        <span className={`delivery-switch${theme === 'dark' ? ' is-on' : ''}`} aria-label={`Dark mode ${theme === 'dark' ? 'on' : 'off'}`}><span /></span>
      </button>
      <div className="delivery-settings-row delivery-settings-row--static">
        <span className="delivery-settings-row__icon"><Truck size={18} /></span>
        <span><strong>Delivery account</strong><small>{user?.email || 'Signed-in delivery partner'}</small></span>
      </div>
    </section>
    <p className="delivery-worker-privacy-note">Profile editing, notification preferences, language, and location controls are not connected to this account in the current portal.</p>
  </main>;

  return <main className="delivery-workspace delivery-worker-workspace">
    <header className="delivery-page-header delivery-dashboard-heading">
      <div><p className="delivery-page-kicker">{view === 'tasks' ? 'DELIVERY QUEUE' : 'YOUR DELIVERY WORKSPACE'}</p>
        <h1 className="seller-portal-page-title">{view === 'tasks' ? 'My Tasks' : `Good morning, ${displayName}`}</h1>
        <p>{view === 'tasks' ? 'Review your assigned work and update each delivery.' : 'Your assigned deliveries, all in one place.'}</p></div>
      <button className="delivery-button delivery-button--secondary" type="button"
        onClick={refreshTasks} disabled={loading || busy}>
        <RefreshCw size={16} aria-hidden="true" className={loading ? 'delivery-refresh-icon is-spinning' : ''} /> Refresh
      </button>
    </header>

    {view === 'dashboard' && <section className="delivery-hero" aria-label="Delivery summary">
      <div><span className="delivery-hero__eyebrow">HOME ESSENTIAL &amp; TOOLS PORTAL DELIVERY</span>
        <h2>{counts.pending ? 'You have deliveries waiting for a response.' : 'Ready for your next delivery?'}</h2>
        <p>{counts.total} assigned {counts.total === 1 ? 'delivery' : 'deliveries'} · {counts.active} in progress · {counts.pending} need your response</p>
        <button className="delivery-hero__action" type="button" onClick={() => openTasks()}>
          View my tasks <ArrowRight size={16} aria-hidden="true" />
        </button></div>
      <img src="/images/delivery-01.svg" alt="Delivery partner carrying a parcel by motorbike" />
    </section>}

    <OutcomeNotice notice={notice} />

    {view === 'dashboard' && <section className="delivery-stat-grid" aria-label="Assigned delivery totals">
      <button type="button" className="delivery-stat-card" onClick={() => openTasks()}>
        <span className="delivery-stat-card__icon is-blue"><Truck size={18} aria-hidden="true" /></span>
        <span className="delivery-stat-card__label">Assigned deliveries</span><strong>{loading ? '—' : counts.total}</strong>
      </button>
      <button type="button" className="delivery-stat-card" onClick={() => openTasks('COMPLETED')}>
        <span className="delivery-stat-card__icon is-green"><PackageCheck size={18} aria-hidden="true" /></span>
        <span className="delivery-stat-card__label">Completed</span><strong>{loading ? '—' : counts.completed}</strong>
      </button>
      <button type="button" className="delivery-stat-card" onClick={() => openTasks('ACTIVE')}>
        <span className="delivery-stat-card__icon is-cyan"><Clock3 size={18} aria-hidden="true" /></span>
        <span className="delivery-stat-card__label">In progress</span><strong>{loading ? '—' : counts.active}</strong>
      </button>
      <button type="button" className="delivery-stat-card" onClick={() => openTasks('PENDING')}>
        <span className="delivery-stat-card__icon is-orange"><Clock3 size={18} aria-hidden="true" /></span>
        <span className="delivery-stat-card__label">Needs response</span><strong>{loading ? '—' : counts.pending}</strong>
      </button>
    </section>}

    <div className="delivery-task-toolbar">
      <div><h2>{view === 'tasks' ? 'Assigned to you' : 'Your recent deliveries'}</h2>
        <p>{view === 'tasks' ? 'Select a task to review details and available actions.' : 'Status and task details update from your assigned work queue.'}</p></div>
      <label className="delivery-search"><Search size={16} aria-hidden="true" />
        <span className="sr-only">Search assigned deliveries</span>
        <input value={query} onChange={(event) => setQuery(event.target.value)}
          placeholder="Search your deliveries" type="search" /></label>
    </div>

    {view === 'tasks' && <nav className="delivery-queue-filters" aria-label="Filter assigned deliveries">
      {filters.map((item) => <button key={item.id} type="button" aria-pressed={filter === item.id}
        className={filter === item.id ? 'is-active' : ''} onClick={() => setFilter(item.id)}>
        {item.label}<span>{item.count}</span></button>)}
    </nav>}

    {loadError ? <section className="delivery-queue-message delivery-queue-message--error" role="alert">
      <span className="delivery-queue-message__icon" aria-hidden="true"><Truck size={23} /></span>
      <h2>Deliveries could not be loaded</h2><p>{loadError}</p>
      <button className="delivery-button delivery-button--primary" type="button" onClick={refreshTasks} disabled={loading}>Try again</button>
    </section> : loading ? <section className="delivery-queue-message" aria-live="polite">
      <span className="delivery-loading-indicator" aria-hidden="true" /><h2>Loading your assignments</h2>
      <p>Your work queue is being checked securely.</p>
    </section> : tasks.length === 0 ? <section className="delivery-queue-message">
      <span className="delivery-queue-message__icon" aria-hidden="true"><PackageCheck size={23} /></span>
      <h2>No deliveries assigned yet</h2><p>When your business assigns a delivery to you, it will appear here.</p>
    </section> : filteredTasks.length === 0 ? <section className="delivery-queue-message delivery-queue-message--compact">
      <span className="delivery-queue-message__icon" aria-hidden="true"><Search size={22} /></span>
      <h2>No tasks in this view</h2><p>Change your filter or search to see assigned work.</p>
    </section> : <div className="delivery-actor-layout">
      <section className="delivery-task-list">
        <div className="delivery-list-heading"><h2>Deliveries</h2><span>{filteredTasks.length} shown</span></div>
        <TaskCards tasks={filteredTasks} selectedTask={selectedTask} onSelect={setSelectedTaskId} />
      </section>
      {selectedTask ? <ActorTaskDetail key={selectedTask.assignmentId} task={selectedTask}
        onAction={runAction} busy={busy} /> : <section className="delivery-detail delivery-detail--empty">
        <Check size={24} aria-hidden="true" /><h2>Select a delivery</h2><p>Details and available actions will appear here.</p>
      </section>}
    </div>}

    <p className="delivery-worker-privacy-note">You only see work assigned to your account. Raw customer phone numbers and payment details are not shown in this portal.</p>
  </main>;
}
