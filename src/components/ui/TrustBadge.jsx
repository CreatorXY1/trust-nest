import React from 'react';

export default function TrustBadge({ score, category, isVerified, size = 'sm', className = '' }) {
    const s = typeof score === 'number' ? score : null;
    const cat = (category || '').toUpperCase();

    // No real verification data to show: render nothing rather than a badge-shaped
    // element carrying no actual signal. A "Trust" pill with nothing behind it
    // borrows credibility from genuinely verified sellers shown elsewhere on the
    // same page — on a trust-first platform that's worse than showing no badge.
    if (!isVerified && !cat && s == null) {
        return null;
    }

    // Determine label and color
    let label = 'Trust';
    let color = 'bg-gray-200 text-gray-800';
    let tone = 'neutral';

    if (isVerified) {
        label = 'Verified Seller';
        color = 'bg-emerald-100 text-emerald-800';
        tone = 'verified';
    } else if (cat) {
        if (cat === 'EXCELLENT' || cat === 'TRUSTED') {
            label = cat === 'EXCELLENT' ? 'Excellent Seller' : cat;
            color = 'bg-emerald-100 text-emerald-800';
            tone = 'excellent';
        } else if (cat === 'GOOD') {
            label = 'Good Seller';
            color = 'bg-blue-100 text-blue-800';
            tone = 'good';
        } else if (cat === 'MODERATE' || cat === 'NEUTRAL') {
            label = 'Moderate';
            color = 'bg-yellow-100 text-yellow-800';
            tone = 'moderate';
        } else if (cat === 'RISKY' || cat === 'HIGH_RISK') {
            label = cat === 'HIGH_RISK' ? 'High Risk' : 'Risky Seller';
            color = 'bg-red-100 text-red-800';
            tone = 'risk';
        } else {
            label = cat;
            color = 'bg-gray-100 text-gray-800';
        }
    } else if (s != null) {
        if (s >= 85) {
            label = 'Excellent';
            color = 'bg-emerald-100 text-emerald-800';
            tone = 'excellent';
        } else if (s >= 70) {
            label = 'Good';
            color = 'bg-blue-100 text-blue-800';
            tone = 'good';
        } else if (s >= 50) {
            label = 'Moderate';
            color = 'bg-yellow-100 text-yellow-800';
            tone = 'moderate';
        } else {
            label = 'At Risk';
            color = 'bg-red-100 text-red-800';
            tone = 'risk';
        }
    }

    const sizes = {
        sm: 'text-xs px-2 py-0.5 rounded-md',
        md: 'text-sm px-2.5 py-0.5 rounded-md',
        lg: 'text-sm px-3 py-1 rounded-lg',
    };

    return (
        <span className={`tn-trust-badge tn-trust-badge--${tone} inline-flex items-center gap-1 ${sizes[size]} ${color} ${className}`}>
            <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M12 2L4 6v6c0 5.25 3.75 10.15 8 11.25 4.25-1.1 8-6 8-11.25V6l-8-4z" fill="currentColor" />
            </svg>
            <span className="whitespace-nowrap">{isVerified ? 'Verified' : label}{score != null ? ` • ${score}` : ''}</span>
        </span>
    );
}
