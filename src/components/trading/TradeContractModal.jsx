import { useEffect, useState } from 'react';
import Modal from '../ui/Modal';
import Button from '../ui/Button';

const CONTRACT_TYPES = [
  {
    value: 'A',
    label: 'Contract A',
    description: 'Direct payment step after both traders choose the same contract.',
  },
  {
    value: 'B',
    label: 'Contract B',
    description: 'Seller must choose a TrustNest inspection branch before the buyer pays.',
  },
];

const PAYMENT_METHOD_LABELS = {
  cash_on_meetup: 'Cash on Meetup',
  online_escrow: 'Online Escrow',
};

function InfoRow({ label, value }) {
  return (
    <div className="flex gap-3 py-1.5 border-b border-navy-400/10 last:border-0">
      <span className="text-xs text-slate-muted w-36 flex-shrink-0">{label}</span>
      <span className="text-xs text-slate-text font-medium">{value ?? '-'}</span>
    </div>
  );
}

export default function TradeContractModal({
  isOpen,
  onClose,
  contractData,
  currentSelection,
  otherSelection,
  onAgree,
}) {
  const [contractType, setContractType] = useState(currentSelection ?? 'A');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setContractType(currentSelection ?? 'A');
  }, [currentSelection, isOpen]);

  const {
    seller,
    buyer,
    item,
    transaction_date: transactionDate,
  } = contractData ?? {};

  async function handleAgree() {
    setLoading(true);
    setError('');
    try {
      await onAgree?.({ contract_type: contractType });
    } catch (err) {
      setError(err?.message ?? 'Failed to save the contract choice. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={loading ? undefined : onClose}
      title="Choose Contract"
      size="lg"
      className="max-h-[90vh] flex flex-col"
    >
      <div className="overflow-y-auto flex-1 -mx-6 px-6 space-y-6">
        <div className="rounded-xl border border-gold-400/20 bg-gold-400/5 p-4 text-sm text-slate-muted">
          Both traders need to choose the same contract in chat. If the choices do not match, TrustNest will pause the agreement until both sides pick the same one.
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {CONTRACT_TYPES.map((contract) => (
            <label
              key={contract.value}
              className={`flex items-start gap-3 rounded-xl border p-4 cursor-pointer transition-colors ${
                contractType === contract.value
                  ? 'border-gold-400/60 bg-gold-400/10'
                  : 'border-navy-400/30 bg-navy-700 hover:border-navy-300/50'
              }`}
            >
              <input
                type="radio"
                name="contract_type"
                value={contract.value}
                checked={contractType === contract.value}
                onChange={() => setContractType(contract.value)}
                className="accent-gold-400 mt-0.5"
              />
              <div>
                <p className="text-sm font-semibold text-slate-text">{contract.label}</p>
                <p className="text-xs text-slate-muted mt-1">{contract.description}</p>
              </div>
            </label>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-navy-400/30 bg-navy-800/60 p-4">
            <p className="text-xs font-semibold text-gold-400 uppercase tracking-wide mb-3">Current Selections</p>
            <InfoRow label="Your Choice" value={currentSelection ? `Contract ${currentSelection}` : 'Not selected yet'} />
            <InfoRow label="Other Trader" value={otherSelection ? `Contract ${otherSelection}` : 'Waiting for selection'} />
            <InfoRow label="Your New Choice" value={`Contract ${contractType}`} />
          </div>

          <div className="rounded-xl border border-navy-400/30 bg-navy-800/60 p-4">
            <p className="text-xs font-semibold text-gold-400 uppercase tracking-wide mb-3">Trade Summary</p>
            <InfoRow label="Item" value={item?.title} />
            <InfoRow label="Price" value={item?.price != null ? `PHP ${Number(item.price).toLocaleString('en-PH', { minimumFractionDigits: 2 })}` : null} />
            <InfoRow label="Payment Listing" value={PAYMENT_METHOD_LABELS[item?.payment_method] ?? item?.payment_method} />
            <InfoRow label="Date" value={transactionDate} />
          </div>
        </div>

        <div className="rounded-xl border border-navy-400/30 bg-navy-800/60 p-4">
          <p className="text-xs font-semibold text-gold-400 uppercase tracking-wide mb-3">Parties</p>
          <InfoRow label="Seller" value={seller?.full_name} />
          <InfoRow label="Buyer" value={buyer?.full_name} />
        </div>

        {error && (
          <div className="rounded-xl border border-red-400/30 bg-red-400/10 p-3 text-sm text-red-300">
            {error}
          </div>
        )}

        <div className="flex gap-3 pt-2">
          <Button variant="primary" fullWidth onClick={handleAgree} loading={loading}>
            Save Contract Choice
          </Button>
          <Button variant="ghost" fullWidth onClick={onClose} disabled={loading}>
            Cancel
          </Button>
        </div>
      </div>
    </Modal>
  );
}
