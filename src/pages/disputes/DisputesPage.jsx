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
    <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full bg-navy-700/80 border border-navy-400/30 ${meta.color}`}>
      {meta.label}
    </span>
  );
}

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
    description: '',
  });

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
    () => orders.filter((order) => !['COMPLETED', 'CANCELLED', 'REFUNDED'].includes(order.status)),
    [orders]
  );

  async function handleSubmit(event) {
    event.preventDefault();
    if (!form.orderId || !form.description.trim()) {
      setError('Order and description are required.');
      return;
    }

    try {
      setSubmitting(true);
      setError('');
      setSuccess('');
      await disputesAPI.create({
        orderId: form.orderId,
        description: form.description.trim(),
      });
      const refreshed = await disputesAPI.list();
      setDisputes(refreshed.disputes ?? []);
      setForm((prev) => ({ ...prev, description: '' }));
      setSuccess('Dispute created successfully.');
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
          className={`rounded-xl border px-4 py-3 text-sm ${
            error
              ? 'border-red-500/30 bg-red-500/10 text-red-300'
              : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
          }`}
        >
          {error || success}
        </div>
      )}

      <section className="glass rounded-2xl border border-navy-400/30 p-5">
        <h2 className="text-xl font-display font-semibold mb-4">Open a New Dispute</h2>
        <form onSubmit={handleSubmit} className="space-y-3">
          <Select
            label="Order"
            value={form.orderId}
            onChange={(event) => setForm((prev) => ({ ...prev, orderId: event.target.value }))}
          >
            <option value="">Select an order</option>
            {openableOrders.map((order) => (
              <option key={order.id} value={order.id}>
                {order.id} - {order.status}
              </option>
            ))}
          </Select>

          <Textarea
            label="Issue Description"
            required
            value={form.description}
            onChange={(event) => setForm((prev) => ({ ...prev, description: event.target.value }))}
            placeholder="Describe what happened and what resolution you need."
          />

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
          <div className="glass rounded-xl border border-navy-400/30 p-6 text-sm text-slate-muted">
            No disputes submitted yet.
          </div>
        ) : (
          disputes.map((dispute) => (
            <article key={dispute.id} className="glass rounded-xl border border-navy-400/30 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs text-slate-dim">Dispute ID</p>
                  <p className="font-semibold">{dispute.id}</p>
                </div>
                <DisputeStatusBadge status={dispute.status} />
              </div>

              <div className="grid gap-3 md:grid-cols-3 text-sm">
                <div>
                  <p className="text-slate-dim">Order</p>
                  <p>{dispute.order_id}</p>
                </div>
                <div>
                  <p className="text-slate-dim">Product</p>
                  <p>{dispute.product ?? 'N/A'}</p>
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
            </article>
          ))
        )}
      </section>
    </div>
  );
}
