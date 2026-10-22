import { Link } from 'react-router-dom';

export const TRUSTNEST_LOGO_PATH = '/trustnest-logo-icon.png';

export default function BrandLogo({
  to = '/',
  className = '',
  style,
  imageSrc = TRUSTNEST_LOGO_PATH,
  imageClassName = 'w-9 h-9 rounded-xl',
  imageStyle,
  textWrapperClassName = '',
  textWrapperStyle,
  nameClassName = 'font-display font-bold text-lg',
  nameStyle,
  subtitle = '',
  subtitleClassName = '',
  subtitleStyle,
  logoAlt = 'Home Essential & Tools Portal logo',
}) {
  const content = (
    <>
      <img
        src={imageSrc}
        alt={logoAlt}
        className={imageClassName}
        style={{
          display: 'block',
          objectFit: 'cover',
          background: '#fff7ed',
          border: '1px solid #e3e6e6',
          boxShadow: '0 2px 8px rgba(0, 0, 0, 0.06)',
          ...imageStyle,
        }}
      />
      <div className={textWrapperClassName} style={textWrapperStyle}>
        <div className={nameClassName} style={nameStyle}>
          <span className="tn-brand-trust">Home Essential &amp; Tools</span><span className="gradient-green">Portal</span>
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
