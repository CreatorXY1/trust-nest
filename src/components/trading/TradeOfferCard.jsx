import { useState } from 'react';
import Badge from '../ui/Badge';
import Button from '../ui/Button';

const CONDITION_LABELS = {
    like_new: 'Like New',
    good: 'Good',
    fair: 'Fair',
    poor: 'Poor',
};

const CONDITION_COLORS = {
    like_new: 'green',
    good: 'blue',
    fair: 'orange',
    poor: 'red',
};

const STATUS_COLORS = {
    pending: 'yellow',
    accepted: 'green',
    declined: 'red',
};

const STATUS_LABELS = {
    pending: 'Pending',
    accepted: 'Accepted',
    declined: 'Declined',
};

export default function TradeOfferCard({ offer, isSeller, onAccept, onDecline }) {
    const [loading, setLoading] = useState(null); // 'accept' | 'decline' | null

    const {
        id,
        offered_item_title,
        offered_item_condition,
        offered_item_description,
        offered_item_images = [],
        status = 'pending',
    } = offer;

    async function handleAccept() {
        setLoading('accept');
        try {
            await onAccept?.(id);
        } finally {
            setLoading(null);
        }
    }

    async function handleDecline() {
        setLoading('decline');
        try {
            await onDecline?.(id);
        } finally {
            setLoading(null);
        }
    }

    return (
        <div className="rounded-xl border border-navy-400/30 bg-navy-700/60 overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-navy-400/20 bg-navy-700">
                <div className="flex items-center gap-2">
                    <svg className="w-4 h-4 text-gold-400" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M7.5 21L3 16.5m0 0L7.5 12M3 16.5h13.5m0-13.5L21 7.5m0 0L16.5 3M21 7.5H7.5" />
                    </svg>
                    <span className="text-sm font-semibold text-slate-text">Trade Offer</span>
                </div>
                <Badge color={STATUS_COLORS[status] ?? 'gray'} dot>
                    {STATUS_LABELS[status] ?? status}
                </Badge>
            </div>

            {/* Photos */}
            {offered_item_images.length > 0 && (
                <div className="flex gap-2 p-3 overflow-x-auto">
                    {offered_item_images.map((url, idx) => (
                        <img
                            key={idx}
                            src={url}
                            alt={`Offered item photo ${idx + 1}`}
                            className="w-20 h-20 rounded-lg object-cover flex-shrink-0 border border-navy-400/20"
                        />
                    ))}
                </div>
            )}

            {/* Details */}
            <div className="px-4 pb-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                    <h4 className="text-sm font-semibold text-slate-text">{offered_item_title}</h4>
                    <Badge color={CONDITION_COLORS[offered_item_condition] ?? 'gray'}>
                        {CONDITION_LABELS[offered_item_condition] ?? offered_item_condition}
                    </Badge>
                </div>
                <p className="text-sm text-slate-muted leading-relaxed">{offered_item_description}</p>
            </div>

            {/* Actions — only visible to seller when pending */}
            {isSeller && status === 'pending' && (
                <div className="flex gap-2 px-4 pb-4">
                    <Button
                        variant="primary"
                        size="sm"
                        loading={loading === 'accept'}
                        disabled={loading !== null}
                        onClick={handleAccept}
                    >
                        Accept
                    </Button>
                    <Button
                        variant="danger"
                        size="sm"
                        loading={loading === 'decline'}
                        disabled={loading !== null}
                        onClick={handleDecline}
                    >
                        Decline
                    </Button>
                </div>
            )}
        </div>
    );
}
