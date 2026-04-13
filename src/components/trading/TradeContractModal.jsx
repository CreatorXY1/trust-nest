import { useState } from 'react';
import Modal from '../ui/Modal';
import Button from '../ui/Button';

const CONTRACT_TYPES = [
    { value: 'A', label: 'Contract A', description: 'Standard sale — no inspection (14-day warranty)' },
    { value: 'B', label: 'Contract B', description: 'Sale with inspection option' },
];

const INSPECTION_PERIODS = [
    { value: 3, label: '3 days' },
    { value: 7, label: '7 days' },
    { value: 14, label: '14 days' },
];

const INSPECTION_COST_OPTIONS = [
    { value: 'buyer', label: 'Buyer pays' },
    { value: 'seller', label: 'Seller pays' },
    { value: 'shared', label: 'Shared' },
];

const PAYMENT_METHOD_LABELS = {
    cash_on_meetup: 'Cash on Meetup',
    online_escrow: 'Online Escrow',
};

function InfoRow({ label, value }) {
    return (
        <div className="flex gap-3 py-1.5 border-b border-navy-400/10 last:border-0">
            <span className="text-xs text-slate-muted w-36 flex-shrink-0">{label}</span>
            <span className="text-xs text-slate-text font-medium">{value ?? '—'}</span>
        </div>
    );
}

