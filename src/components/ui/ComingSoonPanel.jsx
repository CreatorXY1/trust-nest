import { Link } from 'react-router-dom';
import Button from './Button';

const ACTION_VARIANTS = {
  primary: 'bg-gradient-to-r from-gold-500 to-gold-300 text-navy-900 shadow-md hover:brightness-110',
  secondary: 'border border-navy-300 bg-navy-500 text-slate-text hover:bg-navy-400',
  ghost: 'bg-transparent text-slate-muted hover:bg-navy-500 hover:text-slate-text',
  outline: 'border border-gold-400/50 bg-transparent text-gold-300 hover:bg-gold-400/10',
};

function ActionButton({ action }) {
  if (!action) return null;

  const {
    label,
    to,
    onClick,
    variant = 'primary',
  } = action;

  const button = (
    <Button type="button" variant={variant} onClick={onClick}>
      {label}
    </Button>
  );

  if (to) {
    return (
      <Link to={to}>
        <span className={`inline-flex items-center justify-center rounded-[10px] px-5 py-2.5 text-sm font-medium transition-all duration-200 ${ACTION_VARIANTS[variant] ?? ACTION_VARIANTS.primary}`}>
          {label}
        </span>
      </Link>
    );
  }

  return button;
}

export default function ComingSoonPanel({
  eyebrow = 'Coming Soon',
  title,
  description,
  note = '',
  primaryAction = null,
  secondaryAction = null,
}) {
  return (
    <article className="glass rounded-3xl border border-navy-400/30 p-6 md:p-8 shadow-card">
      <div className="inline-flex h-14 w-14 items-center justify-center rounded-2xl border border-gold-400/30 bg-gold-400/10 text-gold-300">
        <svg className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6l4 2.5" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      </div>

      <p className="mt-5 inline-flex items-center gap-2 rounded-full border border-gold-400/25 bg-gold-400/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.2em] text-gold-300">
        {eyebrow}
      </p>

      <h1 className="mt-4 text-3xl font-display font-bold text-slate-text md:text-4xl">
        {title}
      </h1>

      <p className="mt-4 max-w-2xl text-base leading-relaxed text-slate-muted">
        {description}
      </p>

      {note && (
        <div className="mt-5 rounded-2xl border border-navy-400/20 bg-navy-800/50 px-4 py-3 text-sm text-slate-muted">
          {note}
        </div>
      )}

      {(primaryAction || secondaryAction) && (
        <div className="mt-6 flex flex-wrap gap-3">
          <ActionButton action={primaryAction} />
          <ActionButton action={secondaryAction} />
        </div>
      )}
    </article>
  );
}
