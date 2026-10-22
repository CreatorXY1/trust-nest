import { useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import Button from '../../components/ui/Button';
import Input, { Select } from '../../components/ui/Input';
import Modal from '../../components/ui/Modal';
import Spinner from '../../components/ui/Spinner';
import { addressesAPI, authAPI, sellerOnboardingAPI } from '../../services/api';
import { dateTime, initials } from '../../utils/formatters';
import {
  getLocationMapEmbedUrl,
  requestCurrentPosition,
  resolveLocationString,
  reverseGeocode,
} from '../../utils/location';
import {
  COUNTRIES,
  CURRENCY_OPTIONS,
  getCurrencyForCountry,
  normalizeCountryName,
} from '../../constants/countryCurrency';
import { getPortalHome } from '../../utils/authSession';

const EMPTY_ADDRESS = {
  fullName: '',
  phone: '',
  line1: '',
  line2: '',
  city: '',
  province: '',
  zip: '',
  country: 'Philippines',
  isDefault: false,
};

function toDateInput(value) {
  if (!value) return '';
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === 'string') return value.slice(0, 10);
  return '';
}

function inferCountryFromLivesIn(value = '') {
  if (!value) return '';
  const chunks = String(value)
    .split(',')
    .map((item) => normalizeCountryName(item.trim()))
    .filter(Boolean);
  for (let i = chunks.length - 1; i >= 0; i -= 1) {
    if (COUNTRIES.includes(chunks[i])) return chunks[i];
  }
  return '';
}

function LocationButton({ onClick, disabled }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="tn-location-button inline-flex shrink-0 items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-70"
    >
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 21s7-4.35 7-11a7 7 0 1 0-14 0c0 6.65 7 11 7 11Z" />
        <circle cx="12" cy="10" r="2.5" />
      </svg>
      Share Location
    </button>
  );
}

function CountrySelectWithLocation({
  label,
  value,
  onChange,
  onShareLocation,
  disabled = false,
  helper = '',
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-sm font-medium text-slate-muted">{label}</label>
      <div className="flex items-center gap-2">
        <select
          className="form-input cursor-pointer flex-1"
          value={value}
          onChange={onChange}
          disabled={disabled}
        >
          <option value="">Select country</option>
          {COUNTRIES.map((country) => (
            <option key={country} value={country}>
              {country}
            </option>
          ))}
        </select>
        <LocationButton onClick={onShareLocation} disabled={disabled} />
      </div>
      {helper ? <p className="text-xs text-slate-dim">{helper}</p> : null}
    </div>
  );
}

const MISSING_FIELD_LABELS = {
  businessType: 'Business Type',
  storeName: 'Store / Brand Name',
  businessCity: 'Business City',
  businessCountry: 'Business Country',
  governmentIdOrBusinessRegistration: 'Government ID or Business Registration Number',
  payoutMethod: 'Payout Method',
  payoutAccount: 'Payout Account',
  governmentId: 'Government ID Number',
};

// Fix 6 — authoritative Store Hub role labels. The Account Snapshot must
// never present a raw `users.role` value as the account's portal identity
// when the server has resolved an active Store Hub relationship for this
// account (a business Manager who originally registered as a buyer keeps
// `users.role = 'buyer'` — the relationship, not the role column, decides
// which portal owns the identity).
const STORE_HUB_ROLE_LABELS = {
  manager: 'Manager (Store Hub)',
  seller: 'Seller (Store Hub)',
  delivery: 'Delivery Worker (Store Hub)',
};

