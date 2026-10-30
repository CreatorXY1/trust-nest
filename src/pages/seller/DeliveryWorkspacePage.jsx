import { useCallback, useEffect, useState } from 'react';
import { AlertOctagon, AlertTriangle, UserCheck } from 'lucide-react';
import ConfirmationDialog from '../../components/ui/ConfirmationDialog';
import { useAuth } from '../../context/AuthContext';
import { deliveryAPI } from '../../services/api';
import './delivery-workspace.css';
import { StateLabel } from '../../components/delivery/DeliveryTaskViews';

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

function AssignmentManagementActions({ task, assignment, eligibleWorkers, actorUserId, busy,
  onActivate, onRevoke, onCancel, onReassign }) {
  const [action, setAction] = useState('');
  const [reason, setReason] = useState('');
  const [targetUserId, setTargetUserId] = useState('');

  // Modals for Actions 2, 3, 4
  const [showActivateModal, setShowActivateModal] = useState(false);
  const [showRevokeModal, setShowRevokeModal] = useState(false);
  const [revokeReason, setRevokeReason] = useState('');
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  const assignedWorker = eligibleWorkers.find((item) =>
    String(item.userId).toLowerCase() === String(assignment.actorUserId).toLowerCase());
  const workerName = assignedWorker?.displayName || (assignment.actorSubjectType === 'INTERNAL_USER'
    ? `Actor …${String(assignment.actorUserId || '').slice(-6)}`
    : 'External provider');

  const reassignTargets = eligibleWorkers.filter((item) =>
    String(item.userId).toLowerCase() !== String(assignment.actorUserId).toLowerCase()
    && String(item.userId).toLowerCase() !== String(actorUserId).toLowerCase());
  const canMutateAssignment = ['ASSIGNED', 'ACCEPTED'].includes(assignment.status);
  const canReassign = canMutateAssignment && reassignTargets.length > 0
    && ['NOT_STARTED', 'IN_PROGRESS'].includes(task.taskState);

  const submitReassign = (event) => {
    event.preventDefault();
    const normalizedReason = reason.trim();
    if (!normalizedReason || !targetUserId) return;
    onReassign(task, assignment, targetUserId, normalizedReason);
    setAction('');
    setReason('');
    setTargetUserId('');
  };

  return (
    <div className="delivery-assignment-controls">
      {assignment.status === 'PROPOSED' && (
        <button
          className="seller-btn-primary seller-btn-primary--small"
          type="button"
          disabled={busy}
          onClick={() => setShowActivateModal(true)}
        >
          Activate assignment
        </button>
      )}
      {canMutateAssignment && (
        <>
          <button
            className="seller-btn-secondary seller-btn-primary--small"
            type="button"
            disabled={busy}
            onClick={() => {
              setRevokeReason('');
              setShowRevokeModal(true);
            }}
          >
            Revoke assignment
          </button>
          <button
            className="seller-btn-secondary seller-btn-primary--small"
            type="button"
            disabled={busy}
            onClick={() => {
              setCancelReason('');
              setShowCancelModal(true);
            }}
          >
            Cancel assignment
          </button>
        </>
      )}
      {canReassign && (
        <button
          className="seller-btn-secondary seller-btn-primary--small"
          type="button"
          disabled={busy}
          onClick={() => { setAction(action === 'REASSIGN' ? '' : 'REASSIGN'); setReason(''); }}
        >
          Reassign
        </button>
      )}

      {action === 'REASSIGN' && (
        <form className="delivery-assignment-action-form" onSubmit={submitReassign}>
          <label>
            New Delivery Actor
            <select value={targetUserId} onChange={(event) => setTargetUserId(event.target.value)} required>
              <option value="">Choose an active Delivery Actor</option>
              {reassignTargets.map((item) => (
                <option key={item.userId} value={item.userId}>{item.displayName || `Delivery Worker …${String(item.userId).slice(-6)}`}</option>
              ))}
            </select>
          </label>
          <label>
            Reason
            <textarea value={reason} onChange={(event) => setReason(event.target.value)} maxLength={1024} required />
          </label>
          <button
            className="seller-btn-primary seller-btn-primary--small"
            type="submit"
            disabled={busy || !reason.trim() || !targetUserId}
          >
            Confirm reassignment
          </button>
          <button
            className="seller-btn-secondary seller-btn-primary--small"
            type="button"
            onClick={() => setAction('')}
          >
            Keep assignment
          </button>
        </form>
      )}

      {/* Action 2: Seller Portal — Activate Assignment Confirmation Modal */}
      <ConfirmationDialog
        isOpen={showActivateModal}
        onClose={() => setShowActivateModal(false)}
        onConfirm={async () => {
          const res = await onActivate(task, assignment);
          if (res?.ok !== false) setShowActivateModal(false);
          return res;
        }}
        title="Activate Delivery Assignment?"
        description="You are about to activate the proposed delivery worker assignment."
        variant="primary"
        icon={<UserCheck size={20} />}
        details={[
          { label: 'Order ID', value: task.orderId },
          { label: 'Delivery task ID', value: task.taskId },
          { label: 'Delivery worker name', value: workerName },
          { label: 'Current assignment status', value: assignment.status },
        ]}
        explanation="Activating this assignment will confirm the selected worker's assignment to the delivery task. The worker will be able to access the assigned task through the Delivery Portal."
        cancelLabel="Go Back"
        confirmLabel="Activate Assignment"
        loading={busy}
      />

      {/* Action 3: Seller Portal — Revoke Assignment Confirmation Modal */}
      <ConfirmationDialog
        isOpen={showRevokeModal}
        onClose={() => setShowRevokeModal(false)}
        onConfirm={async () => {
          const res = await onRevoke(task, assignment, revokeReason.trim());
          if (res?.ok !== false) setShowRevokeModal(false);
          return res;
        }}
        title="Revoke Delivery Assignment?"
        description="Are you sure you want to revoke this delivery worker's assignment?"
        variant="warning"
        icon={<AlertTriangle size={20} />}
        details={[
          { label: 'Order ID', value: task.orderId },
          { label: 'Delivery task ID', value: task.taskId },
          { label: 'Delivery worker name', value: workerName },
          { label: 'Current assignment status', value: assignment.status },
        ]}
        explanation="The delivery worker will lose access to this assignment if the revocation succeeds. You may need to assign another eligible worker."
        reason={revokeReason}
        onReasonChange={setRevokeReason}
        reasonLabel="Reason for revocation"
        reasonPlaceholder="Provide a reason for revoking this assignment (required)"
        reasonRequired={true}
        cancelLabel="Keep Assignment"
        confirmLabel="Revoke Assignment"
        loading={busy}
      />

      {/* Action 4: Seller Portal — Cancel Assignment Confirmation Modal */}
      <ConfirmationDialog
        isOpen={showCancelModal}
        onClose={() => setShowCancelModal(false)}
        onConfirm={async () => {
          const res = await onCancel(task, assignment, cancelReason.trim());
          if (res?.ok !== false) setShowCancelModal(false);
          return res;
        }}
        title="Cancel Delivery Assignment?"
        description="Are you sure you want to cancel this delivery assignment?"
        variant="destructive"
        icon={<AlertOctagon size={20} />}
        details={[
          { label: 'Order ID', value: task.orderId },
          { label: 'Delivery task ID', value: task.taskId },
          { label: 'Delivery worker name', value: workerName },
          { label: 'Current assignment status', value: assignment.status },
        ]}
        explanation="Cancelling this assignment will terminate the current assignment according to the delivery workflow rules. This may require a new assignment before delivery can continue."
        reason={cancelReason}
        onReasonChange={setCancelReason}
        reasonLabel="Reason for cancellation"
        reasonPlaceholder="Provide a reason for cancelling this assignment (required)"
        reasonRequired={true}
        cancelLabel="Keep Assignment"
        confirmLabel="Cancel Assignment"
        loading={busy}
      />
    </div>
  );
}

