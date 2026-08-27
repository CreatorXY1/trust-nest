import { useEffect, useState, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { authAPI, sellerOnboardingAPI } from '../../services/api';
import { useSellerTheme } from '../../components/layout/SellerLayout';
import Button from '../../components/ui/Button';
import Input, { Select } from '../../components/ui/Input';
import { initials } from '../../utils/formatters';
/* ──────────────────────────────────────────────────────────────
   Same refined theme tokens as the redesigned Products page.
   If you've already dropped that page's THEME block into a
   shared file, remove this copy and import it instead — keeping
   one source of truth avoids the two pages drifting apart.
   ────────────────────────────────────────────────────────────── */
const THEME = `
.tn {
  --sv-bg-card: #101815;
  --sv-surface-soft: #0C1310;
  --sv-surface: #0A0F0D;
  --sv-border: rgba(255,255,255,.09);
  --sv-border-dim: rgba(255,255,255,.06);
  --sv-border-bright: rgba(45,216,160,.35);
  --sv-text: #EAF2EE;
  --sv-muted: #93A69E;
  --sv-dim: #63756D;
  --sv-label-color: #7C8F86;
  --sv-accent: #2DD8A0;
  --sv-accent-pale: rgba(45,216,160,.12);
  --sv-money: #F2C14E;
  --sv-danger: #F16565;
  --sv-danger-text-color: #F58484;
  --sv-success-text-color: #2DD8A0;
  --sv-btn-primary-bg: #F2C14E;
  --sv-btn-primary-text: #16211B;
  --md-shadow-card: 0 1px 2px rgba(0,0,0,.35);
  --md-font-display: 'Space Grotesk', 'Inter', system-ui, sans-serif;
  --md-font-body: 'Inter', system-ui, sans-serif;
  --md-amber: #F0B429;
  background: var(--sv-surface);
  color: var(--sv-text);
  font-family: var(--md-font-body);
}
.tn *{box-sizing:border-box;}
.tn-settings-grid{display:grid;grid-template-columns:220px minmax(0,1fr);gap:18px;align-items:flex-start;}
@media (max-width: 780px){.tn-settings-grid{grid-template-columns:1fr;}}
.tn-navbtn{display:flex;align-items:center;gap:10px;width:100%;text-align:left;padding:10px 14px;border-radius:10px;border:none;background:transparent;color:var(--sv-muted);font-size:13px;font-weight:700;font-family:var(--md-font-display);cursor:pointer;border-left:2px solid transparent;}
.tn-navbtn.active{background:var(--sv-accent-pale);color:var(--sv-accent);border-left:2px solid var(--sv-accent);}
.tn-navbtn:hover:not(.active){background:var(--sv-surface-soft);color:var(--sv-text);}
.tn-paymethod{display:flex;flex-direction:column;align-items:flex-start;gap:8px;padding:14px;border-radius:12px;border:1px solid var(--sv-border-dim);background:var(--sv-surface-soft);cursor:pointer;text-align:left;}
.tn-paymethod.active{border-color:var(--sv-border-bright);background:var(--sv-accent-pale);}
@keyframes tn-spin{to{transform:rotate(360deg);}}
`;

const T = {
  card: { background: 'var(--sv-bg-card)', border: '1px solid var(--sv-border)', borderRadius: 18, overflow: 'hidden', boxShadow: 'var(--md-shadow-card)' },
  cardHeader: { padding: '16px 22px', borderBottom: '1px solid var(--sv-border-dim)', background: 'var(--sv-surface-soft)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' },
  cardBody: { padding: 22, display: 'flex', flexDirection: 'column', gap: 16 },
  sectionLabel: { fontSize: 12, fontWeight: 700, color: 'var(--sv-label-color)', letterSpacing: '.05em', textTransform: 'uppercase', margin: '0 0 12px' },
};

function SectionCard({ icon, title, children, note }) {
  return (
    <section style={T.card}>
      <div style={T.cardHeader}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
          <i className={`ti ${icon}`} style={{ fontSize: 16, color: 'var(--sv-accent)' }} />
          <span style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--sv-text)', fontFamily: 'var(--md-font-display)' }}>{title}</span>
        </div>
      </div>
      {note && (
        <div style={{ padding: '12px 22px', borderBottom: '1px solid var(--sv-border-dim)', fontSize: 12.5, color: 'var(--sv-muted)', display: 'flex', gap: 8, alignItems: 'flex-start' }}>
          <i className="ti ti-info-circle" style={{ fontSize: 15, marginTop: 1, flexShrink: 0, color: 'var(--sv-dim)' }} />
          <span>{note}</span>
        </div>
      )}
      {children}
    </section>
  );
}

