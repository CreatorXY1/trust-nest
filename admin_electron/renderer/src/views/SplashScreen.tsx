import React from 'react';

export const SplashScreen: React.FC = () => {
  return (
    <div className="splash-screen" role="status" aria-label="Loading Home Essential & Tools Admin Portal">
      <div className="splash-logo">
        <div className="splash-wordmark">Home Essential &amp; Tools Admin Portal</div>
        <div className="splash-subtitle">Verifying secure session…</div>
      </div>
      <div className="splash-spinner" aria-hidden="true" />
    </div>
  );
};