function SellerTaskManagement({ tasks, eligibleWorkers, actorUserId, loading, error, onRefresh, onPropose,
  onActivate, onRevoke, onCancel, onReassign, busy }) {
  const assignableWorkers = eligibleWorkers.filter((item) =>
    String(item.userId).toLowerCase() !== String(actorUserId).toLowerCase());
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
      {assignableWorkers.length === 0 && <p className="delivery-callout">
        No active Delivery Worker with current assignment authority is available for this business. Capability changes remain controlled by the server gate.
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
          const canPropose = assignableWorkers.length > 0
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
                  {assignment.status === 'DECLINED' && <div className="delivery-decline-follow-up">
                    <p><strong>Decline reason:</strong> {assignment.declineReason || 'Not recorded'}</p>
                    <p><strong>Worker contact:</strong> {assignment.declineContactPhone || 'No contact snapshot recorded'}</p>
                  </div>}
                  <AssignmentManagementActions task={task} assignment={assignment}
                    eligibleWorkers={assignableWorkers} actorUserId={actorUserId} busy={busy} onActivate={onActivate}
                    onRevoke={onRevoke} onCancel={onCancel} onReassign={onReassign} />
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
                  {assignableWorkers.map((worker) => <option key={worker.userId} value={worker.userId}>
                    {worker.displayName || `Delivery Worker …${String(worker.userId).slice(-6)}`}
                  </option>)}
                </select>
                <button className="seller-btn-secondary" type="submit" disabled={busy || !targets[task.taskId]}>
                  Propose assignment
                </button>
              </form>
            )}
            {!hasActivePrimaryAssignment && assignableWorkers.length > 0 && hasAssignmentHistory
              && !predecessor && ['NOT_STARTED', 'IN_PROGRESS'].includes(task.taskState)
              && <p className="delivery-muted">A valid predecessor assignment is unavailable. Refresh the task history before assigning again.</p>}
            </article>
          );
        })}</div>}
    </section>
  );
}

