// ── Button ────────────────────────────────────────────────
// variants: primary | secondary | ghost | danger | outline
// sizes:    sm | md | lg

const variants = {
  primary:   'bg-gradient-to-r from-gold-500 to-gold-300 text-navy-900 font-semibold shadow-md hover:brightness-110 active:scale-95',
  secondary: 'bg-navy-500 text-slate-text border border-navy-300 hover:bg-navy-400 active:scale-95',
  ghost:     'bg-transparent text-slate-muted hover:text-slate-text hover:bg-navy-500 active:scale-95',
  danger:    'bg-red-500/10 text-red-400 border border-red-500/30 hover:bg-red-500/20 active:scale-95',
  outline:   'bg-transparent text-gold-300 border border-gold-400/50 hover:bg-gold-400/10 active:scale-95',
};

const sizes = {
  sm: 'px-3 py-1.5 text-sm rounded-lg',
  md: 'px-5 py-2.5 text-sm rounded-[10px]',
  lg: 'px-7 py-3 text-base rounded-xl',
};

export default function Button({
  children,
  variant = 'primary',
  size = 'md',
  className = '',
  loading = false,
  icon = null,
  iconRight = null,
  fullWidth = false,
  disabled = false,
  ...props
}) {
  return (
    <button
      className={`
        inline-flex items-center justify-center gap-2
        font-medium transition-all duration-200
        disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-none
        ${variants[variant] ?? variants.primary}
        ${sizes[size] ?? sizes.md}
        ${fullWidth ? 'w-full' : ''}
        ${className}
      `}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? (
        <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
      ) : icon ? (
        <span className="flex-shrink-0">{icon}</span>
      ) : null}
      {children}
      {iconRight && !loading && <span className="flex-shrink-0">{iconRight}</span>}
    </button>
  );
}