export default function TradeContractModal({
    isOpen,
    onClose,
    contractData,
    onAgree,
    onDecline,
}) {
    const [contractType, setContractType] = useState('A');
    const [inspectionPeriod, setInspectionPeriod] = useState(7);
    const [inspectionCost, setInspectionCost] = useState('buyer');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    const {
        seller,
        buyer,
        item,
        transaction_date,
    } = contractData ?? {};

    async function handleAgree() {
        setLoading(true);
        setError('');
        try {
            await onAgree?.({
                contract_type: contractType,
                inspection_period_days: contractType === 'B' ? inspectionPeriod : null,
                inspection_cost_responsibility: contractType === 'B' ? inspectionCost : null,
            });
        } catch (err) {
            setError(err?.message ?? 'Failed to submit agreement. Please try again.');
        } finally {
            setLoading(false);
        }
    }

    async function handleDecline() {
        setLoading(true);
        setError('');
        try {
            await onDecline?.();
            onClose?.();
        } catch (err) {
            setError(err?.message ?? 'Failed to decline. Please try again.');
        } finally {
            setLoading(false);
        }
    }

    return (
        <Modal
            isOpen={isOpen}
            onClose={loading ? undefined : onClose}
            title="Trade Contract"
            size="xl"
            className="max-h-[90vh] flex flex-col"
        >
            <div className="overflow-y-auto flex-1 -mx-6 px-6 space-y-6">
                {/* Loading overlay */}
                {loading && (
                    <div className="flex flex-col items-center justify-center py-8 gap-3">
                        <span className="w-8 h-8 border-2 border-gold-400 border-t-transparent rounded-full animate-spin" />
                        <p className="text-sm text-slate-muted">Generating contract PDF…</p>
                    </div>
                )}

                {!loading && (
                    <>
                        {/* Contract type selector */}
                        <div>
                            <p className="text-sm font-semibold text-slate-text mb-3">Select Contract Type</p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                {CONTRACT_TYPES.map((ct) => (
                                    <label
                                        key={ct.value}
                                        className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${contractType === ct.value
                                                ? 'border-gold-400/60 bg-gold-400/10'
                                                : 'border-navy-400/30 bg-navy-700 hover:border-navy-300/50'
                                            }`}
                                    >
                                        <input
                                            type="radio"
                                            name="contract_type"
                                            value={ct.value}
                                            checked={contractType === ct.value}
                                            onChange={() => setContractType(ct.value)}
                                            className="accent-gold-400 mt-0.5"
                                        />
                                        <div>
                                            <p className="text-sm font-semibold text-slate-text">{ct.label}</p>
                                            <p className="text-xs text-slate-muted mt-0.5">{ct.description}</p>
                                        </div>
                                    </label>
                                ))}
                            </div>
                        </div>

                        {/* Contract B inspection options */}
                        {contractType === 'B' && (
                            <div className="p-4 rounded-xl bg-navy-700 border border-navy-400/30 space-y-4">
                                <p className="text-sm font-semibold text-slate-text">Inspection Options</p>

                                <div>
                                    <p className="text-xs text-slate-muted mb-2">Inspection period</p>
                                    <div className="flex gap-2 flex-wrap">
                                        {INSPECTION_PERIODS.map((p) => (
                                            <label
                                                key={p.value}
                                                className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border cursor-pointer text-sm transition-colors ${inspectionPeriod === p.value
                                                        ? 'border-gold-400/60 bg-gold-400/10 text-gold-300'
                                                        : 'border-navy-400/30 text-slate-muted hover:border-navy-300/50'
                                                    }`}
                                            >
                                                <input
                                                    type="radio"
                                                    name="inspection_period"
                                                    value={p.value}
                                                    checked={inspectionPeriod === p.value}
                                                    onChange={() => setInspectionPeriod(p.value)}
                                                    className="accent-gold-400"
                                                />
                                                {p.label}
                                            </label>
                                        ))}
                                    </div>
                                </div>

                                <div>
                                    <p className="text-xs text-slate-muted mb-2">Inspection cost responsibility</p>
                                    <div className="flex gap-2 flex-wrap">
                                        {INSPECTION_COST_OPTIONS.map((opt) => (
                                            <label
                                                key={opt.value}
                                                className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border cursor-pointer text-sm transition-colors ${inspectionCost === opt.value
                                                        ? 'border-gold-400/60 bg-gold-400/10 text-gold-300'
                                                        : 'border-navy-400/30 text-slate-muted hover:border-navy-300/50'
                                                    }`}
                                            >
                                                <input
                                                    type="radio"
                                                    name="inspection_cost"
                                                    value={opt.value}
                                                    checked={inspectionCost === opt.value}
                                                    onChange={() => setInspectionCost(opt.value)}
                                                    className="accent-gold-400"
                                                />
                                                {opt.label}
                                            </label>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* Contract preview */}
                        <div className="rounded-xl border border-navy-400/30 bg-navy-800/60 overflow-hidden">
                            <div className="px-4 py-3 border-b border-navy-400/20 bg-navy-700">
                                <p className="text-sm font-semibold text-slate-text">Contract Preview</p>
                                <p className="text-xs text-slate-muted mt-0.5">
                                    Contract {contractType} — {contractType === 'A' ? 'No Inspection' : 'With Inspection'}
                                </p>
                            </div>

                            <div className="p-4 space-y-4">
                                {/* Parties */}
                                <div>
                                    <p className="text-xs font-semibold text-gold-400 uppercase tracking-wide mb-2">Trader Seller</p>
                                    <InfoRow label="Full Name" value={seller?.full_name} />
                                    <InfoRow label="ID Number" value={seller?.id_number} />
                                    <InfoRow label="Contact" value={seller?.contact} />
                                </div>

                                <div>
                                    <p className="text-xs font-semibold text-gold-400 uppercase tracking-wide mb-2">Trader Buyer</p>
                                    <InfoRow label="Full Name" value={buyer?.full_name} />
                                    <InfoRow label="ID Number" value={buyer?.id_number} />
                                    <InfoRow label="Contact" value={buyer?.contact} />
                                </div>

                                {/* Item details */}
                                <div>
                                    <p className="text-xs font-semibold text-gold-400 uppercase tracking-wide mb-2">Item Details</p>
                                    <InfoRow label="Title" value={item?.title} />
                                    <InfoRow label="Description" value={item?.description} />
                                    <InfoRow label="Condition" value={item?.condition} />
                                    <InfoRow label="Brand" value={item?.brand} />
                                    <InfoRow label="Price" value={item?.price != null ? `₱${Number(item.price).toLocaleString('en-PH', { minimumFractionDigits: 2 })}` : null} />
                                    <InfoRow label="Payment Method" value={PAYMENT_METHOD_LABELS[item?.payment_method] ?? item?.payment_method} />
                                </div>

                                {/* Transaction info */}
                                <div>
                                    <p className="text-xs font-semibold text-gold-400 uppercase tracking-wide mb-2">Transaction</p>
                                    <InfoRow label="Date" value={transaction_date} />
                                    {contractType === 'B' && (
                                        <>
                                            <InfoRow label="Inspection Period" value={`${inspectionPeriod} days`} />
                                            <InfoRow label="Inspection Cost" value={INSPECTION_COST_OPTIONS.find((o) => o.value === inspectionCost)?.label} />
                                        </>
                                    )}
                                </div>

                                {/* Clauses notice */}
                                <div className="p-3 rounded-lg bg-navy-700 border border-navy-400/20">
                                    <p className="text-xs text-slate-muted">
                                        This contract includes all standard clauses: item details, purchase price and payment, 14-day warranty, buyer's observation right, defect claim and remedy, time bar, as-is representations, breach consequences, dispute resolution (Philippines jurisdiction), and miscellaneous terms.
                                        {contractType === 'B' && ' Contract B additionally includes inspection option, inspection findings, and evidence and acceptance clauses.'}
                                    </p>
                                </div>
                            </div>
                        </div>

                        {/* Error */}
                        {error && (
                            <div className="p-3 rounded-xl bg-red-400/10 border border-red-400/30 text-sm text-red-400">
                                {error}
                            </div>
                        )}

                        {/* Actions */}
                        <div className="flex gap-3 pt-2">
                            <Button
                                variant="primary"
                                fullWidth
                                onClick={handleAgree}
                                disabled={loading}
                            >
                                I Agree
                            </Button>
                            <Button
                                variant="danger"
                                fullWidth
                                onClick={handleDecline}
                                disabled={loading}
                            >
                                Decline
                            </Button>
                        </div>
                    </>
                )}
            </div>
        </Modal>
    );
}