export default function ProfilePage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, updateUser, refreshUser, logout, storeHubContext } = useAuth();
  const isSellerRoute = location.pathname.startsWith('/seller/');
  const isSellerSettingsRoute = location.pathname === '/seller/settings';
  const titleClassName = isSellerRoute
    ? 'seller-portal-page-title'
    : 'text-3xl font-display font-bold';
  const pageTitle = isSellerRoute ? (isSellerSettingsRoute ? 'Settings' : 'Profile') : 'My Profile';
  const pageSubtitle = isSellerRoute
    ? (isSellerSettingsRoute
      ? 'Manage security, seller verification, and account preferences.'
      : 'Manage your account details and shipping addresses.')
    : 'Manage your account details, security, and shipping addresses.';

  const [profileForm, setProfileForm] = useState({
    phone: user?.phone ?? '',
  });
  const [profileSaving, setProfileSaving] = useState(false);
  const [avatarSaving, setAvatarSaving] = useState(false);
  const [avatarRemoving, setAvatarRemoving] = useState(false);
  const avatarInputRef = useRef(null);

  const [personalForm, setPersonalForm] = useState({
    name: user?.name ?? '',
    birthdate: toDateInput(user?.birthdate),
    age: user?.age ?? '',
    sex: user?.sex ?? '',
    maritalStatus: user?.marital_status ?? '',
    livesIn: user?.lives_in ?? '',
    country: inferCountryFromLivesIn(user?.lives_in ?? ''),
    preferredCurrency: user?.preferred_currency ?? 'USD',
  });
  const [personalSaving, setPersonalSaving] = useState(false);

  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [passwordSaving, setPasswordSaving] = useState(false);

  const isBusinessSeller = String(user?.role ?? '').toLowerCase() === 'seller';
  const showSellerQualification = isBusinessSeller;
  const showProfileSections = !isSellerSettingsRoute;
  const showSettingsSections = !isSellerRoute || isSellerSettingsRoute;

  const storeHubRoleLabel = storeHubContext
    ? STORE_HUB_ROLE_LABELS[String(storeHubContext.interface ?? '').toLowerCase()] ?? 'Store Hub Employee'
    : null;

  const [sellerQualification, setSellerQualification] = useState(null);
  const [sellerQualificationLoading, setSellerQualificationLoading] = useState(false);

  const [deletionForm, setDeletionForm] = useState({
    currentPassword: '',
  });
  const [deletionRequestSaving, setDeletionRequestSaving] = useState(false);
  const [deletionCancelSaving, setDeletionCancelSaving] = useState(false);
  const [deletionNowForm, setDeletionNowForm] = useState({
    currentPassword: '',
  });
  const [deletionNowSaving, setDeletionNowSaving] = useState(false);

  const [addresses, setAddresses] = useState([]);
  const [addressForm, setAddressForm] = useState(EMPTY_ADDRESS);
  const [editingAddressId, setEditingAddressId] = useState('');
  const [addressesLoading, setAddressesLoading] = useState(true);
  const [addressSaving, setAddressSaving] = useState(false);

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [locationModalOpen, setLocationModalOpen] = useState(false);
  const [locationTarget, setLocationTarget] = useState('personal');
  const [locationLoading, setLocationLoading] = useState(false);
  const [locationError, setLocationError] = useState('');
  const [detectedLocation, setDetectedLocation] = useState(null);

  useEffect(() => {
    setProfileForm({
      phone: user?.phone ?? '',
    });
    setPersonalForm({
      name: user?.name ?? '',
      birthdate: toDateInput(user?.birthdate),
      age: user?.age ?? '',
      sex: user?.sex ?? '',
      maritalStatus: user?.marital_status ?? '',
      livesIn: user?.lives_in ?? '',
      country: inferCountryFromLivesIn(user?.lives_in ?? ''),
      preferredCurrency: user?.preferred_currency ?? 'USD',
    });
  }, [user]);

  useEffect(() => {
    let ignore = false;

    async function loadAddresses() {
      // A Store Hub identity never loads Buyer Portal data from this page.
      if (storeHubContext) {
        setAddressesLoading(false);
        return;
      }
      try {
        setAddressesLoading(true);
        const data = await addressesAPI.list();
        if (!ignore) setAddresses(data.addresses ?? []);
      } catch (err) {
        if (!ignore) setError(err.message ?? 'Failed to load addresses.');
      } finally {
        if (!ignore) setAddressesLoading(false);
      }
    }

    loadAddresses();
    return () => { ignore = true; };
  }, [storeHubContext]);

  useEffect(() => {
    let ignore = false;

    async function loadSellerQualification() {
      if (!showSellerQualification || storeHubContext) {
        if (!ignore) setSellerQualification(null);
        return;
      }

      try {
        setSellerQualificationLoading(true);
        const data = await sellerOnboardingAPI.get();
        if (ignore) return;
        setSellerQualification(data.onboarding ?? null);
      } catch (err) {
        if (!ignore) setError(err.message ?? 'Failed to load seller qualification details.');
      } finally {
        if (!ignore) setSellerQualificationLoading(false);
      }
    }

    loadSellerQualification();
    return () => { ignore = true; };
  }, [showSellerQualification, user, storeHubContext]);

  const joinedAt = useMemo(
    () => (user?.created_at ? dateTime(user.created_at) : ''),
    [user]
  );

  const deletionStatus = useMemo(
    () => ({
      pending: Boolean(user?.deletion_scheduled_for),
      requestedAt: user?.deletion_requested_at ?? null,
      scheduledFor: user?.deletion_scheduled_for ?? null,
      deletedAt: user?.deleted_at ?? null,
    }),
    [user]
  );

  const missingRequirements = useMemo(
    () => (sellerQualification?.missing ?? []).map((item) => MISSING_FIELD_LABELS[item] ?? item),
    [sellerQualification]
  );

  const mapEmbedUrl = useMemo(
    () => getLocationMapEmbedUrl(detectedLocation),
    [detectedLocation]
  );

  function normalizeDetectedCountry(countryName = '') {
    const normalized = normalizeCountryName(countryName);
    return COUNTRIES.includes(normalized) ? normalized : '';
  }

  async function handleShareLocation(target) {
    setLocationTarget(target);
    setLocationError('');
    setDetectedLocation(null);
    setLocationModalOpen(true);
    setLocationLoading(true);

    try {
      const position = await requestCurrentPosition();
      const latitude = position.coords.latitude;
      const longitude = position.coords.longitude;
      let details = { city: '', region: '', country: '' };
      try {
        details = await reverseGeocode(latitude, longitude, {
          normalizeCountry: normalizeDetectedCountry,
        });
      } catch {
        details = { city: '', region: '', country: '' };
      }
      const country = details.country;
      const currency = country ? getCurrencyForCountry(country) : '';
      setDetectedLocation({
        latitude,
        longitude,
        city: details.city,
        region: details.region,
        country,
        currency,
      });
    } catch (err) {
      setLocationError(err.message ?? 'Unable to detect location.');
    } finally {
      setLocationLoading(false);
    }
  }

  function applyDetectedLocation() {
    if (!detectedLocation) return;
    const locationString = resolveLocationString(detectedLocation);

    if (locationTarget === 'personal') {
      setPersonalForm((prev) => ({
        ...prev,
        country: detectedLocation.country || prev.country,
        livesIn: locationString || prev.livesIn,
        preferredCurrency: isBusinessSeller ? 'PHP' : (detectedLocation.currency || prev.preferredCurrency),
      }));
    } else if (locationTarget === 'address') {
      setAddressForm((prev) => ({
        ...prev,
        line1: detectedLocation.addressLine1 || prev.line1,
        city: detectedLocation.city || prev.city,
        province: detectedLocation.region || prev.province,
        zip: detectedLocation.postcode || prev.zip,
        country: detectedLocation.country || prev.country,
      }));
    }

    setSuccess('Location shared successfully.');
    setLocationModalOpen(false);
  }

  async function handleSaveProfile(event) {
    event.preventDefault();
    try {
      setProfileSaving(true);
      setError('');
      setSuccess('');
      await updateUser({
        phone: profileForm.phone.trim(),
      });
      setSuccess('Basic profile updated successfully.');
    } catch (err) {
      setError(err.message ?? 'Failed to update basic profile.');
    } finally {
      setProfileSaving(false);
    }
  }

  async function handleUploadProfilePhoto(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    if (!String(file.type || '').startsWith('image/')) {
      setError('Profile picture must be an image file.');
      return;
    }

    try {
      setAvatarSaving(true);
      setError('');
      setSuccess('');
      await authAPI.uploadProfilePhoto(file);
      await refreshUser();
      setSuccess('Profile picture updated successfully.');
    } catch (err) {
      setError(err.message ?? 'Failed to upload profile picture.');
    } finally {
      setAvatarSaving(false);
    }
  }

  async function handleRemoveProfilePhoto() {
    const confirmed = window.confirm('Remove your profile picture now?');
    if (!confirmed) return;

    try {
      setAvatarRemoving(true);
      setError('');
      setSuccess('');
      await authAPI.removeProfilePhoto();
      await refreshUser();
      setSuccess('Profile picture removed.');
    } catch (err) {
      setError(err.message ?? 'Failed to remove profile picture.');
    } finally {
      setAvatarRemoving(false);
    }
  }

  async function handleSavePersonalInfo(event) {
    event.preventDefault();

    if (!personalForm.name.trim()) {
      setError('Full name is required.');
      return;
    }
    if (personalForm.age !== '' && (Number(personalForm.age) < 0 || Number(personalForm.age) > 130)) {
      setError('Age must be between 0 and 130.');
      return;
    }

    try {
      setPersonalSaving(true);
      setError('');
      setSuccess('');

      await updateUser({
        name: personalForm.name.trim(),
        birthdate: personalForm.birthdate || null,
        age: personalForm.age === '' ? null : Number(personalForm.age),
        sex: personalForm.sex || null,
        maritalStatus: personalForm.maritalStatus || null,
        livesIn: personalForm.livesIn.trim() || personalForm.country || null,
        preferredCurrency: personalForm.preferredCurrency || null,
      });

      setSuccess('Personal information updated successfully.');
    } catch (err) {
      setError(err.message ?? 'Failed to update personal information.');
    } finally {
      setPersonalSaving(false);
    }
  }

  async function handleChangePassword(event) {
    event.preventDefault();

    if (!passwordForm.currentPassword || !passwordForm.newPassword) {
      setError('Please complete all password fields.');
      return;
    }
    if (passwordForm.newPassword.length < 8) {
      setError('New password must be at least 8 characters.');
      return;
    }
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      setError('Password confirmation does not match.');
      return;
    }

    try {
      setPasswordSaving(true);
      setError('');
      setSuccess('');
      await authAPI.changePassword({
        currentPassword: passwordForm.currentPassword,
        newPassword: passwordForm.newPassword,
      });
      setPasswordForm({
        currentPassword: '',
        newPassword: '',
        confirmPassword: '',
      });
      setSuccess('Password changed successfully.');
    } catch (err) {
      setError(err.message ?? 'Failed to change password.');
    } finally {
      setPasswordSaving(false);
    }
  }

  async function handleRequestAccountDeletion(event) {
    event.preventDefault();
    if (!deletionForm.currentPassword) {
      setError('Please enter your current password to request account deletion.');
      return;
    }

    try {
      setDeletionRequestSaving(true);
      setError('');
      setSuccess('');

      await authAPI.requestAccountDeletion({
        currentPassword: deletionForm.currentPassword,
      });

      setDeletionForm({ currentPassword: '' });
      await refreshUser();
      setSuccess('Account deletion requested. You have 30 days to recover your account before permanent deletion.');
    } catch (err) {
      setError(err.message ?? 'Failed to request account deletion.');
    } finally {
      setDeletionRequestSaving(false);
    }
  }

  async function handleCancelAccountDeletion() {
    try {
      setDeletionCancelSaving(true);
      setError('');
      setSuccess('');

      await authAPI.cancelAccountDeletion();
      await refreshUser();
      setSuccess('Account recovery successful. Permanent deletion has been canceled.');
    } catch (err) {
      setError(err.message ?? 'Failed to recover account.');
    } finally {
      setDeletionCancelSaving(false);
    }
  }

  async function handleDeleteAccountNow(event) {
    event.preventDefault();
    if (!deletionNowForm.currentPassword) {
      setError('Please enter your current password to delete the account permanently now.');
      return;
    }

    const confirmed = window.confirm(
      'This action will permanently delete your account right now and cannot be undone. Continue?'
    );
    if (!confirmed) return;

    try {
      setDeletionNowSaving(true);
      setError('');
      setSuccess('');

      await authAPI.deleteAccountNow({
        currentPassword: deletionNowForm.currentPassword,
      });
      logout();
      navigate('/login', { replace: true });
    } catch (err) {
      setError(err.message ?? 'Failed to delete account permanently.');
    } finally {
      setDeletionNowSaving(false);
    }
  }

  function startEditAddress(address) {
    setEditingAddressId(address.id);
    setAddressForm({
      fullName: address.full_name ?? '',
      phone: address.phone ?? '',
      line1: address.line1 ?? '',
      line2: address.line2 ?? '',
      city: address.city ?? '',
      province: address.province ?? '',
      zip: address.zip ?? '',
      country: normalizeCountryName(address.country ?? 'Philippines'),
      isDefault: Boolean(address.is_default),
    });
  }

  function resetAddressForm() {
    setEditingAddressId('');
    setAddressForm(EMPTY_ADDRESS);
  }

  async function handleAddressSubmit(event) {
    event.preventDefault();
    if (!addressForm.fullName || !addressForm.phone || !addressForm.line1 || !addressForm.city || !addressForm.province || !addressForm.zip) {
      setError('Please complete required address fields.');
      return;
    }

    try {
      setAddressSaving(true);
      setError('');
      setSuccess('');

      if (editingAddressId) {
        const data = await addressesAPI.update(editingAddressId, addressForm);
        setAddresses((prev) => prev.map((item) => (item.id === editingAddressId ? data.address : item)));
        setSuccess('Address updated.');
      } else {
        const data = await addressesAPI.create({
          ...addressForm,
          isDefault: addressForm.isDefault || addresses.length === 0,
        });
        const newAddress = data.address;
        if (addressForm.isDefault || addresses.length === 0) {
          setAddresses((prev) => [
            { ...newAddress, is_default: true },
            ...prev.map((item) => ({ ...item, is_default: false })),
          ]);
        } else {
          setAddresses((prev) => [...prev, newAddress]);
        }
        setSuccess('Address saved.');
      }
      resetAddressForm();
    } catch (err) {
      setError(err.message ?? 'Failed to save address.');
    } finally {
      setAddressSaving(false);
    }
  }

  async function handleDeleteAddress(addressId) {
    try {
      setError('');
      await addressesAPI.remove(addressId);
      setAddresses((prev) => prev.filter((item) => item.id !== addressId));
      if (editingAddressId === addressId) resetAddressForm();
      setSuccess('Address deleted.');
    } catch (err) {
      setError(err.message ?? 'Failed to delete address.');
    }
  }

  async function handleSetDefault(addressId) {
    try {
      await addressesAPI.setDefault(addressId);
      setAddresses((prev) =>
        prev.map((item) => ({ ...item, is_default: item.id === addressId }))
      );
      setSuccess('Default address updated.');
    } catch (err) {
      setError(err.message ?? 'Failed to set default address.');
    }
  }

  function handleSignOut() {
    logout();
    navigate('/');
  }

  // Fix 5 — defense-in-depth: a Store Hub / business identity must never
  // render the Buyer Portal profile surface, even if this page is mounted
  // outside ProtectedLayout. `storeHubContext` is resolved server-side by
  // /api/auth/me (never from the URL or localStorage), so a Manager, Seller,
  // or Delivery worker always bounces back to their own portal and no buyer
  // UI — including the "Role: buyer" snapshot — can be displayed for them.
  if (storeHubContext) {
    return <Navigate to={getPortalHome(user, storeHubContext)} replace />;
  }

  return (
    <div className="space-y-6 pb-6">
      <div>
        <h1 className={titleClassName}>{pageTitle}</h1>
        <p className="text-slate-muted">{pageSubtitle}</p>
      </div>

      {(error || success) && (
        <div
          className={`rounded-xl px-4 py-3 text-sm border ${error
            ? 'border-red-200 bg-red-50 text-red-600'
            : 'border-emerald-200 bg-emerald-50 text-emerald-700'
            }`}
        >
          {error || success}
        </div>
      )}

      <section className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <div className="space-y-5">
          {showProfileSections ? (
            <article className="glass rounded-2xl p-5">
              <h2 className="text-xl font-display font-semibold mb-4">Account Information</h2>
              <form onSubmit={handleSaveProfile} className="space-y-3">
                <div className="rounded-xl border border-gray-200 bg-gray-50 p-3">
                  <p className="text-sm font-medium mb-3">Profile Picture</p>
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="h-16 w-16 rounded-xl border border-gray-200 bg-gray-100 overflow-hidden flex items-center justify-center text-sm font-semibold text-gold-500">
                      {user?.avatar_url ? (
                        <img src={user.avatar_url} alt={user?.name ?? 'Profile'} className="h-full w-full object-cover" />
                      ) : (
                        initials(user?.name)
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <input
                        ref={avatarInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleUploadProfilePhoto}
                        className="hidden"
                      />
                      <Button
                        type="button"
                        variant="primary"
                        loading={avatarSaving}
                        onClick={() => avatarInputRef.current?.click()}
                      >
                        Upload Photo
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        className="profile-remove-photo-btn"
                        loading={avatarRemoving}
                        onClick={handleRemoveProfilePhoto}
                        disabled={!user?.avatar_url}
                      >
                        Remove Photo
                      </Button>
                    </div>
                  </div>
                  <p className="text-xs text-slate-dim mt-2">Accepted formats: JPG, PNG, WEBP, or GIF.</p>
                </div>
                <Input
                  label="Email"
                  value={user?.email ?? ''}
                  readOnly
                  helper="Email cannot be changed from this page."
                />
                <Input
                  label="Phone"
                  value={profileForm.phone}
                  onChange={(event) => setProfileForm((prev) => ({ ...prev, phone: event.target.value }))}
                />
                <Button type="submit" loading={profileSaving}>Save Basic Info</Button>
              </form>
            </article>
          ) : null}

          {showSettingsSections ? (
            <article className="glass rounded-2xl p-5">
              <h2 className="text-xl font-display font-semibold mb-4">Change Password</h2>
              <form onSubmit={handleChangePassword} className="space-y-3">
                <Input
                  type="password"
                  label="Current Password"
                  value={passwordForm.currentPassword}
                  onChange={(event) => setPasswordForm((prev) => ({ ...prev, currentPassword: event.target.value }))}
                />
                <Input
                  type="password"
                  label="New Password"
                  value={passwordForm.newPassword}
                  onChange={(event) => setPasswordForm((prev) => ({ ...prev, newPassword: event.target.value }))}
                  helper="Minimum 8 characters."
                />
                <Input
                  type="password"
                  label="Confirm New Password"
                  value={passwordForm.confirmPassword}
                  onChange={(event) => setPasswordForm((prev) => ({ ...prev, confirmPassword: event.target.value }))}
                />
                <Button type="submit" variant="primary" loading={passwordSaving}>
                  Update Password
                </Button>
              </form>
            </article>
          ) : null}

          {showProfileSections ? (
            <article className="glass rounded-2xl p-5">
              <h2 className="text-xl font-display font-semibold mb-4">Personal Information</h2>
              <form onSubmit={handleSavePersonalInfo} className="space-y-3">
                <Input
                  label="Full Name"
                  required
                  value={personalForm.name}
                  onChange={(event) => setPersonalForm((prev) => ({ ...prev, name: event.target.value }))}
                />
                <div className="grid gap-3 md:grid-cols-2">
                  <Input
                    type="date"
                    label="Birthdate"
                    value={personalForm.birthdate}
                    onChange={(event) => setPersonalForm((prev) => ({ ...prev, birthdate: event.target.value }))}
                  />
                  <Input
                    type="number"
                    min="0"
                    max="130"
                    label="Age"
                    value={personalForm.age}
                    onChange={(event) => setPersonalForm((prev) => ({ ...prev, age: event.target.value }))}
                  />
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  <Select
                    label="Sex"
                    value={personalForm.sex}
                    onChange={(event) => setPersonalForm((prev) => ({ ...prev, sex: event.target.value }))}
                  >
                    <option value="">Prefer not to say</option>
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Non-binary">Non-binary</option>
                  </Select>
                  <Select
                    label="Marital Status"
                    value={personalForm.maritalStatus}
                    onChange={(event) => setPersonalForm((prev) => ({ ...prev, maritalStatus: event.target.value }))}
                  >
                    <option value="">Prefer not to say</option>
                    <option value="Single">Single</option>
                    <option value="Married">Married</option>
                    <option value="Separated">Separated</option>
                    <option value="Divorced">Divorced</option>
                    <option value="Widowed">Widowed</option>
                  </Select>
                </div>
                <CountrySelectWithLocation
                  label="Country"
                  value={personalForm.country}
                  onChange={(event) => {
                    const selectedCountry = normalizeCountryName(event.target.value);
                    const nextCurrency = getCurrencyForCountry(selectedCountry);
                    setPersonalForm((prev) => ({
                      ...prev,
                      country: selectedCountry,
                      preferredCurrency: nextCurrency || prev.preferredCurrency,
                    }));
                  }}
                  onShareLocation={() => handleShareLocation('personal')}
                  helper="Choose from 195 supported countries or detect automatically."
                />
                {isBusinessSeller ? (
                  <Input label="Marketplace Currency" value="PHP" readOnly helper="Home Essential & Tools Portal uses PHP for this Davao City marketplace." />
                ) : (
                  <Select
                    label="Preferred Currency"
                    value={personalForm.preferredCurrency}
                    onChange={(event) =>
                      setPersonalForm((prev) => ({ ...prev, preferredCurrency: event.target.value.toUpperCase() }))
                    }
                  >
                    <option value="">Select currency</option>
                    {CURRENCY_OPTIONS.map((currency) => (
                      <option key={currency.code} value={currency.code}>
                        {currency.code} - {currency.name}
                      </option>
                    ))}
                  </Select>
                )}
                <Input
                  label="Live In"
                  placeholder="City / Province / Country"
                  value={personalForm.livesIn}
                  onChange={(event) => setPersonalForm((prev) => ({ ...prev, livesIn: event.target.value }))}
                />
                <Button type="submit" loading={personalSaving}>Save Personal Information</Button>
              </form>
            </article>
          ) : null}

          {showSellerQualification && showSettingsSections && (
            <article className="glass rounded-2xl p-5">
              <h2 className="text-xl font-display font-semibold mb-2">
                Seller Registration &amp; Verification
              </h2>
              <p className="text-sm text-slate-muted mb-4">
                Seller qualification is completed through the secure five-step Seller Portal flow. This profile page does not edit business identity, verification evidence, or payout details.
              </p>

              <div className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 mb-4">
                <p className="text-xs uppercase tracking-wide text-slate-dim">Qualification Status</p>
                <p className="font-medium mt-1">
                  {sellerQualification?.canSell ? 'Qualified to sell' : `Step ${sellerQualification?.step ?? 2} still needs completion`}
                </p>
                {!sellerQualification?.canSell && missingRequirements.length > 0 && (
                  <p className="text-xs text-slate-muted mt-1">
                    Missing: {missingRequirements.join(', ')}
                  </p>
                )}
              </div>

              {sellerQualificationLoading ? (
                <div className="py-6 flex justify-center">
                  <Spinner />
                </div>
              ) : (
                <Button type="button" onClick={() => navigate('/seller/onboarding?step=2')}>
                  Open five-step seller onboarding
                </Button>
              )}
            </article>
          )}

          {showProfileSections ? (
            <article className="glass rounded-2xl p-5">
              <h2 className="text-xl font-display font-semibold mb-4">
                {editingAddressId ? 'Edit Address' : 'Add New Address'}
              </h2>
              <form onSubmit={handleAddressSubmit} className="space-y-3">
                <div className="grid gap-3 md:grid-cols-2">
                  <Input
                    label="Full Name"
                    required
                    value={addressForm.fullName}
                    onChange={(event) => setAddressForm((prev) => ({ ...prev, fullName: event.target.value }))}
                  />
                  <Input
                    label="Phone"
                    required
                    value={addressForm.phone}
                    onChange={(event) => setAddressForm((prev) => ({ ...prev, phone: event.target.value }))}
                  />
                </div>
                <Input
                  label="Line 1"
                  required
                  value={addressForm.line1}
                  onChange={(event) => setAddressForm((prev) => ({ ...prev, line1: event.target.value }))}
                />
                <Input
                  label="Line 2 (Optional)"
                  value={addressForm.line2}
                  onChange={(event) => setAddressForm((prev) => ({ ...prev, line2: event.target.value }))}
                />
                <div className="grid gap-3 md:grid-cols-3">
                  <Input
                    label="City"
                    required
                    value={addressForm.city}
                    onChange={(event) => setAddressForm((prev) => ({ ...prev, city: event.target.value }))}
                  />
                  <Input
                    label="Province"
                    required
                    value={addressForm.province}
                    onChange={(event) => setAddressForm((prev) => ({ ...prev, province: event.target.value }))}
                  />
                  <Input
                    label="ZIP"
                    required
                    value={addressForm.zip}
                    onChange={(event) => setAddressForm((prev) => ({ ...prev, zip: event.target.value }))}
                  />
                </div>
                <CountrySelectWithLocation
                  label="Country"
                  value={addressForm.country}
                  onChange={(event) => {
                    const selectedCountry = normalizeCountryName(event.target.value);
                    setAddressForm((prev) => ({ ...prev, country: selectedCountry }));
                  }}
                  onShareLocation={() => handleShareLocation('address')}
                  helper="Choose from 195 countries or detect from your current location."
                />
                <label className="flex items-center gap-2 text-sm text-slate-muted">
                  <input
                    type="checkbox"
                    checked={addressForm.isDefault}
                    onChange={(event) => setAddressForm((prev) => ({ ...prev, isDefault: event.target.checked }))}
                  />
                  Set as default
                </label>
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" loading={addressSaving}>
                    {editingAddressId ? 'Update Address' : 'Save Address'}
                  </Button>
                  {editingAddressId ? (
                    <Button type="button" variant="ghost" onClick={resetAddressForm}>Cancel Edit</Button>
                  ) : null}
                </div>
              </form>
            </article>
          ) : null}
        </div>

        <aside className="space-y-5">
          <article className="glass rounded-2xl p-5">
            <h2 className="text-xl font-display font-semibold mb-3">Account Snapshot</h2>
            <div className="h-20 w-20 rounded-2xl border border-gray-200 bg-gray-100 overflow-hidden flex items-center justify-center text-lg font-semibold text-gold-500 mb-3">
              {user?.avatar_url ? (
                <img src={user.avatar_url} alt={user?.name ?? 'Profile'} className="h-full w-full object-cover" />
              ) : (
                initials(user?.name)
              )}
            </div>
            <p className="text-sm">{user?.name}</p>
            <p className="text-sm text-slate-muted">{user?.email}</p>
            <p className="text-xs text-slate-dim mt-2">
              Role: {storeHubRoleLabel ?? user?.role}
            </p>
            {user?.age ? <p className="text-xs text-slate-dim">Age: {user.age}</p> : null}
            {user?.lives_in ? <p className="text-xs text-slate-dim">Live in: {user.lives_in}</p> : null}
            {user?.preferred_currency ? (
              <p className="text-xs text-slate-dim">{isBusinessSeller ? 'Marketplace Currency' : 'Preferred Currency'}: {user.preferred_currency}</p>
            ) : null}
            {joinedAt ? <p className="text-xs text-slate-dim">Joined: {joinedAt}</p> : null}
            <Button type="button" variant="danger" fullWidth className="mt-4" onClick={handleSignOut}>
              Sign Out
            </Button>
          </article>

          {showSettingsSections ? (
            <article className="glass rounded-2xl border border-red-200 p-5">
              <h2 className="text-xl font-display font-semibold mb-2 text-red-600">Delete Account</h2>
              <p className="text-sm text-slate-muted mb-3">
                Request account deletion. You can recover your account within 30 days.
              </p>

              {deletionStatus.deletedAt ? (
                <p className="text-sm text-red-600">
                  This account has already been permanently deleted.
                </p>
              ) : deletionStatus.pending ? (
                <div className="space-y-3">
                  <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
                    <p>Deletion requested: {deletionStatus.requestedAt ? dateTime(deletionStatus.requestedAt) : 'N/A'}</p>
                    <p>Permanent deletion date: {deletionStatus.scheduledFor ? dateTime(deletionStatus.scheduledFor) : 'N/A'}</p>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    fullWidth
                    loading={deletionCancelSaving}
                    onClick={handleCancelAccountDeletion}
                  >
                    Recover Account (Cancel Deletion)
                  </Button>
                  <form onSubmit={handleDeleteAccountNow} className="space-y-2">
                    <Input
                      type="password"
                      label="Current Password"
                      value={deletionNowForm.currentPassword}
                      onChange={(event) => setDeletionNowForm({ currentPassword: event.target.value })}
                      helper="Required before permanent deletion now."
                    />
                    <Button
                      type="submit"
                      variant="danger"
                      fullWidth
                      loading={deletionNowSaving}
                    >
                      Delete Permanently Now
                    </Button>
                  </form>
                </div>
              ) : (
                <form onSubmit={handleRequestAccountDeletion} className="space-y-3">
                  <Input
                    type="password"
                    label="Current Password"
                    value={deletionForm.currentPassword}
                    onChange={(event) => setDeletionForm({ currentPassword: event.target.value })}
                    helper="Required to confirm deletion request."
                  />
                  <Button type="submit" variant="danger" fullWidth loading={deletionRequestSaving}>
                    Request Account Deletion
                  </Button>
                </form>
              )}
            </article>
          ) : null}

          {showProfileSections ? (
            <article className="glass rounded-2xl p-5">
              <h2 className="text-xl font-display font-semibold mb-3">Saved Addresses</h2>
              {addressesLoading ? (
                <div className="py-6 flex justify-center">
                  <Spinner />
                </div>
              ) : addresses.length === 0 ? (
                <p className="text-sm text-slate-muted">No addresses saved yet.</p>
              ) : (
                <div className="space-y-3">
                  {addresses.map((address) => (
                    <div key={address.id} className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-medium">{address.full_name}</p>
                          <p className="text-xs text-slate-dim">{address.phone}</p>
                        </div>
                        {address.is_default ? (
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700">
                            Default
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="text-xs text-slate-muted hover:text-slate-text"
                            onClick={() => handleSetDefault(address.id)}
                          >
                            Set default
                          </button>
                        )}
                      </div>
                      <p className="text-xs text-slate-dim mt-2">
                        {address.line1}
                        {address.line2 ? `, ${address.line2}` : ''}
                        {`, ${address.city}, ${address.province} ${address.zip}, ${address.country}`}
                      </p>
                      <div className="flex gap-3 mt-3">
                        <button
                          type="button"
                          className="text-xs text-gold-500 hover:text-gold-600"
                          onClick={() => startEditAddress(address)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="text-xs text-red-500 hover:text-red-600"
                          onClick={() => handleDeleteAddress(address.id)}
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </article>
          ) : null}
        </aside>
      </section>

      <Modal
        isOpen={locationModalOpen}
        onClose={() => setLocationModalOpen(false)}
        title="Detected Location"
        size="xl"
        backdropClassName="bg-blue-950/75"
      >
        <div className="space-y-4">
          {locationLoading ? (
            <div className="flex items-center justify-center py-8">
              <Spinner />
            </div>
          ) : null}

          {!locationLoading && locationError ? (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">
              {locationError}
            </div>
          ) : null}

          {!locationLoading && !locationError && detectedLocation ? (
            <>
              {mapEmbedUrl ? (
                <div className="overflow-hidden rounded-xl border border-blue-200 bg-gray-50">
                  <iframe
                    title="Detected map"
                    src={mapEmbedUrl}
                    className="h-72 w-full"
                    loading="lazy"
                  />
                </div>
              ) : null}
              <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-700">
                <p>
                  <span className="font-medium">Country:</span> {detectedLocation.country || 'Unavailable'}
                </p>
                <p>
                  <span className="font-medium">Location:</span> {resolveLocationString(detectedLocation) || 'Unavailable'}
                </p>
                <p>
                  <span className="font-medium">Coordinates:</span>{' '}
                  {Number(detectedLocation.latitude).toFixed(6)}, {Number(detectedLocation.longitude).toFixed(6)}
                </p>
                {detectedLocation.currency ? (
                  <p>
                    <span className="font-medium">Suggested Currency:</span> {detectedLocation.currency}
                  </p>
                ) : null}
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                <Button type="button" variant="ghost" onClick={() => setLocationModalOpen(false)}>
                  Cancel
                </Button>
                <Button type="button" onClick={applyDetectedLocation}>
                  Use This Location
                </Button>
              </div>
            </>
          ) : null}
        </div>
      </Modal>
    </div>
  );
}
