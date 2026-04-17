import { Link } from 'react-router-dom';

export const TRUSTNEST_LOGO_PATH = '/trustnest-logo-icon.png';

export default function BrandLogo({
  to = '/',
  className = '',
  style,
  imageClassName = 'w-9 h-9 rounded-xl',
  imageStyle,
  textWrapperClassName = '',
  textWrapperStyle,
  nameClassName = 'font-display font-bold text-lg',
  nameStyle,
  subtitle = '',
  subtitleClassName = '',
  subtitleStyle,
  logoAlt = 'TrustNest logo',
}) {
  const content = (
    <>
      <img
        src={TRUSTNEST_LOGO_PATH}
        alt={logoAlt}
        className={imageClassName}
        style={{
          display: 'block',
          objectFit: 'cover',
          background: '#d6d0c1',
          border: '1px solid rgba(148, 163, 184, 0.28)',
          boxShadow: '0 10px 24px rgba(15, 23, 42, 0.14)',
          ...imageStyle,
        }}
      />
      <div className={textWrapperClassName} style={textWrapperStyle}>
        <div className={nameClassName} style={nameStyle}>
          Trust<span className="gradient-gold">Nest</span>
        </div>
        {subtitle ? (
          <div className={subtitleClassName} style={subtitleStyle}>
            {subtitle}
          </div>
        ) : null}
      </div>
    </>
  );

  if (!to) {
    return (
      <div className={className} style={style}>
        {content}
      </div>
    );
  }

  return (
    <Link to={to} className={className} style={style}>
      {content}
    </Link>
  );
}
