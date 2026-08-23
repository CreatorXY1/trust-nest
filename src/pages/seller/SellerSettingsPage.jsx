import { useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { authAPI } from '../../services/api';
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
.tn *:focus-visible{outline:2px solid var(--sv-accent);outline-offset:2px;border-radius:6px;}

.tn-settings-grid{display:grid;grid-template-columns:220px minmax(0,1fr);gap:18px;align-items:flex-start;}
@media (max-width: 780px){.tn-settings-grid{grid-template-columns:1fr;}}

.tn-settings-nav{display:flex;flex-direction:column;gap:2px;}
@media (max-width: 780px){
  .tn-settings-nav{flex-direction:row;overflow-x:auto;gap:4px;}
}

.tn-navbtn{display:flex;align-items:center;gap:10px;width:100%;text-align:left;padding:10px 14px;border-radius:10px;border:none;background:transparent;color:var(--sv-muted);font-size:13px;font-weight:700;font-family:var(--md-font-display);cursor:pointer;border-left:2px solid transparent;transition:background .15s ease,color .15s ease;}
.tn-navbtn i{transition:color .15s ease;flex-shrink:0;}
.tn-navbtn.active{background:var(--sv-accent-pale);color:var(--sv-accent);border-left:2px solid var(--sv-accent);}
.tn-navbtn:hover:not(.active){background:var(--sv-surface-soft);color:var(--sv-text);}

.tn-card{transition:border-color .15s ease;}

.tn-paymethod{display:flex;flex-direction:column;align-items:flex-start;gap:8px;padding:14px;border-radius:12px;border:1px solid var(--sv-border-dim);background:var(--sv-surface-soft);cursor:pointer;text-align:left;position:relative;transition:border-color .15s ease,background .15s ease,transform .1s ease;}
.tn-paymethod:hover{border-color:var(--sv-border);transform:translateY(-1px);}
.tn-paymethod.active{border-color:var(--sv-border-bright);background:var(--sv-accent-pale);}
.tn-paymethod .tn-check{position:absolute;top:10px;right:10px;width:16px;height:16px;border-radius:50%;background:var(--sv-accent);color:var(--sv-btn-primary-text);display:flex;align-items:center;justify-content:center;font-size:10px;opacity:0;transform:scale(.6);transition:opacity .15s ease,transform .15s ease;}
.tn-paymethod.active .tn-check{opacity:1;transform:scale(1);}

.tn-iconbadge{width:28px;height:28px;border-radius:8px;background:var(--sv-accent-pale);display:flex;align-items:center;justify-content:center;flex-shrink:0;}

.tn-avatar-wrap{transition:transform .15s ease;}
.tn-avatar-wrap:hover{transform:translateY(-1px);}

.tn-theme-card{display:flex;flex-direction:column;align-items:center;background:var(--sv-surface-soft);border-radius:12px;padding:12px;cursor:pointer;width:100%;transition:border-color .15s ease,transform .1s ease;}
.tn-theme-card:hover{transform:translateY(-1px);}

.tn-banner{animation:tn-fade-in .18s ease;}
.tn-dismiss{background:none;border:none;color:inherit;opacity:.6;cursor:pointer;padding:2px;display:flex;align-items:center;border-radius:6px;flex-shrink:0;transition:opacity .15s ease;}
.tn-dismiss:hover{opacity:1;}

.tn-photo-row{display:flex;align-items:center;gap:20px;}
@media (max-width: 480px){
  .tn-photo-row{flex-direction:column;align-items:flex-start;}
}

@keyframes tn-fade-in{from{opacity:0;transform:translateY(-4px);}to{opacity:1;transform:translateY(0);}}
@keyframes tn-spin{to{transform:rotate(360deg);}}
`;

const T = {
  card: { background: 'var(--sv-bg-card)', border: '1px solid var(--sv-border)', borderRadius: 18, overflow: 'hidden', boxShadow: 'var(--md-shadow-card)' },
  cardHeader: { padding: '15px 22px', borderBottom: '1px solid var(--sv-border-dim)', background: 'var(--sv-surface-soft)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' },
  cardBody: { padding: 22, display: 'flex', flexDirection: 'column', gap: 16 },
  sectionLabel: { fontSize: 12, fontWeight: 700, color: 'var(--sv-label-color)', letterSpacing: '.05em', textTransform: 'uppercase', margin: '0 0 12px' },
};

function SectionCard({ icon, title, children, note }) {
  return (
    <section style={T.card} className="tn-card">
      <div style={T.cardHeader}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span className="tn-iconbadge">
            <i className={`ti ${icon}`} style={{ fontSize: 14, color: 'var(--sv-accent)' }} />
          </span>
          <span style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--sv-text)', fontFamily: 'var(--md-font-display)', letterSpacing: '.01em' }}>{title}</span>
        </div>
      </div>
      {note && (
        <div style={{ padding: '12px 22px', borderBottom: '1px solid var(--sv-border-dim)', fontSize: 12.5, color: 'var(--sv-muted)', display: 'flex', gap: 8, alignItems: 'flex-start', lineHeight: 1.5 }}>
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
      className="tn-theme-card"
      style={{ border: isActive ? '2px solid var(--sv-accent)' : '1px solid var(--sv-border-dim)' }}
    >
      <div style={{
        width: '100%', height: 60, borderRadius: 8, background: themeKey === 'dark' ? '#0A0F0D' : '#F0F2F8',
        display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 6, padding: 10, marginBottom: 8,
        border: themeKey === 'dark' ? '1px solid rgba(255,255,255,.06)' : '1px solid rgba(0,0,0,.04)',
      }}>
        <div style={{ width: '40%', height: 6, borderRadius: 3, background: themeKey === 'dark' ? '#22302A' : '#DDE1EC' }} />
        <div style={{ width: '70%', height: 6, borderRadius: 3, background: themeKey === 'dark' ? '#22302A' : '#DDE1EC' }} />
      </div>
      <span style={{ fontSize: 13, fontWeight: 700, color: isActive ? 'var(--sv-accent)' : 'var(--sv-text)' }}>{label}</span>
    </button>
  );
}

const PAYOUT_METHODS = [
  { id: 'GCash', label: 'GCash', icon: 'ti-device-mobile', hint: 'Mobile wallet' },
  { id: 'Bank', label: 'Bank account', icon: 'ti-building-bank', hint: 'Local transfer' },
  { id: 'PayPal', label: 'PayPal', icon: 'ti-brand-paypal', hint: 'International' },
  { id: 'Stripe', label: 'Stripe', icon: 'ti-credit-card', hint: 'Card payouts' },
];

export default function SellerSettingsPage() {
  const { user, updateUser, refreshUser } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get('tab') || 'business';
  const { theme, toggle: toggleTheme, isDark } = useSellerTheme();

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [businessForm, setBusinessForm] = useState({
    businessType: user?.business_type ?? '',
    storeName: user?.store_name ?? '',
    businessAddress: user?.business_address ?? '',
    businessCity: user?.business_city ?? '',
    businessCountry: user?.business_country ?? '',
    governmentIdNumber: user?.government_id_number ?? '',
    businessRegistrationNumber: user?.business_registration_number ?? '',
    taxIdentificationNumber: user?.tax_identification_number ?? '',
  });

  const [payoutForm, setPayoutForm] = useState({
    payoutMethod: user?.payout_method ?? '',
    payoutAccount: user?.payout_account ?? '',
    preferredCurrency: user?.preferred_currency ?? 'PHP',
  });

  const [profileForm, setProfileForm] = useState({ name: user?.name ?? '', phone: user?.phone ?? '' });
  const [passwordForm, setPasswordForm] = useState({ currentPassword: '', newPassword: '', confirmNewPassword: '' });
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  useEffect(() => {
    if (user) {
      setBusinessForm({
        businessType: user.business_type ?? '', storeName: user.store_name ?? '',
        businessAddress: user.business_address ?? '', businessCity: user.business_city ?? '',
        businessCountry: user.business_country ?? '', governmentIdNumber: user.government_id_number ?? '',
        businessRegistrationNumber: user.business_registration_number ?? '',
        taxIdentificationNumber: user.tax_identification_number ?? '',
      });
      setPayoutForm({
        payoutMethod: user.payout_method ?? '', payoutAccount: user.payout_account ?? '',
        preferredCurrency: user.preferred_currency ?? 'PHP',
      });
      setProfileForm({ name: user.name ?? '', phone: user.phone ?? '' });
    }
  }, [user]);

  const switchTheme = useCallback((key) => { if (key !== theme) toggleTheme(); }, [theme, toggleTheme]);

  async function handleSaveBusiness(e) {
    e.preventDefault();
    try {
      setSaving(true); setError(''); setSuccess('');
      await authAPI.updateSellerOnboarding({ accountType: 'business_seller', ...businessForm, ...payoutForm });
      await refreshUser();
      setSuccess('Business details updated.');
    } catch (err) { setError(err.message ?? 'Failed to update business details.'); }
    finally { setSaving(false); }
  }

  async function handleSavePayout(e) {
    e.preventDefault();
    try {
      setSaving(true); setError(''); setSuccess('');
      await authAPI.updateSellerOnboarding({ accountType: 'business_seller', ...businessForm, ...payoutForm });
      await refreshUser();
      setSuccess('Payout accounts updated.');
    } catch (err) { setError(err.message ?? 'Failed to update payout accounts.'); }
    finally { setSaving(false); }
  }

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
    { id: 'payout', label: 'Payout & GCash', icon: 'ti-wallet' },
    { id: 'profile', label: 'Personal profile', icon: 'ti-user' },
    { id: 'appearance', label: 'Appearance', icon: 'ti-palette' },
  ];

  return (
    <div className="tn" style={{ display: 'flex', flexDirection: 'column', gap: 22, paddingBottom: 32, padding: 20, borderRadius: 20 }}>
      <style>{THEME}</style>

      <div>
        <h1 style={{ fontFamily: 'var(--md-font-display)', fontSize: 24, fontWeight: 700, margin: 0, color: 'var(--sv-text)', letterSpacing: '-.01em' }}>Store settings</h1>
        <p style={{ fontSize: 13.5, color: 'var(--sv-muted)', margin: '4px 0 0' }}>
          Business details, payouts, your profile, and how the portal looks.
        </p>
      </div>

      {(error || success) && (
        <div className="tn-banner" style={{
          padding: '12px 16px', borderRadius: 12, fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 8,
          background: error ? 'rgba(241,101,101,.08)' : 'rgba(45,216,160,.08)',
          border: `1px solid ${error ? 'rgba(241,101,101,.25)' : 'rgba(45,216,160,.25)'}`,
          color: error ? 'var(--sv-danger-text-color)' : 'var(--sv-success-text-color)',
        }}>
          <i className={`ti ${error ? 'ti-alert-circle' : 'ti-circle-check'}`} style={{ fontSize: 16, flexShrink: 0 }} />
          <span style={{ flex: 1 }}>{error || success}</span>
          <button
            type="button"
            className="tn-dismiss"
            aria-label="Dismiss"
            onClick={() => { setError(''); setSuccess(''); }}
          >
            <i className="ti ti-x" style={{ fontSize: 14 }} />
          </button>
        </div>
      )}

      <div className="tn-settings-grid">
        <nav style={{ ...T.card, padding: 10 }} className="tn-settings-nav">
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
            <SectionCard icon="ti-briefcase" title="Business information">
              <form onSubmit={handleSaveBusiness} style={T.cardBody}>
                <div className="grid gap-3 md:grid-cols-2">
                  <Select label="Business type" value={businessForm.businessType} onChange={(e) => setBusinessForm(p => ({ ...p, businessType: e.target.value }))}>
                    <option value="">Select</option>
                    <option value="individual">Individual</option>
                    <option value="company">Company</option>
                  </Select>
                  <Input label="Store / brand name" value={businessForm.storeName} onChange={(e) => setBusinessForm(p => ({ ...p, storeName: e.target.value }))} />
                </div>
                <Input label="Business address" value={businessForm.businessAddress} onChange={(e) => setBusinessForm(p => ({ ...p, businessAddress: e.target.value }))} />
                <div className="grid gap-3 md:grid-cols-2">
                  <Input label="Business city" value={businessForm.businessCity} onChange={(e) => setBusinessForm(p => ({ ...p, businessCity: e.target.value }))} />
                  <Input label="Business country" value={businessForm.businessCountry} onChange={(e) => setBusinessForm(p => ({ ...p, businessCountry: e.target.value }))} />
                </div>

                <div style={{ borderTop: '1px solid var(--sv-border-dim)', paddingTop: 16, marginTop: 2 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                    <i className="ti ti-shield-check" style={{ fontSize: 15, color: 'var(--sv-accent)' }} />
                    <p style={{ fontSize: 13, fontWeight: 700, color: 'var(--sv-text)', margin: 0 }}>Verification documents</p>
                  </div>
                  <p style={{ fontSize: 12, color: 'var(--sv-muted)', margin: '0 0 14px', lineHeight: 1.5 }}>
                    Used to verify your store and enable escrow-protected payouts. Never shown to buyers.
                  </p>
                  <div className="grid gap-3 md:grid-cols-2">
                    <Input label="Government ID number" value={businessForm.governmentIdNumber} onChange={(e) => setBusinessForm(p => ({ ...p, governmentIdNumber: e.target.value }))} />
                    <Input label="Business registration number" value={businessForm.businessRegistrationNumber} onChange={(e) => setBusinessForm(p => ({ ...p, businessRegistrationNumber: e.target.value }))} />
                  </div>
                  <div style={{ marginTop: 12 }}>
                    <Input label="Tax identification number (TIN)" value={businessForm.taxIdentificationNumber} onChange={(e) => setBusinessForm(p => ({ ...p, taxIdentificationNumber: e.target.value }))} />
                  </div>
                </div>

                <div style={{ paddingTop: 6, display: 'flex', justifyContent: 'flex-end' }}>
                  <Button type="submit" variant="primary" loading={saving}>Save business details</Button>
                </div>
              </form>
            </SectionCard>
          )}

          {activeTab === 'payout' && (
            <SectionCard icon="ti-wallet" title="Payout method" note="Payouts release automatically once a buyer confirms delivery and the escrow window closes.">
              <form onSubmit={handleSavePayout} style={T.cardBody}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10 }}>
                  {PAYOUT_METHODS.map((m) => (
                    <button
                      key={m.id} type="button"
                      className={`tn-paymethod${payoutForm.payoutMethod === m.id ? ' active' : ''}`}
                      onClick={() => setPayoutForm(p => ({ ...p, payoutMethod: m.id }))}
                    >
                      <span className="tn-check"><i className="ti ti-check" /></span>
                      <i className={`ti ${m.icon}`} style={{ fontSize: 20, color: payoutForm.payoutMethod === m.id ? 'var(--sv-accent)' : 'var(--sv-muted)' }} />
                      <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--sv-text)' }}>{m.label}</span>
                      <span style={{ fontSize: 11, color: 'var(--sv-dim)' }}>{m.hint}</span>
                    </button>
                  ))}
                </div>

                <Input
                  label={payoutForm.payoutMethod === 'GCash' ? 'GCash mobile number' : 'Payout account details'}
                  placeholder={payoutForm.payoutMethod === 'GCash' ? 'e.g. 0917XXXXXXX' : 'Enter account details'}
                  value={payoutForm.payoutAccount}
                  onChange={(e) => setPayoutForm(p => ({ ...p, payoutAccount: e.target.value }))}
                  helper={payoutForm.payoutMethod === 'GCash' ? '11-digit mobile number linked to your GCash account.' : undefined}
                />
                <div style={{ maxWidth: 160 }}>
                  <Input
                    label="Preferred currency"
                    maxLength={3}
                    value={payoutForm.preferredCurrency}
                    onChange={(e) => setPayoutForm(p => ({ ...p, preferredCurrency: e.target.value.toUpperCase() }))}
                  />
                </div>
                <div style={{ paddingTop: 6, display: 'flex', justifyContent: 'flex-end' }}>
                  <Button type="submit" variant="primary" loading={saving}>Save payout setup</Button>
                </div>
              </form>
            </SectionCard>
          )}

          {activeTab === 'profile' && (
            <>
              <SectionCard icon="ti-camera" title="Profile photo">
                <div className="tn-photo-row" style={{ ...T.cardBody }}>
                  <div className="tn-avatar-wrap" style={{ position: 'relative', width: 72, height: 72, flexShrink: 0 }}>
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
                  <div style={{ paddingTop: 6, display: 'flex', justifyContent: 'flex-end' }}>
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
                  <div style={{ paddingTop: 6, display: 'flex', justifyContent: 'flex-end' }}>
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