import { useEffect, useState, useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { authAPI } from '../../services/api';
import { useSellerTheme } from '../../components/layout/SellerLayout';
import Button from '../../components/ui/Button';
import Input, { Select } from '../../components/ui/Input';
import Spinner from '../../components/ui/Spinner';
import { initials } from '../../utils/formatters';

const T = {
  card: {
    background: 'var(--sv-bg-card)',
    border: '1px solid var(--sv-border)',
    borderRadius: 18,
    overflow: 'hidden',
    boxShadow: 'var(--md-shadow-card)',
    transition: 'background .25s, border-color .25s',
  },
  cardHeader: {
    padding: '16px 22px',
    borderBottom: '1px solid var(--sv-border-dim)',
    background: 'var(--sv-surface-soft)',
    display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
    transition: 'background .25s, border-color .25s',
  },
  cardBody: { padding: '22px', display: 'flex', flexDirection: 'column', gap: 16 },
  label: { fontSize: 12, fontWeight: 600, color: 'var(--sv-label-color)', letterSpacing: '.04em', display: 'block', marginBottom: 5 },
};

/* ── Theme preview card (from SellerAppearancePage) ── */
function ThemeCard({ themeKey, label, isActive, onClick }) {
  return (
    <button
      type="button"
      className={`md-theme-option${isActive ? ' md-theme-option--active' : ''}`}
      onClick={() => onClick(themeKey)}
      aria-pressed={isActive}
      aria-label={`Switch to ${label}`}
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        background: 'var(--sv-surface-soft)',
        border: isActive ? '2px solid var(--sv-accent)' : '1px solid var(--sv-border-dim)',
        borderRadius: 12,
        padding: 12,
        cursor: 'pointer',
        width: '100%',
        transition: 'all 0.2s',
      }}
    >
      <div className={`md-theme-option__preview md-theme-option__preview--${themeKey}`} style={{
        width: '100%',
        height: 60,
        borderRadius: 8,
        background: themeKey === 'dark' ? '#0F1115' : '#F0F2F8',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        gap: 6,
        padding: 10,
        marginBottom: 8
      }}>
        <div style={{ width: '40%', height: 6, borderRadius: 3, background: themeKey === 'dark' ? '#2D323B' : '#DDE1EC' }} />
        <div style={{ width: '70%', height: 6, borderRadius: 3, background: themeKey === 'dark' ? '#2D323B' : '#DDE1EC' }} />
      </div>
      <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--sv-text)' }}>{label}</span>
    </button>
  );
}

