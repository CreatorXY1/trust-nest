import { useEffect, useState } from 'react';
import Button from '../../components/ui/Button';
import Input, { Select, Textarea } from '../../components/ui/Input';
import Spinner from '../../components/ui/Spinner';
import { disputesAPI } from '../../services/api';
import { dateTime, DISPUTE_STATUS } from '../../utils/formatters';

function DisputeStatusBadge({ status }) {
  const meta = DISPUTE_STATUS[status] ?? { label: status, color: 'text-slate-muted' };
  return (
    <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full bg-gray-100 border border-gray-200 ${meta.color}`}>
      {meta.label}
    </span>
  );
}

export default function SellerDisputesPage() {
  const [disputes, setDisputes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [activeDispute, setActiveDispute] = useState(null);
  const [form, setForm] = useState({ response: '', note: '' });
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let ignore = false;
    async function fetchDisputes() {
      try {
        setLoading(true);
        const res = await disputesAPI.list();
        if (!ignore) setDisputes(res.disputes ?? []);
      } catch (err) {
        if (!ignore) setError(err.message ?? 'Failed to load disputes');
      } finally {
        if (!ignore) setLoading(false);
      }
    }
    fetchDisputes();
    return () => { ignore = true; };
  }, []);

  async function handleResponseSubmit(e) {
    e.preventDefault();
    if (!form.response || !form.note.trim()) {
      setError('Please select a response and provide a note.');
      return;
    }
    try {
      setSubmitting(true);
      setError('');
      setSuccess('');
      await disputesAPI.submitResponse(activeDispute.id, {
        sellerResponse: form.response,
        note: form.note.trim()
      });
      setSuccess('Response submitted successfully.');
      setActiveDispute(null);
      
      const res = await disputesAPI.list();
      setDisputes(res.disputes ?? []);
    } catch (err) {
      setError(err.message ?? 'Failed to submit response');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-800">Dispute Center</h1>
        <p className="text-slate-muted text-sm mt-1">Manage buyer disputes and respond to claims.</p>
      </div>

      {(error || success) && (
        <div className={`p-3 rounded-lg text-sm border ${error ? 'bg-red-50 text-red-600 border-red-200' : 'bg-emerald-50 text-emerald-700 border-emerald-200'}`}>
          {error || success}
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-12"><Spinner /></div>
      ) : disputes.length === 0 ? (
        <div className="p-8 text-center text-slate-500 bg-white rounded-xl border border-slate-200 shadow-sm">
          No disputes currently active.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="space-y-4">
            <h2 className="text-lg font-semibold text-slate-800">Active Disputes</h2>
            {disputes.map(dispute => (
              <div 
                key={dispute.id} 
                className={`p-4 rounded-xl border cursor-pointer transition-colors ${activeDispute?.id === dispute.id ? 'border-primary-500 bg-primary-50' : 'border-slate-200 bg-white hover:border-primary-300'}`}
                onClick={() => setActiveDispute(dispute)}
              >
                <div className="flex justify-between items-start mb-2">
                  <span className="text-xs font-mono text-slate-500">{dispute.id.split('-')[0]}...</span>
                  <DisputeStatusBadge status={dispute.status} />
                </div>
                <div className="text-sm">
                  <p><span className="text-slate-500">Order:</span> <span className="font-medium">{dispute.order_id}</span></p>
                  <p><span className="text-slate-500">Category:</span> {dispute.category.replace(/_/g, ' ')}</p>
                  <p><span className="text-slate-500">Opened:</span> {dateTime(dispute.created_at)}</p>
                </div>
              </div>
            ))}
          </div>

          <div>
            {activeDispute ? (
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-5 sticky top-6">
                <h2 className="text-lg font-semibold text-slate-800">Dispute Details</h2>
                
                <div className="space-y-3 text-sm">
                  <div>
                    <p className="text-slate-500 font-medium">Buyer Description</p>
                    <p className="mt-1 p-3 bg-slate-50 rounded-lg text-slate-700">{activeDispute.description}</p>
                  </div>
                  <div>
                    <p className="text-slate-500 font-medium">Requested Resolution</p>
                    <p className="mt-1 p-3 bg-slate-50 rounded-lg text-slate-700">{activeDispute.requested_resolution}</p>
                  </div>
                </div>

                {activeDispute.status === 'OPEN' && (
                  <form onSubmit={handleResponseSubmit} className="space-y-4 pt-4 border-t border-slate-100">
                    <h3 className="font-medium text-slate-800">Submit Response</h3>
                    <Select
                      label="Your Action"
                      value={form.response}
                      onChange={(e) => setForm(prev => ({ ...prev, response: e.target.value }))}
                      required
                    >
                      <option value="">Select an action</option>
                      <option value="ACCEPT_CLAIM">Accept Claim</option>
                      <option value="REJECT_CLAIM">Reject Claim</option>
                      <option value="OFFER_PARTIAL_REFUND">Offer Partial Refund</option>
                      <option value="OFFER_FULL_REFUND">Offer Full Refund</option>
                      <option value="PROVIDE_EXPLANATION">Provide Explanation</option>
                    </Select>
                    
                    <Textarea
                      label="Response Note"
                      value={form.note}
                      onChange={(e) => setForm(prev => ({ ...prev, note: e.target.value }))}
                      required
                      placeholder="Explain your decision to the buyer and admin..."
                    />

                    <Button type="submit" loading={submitting} className="w-full">Submit Response</Button>
                  </form>
                )}

                {activeDispute.seller_response && (
                  <div className="pt-4 border-t border-slate-100 space-y-2">
                    <h3 className="font-medium text-slate-800">Your Response</h3>
                    <div className="p-3 bg-primary-50 rounded-lg border border-primary-100 text-sm">
                      <p className="font-semibold text-primary-800 mb-1">{activeDispute.seller_response.replace(/_/g, ' ')}</p>
                      <p className="text-slate-700">{activeDispute.seller_response_note}</p>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="h-full min-h-[400px] flex items-center justify-center border-2 border-dashed border-slate-200 rounded-xl text-slate-400">
                Select a dispute to view details
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}