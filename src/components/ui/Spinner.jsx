export default function Spinner({ size = 'md', className = '' }) {
  const sizes = { sm: 'w-4 h-4 border-2', md: 'w-8 h-8 border-2', lg: 'w-12 h-12 border-[3px]' };
  return (
    <span
      className={`
        inline-block rounded-full border-gray-200 border-t-gold-400
        animate-spin
        ${sizes[size] ?? sizes.md}
        ${className}
      `}
    />
  );
}

export function PageLoader() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-white">
      <div className="flex flex-col items-center gap-4">
        <div className="relative">
          <Spinner size="lg" />
          <div className="absolute inset-0 flex items-center justify-center">
            <ShieldIcon className="w-5 h-5 text-gold-400" />
          </div>
        </div>
        <p className="text-slate-muted text-sm animate-pulse">Loading Home Essential & Tools Portal…</p>
      </div>
    </div>
  );
}

export function SectionLoader({ rows = 3 }) {
  return (
    <div className="space-y-4">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="skeleton h-16 rounded-xl" style={{ animationDelay: `${i * 0.1}s` }} />
      ))}
    </div>
  );
}

export function CardLoader({ count = 4 }) {
  return (
    <div className="product-grid">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="glass rounded-xl overflow-hidden" style={{ animationDelay: `${i * 0.08}s` }}>
          <div className="skeleton aspect-square" />
          <div className="p-3 space-y-2">
            <div className="skeleton h-4 rounded w-3/4" />
            <div className="skeleton h-3 rounded w-1/2" />
            <div className="skeleton h-5 rounded w-1/3" />
          </div>
        </div>
      ))}
    </div>
  );
}

function ShieldIcon({ className }) {
  return (
    <svg className={className} fill="currentColor" viewBox="0 0 24 24">
      <path d="M12 1L3 5v6c0 5.25 3.75 10.15 9 11.25C17.25 21.15 21 16.25 21 11V5L12 1z" />
    </svg>
  );
}