export default function SellerSettingsPage() {
  const { user, updateUser, refreshUser } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get('tab') || 'business';

  const { theme, toggle: toggleTheme, isDark } = useSellerTheme();

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Form states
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

  const [profileForm, setProfileForm] = useState({
    name: user?.name ?? '',
    phone: user?.phone ?? '',
  });

  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmNewPassword: '',
  });

  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  // Sync user details when they load
  useEffect(() => {
    if (user) {
      setBusinessForm({
        businessType: user.business_type ?? '',
        storeName: user.store_name ?? '',
        businessAddress: user.business_address ?? '',
        businessCity: user.business_city ?? '',
        businessCountry: user.business_country ?? '',
        governmentIdNumber: user.government_id_number ?? '',
        businessRegistrationNumber: user.business_registration_number ?? '',
        taxIdentificationNumber: user.tax_identification_number ?? '',
      });
      setPayoutForm({
        payoutMethod: user.payout_method ?? '',
        payoutAccount: user.payout_account ?? '',
        preferredCurrency: user.preferred_currency ?? 'PHP',
      });
      setProfileForm({
        name: user.name ?? '',
        phone: user.phone ?? '',
      });
    }
  }, [user]);

  const switchTheme = useCallback(
    (key) => {
      if (key !== theme) toggleTheme();
    },
    [theme, toggleTheme]
  );

  async function handleSaveBusiness(e) {
    e.preventDefault();
    try {
      setSaving(true);
      setError('');
      setSuccess('');
      await authAPI.updateSellerOnboarding({
        accountType: 'business_seller',
        ...businessForm,
        ...payoutForm,
      });
      await refreshUser();
      setSuccess('Business details updated successfully.');
    } catch (err) {
      setError(err.message ?? 'Failed to update business details.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSavePayout(e) {
    e.preventDefault();
    try {
      setSaving(true);
      setError('');
      setSuccess('');
      await authAPI.updateSellerOnboarding({
        accountType: 'business_seller',
        ...businessForm,
        ...payoutForm,
      });
      await refreshUser();
      setSuccess('Payout accounts updated successfully.');
    } catch (err) {
      setError(err.message ?? 'Failed to update payout accounts.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveProfile(e) {
    e.preventDefault();
    try {
      setSaving(true);
      setError('');
      setSuccess('');
      await updateUser({
        name: profileForm.name,
        phone: profileForm.phone,
      });
      setSuccess('Profile details updated successfully.');
    } catch (err) {
      setError(err.message ?? 'Failed to update profile.');
    } finally {
      setSaving(false);
    }
  }

  async function handleChangePassword(e) {
    e.preventDefault();
    if (passwordForm.newPassword !== passwordForm.confirmNewPassword) {
      setError('New passwords do not match.');
      return;
    }
    if (passwordForm.newPassword.length < 8) {
      setError('New password must be at least 8 characters long.');
      return;
    }
    try {
      setSaving(true);
      setError('');
      setSuccess('');
      await authAPI.changePassword({
        currentPassword: passwordForm.currentPassword,
        newPassword: passwordForm.newPassword,
      });
      setPasswordForm({ currentPassword: '', newPassword: '', confirmNewPassword: '' });
      setSuccess('Password updated successfully.');
    } catch (err) {
      setError(err.message ?? 'Failed to update password.');
    } finally {
      setSaving(false);
    }
  }

  async function handleAvatarUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setUploadingAvatar(true);
      setError('');
      setSuccess('');
      await authAPI.uploadProfilePhoto(file);
      await refreshUser();
      setSuccess('Profile picture updated.');
    } catch (err) {
      setError(err.message ?? 'Avatar upload failed.');
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function handleAvatarDelete() {
    if (!window.confirm('Remove profile picture?')) return;
    try {
      setUploadingAvatar(true);
      setError('');
      setSuccess('');
      await authAPI.removeProfilePhoto();
      await refreshUser();
      setSuccess('Profile picture removed.');
    } catch (err) {
      setError(err.message ?? 'Failed to remove avatar.');
    } finally {
      setUploadingAvatar(false);
    }
  }

  const tabs = [
    { id: 'business', label: 'Business Profile', icon: 'ti-briefcase' },
    { id: 'payout', label: 'Payout / GCash', icon: 'ti-wallet' },
    { id: 'profile', label: 'Personal Profile', icon: 'ti-user' },
    { id: 'appearance', label: 'Appearance & Theme', icon: 'ti-palette' },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22, paddingBottom: 32 }}>
      {/* Page Header */}
      <div>
        <h1 className="seller-portal-page-title">Store Settings</h1>
        <p style={{ fontSize: 14, color: 'var(--sv-muted)', marginTop: 4 }}>
          Manage your business information, payout configurations, profile, and theme preferences.
        </p>
      </div>

      {/* Tabs Header */}
      <div className="flex gap-2 border-b pb-4 mb-2" style={{ borderColor: 'var(--sv-border-dim)', flexWrap: 'wrap' }}>
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`seller-tab ${activeTab === t.id ? 'active' : ''}`}
            onClick={() => {
              setSearchParams({ tab: t.id });
              setError('');
              setSuccess('');
            }}
          >
            <i className={`ti ${t.icon}`} style={{ marginRight: 6 }} />
            {t.label}
          </button>
        ))}
      </div>

      {/* Alerts */}
      {(error || success) && (
        <div style={{
          padding: '12px 16px', borderRadius: 12, fontSize: 13.5,
          background: error ? 'rgba(239,68,68,.08)' : 'rgba(34,197,94,.08)',
          border: `1px solid ${error ? 'rgba(239,68,68,.25)' : 'rgba(34,197,94,.25)'}`,
          color: error ? 'var(--sv-danger-text-color)' : 'var(--sv-success-text-color)',
        }}>
          {error || success}
        </div>
      )}

      {/* TAB CONTENT PANELS */}

      {/* TAB 1: Business Profile */}
      {activeTab === 'business' && (
        <section style={T.card}>
          <div style={T.cardHeader}>
            <div className="flex items-center gap-2">
              <i className="ti ti-briefcase text-lg text-[var(--sv-accent)]" />
              <span className="font-bold text-sm text-[var(--sv-text)]">Edit Business Information</span>
            </div>
          </div>
          <form onSubmit={handleSaveBusiness} style={T.cardBody}>
            <div className="grid gap-3 md:grid-cols-2">
              <Select
                label="Business Type"
                value={businessForm.businessType}
                onChange={(e) => setBusinessForm(p => ({ ...p, businessType: e.target.value }))}
              >
                <option value="">Select</option>
                <option value="individual">Individual</option>
                <option value="company">Company</option>
              </Select>
              <Input
                label="Store / Brand Name"
                value={businessForm.storeName}
                onChange={(e) => setBusinessForm(p => ({ ...p, storeName: e.target.value }))}
              />
            </div>
            <Input
              label="Business Address"
              value={businessForm.businessAddress}
              onChange={(e) => setBusinessForm(p => ({ ...p, businessAddress: e.target.value }))}
            />
            <div className="grid gap-3 md:grid-cols-2">
              <Input
                label="Business City"
                value={businessForm.businessCity}
                onChange={(e) => setBusinessForm(p => ({ ...p, businessCity: e.target.value }))}
              />
              <Input
                label="Business Country"
                value={businessForm.businessCountry}
                onChange={(e) => setBusinessForm(p => ({ ...p, businessCountry: e.target.value }))}
              />
            </div>
            <div className="border-t pt-4 my-2" style={{ borderColor: 'var(--sv-border-dim)' }}>
              <p style={{ fontSize: 13, fontWeight: 700, color: 'var(--sv-text)', marginBottom: 12 }}>Verification Documents</p>
              <div className="grid gap-3 md:grid-cols-2">
                <Input
                  label="Government ID Number"
                  value={businessForm.governmentIdNumber}
                  onChange={(e) => setBusinessForm(p => ({ ...p, governmentIdNumber: e.target.value }))}
                />
                <Input
                  label="Business Registration Number"
                  value={businessForm.businessRegistrationNumber}
                  onChange={(e) => setBusinessForm(p => ({ ...p, businessRegistrationNumber: e.target.value }))}
                />
              </div>
              <div className="mt-3">
                <Input
                  label="Tax Identification Number (TIN)"
                  value={businessForm.taxIdentificationNumber}
                  onChange={(e) => setBusinessForm(p => ({ ...p, taxIdentificationNumber: e.target.value }))}
                />
              </div>
            </div>
            <div style={{ paddingTop: 6 }}>
              <Button type="submit" variant="primary" loading={saving}>
                Save Business Details
              </Button>
            </div>
          </form>
        </section>
      )}

      {/* TAB 2: Payout & GCash */}
      {activeTab === 'payout' && (
        <section style={T.card}>
          <div style={T.cardHeader}>
            <div className="flex items-center gap-2">
              <i className="ti ti-wallet text-lg text-[var(--sv-accent)]" />
              <span className="font-bold text-sm text-[var(--sv-text)]">Payout Details & Currencies</span>
            </div>
          </div>
          <form onSubmit={handleSavePayout} style={T.cardBody}>
            <div className="grid gap-3 md:grid-cols-2">
              <Select
                label="Payout Method"
                value={payoutForm.payoutMethod}
                onChange={(e) => setPayoutForm(p => ({ ...p, payoutMethod: e.target.value }))}
              >
                <option value="">Select method</option>
                <option value="GCash">GCash E-Wallet</option>
                <option value="Bank">Bank Account</option>
                <option value="PayPal">PayPal</option>
                <option value="Stripe">Stripe</option>
              </Select>
              <Input
                label="Preferred Currency"
                value={payoutForm.preferredCurrency}
                onChange={(e) => setPayoutForm(p => ({ ...p, preferredCurrency: e.target.value.toUpperCase() }))}
              />
            </div>
            <Input
              label="Payout Account Details / GCash Number"
              placeholder={payoutForm.payoutMethod === 'GCash' ? 'Enter GCash mobile number (e.g. 0917XXXXXXX)' : 'Enter Account Details'}
              value={payoutForm.payoutAccount}
              onChange={(e) => setPayoutForm(p => ({ ...p, payoutAccount: e.target.value }))}
            />
            <div style={{ paddingTop: 6 }}>
              <Button type="submit" variant="primary" loading={saving}>
                Save Payout Setup
              </Button>
            </div>
          </form>
        </section>
      )}

      {/* TAB 3: Personal Profile */}
      {activeTab === 'profile' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
          {/* Avatar / Photo Management */}
          <section style={T.card}>
            <div style={T.cardHeader}>
              <span className="font-bold text-sm text-[var(--sv-text)]">Profile Photo</span>
            </div>
            <div style={{ ...T.cardBody, flexDirection: 'row', alignItems: 'center', gap: 20 }}>
              <div style={{
                width: 64, height: 64, borderRadius: '50%', overflow: 'hidden',
                background: 'var(--sv-accent-pale)', border: '1px solid var(--sv-border-bright)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                color: 'var(--sv-accent)', fontWeight: 800, fontSize: 20
              }}>
                {user?.avatar_url ? (
                  <img src={user.avatar_url} alt={user.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                ) : (
                  initials(user?.name ?? 'Seller')
                )}
              </div>
              <div className="flex gap-2">
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 16px', borderRadius: 10, fontSize: 13, fontWeight: 700, fontFamily: 'var(--md-font-display)', cursor: uploadingAvatar ? 'not-allowed' : 'pointer', background: 'var(--sv-btn-primary-bg)', color: 'var(--sv-btn-primary-text)', opacity: uploadingAvatar ? .55 : 1 }}>
                  <input type="file" accept="image/*" disabled={uploadingAvatar} onChange={handleAvatarUpload} style={{ display: 'none' }} />
                  {uploadingAvatar ? 'Uploading…' : 'Upload New Photo'}
                </label>
                {user?.avatar_url && (
                  <Button type="button" variant="danger" disabled={uploadingAvatar} onClick={handleAvatarDelete}>
                    Remove
                  </Button>
                )}
              </div>
            </div>
          </section>

          {/* Profile form */}
          <section style={T.card}>
            <div style={T.cardHeader}>
              <span className="font-bold text-sm text-[var(--sv-text)]">Personal Details</span>
            </div>
            <form onSubmit={handleSaveProfile} style={T.cardBody}>
              <div className="grid gap-3 md:grid-cols-2">
                <Input
                  label="Full Name"
                  required
                  value={profileForm.name}
                  onChange={(e) => setProfileForm(p => ({ ...p, name: e.target.value }))}
                />
                <Input
                  label="Phone Number"
                  value={profileForm.phone}
                  onChange={(e) => setProfileForm(p => ({ ...p, phone: e.target.value }))}
                />
              </div>
              <Input
                label="Email Address"
                value={user?.email ?? ''}
                disabled
                helper="Login email cannot be modified."
              />
              <div style={{ paddingTop: 6 }}>
                <Button type="submit" variant="primary" loading={saving}>
                  Save Profile Info
                </Button>
              </div>
            </form>
          </section>

          {/* Password Reset */}
          <section style={T.card}>
            <div style={T.cardHeader}>
              <span className="font-bold text-sm text-[var(--sv-text)]">Change Password</span>
            </div>
            <form onSubmit={handleChangePassword} style={T.cardBody}>
              <Input
                type="password"
                label="Current Password"
                required
                value={passwordForm.currentPassword}
                onChange={(e) => setPasswordForm(p => ({ ...p, currentPassword: e.target.value }))}
              />
              <div className="grid gap-3 md:grid-cols-2">
                <Input
                  type="password"
                  label="New Password"
                  required
                  value={passwordForm.newPassword}
                  onChange={(e) => setPasswordForm(p => ({ ...p, newPassword: e.target.value }))}
                />
                <Input
                  type="password"
                  label="Confirm New Password"
                  required
                  value={passwordForm.confirmNewPassword}
                  onChange={(e) => setPasswordForm(p => ({ ...p, confirmNewPassword: e.target.value }))}
                />
              </div>
              <div style={{ paddingTop: 6 }}>
                <Button type="submit" variant="primary" loading={saving}>
                  Change Password
                </Button>
              </div>
            </form>
          </section>
        </div>
      )}

      {/* TAB 4: Portal Appearance */}
      {activeTab === 'appearance' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
          {/* Theme selector */}
          <section style={T.card}>
            <div style={T.cardHeader}>
              <span className="font-bold text-sm text-[var(--sv-text)]">Color Theme</span>
            </div>
            <div style={{ ...T.cardBody, gap: 14 }}>
              <p style={{ fontSize: 13, color: 'var(--sv-muted)', margin: 0 }}>
                Select the display mode for your seller portal layout:
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <ThemeCard
                  themeKey="dark"
                  label="Dark Mode (Default)"
                  isActive={theme === 'dark'}
                  onClick={switchTheme}
                />
                <ThemeCard
                  themeKey="light"
                  label="Light Mode"
                  isActive={theme === 'light'}
                  onClick={switchTheme}
                />
              </div>
            </div>
          </section>

          {/* Quick Toggle switch */}
          <section style={T.card}>
            <div style={T.cardHeader}>
              <span className="font-bold text-sm text-[var(--sv-text)]">Theme Quick Toggle</span>
            </div>
            <div style={{ ...T.cardBody, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <div>
                <p style={{ margin: 0, fontWeight: 700, fontSize: 13.5, color: 'var(--sv-text)' }}>
                  {isDark ? '🌙 Dark Mode is active' : '☀️ Light Mode is active'}
                </p>
                <p style={{ margin: '3px 0 0', fontSize: 12, color: 'var(--sv-muted)' }}>
                  Quickly switch between dark and light themes.
                </p>
              </div>
              <label className="md-theme-switch" style={{ flexShrink: 0 }}>
                <input
                  type="checkbox"
                  checked={!isDark}
                  onChange={toggleTheme}
                  aria-label="Toggle light/dark theme"
                />
                <span className="md-theme-switch__track" />
              </label>
            </div>
          </section>
        </div>
      )}

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
