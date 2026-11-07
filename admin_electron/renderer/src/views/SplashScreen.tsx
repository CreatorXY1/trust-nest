import React from 'react';

export const SplashScreen: React.FC = () => {
  return (
    <div className="splash-screen" role="status" aria-label="Loading HET Portal Admin">
      <div className="splash-logo">
        <div className="splash-wordmark">HET Portal Admin</div>
        <div className="splash-subtitle">Verifying secure session…</div>
      </div>
      <div className="splash-spinner" aria-hidden="true" />
    </div>
  );
};