function SellerDeliveryAssignmentPanel() {
  const { user } = useAuth();
  const actorUserId = user?.id ?? '';
  const [sellerTasks, setSellerTasks] = useState([]);
  const [eligibleWorkers, setEligibleWorkers] = useState([]);
  const [managementLoading, setManagementLoading] = useState(false);
  const [managementError, setManagementError] = useState('');
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);

  const refreshManagement = useCallback(async () => {
    setManagementLoading(true);
    setManagementError('');
    const [taskResult, capabilityResult] = await Promise.allSettled([
      deliveryAPI.listSellerTasks(), deliveryAPI.listEligibleDeliveryWorkers(),
    ]);
    let nextError = '';
    if (taskResult.status === 'fulfilled') setSellerTasks(taskResult.value?.tasks ?? []);
    else nextError = taskResult.reason?.payload?.code === 'SELLER_MANAGEMENT_DENIED'
      || taskResult.reason?.status === 403
      ? 'Business task management is available to authorized business Owners and Managers.'
      : messageFor(taskResult.reason);
    if (capabilityResult.status === 'fulfilled') setEligibleWorkers(capabilityResult.value?.workers ?? []);
    else if (!nextError) nextError = messageFor(capabilityResult.reason);
    setManagementError(nextError);
    setManagementLoading(false);
  }, []);

  useEffect(() => { refreshManagement(); }, [refreshManagement]);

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
      await refreshManagement();
      return { ok: true };
    } catch (error) {
      const text = messageFor(error);
      setNotice({ kind: 'error', text });
      return { ok: false, error: text };
    }
    finally { setBusy(false); }
  };

  const updateAssignment = async (task, assignment, operation, payload = {}) => {
    setBusy(true); setNotice(null);
    const body = {
      expectedTaskVersion: task.taskVersion,
      expectedAssignmentVersion: assignment.version,
      idempotencyKey: newIdempotencyKey(),
      ...payload,
    };
    try {
      if (operation === 'revoke') await deliveryAPI.revokeAssignment(assignment.assignmentId, body);
      if (operation === 'cancel') await deliveryAPI.cancelAssignment(assignment.assignmentId, body);
      if (operation === 'reassign') await deliveryAPI.reassignTask(task.taskId, {
        ...body, assignmentId: assignment.assignmentId,
      });
      setNotice({ kind: 'success', text: operation === 'reassign'
        ? 'The prior assignment was closed and a successor was created for the same task.'
        : operation === 'revoke' ? 'Assignment authority was revoked.' : 'Assignment was cancelled.' });
      await refreshManagement();
      return { ok: true };
    } catch (error) {
      const text = messageFor(error);
      setNotice({ kind: 'error', text });
      return { ok: false, error: text };
    }
    finally { setBusy(false); }
  };

  const revokeAssignment = (task, assignment, reason) => updateAssignment(task, assignment, 'revoke', { reason });
  const cancelAssignment = (task, assignment, reason) => updateAssignment(task, assignment, 'cancel', { reason });
  const reassignAssignment = (task, assignment, targetUserId, reason) => updateAssignment(task, assignment, 'reassign', {
    targetUserId, reason,
  });

  return (
    <section className="delivery-workspace" aria-labelledby="seller-delivery-assignments-title">
      <header className="delivery-page-header">
        <div><h2 id="seller-delivery-assignments-title">Delivery assignments</h2>
          <p>Assign a delivery worker to tasks started from your orders.</p></div>
        <button className="seller-btn-secondary" type="button" onClick={refreshManagement} disabled={managementLoading}>
          <i className="ti ti-refresh" aria-hidden="true" /> Refresh
        </button>
      </header>

      {notice && <div className={`delivery-alert delivery-alert--${notice.kind}`} role="status">{notice.text}</div>}

      <SellerTaskManagement tasks={sellerTasks} eligibleWorkers={eligibleWorkers} actorUserId={actorUserId}
        loading={managementLoading} error={managementError} onRefresh={refreshManagement}
        onPropose={proposeAssignment} onActivate={activateAssignment} onRevoke={revokeAssignment}
        onCancel={cancelAssignment} onReassign={reassignAssignment} busy={busy} />
    </section>
  );
}

export default SellerDeliveryAssignmentPanel;