function ThemeCard({ themeKey, label, isActive, onClick }) {
  return (
    <button
      type="button"
      onClick={() => onClick(themeKey)}
      aria-pressed={isActive}
      aria-label={`Switch to ${label}`}
      style={{
        display: 'flex', flexDirection: 'column', alignItems: 'center', background: 'var(--sv-surface-soft)',
        border: isActive ? '2px solid var(--sv-accent)' : '1px solid var(--sv-border-dim)',
        borderRadius: 12, padding: 12, cursor: 'pointer', width: '100%', transition: 'all .15s',
      }}
    >
      <div style={{
        width: '100%', height: 60, borderRadius: 8, background: themeKey === 'dark' ? '#0A0F0D' : '#F0F2F8',
        display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 6, padding: 10, marginBottom: 8,
      }}>
        <div style={{ width: '40%', height: 6, borderRadius: 3, background: themeKey === 'dark' ? '#22302A' : '#DDE1EC' }} />
        <div style={{ width: '70%', height: 6, borderRadius: 3, background: themeKey === 'dark' ? '#22302A' : '#DDE1EC' }} />
      </div>
      <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--sv-text)' }}>{label}</span>
    </button>
  );
}

export default function SellerSettingsPage() {
  const { user, updateUser, refreshUser } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get('tab') || 'business';
  const { theme, toggle: toggleTheme, isDark } = useSellerTheme();

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Onboarding status state (for Business + Payout tabs)
  const [onboarding, setOnboarding] = useState(null);
  const [onboardingLoading, setOnboardingLoading] = useState(false);

  const [profileForm, setProfileForm] = useState({ name: user?.name ?? '', phone: user?.phone ?? '' });
  const [passwordForm, setPasswordForm] = useState({ currentPassword: '', newPassword: '', confirmNewPassword: '' });
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  useEffect(() => {
    if (user) {
      setProfileForm({ name: user.name ?? '', phone: user.phone ?? '' });
    }
  }, [user]);

  // Load onboarding state whenever Business or Payout tab is active
  useEffect(() => {
    if (activeTab !== 'business' && activeTab !== 'payout') return;
    let mounted = true;
    setOnboardingLoading(true);
    sellerOnboardingAPI.get()
      .then((result) => { if (mounted) setOnboarding(result ?? null); })
      .catch(() => {})
      .finally(() => { if (mounted) setOnboardingLoading(false); });
    return () => { mounted = false; };
  }, [activeTab]);

  const switchTheme = useCallback((key) => { if (key !== theme) toggleTheme(); }, [theme, toggleTheme]);

  async function handleSaveProfile(e) {
    e.preventDefault();
    try {
      setSaving(true); setError(''); setSuccess('');
      await updateUser({ name: profileForm.name, phone: profileForm.phone });
      setSuccess('Profile details updated.');
    } catch (err) { setError(err.message ?? 'Failed to update profile.'); }
    finally { setSaving(false); }
  }

  async function handleChangePassword(e) {
    e.preventDefault();
    if (passwordForm.newPassword !== passwordForm.confirmNewPassword) { setError('New passwords do not match.'); return; }
    if (passwordForm.newPassword.length < 8) { setError('New password must be at least 8 characters long.'); return; }
    try {
      setSaving(true); setError(''); setSuccess('');
      await authAPI.changePassword({ currentPassword: passwordForm.currentPassword, newPassword: passwordForm.newPassword });
      setPasswordForm({ currentPassword: '', newPassword: '', confirmNewPassword: '' });
      setSuccess('Password updated.');
    } catch (err) { setError(err.message ?? 'Failed to update password.'); }
    finally { setSaving(false); }
  }

  async function handleAvatarUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setUploadingAvatar(true); setError(''); setSuccess('');
      await authAPI.uploadProfilePhoto(file);
      await refreshUser();
      setSuccess('Profile picture updated.');
    } catch (err) { setError(err.message ?? 'Avatar upload failed.'); }
    finally { setUploadingAvatar(false); }
  }

  async function handleAvatarDelete() {
    if (!window.confirm('Remove profile picture?')) return;
    try {
      setUploadingAvatar(true); setError(''); setSuccess('');
      await authAPI.removeProfilePhoto();
      await refreshUser();
      setSuccess('Profile picture removed.');
    } catch (err) { setError(err.message ?? 'Failed to remove avatar.'); }
    finally { setUploadingAvatar(false); }
  }

  const nav = [
    { id: 'business', label: 'Business profile', icon: 'ti-briefcase' },
    { id: 'payout', label: 'Payout Setup', icon: 'ti-wallet' },
    { id: 'profile', label: 'Personal profile', icon: 'ti-user' },
    { id: 'appearance', label: 'Appearance', icon: 'ti-palette' },
  ];

  return (
    <div className="tn" style={{ display: 'flex', flexDirection: 'column', gap: 22, paddingBottom: 32, padding: 20, borderRadius: 20 }}>
      <style>{THEME}</style>

      <div>
        <h1 style={{ fontFamily: 'var(--md-font-display)', fontSize: 24, fontWeight: 700, margin: 0, color: 'var(--sv-text)' }}>Store settings</h1>
        <p style={{ fontSize: 13.5, color: 'var(--sv-muted)', margin: '4px 0 0' }}>
          Business details, payouts, your profile, and how the portal looks.
        </p>
      </div>

      {(error || success) && (
        <div style={{
          padding: '12px 16px', borderRadius: 12, fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 8,
          background: error ? 'rgba(241,101,101,.08)' : 'rgba(45,216,160,.08)',
          border: `1px solid ${error ? 'rgba(241,101,101,.25)' : 'rgba(45,216,160,.25)'}`,
          color: error ? 'var(--sv-danger-text-color)' : 'var(--sv-success-text-color)',
        }}>
          <i className={`ti ${error ? 'ti-alert-circle' : 'ti-circle-check'}`} style={{ fontSize: 16 }} />
          {error || success}
        </div>
      )}

      <div className="tn-settings-grid">
        <nav style={{ ...T.card, padding: 8, display: 'flex', flexDirection: 'row', overflowX: 'auto', gap: 4 }} className="tn-settings-nav">
          {nav.map((t) => (
            <button
              key={t.id} type="button" className={`tn-navbtn${activeTab === t.id ? ' active' : ''}`}
              onClick={() => { setSearchParams({ tab: t.id }); setError(''); setSuccess(''); }}
              style={{ whiteSpace: 'nowrap' }}
            >
              <i className={`ti ${t.icon}`} style={{ fontSize: 15 }} /> {t.label}
            </button>
          ))}
        </nav>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 22, minWidth: 0 }}>
          {activeTab === 'business' && (
            <SectionCard icon="ti-briefcase" title="Business information" note="Business identity, ownership, and compliance evidence are managed in the secure five-step seller onboarding flow.">
              <div style={T.cardBody}>
                {onboardingLoading ? (
                  <p style={{ margin: 0, color: 'var(--sv-muted)', fontSize: 13.5 }}>Loading registration status…</p>
                ) : onboarding ? (() => {
                  const ob = onboarding.onboarding ?? {};
                  const steps = [
                    { label: 'Business Identity',          status: ob.businessStatus },
                    { label: 'Ownership & Authorization',  status: ob.ownershipStatus },
                    { label: 'Verification & Compliance',  status: ob.complianceStatus },
                    { label: 'Payout Setup',               status: ob.payoutStatus },
                  ];
                  const statusColor = (s) => {
                    const v = String(s ?? 'NOT_STARTED').toUpperCase();
                    if (['VERIFIED', 'SELLER_ACTIVATED', 'COMPLETE'].includes(v)) return { color: '#2DD8A0', bg: 'rgba(45,216,160,.12)', border: 'rgba(45,216,160,.3)' };
                    if (['NEEDS_RESUBMISSION', 'REJECTED', 'SUSPENDED'].includes(v))  return { color: '#F58484', bg: 'rgba(241,101,101,.10)', border: 'rgba(241,101,101,.28)' };
                    if (['SUBMITTED', 'UNDER_REVIEW'].includes(v))                     return { color: '#60a5fa', bg: 'rgba(96,165,250,.10)',  border: 'rgba(96,165,250,.28)' };
                    return { color: 'var(--sv-muted)', bg: 'rgba(255,255,255,.04)', border: 'rgba(255,255,255,.10)' };
                  };
                  const friendlyLabel = (s) => {
                    const map = {
                      NOT_STARTED: 'Not Started', INCOMPLETE: 'Incomplete',
                      SUBMITTED: 'Submitted', UNDER_REVIEW: 'Under Review',
                      VERIFIED: 'Verified', COMPLETE: 'Complete',
                      NEEDS_RESUBMISSION: 'Needs Resubmission', REJECTED: 'Rejected',
                      SELLER_ACTIVATED: 'Approved',
                    };
                    return map[String(s ?? 'NOT_STARTED').toUpperCase()] ?? String(s).replaceAll('_', ' ');
                  };
                  const overallStatus = ob.overallStatus ?? ob.status ?? 'INCOMPLETE';
                  const oc = statusColor(overallStatus);
                  return (
                    <>
                      {/* Overall status pill */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--sv-muted)' }}>Overall status:</span>
                        <span style={{ display: 'inline-block', padding: '3px 12px', borderRadius: 9999, fontSize: 12, fontWeight: 800, color: oc.color, background: oc.bg, border: `1px solid ${oc.border}` }}>
                          {friendlyLabel(overallStatus)}
                        </span>
                      </div>
                      {/* Per-step breakdown */}
                      <div style={{ display: 'grid', gap: 8 }}>
                        {steps.map(({ label, status }) => {
                          const c = statusColor(status);
                          return (
                            <div key={label} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px', borderRadius: 10, border: '1px solid var(--sv-border-dim)', background: 'var(--sv-surface-soft)' }}>
                              <span style={{ fontSize: 13, color: 'var(--sv-text)' }}>{label}</span>
                              <span style={{ fontSize: 11, fontWeight: 800, color: c.color, background: c.bg, border: `1px solid ${c.border}`, padding: '2px 9px', borderRadius: 9999 }}>
                                {friendlyLabel(status)}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                      <p style={{ margin: 0, color: 'var(--sv-muted)', fontSize: 13, lineHeight: 1.6 }}>
                        Verified business identity cannot be changed through ordinary profile settings. Use the onboarding flow to resume incomplete registration or respond to a resubmission request.
                      </p>
                      <div>
                        <Button type="button" variant="primary" onClick={() => navigate('/seller/onboarding?step=2')}>
                          Open business identity
                        </Button>
                      </div>
                    </>
                  );
                })() : (
                  <>
                    <p style={{ margin: 0, color: 'var(--sv-muted)', fontSize: 13.5, lineHeight: 1.6 }}>
                      Verified business identity cannot be changed through ordinary profile settings. Use the onboarding flow to resume incomplete registration or review the status of a submitted application.
                    </p>
                    <div>
                      <Button type="button" variant="primary" onClick={() => navigate('/seller/onboarding?step=2')}>
                        Open business identity
                      </Button>
                    </div>
                  </>
                )}
              </div>
            </SectionCard>
          )}

          {activeTab === 'payout' && (
            <SectionCard icon="ti-wallet" title="Payout method" note="Payout details are encrypted, masked after saving, and verified separately from business compliance.">
              <div style={T.cardBody}>
                <div style={{ padding: '10px 12px', borderRadius: 10, border: '1px solid var(--sv-border-dim)', background: 'var(--sv-surface-soft)', color: 'var(--sv-muted)', fontSize: 12.5 }}>
                  Marketplace currency is fixed to <strong style={{ color: 'var(--sv-text)' }}>PHP</strong> for TrustNest&apos;s Davao City deployment. Currency selection is not available.
                </div>
                {onboardingLoading ? (
                  <p style={{ margin: 0, color: 'var(--sv-muted)', fontSize: 13 }}>Loading payout status…</p>
                ) : onboarding?.payout ? (() => {
                  const p = onboarding.payout;
                  const payoutStatus = onboarding?.onboarding?.payoutStatus ?? 'NOT_STARTED';
                  const statusColor = (s) => {
                    const v = String(s ?? '').toUpperCase();
                    if (['VERIFIED', 'COMPLETE'].includes(v)) return { color: '#2DD8A0', bg: 'rgba(45,216,160,.12)', border: 'rgba(45,216,160,.3)' };
                    if (['NEEDS_RESUBMISSION', 'REJECTED'].includes(v)) return { color: '#F58484', bg: 'rgba(241,101,101,.10)', border: 'rgba(241,101,101,.28)' };
                    if (['SUBMITTED', 'UNDER_REVIEW'].includes(v)) return { color: '#60a5fa', bg: 'rgba(96,165,250,.10)', border: 'rgba(96,165,250,.28)' };
                    return { color: 'var(--sv-muted)', bg: 'rgba(255,255,255,.04)', border: 'rgba(255,255,255,.10)' };
                  };
                  const friendlyLabel = (s) => {
                    const map = { NOT_STARTED: 'Not Set Up', SUBMITTED: 'Submitted', UNDER_REVIEW: 'Under Review', VERIFIED: 'Verified', NEEDS_RESUBMISSION: 'Needs Resubmission', REJECTED: 'Rejected' };
                    return map[String(s ?? 'NOT_STARTED').toUpperCase()] ?? String(s).replaceAll('_', ' ');
                  };
                  const sc = statusColor(payoutStatus);
                  return (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--sv-muted)' }}>Payout status:</span>
                        <span style={{ fontSize: 11, fontWeight: 800, color: sc.color, background: sc.bg, border: `1px solid ${sc.border}`, padding: '2px 9px', borderRadius: 9999 }}>
                          {friendlyLabel(payoutStatus)}
                        </span>
                      </div>
                      {p.method && (
                        <p style={{ margin: 0, fontSize: 12.5, color: 'var(--sv-muted)' }}>
                          Method: <strong style={{ color: 'var(--sv-text)' }}>{p.method === 'BANK_ACCOUNT' ? 'Bank Account' : p.method}</strong>
                          {p.provider ? ` — ${p.provider}` : ''}
                          {p.accountIdentifierMasked ? ` (${p.accountIdentifierMasked})` : ''}
                        </p>
                      )}
                    </div>
                  );
                })() : null}
                <div>
                  <Button type="button" variant="primary" onClick={() => navigate('/seller/onboarding?step=5')}>
                    Open payout setup
                  </Button>
                </div>
              </div>
            </SectionCard>
          )}

          {activeTab === 'profile' && (
            <>
              <SectionCard icon="ti-camera" title="Profile photo">
                <div style={{ ...T.cardBody, flexDirection: 'row', alignItems: 'center', gap: 20 }}>
                  <div style={{ position: 'relative', width: 72, height: 72, flexShrink: 0 }}>
                    <div style={{
                      width: 72, height: 72, borderRadius: '50%', overflow: 'hidden', background: 'var(--sv-accent-pale)',
                      border: '1px solid var(--sv-border-bright)', display: 'flex', alignItems: 'center', justifyContent: 'center',
                      color: 'var(--sv-accent)', fontWeight: 800, fontSize: 22,
                    }}>
                      {user?.avatar_url ? (
                        <img src={user.avatar_url} alt={user.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      ) : (initials(user?.name ?? 'Seller'))}
                    </div>
                    <label style={{
                      position: 'absolute', bottom: -2, right: -2, width: 26, height: 26, borderRadius: '50%',
                      background: 'var(--sv-btn-primary-bg)', color: 'var(--sv-btn-primary-text)', display: 'flex',
                      alignItems: 'center', justifyContent: 'center', cursor: uploadingAvatar ? 'not-allowed' : 'pointer',
                      border: '2px solid var(--sv-bg-card)', opacity: uploadingAvatar ? .6 : 1,
                    }}>
                      <input type="file" accept="image/*" disabled={uploadingAvatar} onChange={handleAvatarUpload} style={{ display: 'none' }} />
                      <i className="ti ti-camera" style={{ fontSize: 13 }} />
                    </label>
                  </div>
                  <div>
                    <p style={{ margin: '0 0 6px', fontSize: 12.5, color: 'var(--sv-muted)' }}>
                      {uploadingAvatar ? 'Uploading…' : 'Shown next to your store name across the marketplace.'}
                    </p>
                    {user?.avatar_url && (
                      <Button type="button" variant="danger" disabled={uploadingAvatar} onClick={handleAvatarDelete}>Remove photo</Button>
                    )}
                  </div>
                </div>
              </SectionCard>

              <SectionCard icon="ti-id-badge-2" title="Personal details">
                <form onSubmit={handleSaveProfile} style={T.cardBody}>
                  <div className="grid gap-3 md:grid-cols-2">
                    <Input label="Full name" required value={profileForm.name} onChange={(e) => setProfileForm(p => ({ ...p, name: e.target.value }))} />
                    <Input label="Phone number" value={profileForm.phone} onChange={(e) => setProfileForm(p => ({ ...p, phone: e.target.value }))} />
                  </div>
                  <Input label="Email address" value={user?.email ?? ''} disabled helper="Login email cannot be modified." />
                  <div style={{ paddingTop: 6 }}>
                    <Button type="submit" variant="primary" loading={saving}>Save profile info</Button>
                  </div>
                </form>
              </SectionCard>

              <SectionCard icon="ti-lock" title="Change password">
                <form onSubmit={handleChangePassword} style={T.cardBody}>
                  <Input type="password" label="Current password" required value={passwordForm.currentPassword} onChange={(e) => setPasswordForm(p => ({ ...p, currentPassword: e.target.value }))} />
                  <div className="grid gap-3 md:grid-cols-2">
                    <Input type="password" label="New password" required value={passwordForm.newPassword} onChange={(e) => setPasswordForm(p => ({ ...p, newPassword: e.target.value }))} />
                    <Input type="password" label="Confirm new password" required value={passwordForm.confirmNewPassword} onChange={(e) => setPasswordForm(p => ({ ...p, confirmNewPassword: e.target.value }))} />
                  </div>
                  <div style={{ paddingTop: 6 }}>
                    <Button type="submit" variant="primary" loading={saving}>Change password</Button>
                  </div>
                </form>
              </SectionCard>
            </>
          )}

          {activeTab === 'appearance' && (
            <>
              <SectionCard icon="ti-palette" title="Color theme">
                <div style={{ ...T.cardBody, gap: 14 }}>
                  <p style={{ fontSize: 13, color: 'var(--sv-muted)', margin: 0 }}>Choose the display mode for your seller portal.</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <ThemeCard themeKey="dark" label="Dark mode (default)" isActive={theme === 'dark'} onClick={switchTheme} />
                    <ThemeCard themeKey="light" label="Light mode" isActive={theme === 'light'} onClick={switchTheme} />
                  </div>
                </div>
              </SectionCard>

              <SectionCard icon="ti-toggle-right" title="Quick toggle">
                <div style={{ ...T.cardBody, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                  <div>
                    <p style={{ margin: 0, fontWeight: 700, fontSize: 13.5, color: 'var(--sv-text)' }}>
                      {isDark ? 'Dark mode is active' : 'Light mode is active'}
                    </p>
                    <p style={{ margin: '3px 0 0', fontSize: 12, color: 'var(--sv-muted)' }}>Switch between dark and light instantly.</p>
                  </div>
                  <label className="md-theme-switch" style={{ flexShrink: 0 }}>
                    <input type="checkbox" checked={!isDark} onChange={toggleTheme} aria-label="Toggle light/dark theme" />
                    <span className="md-theme-switch__track" />
                  </label>
                </div>
              </SectionCard>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
