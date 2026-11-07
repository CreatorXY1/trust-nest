// ============================================================
//  Formatters & Helpers — HET Portal
// ============================================================

export const currency = (amount, code = 'PHP') =>
    new Intl.NumberFormat('en-PH', { style: 'currency', currency: code }).format(amount);

export const date = (d) =>
    new Intl.DateTimeFormat('en-US', {
        year: 'numeric', month: 'short', day: 'numeric',
    }).format(new Date(d));

export const dateTime = (d) =>
    new Intl.DateTimeFormat('en-US', {
        year: 'numeric', month: 'short', day: 'numeric',
        hour: '2-digit', minute: '2-digit',
    }).format(new Date(d));

export const timeAgo = (d) => {
    const diff = Date.now() - new Date(d).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return 'just now';
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    const days = Math.floor(hrs / 24);
    if (days < 7) return `${days}d ago`;
    return date(d);
};

export const truncate = (str, max = 80) =>
    str && str.length > max ? str.slice(0, max).trimEnd() + '…' : str;

export const capitalize = (str) =>
    str ? str.charAt(0).toUpperCase() + str.slice(1).toLowerCase() : '';

export const slugify = (str) =>
    str.toLowerCase().replace(/\s+/g, '-').replace(/[^\w-]/g, '');

export const initials = (name = '') =>
    name.split(' ').slice(0, 2).map((w) => w[0]?.toUpperCase()).join('');

export const fileSize = (bytes) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / 1048576).toFixed(1)} MB`;
};

export const ORDER_STATUS = {
    PENDING: { label: 'Pending', color: 'text-yellow-400', bg: 'bg-yellow-400/10', border: 'border-yellow-400/30' },
    PAYMENT_HELD: { label: 'Escrow Held', color: 'text-blue-400', bg: 'bg-blue-400/10', border: 'border-blue-400/30' },
    pending: { label: 'Waiting for Contract Choices', color: 'text-yellow-400', bg: 'bg-yellow-400/10', border: 'border-yellow-400/30' },
    contract_mismatch: { label: 'Contract Mismatch', color: 'text-red-400', bg: 'bg-red-400/10', border: 'border-red-400/30' },
    contract_signed: { label: 'Contract Signed', color: 'text-gold-300', bg: 'bg-gold-400/10', border: 'border-gold-400/30' },
    awaiting_branch_selection: { label: 'Waiting for Branch', color: 'text-orange-400', bg: 'bg-orange-400/10', border: 'border-orange-400/30' },
    awaiting_payment_method: { label: 'Waiting for Payment Choice', color: 'text-blue-400', bg: 'bg-blue-400/10', border: 'border-blue-400/30' },
    awaiting_fulfillment: { label: 'Waiting for Delivery Match', color: 'text-purple-400', bg: 'bg-purple-400/10', border: 'border-purple-400/30' },
    agreement_completed: { label: 'Agreement Completed', color: 'text-emerald-400', bg: 'bg-emerald-400/10', border: 'border-emerald-400/30' },
    inspection_pending: { label: 'Inspection Pending', color: 'text-orange-400', bg: 'bg-orange-400/10', border: 'border-orange-400/30' },
    inspection_passed: { label: 'Inspection Passed', color: 'text-green-400', bg: 'bg-green-400/10', border: 'border-green-400/30' },
    inspection_failed: { label: 'Inspection Failed', color: 'text-red-400', bg: 'bg-red-400/10', border: 'border-red-400/30' },
    CONFIRMED: { label: 'Confirmed', color: 'text-indigo-400', bg: 'bg-indigo-400/10', border: 'border-indigo-400/30' },
    PROCESSING: { label: 'Processing', color: 'text-purple-400', bg: 'bg-purple-400/10', border: 'border-purple-400/30' },
    SHIPPED: { label: 'Shipped', color: 'text-sky-400', bg: 'bg-sky-400/10', border: 'border-sky-400/30' },
    OUT_FOR_DELIVERY: { label: 'Out for Delivery', color: 'text-orange-400', bg: 'bg-orange-400/10', border: 'border-orange-400/30' },
    DELIVERED: { label: 'Delivered', color: 'text-emerald-400', bg: 'bg-emerald-400/10', border: 'border-emerald-400/30' },
    HANDOVER_VERIFIED: { label: 'Verified', color: 'text-green-400', bg: 'bg-green-400/10', border: 'border-green-400/30' },
    COMPLETED: { label: 'Completed', color: 'text-green-400', bg: 'bg-green-400/10', border: 'border-green-400/30' },
    DISPUTED: { label: 'Disputed', color: 'text-red-400', bg: 'bg-red-400/10', border: 'border-red-400/30' },
    CANCELLED: { label: 'Cancelled', color: 'text-gray-400', bg: 'bg-gray-400/10', border: 'border-gray-400/30' },
    REFUNDED: { label: 'Refunded', color: 'text-teal-400', bg: 'bg-teal-400/10', border: 'border-teal-400/30' },
};

export const getOrderStatus = (status) =>
    ORDER_STATUS[status] ?? { label: status, color: 'text-gray-400', bg: 'bg-gray-400/10', border: 'border-gray-400/30' };

export const DISPUTE_STATUS = {
    OPEN: { label: 'Open', color: 'text-yellow-400' },
    IN_REVIEW: { label: 'In Review', color: 'text-blue-400' },
    RESOLVED: { label: 'Resolved', color: 'text-green-400' },
    CLOSED: { label: 'Closed', color: 'text-gray-400' },
};

export const TRACKING_STEPS = [
    'PENDING', 'PAYMENT_HELD', 'CONFIRMED', 'PROCESSING',
    'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'HANDOVER_VERIFIED', 'COMPLETED',
];

export const getTrackingStep = (status) => TRACKING_STEPS.indexOf(status);
