import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Button from '../../components/ui/Button';
import Input, { Select, Textarea } from '../../components/ui/Input';
import Spinner from '../../components/ui/Spinner';
import { disputesAPI, ordersAPI } from '../../services/api';
import { dateTime, DISPUTE_STATUS } from '../../utils/formatters';

function DisputeStatusBadge({ status }) {
  const meta = DISPUTE_STATUS[status] ?? { label: status, color: 'text-slate-muted' };
  return (
    <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full bg-gray-100 border border-gray-200 ${meta.color}`}>
      {meta.label}
    </span>
  );
}

const CATEGORIES = [
  'WRONG_ITEM', 'DAMAGED_PRODUCT', 'MISSING_PRODUCT', 'COUNTERFEIT_PRODUCT',
  'INCOMPLETE_ORDER', 'SELLER_MISREPRESENTATION', 'ITEM_NOT_RECEIVED',
  'UNAUTHORIZED_TRANSACTION', 'OTHER'
];

export default function DisputesPage() {
  const [searchParams] = useSearchParams();
  const initialOrderId = searchParams.get('orderId') ?? '';

  const [disputes, setDisputes] = useState([]);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [form, setForm] = useState({
    orderId: initialOrderId,
    category: '',
    description: '',
    requestedResolution: '',
  });

  const [evidenceFile, setEvidenceFile] = useState(null);

  useEffect(() => {
    let ignore = false;

    async function bootstrap() {
      try {
        setLoading(true);
        setError('');
        const [disputeData, orderData] = await Promise.all([
          disputesAPI.list(),
          ordersAPI.list(),
        ]);
        if (ignore) return;
        setDisputes(disputeData.disputes ?? []);
        setOrders(orderData.orders ?? []);
      } catch (err) {
        if (!ignore) setError(err.message ?? 'Failed to load disputes.');
      } finally {
        if (!ignore) setLoading(false);
      }
    }

    bootstrap();
    return () => { ignore = true; };
  }, []);

  const openableOrders = useMemo(
    () => orders.filter((order) => !['COMPLETED', 'CANCELLED', 'REFUNDED', 'DISPUTED'].includes(order.status)),
    [orders]
  );

  async function handleSubmit(event) {
    event.preventDefault();
    if (!form.orderId || !form.category || !form.description.trim() || !form.requestedResolution.trim()) {
      setError('All fields are required.');
      return;
    }

    try {
      setSubmitting(true);
      setError('');
      setSuccess('');
      const res = await disputesAPI.create({
        orderId: form.orderId,
        category: form.category,
        description: form.description.trim(),
        requestedResolution: form.requestedResolution.trim(),
      });
      
      if (evidenceFile && res.disputeId) {
        await disputesAPI.uploadEvidence(res.disputeId, evidenceFile);
      }

      const refreshed = await disputesAPI.list();
      setDisputes(refreshed.disputes ?? []);
      setForm({ orderId: '', category: '', description: '', requestedResolution: '' });
      setEvidenceFile(null);
      setSuccess('Dispute created successfully. Funds have been frozen.');
    } catch (err) {
      setError(err.message ?? 'Failed to create dispute.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6 pb-6">
      <div>
        <h1 className="text-3xl font-display font-bold">Disputes</h1>
        <p className="text-slate-muted">Open and track order disputes with clear evidence trails.</p>
      </div>

      {(error || success) && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${error
              ? 'border-red-200 bg-red-50 text-red-600'
              : 'border-emerald-200 bg-emerald-50 text-emerald-700'
            }`}
        >
          {error || success}
        </div>
      )}

      <section className="glass rounded-2xl p-5">
        <h2 className="text-xl font-display font-semibold mb-4">Open a New Dispute</h2>
        <form onSubmit={handleSubmit} className="space-y-3">
          <Select
            label="Order"
            value={form.orderId}
            onChange={(event) => setForm((prev) => ({ ...prev, orderId: event.target.value }))}
            required
          >
            <option value="">Select an order</option>
            {openableOrders.map((order) => (
              <option key={order.id} value={order.id}>
                {order.id} - {order.status}
              </option>
            ))}
          </Select>

          <Select
            label="Dispute Category"
            value={form.category}
            onChange={(event) => setForm((prev) => ({ ...prev, category: event.target.value }))}
            required
          >
            <option value="">Select Category</option>
            {CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>{cat.replace(/_/g, ' ')}</option>
            ))}
          </Select>

          <Textarea
            label="Issue Description"
            required
            value={form.description}
            onChange={(event) => setForm((prev) => ({ ...prev, description: event.target.value }))}
            placeholder="Describe what happened in detail."
          />

          <Textarea
            label="Requested Resolution"
            required
            value={form.requestedResolution}
            onChange={(event) => setForm((prev) => ({ ...prev, requestedResolution: event.target.value }))}
            placeholder="E.g., Full refund, replacement item."
          />
          
          <div>
            <label className="block text-sm font-medium text-slate-800 mb-1">Upload Evidence</label>
            <input 
              type="file" 
              accept="image/*,video/*,application/pdf"
              onChange={(e) => setEvidenceFile(e.target.files[0])}
              className="block w-full text-sm text-slate-500
                file:mr-4 file:py-2 file:px-4
                file:rounded-full file:border-0
                file:text-sm file:font-semibold
                file:bg-primary-50 file:text-primary-700
                hover:file:bg-primary-100"
            />
          </div>

          <Button type="submit" loading={submitting}>Submit Dispute</Button>
        </form>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-display font-semibold">Dispute History</h2>

        {loading ? (
          <div className="py-8 flex justify-center">
            <Spinner size="lg" />
          </div>
        ) : disputes.length === 0 ? (
          <div className="glass rounded-xl p-6 text-sm text-slate-muted">
            No disputes submitted yet.
          </div>
        ) : (
          disputes.map((dispute) => (
            <article key={dispute.id} className="glass rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs text-slate-dim">Dispute ID</p>
                  <p className="font-semibold text-xs truncate max-w-40" title={dispute.id}>{dispute.id}</p>
                </div>
                <DisputeStatusBadge status={dispute.status} />
              </div>

              <div className="grid gap-3 md:grid-cols-2 text-sm">
                <div>
                  <p className="text-slate-dim">Order</p>
                  <p>{dispute.order_id}</p>
                </div>
                <div>
                  <p className="text-slate-dim">Category</p>
                  <p>{dispute.category?.replace(/_/g, ' ')}</p>
                </div>
                <div>
                  <p className="text-slate-dim">Seller</p>
                  <p>{dispute.seller_name}</p>
                </div>
                <div>
                  <p className="text-slate-dim">Created</p>
                  <p>{dateTime(dispute.created_at)}</p>
                </div>
              </div>

              <Input
                label="Description"
                value={dispute.description ?? ''}
                readOnly
              />

              {(dispute.status === 'RESOLVED' || dispute.status === 'CLOSED') && (
                <div className="mt-4 border-t pt-4">
                  <h4 className="font-semibold text-sm mb-2">Submit Appeal</h4>
                  <form onSubmit={async (e) => {
                    e.preventDefault();
                    try {
                      await disputesAPI.submitAppeal(dispute.id, {
                        appealReason: e.target.reason.value,
                        writtenJustification: e.target.justification.value
                      });
                      alert('Appeal submitted');
                      const refreshed = await disputesAPI.list();
                      setDisputes(refreshed.disputes ?? []);
                    } catch (err) { alert(err.message || 'Failed to appeal'); }
                  }} className="space-y-2">
                    <Input name="reason" placeholder="Reason for appeal" required />
                    <textarea name="justification" className="w-full text-sm p-2 rounded border" placeholder="Written justification" required></textarea>
                    <Button type="submit" size="sm">Submit Appeal</Button>
                  </form>
                </div>
              )}
            </article>
          ))
        )}
      </section>
    </div>
  );
}
