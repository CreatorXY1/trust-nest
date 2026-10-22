import React from 'react';
import { Button } from '../ui/button';

interface AdminAuthShellProps {
  mode: 'login' | 'register';
  onSwitch: () => void;
  children: React.ReactNode;
}

const ShieldMark = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none">
    <path d="M12 3.2 19 6v5.3c0 4.4-2.8 7.7-7 9.5-4.2-1.8-7-5.1-7-9.5V6l7-2.8Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    <path d="m9 12.1 2 2 4-4.2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export function AdminAuthShell({ mode, onSwitch, children }: AdminAuthShellProps) {
  const isLogin = mode === 'login';

  return (
    <div className="admin-auth-page">
      <header className="admin-auth-header">
        <div className="admin-auth-brand" aria-label="Home Essential & Tools Admin Portal">
          <span className="admin-auth-brand__mark"><ShieldMark /></span>
          <span className="admin-auth-brand__name">Home Essential &amp; Tools</span>
          <span className="admin-auth-brand__divider" aria-hidden="true" />
          <span className="admin-auth-brand__product">Admin Portal</span>
        </div>
        <div className="admin-auth-header__action">
          <span>{isLogin ? 'Have an enrollment credential?' : 'Already have an account?'}</span>
          <Button variant="outline" size="sm" onClick={onSwitch}>
            {isLogin ? 'Register' : 'Sign in'}
          </Button>
        </div>
      </header>

      <main className={`admin-auth-layout admin-auth-layout--${mode}`}>
        <section className="admin-auth-main" aria-labelledby="admin-auth-title">
          {children}
        </section>
        <aside className="admin-auth-aside" aria-label="Admin access information">
          <div className="admin-auth-aside__eyebrow">HOME ESSENTIAL &amp; TOOLS ADMIN</div>
          <h2>{isLogin ? 'Access for provisioned administrators.' : 'Enrollment begins with an invitation.'}</h2>
          <p>
            {isLogin
              ? 'Admin accounts are connected to a team assignment and verified through the existing sign-in process.'
              : 'Registration requires an active enrollment credential issued through the Admin Team workflow.'}
          </p>
          <div className="admin-auth-aside__details">
            <div className="admin-auth-aside__item">
              <span className="admin-auth-aside__icon" aria-hidden="true">01</span>
              <div>
                <strong>{isLogin ? 'Use your Admin Employee ID' : 'Have your enrollment details ready'}</strong>
                <span>{isLogin ? 'The Admin portal uses a six-digit Employee ID.' : 'You need your six-digit ID and ten-digit enrollment credential.'}</span>
              </div>
            </div>
            <div className="admin-auth-aside__item">
              <span className="admin-auth-aside__icon" aria-hidden="true">02</span>
              <div>
                <strong>{isLogin ? 'Complete email verification if prompted' : 'Credentials are verified by Home Essential & Tools Admin Portal'}</strong>
                <span>{isLogin ? 'A one-time code may be required to finish signing in.' : 'The enrollment credential is checked when you submit the form.'}</span>
              </div>
            </div>
          </div>
          <div className="admin-auth-aside__footnote">
            {isLogin
              ? 'Need enrollment access? Contact your Team Leader or Platform Administrator.'
              : 'If your enrollment credential is missing, expired, or revoked, contact the administrator who issued it.'}
          </div>
        </aside>
      </main>
      <footer className="admin-auth-footer">
        <span>Home Essential &amp; Tools Admin Portal</span>
        <span>Authorized access only</span>
      </footer>
    </div>
  );
}
