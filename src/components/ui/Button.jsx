// ── Button ────────────────────────────────────────────────
// variants: primary | secondary | ghost | danger | outline
// sizes:    sm | md | lg

const variants = {
  primary: 'bg-gold-400 text-white font-semibold shadow-sm hover:bg-gold-500 active:scale-95',
  secondary: 'bg-white text-navy-950 border border-gray-300 hover:bg-gray-50 active:scale-95',
  ghost: 'bg-transparent text-slate-muted hover:text-slate-text hover:bg-gray-100 active:scale-95',
  danger: 'bg-red-50 text-red-600 border border-red-200 hover:bg-red-100 active:scale-95',
  outline: 'bg-transparent text-gold-500 border border-gold-400 hover:bg-gold-100 active:scale-95',
};

const sizes = {
  sm: 'px-3 py-2.5 text-sm rounded-lg',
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
