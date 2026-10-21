// ── Badge ─────────────────────────────────────────────────
// colors: gold | green | blue | red | orange | gray | purple

const colorMap = {
  gold: 'bg-gold-100 text-gold-600 border-gold-400/30',
  green: 'bg-emerald-50 text-emerald-700 border-emerald-300/40',
  blue: 'bg-blue-50 text-blue-700 border-blue-300/40',
  red: 'bg-red-50 text-red-700 border-red-300/40',
  orange: 'bg-orange-50 text-orange-700 border-orange-300/40',
  gray: 'bg-gray-100 text-gray-600 border-gray-300/50',
  purple: 'bg-purple-50 text-purple-700 border-purple-300/40',
  indigo: 'bg-indigo-50 text-indigo-700 border-indigo-300/40',
  sky: 'bg-sky-50 text-sky-700 border-sky-300/40',
  teal: 'bg-teal-50 text-teal-700 border-teal-300/40',
  yellow: 'bg-yellow-50 text-yellow-700 border-yellow-300/40',
};

export default function Badge({ children, color = 'gray', className = '', dot = false }) {
  return (
    <span className={`
      inline-flex items-center gap-1.5
      px-2.5 py-0.5
      text-xs font-medium
      border rounded-full
      tn-badge tn-badge--${color}
      ${colorMap[color] ?? colorMap.gray}
      ${className}
    `}>
      {dot && (
        <span className={`w-1.5 h-1.5 rounded-full bg-current`} />
      )}
      {children}
    </span>
  );
}

// ── Cart count badge ──────────────────────────────────────
export function CountBadge({ count }) {
  if (!count) return null;
  return (
    <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 flex items-center justify-center rounded-full bg-gold-400 text-white text-[10px] font-bold leading-none">
      {count > 99 ? '99+' : count}
    </span>
  );
}
