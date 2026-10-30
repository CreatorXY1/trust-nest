import { useState } from 'react';
import { CheckCircle2, Truck } from 'lucide-react';
import ConfirmationDialog from '../ui/ConfirmationDialog';

function dateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
}

function addressLines(address = {}) {
  return [address.line1, address.line2, address.city, address.province,
    address.postalCode, address.country].filter(Boolean);
}

export function StateLabel({ value }) {
  const text = String(value || 'UNKNOWN').replaceAll('_', ' ').toLowerCase()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
  return <span className={`delivery-state delivery-state--${String(value || '').toLowerCase()}`}>{text}</span>;
}

export function AssignmentCard({ task, selected, onSelect }) {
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

export function ActorTaskDetail({ task, onAction, busy }) {
  const [declineReason, setDeclineReason] = useState('');
  const [outcome, setOutcome] = useState('SUCCEEDED');
  const [outcomeReason, setOutcomeReason] = useState('');
  const [evidenceNote, setEvidenceNote] = useState('');
  const [evidenceKind, setEvidenceKind] = useState('PHOTO');
  const [evidenceFiles, setEvidenceFiles] = useState([]);
  const [evidenceError, setEvidenceError] = useState('');
  const [showStartDeliveryModal, setShowStartDeliveryModal] = useState(false);
  const [showConfirmDeliveredModal, setShowConfirmDeliveredModal] = useState(false);
  const address = task.canExecute ? addressLines(task.address) : [];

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
          <strong>{task.canExecute ? (task.recipientName || 'Recipient name unavailable') : 'Recipient details hidden'}</strong>
          {address.length ? <address>{address.map((line) => <span key={line}>{line}</span>)}</address>
            : <span className="delivery-muted">Address unavailable. Contact the business owner before starting.</span>}
        </div>
        <div className="delivery-fact">
          <span className="delivery-fact__label">Business</span>
          <strong>{task.canExecute ? (task.businessName || 'Home Essential & Tools Portal seller') : 'Business details hidden'}</strong>
          <span className="delivery-muted">Assigned {dateTime(task.assignedAt)}</span>
        </div>
        {task.maskedContact?.display && <div className="delivery-fact">
          <span className="delivery-fact__label">Customer phone (masked)</span>
          <strong>{task.maskedContact.display}</strong>
          <span className="delivery-muted">Calling or messaging through a private relay is not available here.</span>
        </div>}
      </div>

      <div className="delivery-items">
        <h3>Order items</h3>
        {task.canExecute && task.items?.length ? <ul>{task.items.map((item, index) => (
          <li key={`${item.name}-${index}`}><span>{item.name || 'Item'}</span><span>Qty {item.quantity}</span></li>
        ))}</ul> : <p className="delivery-muted">Item summary unavailable.</p>}
      </div>

      <div className="delivery-detail__meta">
        <span>Started {dateTime(task.startedAt)}</span>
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
            <p className="delivery-muted">
              Your business contact on file{task.workerContactPhone ? ` (${task.workerContactPhone})` : ''} will be shared with the Seller with this reason so they can follow up. Contact details come from your business Delivery account and cannot be changed in this decline request.
            </p>
            <button className="seller-btn-primary" type="submit" disabled={busy || !declineReason.trim()}>Submit decline</button>
          </form>}
        </div>
      )}

      {task.assignmentState === 'ACCEPTED' && task.taskState === 'NOT_STARTED' && (
        <div className="delivery-actions">
          <p className="delivery-callout">Starting records this delivery attempt. Confirm the task details before continuing.</p>
          <button className="seller-btn-primary" type="button" disabled={busy || !task.canExecute || !address.length}
            onClick={() => setShowStartDeliveryModal(true)}>Start delivery</button>
        </div>
      )}

      {task.assignmentState === 'ACCEPTED' && task.taskState === 'IN_PROGRESS'
        && task.orderState === 'SHIPPED' && (
          <div className="delivery-actions">
            <p className="delivery-callout">This delivery was already started, but the buyer order still shows Shipped. Update its tracking status.</p>
            <button className="seller-btn-primary" type="button" disabled={busy || !task.canExecute}
              onClick={() => onAction(task, 'start')}>Update buyer tracking</button>
          </div>
        )}

      {task.assignmentState === 'ACCEPTED' && task.taskState === 'IN_PROGRESS' && (
        <div className="delivery-actions">
          <h3>{outcome === 'SUCCEEDED' ? 'Confirm delivery' : 'Record an outcome'}</h3>
          <form className="delivery-inline-form" onSubmit={(event) => {
            event.preventDefault();
            const evidenceCount = evidenceFiles.length + (evidenceNote.trim() ? 1 : 0);
            if (evidenceCount > 10) {
              setEvidenceError('Add no more than 10 evidence items, including the note.');
              return;
            }
            if (outcome === 'SUCCEEDED') {
              if (!evidenceCount) {
                setEvidenceError('Add a delivery note or photo/signature evidence before confirming delivery.');
                return;
              }
              setEvidenceError('');
              setShowConfirmDeliveredModal(true);
              return;
            }
            onAction(task, 'outcome', { outcome, reason: outcomeReason.trim(),
              evidenceNote: evidenceNote.trim(), evidenceKind, evidenceFiles });
          }}>
            <label htmlFor={`outcome-${task.taskId}`}>Outcome</label>
            <select id={`outcome-${task.taskId}`} value={outcome} onChange={(event) => {
              setOutcome(event.target.value);
              setEvidenceError('');
            }}>
              <option value="SUCCEEDED">Delivery successful</option>
              <option value="FAILED">Delivery failed</option>
              <option value="RETURNED">Return to seller</option>
              <option value="CANCELLED">Cancel task</option>
            </select>
            {outcome !== 'SUCCEEDED' && <>
              <label htmlFor={`outcome-reason-${task.taskId}`}>Reason</label>
              <textarea id={`outcome-reason-${task.taskId}`} value={outcomeReason}
                onChange={(event) => setOutcomeReason(event.target.value)} maxLength={1024} required />
            </>}
            <label htmlFor={`outcome-evidence-note-${task.taskId}`}>
              {outcome === 'SUCCEEDED' ? 'Delivery confirmation note (optional)' : 'Evidence note (optional)'}
            </label>
            <textarea id={`outcome-evidence-note-${task.taskId}`} value={evidenceNote}
              onChange={(event) => { setEvidenceNote(event.target.value); setEvidenceError(''); }}
              maxLength={1024} placeholder={outcome === 'SUCCEEDED'
                ? 'For example: handed to the recipient at the delivery address'
                : 'Add a brief delivery note'} />
            <label htmlFor={`outcome-evidence-kind-${task.taskId}`}>File evidence type</label>
            <select id={`outcome-evidence-kind-${task.taskId}`} value={evidenceKind}
              onChange={(event) => setEvidenceKind(event.target.value)}>
              <option value="PHOTO">Photo</option>
              <option value="SIGNATURE_REFERENCE">Signature reference</option>
            </select>
            <label htmlFor={`outcome-evidence-files-${task.taskId}`}>Files (JPEG, PNG, or PDF; up to 10 MiB each)</label>
            <input id={`outcome-evidence-files-${task.taskId}`} type="file" multiple
              accept="image/jpeg,image/png,application/pdf,.jpg,.jpeg,.png,.pdf"
              onChange={(event) => {
                const selected = Array.from(event.target.files ?? []);
                const accepted = new Set(['image/jpeg', 'image/png', 'application/pdf']);
                const total = selected.reduce((sum, file) => sum + file.size, 0);
                const hasInvalidType = selected.some((file) => !accepted.has(file.type));
                const tooLarge = selected.some((file) => file.size > 10 * 1024 * 1024) || total > 25 * 1024 * 1024;
                if (selected.length > 10 || hasInvalidType || tooLarge) {
                  setEvidenceError('Use up to 10 JPEG, PNG, or PDF files. Each file must be 10 MiB or less; total file size must be 25 MiB or less.');
                  setEvidenceFiles([]);
                  event.target.value = '';
                  return;
                }
                setEvidenceFiles(selected);
                setEvidenceError('');
              }} />
            {evidenceFiles.length > 0 && <span className="delivery-muted">{evidenceFiles.length} file{evidenceFiles.length === 1 ? '' : 's'} selected</span>}
            {evidenceError && <span className="delivery-form-error" role="alert">{evidenceError}</span>}
            {outcome === 'SUCCEEDED' && !task.deliveryCompletionEnabled && <p className="delivery-callout" role="status">
              Successful delivery confirmation is unavailable while the Delivery Completion gate is closed.
            </p>}
            {outcome === 'SUCCEEDED' && task.deliveryCompletionEnabled && !evidenceNote.trim() && evidenceFiles.length === 0 && (
              <p className="delivery-callout" role="status">Add a delivery note or photo/signature evidence before confirming delivery.</p>
            )}
            <button className={outcome === 'SUCCEEDED' ? 'seller-btn-primary' : 'seller-btn-secondary'} type="submit"
              disabled={busy || (outcome === 'SUCCEEDED'
                ? !task.canExecute || !task.deliveryCompletionEnabled
                : !outcomeReason.trim())}>
              {busy ? (outcome === 'SUCCEEDED' ? 'Confirming delivery…' : 'Saving outcome…')
                : outcome === 'SUCCEEDED' ? 'Confirm delivered' : 'Save outcome'}
            </button>
          </form>
        </div>
      )}

      {task.taskState === 'FAILED' && (
        <p className="delivery-callout">This task has failed. A retry route is not currently available in the portal; keep this task identity for any governed retry.</p>
      )}

      {/* Action 5: Delivery Portal — Start Delivery Confirmation Modal */}
      <ConfirmationDialog
        isOpen={showStartDeliveryModal}
        onClose={() => setShowStartDeliveryModal(false)}
        onConfirm={async () => {
          const res = await onAction(task, 'start');
          if (res?.ok !== false) setShowStartDeliveryModal(false);
          return res;
        }}
        title="Ready to Start Delivery?"
        description="Please confirm that you are ready to begin this delivery attempt."
        variant="primary"
        icon={<Truck size={20} />}
        details={[
          { label: 'Order ID', value: task.orderId || '—' },
          { label: 'Customer name', value: task.recipientName || 'Recipient details hidden' },
          { label: 'Delivery address', value: address.length ? address.join(', ') : 'Address unavailable' },
          { label: 'Business name', value: task.businessName || 'Home Essential & Tools Portal seller' },
          { label: 'Product name', value: task.items?.map((item) => item.name).join(', ') || '—' },
          { label: 'Quantity', value: task.items?.reduce((acc, item) => acc + (Number(item.quantity) || 0), 0) || (task.items?.length ?? 1) },
        ]}
        explanation="Starting delivery will record your delivery attempt. Please ensure that you have reviewed the delivery details before continuing."
        cancelLabel="Not Yet"
        confirmLabel="Start Delivery"
        loading={busy}
      />

      {/* Action 6: Delivery Portal — Confirm Delivered Confirmation Modal */}
      <ConfirmationDialog
        isOpen={showConfirmDeliveredModal}
        onClose={() => setShowConfirmDeliveredModal(false)}
        onConfirm={async () => {
          const res = await onAction(task, 'complete', { evidenceNote: evidenceNote.trim(), evidenceKind, evidenceFiles });
          if (res?.ok !== false) setShowConfirmDeliveredModal(false);
          return res;
        }}
        title="Confirm Successful Delivery?"
        description="Please verify that the order has been successfully delivered to the buyer before submitting your confirmation."
        variant="success"
        icon={<CheckCircle2 size={20} />}
        details={[
          { label: 'Order ID', value: task.orderId || '—' },
          { label: 'Customer name', value: task.recipientName || 'Recipient details hidden' },
          { label: 'Business name', value: task.businessName || 'Home Essential & Tools Portal seller' },
          { label: 'Product name', value: task.items?.map((item) => item.name).join(', ') || '—' },
          { label: 'Delivery status', value: task.taskState || '—' },
        ]}
        checklist={[
          'Verify that the order was handed over successfully.',
          'Review the delivery confirmation note.',
          'Ensure the required supporting evidence is attached.',
        ]}
        cancelLabel="Review Again"
        confirmLabel="Confirm Delivered"
        loading={busy}
      />
    </section>
  );
}
