// ── Badge ─────────────────────────────────────────────────
// colors: gold | green | blue | red | orange | gray | purple

const colorMap = {
  gold:   'bg-gold-400/10 text-gold-300 border-gold-400/30',
  green:  'bg-emerald-400/10 text-emerald-400 border-emerald-400/30',
  blue:   'bg-blue-400/10 text-blue-400 border-blue-400/30',
  red:    'bg-red-400/10 text-red-400 border-red-400/30',
  orange: 'bg-orange-400/10 text-orange-400 border-orange-400/30',
  gray:   'bg-slate-600/30 text-slate-muted border-slate-600/30',
  purple: 'bg-purple-400/10 text-purple-400 border-purple-400/30',
  indigo: 'bg-indigo-400/10 text-indigo-400 border-indigo-400/30',
  sky:    'bg-sky-400/10 text-sky-400 border-sky-400/30',
  teal:   'bg-teal-400/10 text-teal-400 border-teal-400/30',
  yellow: 'bg-yellow-400/10 text-yellow-400 border-yellow-400/30',
};

export default function Badge({ children, color = 'gray', className = '', dot = false }) {
  return (
    <span className={`
      inline-flex items-center gap-1.5
      px-2.5 py-0.5
      text-xs font-medium
      border rounded-full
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
    <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 flex items-center justify-center rounded-full bg-gold-400 text-navy-900 text-[10px] font-bold leading-none">
      {count > 99 ? '99+' : count}
    </span>
  );
}