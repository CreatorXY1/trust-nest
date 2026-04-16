import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import Button from '../../components/ui/Button';
import Input, { Select } from '../../components/ui/Input';
import Modal from '../../components/ui/Modal';
import Spinner from '../../components/ui/Spinner';
import { addressesAPI, authAPI } from '../../services/api';
import { dateTime, initials } from '../../utils/formatters';
import {
  COUNTRIES,
  CURRENCY_OPTIONS,
  getCurrencyForCountry,
  normalizeCountryName,
} from '../../constants/countryCurrency';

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
      className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-blue-400/30 bg-blue-500/10 px-3 py-2 text-xs font-medium text-blue-200 transition-colors hover:bg-blue-500/20 disabled:cursor-not-allowed disabled:opacity-70"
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

function createSellerForm(source = {}) {
  return {
    businessType: source.business_type ?? '',
    storeName: source.store_name ?? '',
    businessAddress: source.business_address ?? '',
    businessCity: source.business_city ?? '',
    businessCountry: normalizeCountryName(source.business_country ?? ''),
    governmentIdNumber: source.government_id_number ?? '',
    businessRegistrationNumber: source.business_registration_number ?? '',
    taxIdentificationNumber: source.tax_identification_number ?? '',
    payoutMethod: source.payout_method ?? '',
    payoutAccount: source.payout_account ?? '',
    preferredCurrency: String(source.preferred_currency ?? 'USD').toUpperCase(),
    resellerType: source.reseller_type ?? 'Used / Pre-owned',
    resellerAddress: source.reseller_address ?? '',
    resellerCity: source.reseller_city ?? '',
    resellerCountry: normalizeCountryName(source.reseller_country ?? ''),
  };
}

const MISSING_FIELD_LABELS = {
  businessType: 'Business Type',
  storeName: 'Store / Brand Name',
  businessCity: 'Business City',
  businessCountry: 'Business Country',
  governmentIdOrBusinessRegistration: 'Government ID or Business Registration Number',
  payoutMethod: 'Payout Method',
  payoutAccount: 'Payout Account',
  preferredCurrency: 'Preferred Currency',
  resellerType: 'Reseller Type',
  resellerCity: 'City',
  resellerCountry: 'Country',
  governmentId: 'Government ID Number',
};

export default function ProfilePage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, updateUser, refreshUser, logout } = useAuth();
  const isSellerRoute = location.pathname.startsWith('/seller/');
  const isResellerRoute = location.pathname.startsWith('/reseller/');
  const titleClassName = isSellerRoute
    ? 'seller-portal-page-title'
    : isResellerRoute
      ? 'reseller-portal-page-title'
      : 'text-3xl font-display font-bold';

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

  const sellerType = String(user?.seller_type ?? '').toLowerCase();
  const isBusinessSeller = String(user?.role ?? '').toLowerCase() === 'seller' && sellerType === 'business';
  const isReseller = String(user?.role ?? '').toLowerCase() === 'seller' && sellerType === 'reseller';
  const showSellerQualification = isBusinessSeller || isReseller;

  const [sellerForm, setSellerForm] = useState(() => createSellerForm(user ?? {}));
  const [sellerQualification, setSellerQualification] = useState(null);
  const [sellerQualificationLoading, setSellerQualificationLoading] = useState(false);
  const [sellerQualificationSaving, setSellerQualificationSaving] = useState(false);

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
    setSellerForm(createSellerForm(user ?? {}));
  }, [user]);

  useEffect(() => {
    let ignore = false;

    async function loadAddresses() {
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
  }, []);

  useEffect(() => {
    let ignore = false;

    async function loadSellerQualification() {
      if (!showSellerQualification) {
        if (!ignore) setSellerQualification(null);
        return;
      }

      try {
        setSellerQualificationLoading(true);
        const data = await authAPI.getSellerOnboarding();
        if (ignore) return;
        setSellerQualification(data.onboarding ?? null);
        setSellerForm(createSellerForm(data.user ?? user ?? {}));
      } catch (err) {
        if (!ignore) setError(err.message ?? 'Failed to load seller qualification details.');
      } finally {
        if (!ignore) setSellerQualificationLoading(false);
      }
    }

    loadSellerQualification();
    return () => { ignore = true; };
  }, [showSellerQualification, user]);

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

  const mapEmbedUrl = useMemo(() => {
    if (!detectedLocation?.latitude || !detectedLocation?.longitude) return '';
    const lat = Number(detectedLocation.latitude);
    const lon = Number(detectedLocation.longitude);
    const latSpan = 0.03;
    const lonSpan = 0.05;
    const bbox = [
      lon - lonSpan,
      lat - latSpan,
      lon + lonSpan,
      lat + latSpan,
    ]
      .map((item) => item.toFixed(6))
      .join('%2C');
    return `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${lat.toFixed(6)}%2C${lon.toFixed(6)}`;
  }, [detectedLocation]);

  function normalizeDetectedCountry(countryName = '') {
    const normalized = normalizeCountryName(countryName);
    return COUNTRIES.includes(normalized) ? normalized : '';
  }

  function resolveLocationString(location) {
    const parts = [
      location?.city || '',
      location?.region || '',
      location?.country || '',
    ].map((item) => String(item).trim()).filter(Boolean);
    return parts.join(', ');
  }

  async function reverseGeocode(latitude, longitude) {
    const endpoint = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(latitude)}&longitude=${encodeURIComponent(longitude)}&localityLanguage=en`;
    const response = await fetch(endpoint);
    if (!response.ok) {
      throw new Error('Could not retrieve location details from map service.');
    }
    const payload = await response.json();
    const city = payload.city || payload.locality || payload.localityInfo?.informative?.[0]?.name || '';
    const region = payload.principalSubdivision || payload.localityInfo?.administrative?.[0]?.name || '';
    const country = normalizeDetectedCountry(payload.countryName || '');
    return { city, region, country };
  }

  function requestCurrentPosition() {
    return new Promise((resolve, reject) => {
      if (!navigator?.geolocation) {
        reject(new Error('Geolocation is not supported by this browser.'));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (position) => resolve(position),
        (errorInfo) => {
          if (errorInfo?.code === 1) reject(new Error('Location permission denied.'));
          else if (errorInfo?.code === 2) reject(new Error('Location unavailable.'));
          else if (errorInfo?.code === 3) reject(new Error('Location request timed out.'));
          else reject(new Error('Unable to detect location.'));
        },
        { enableHighAccuracy: true, timeout: 14000, maximumAge: 0 }
      );
    });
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
        details = await reverseGeocode(latitude, longitude);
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
        preferredCurrency: detectedLocation.currency || prev.preferredCurrency,
      }));
    } else if (locationTarget === 'business') {
      setSellerForm((prev) => ({
        ...prev,
        businessCity: detectedLocation.city || prev.businessCity,
        businessCountry: detectedLocation.country || prev.businessCountry,
        preferredCurrency: detectedLocation.currency || prev.preferredCurrency,
      }));
    } else if (locationTarget === 'reseller') {
      setSellerForm((prev) => ({
        ...prev,
        resellerCity: detectedLocation.city || prev.resellerCity,
        resellerCountry: detectedLocation.country || prev.resellerCountry,
        preferredCurrency: detectedLocation.currency || prev.preferredCurrency,
      }));
    } else if (locationTarget === 'address') {
      setAddressForm((prev) => ({
        ...prev,
        city: detectedLocation.city || prev.city,
        province: detectedLocation.region || prev.province,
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

  async function handleSaveSellerQualification(event) {
    event.preventDefault();

    if (!showSellerQualification) return;

    try {
      setSellerQualificationSaving(true);
      setError('');
      setSuccess('');

      const payload = isReseller
        ? {
            accountType: 'reseller',
            resellerType: sellerForm.resellerType,
            resellerAddress: sellerForm.resellerAddress,
            resellerCity: sellerForm.resellerCity,
            resellerCountry: sellerForm.resellerCountry,
            governmentIdNumber: sellerForm.governmentIdNumber,
            payoutMethod: sellerForm.payoutMethod,
            payoutAccount: sellerForm.payoutAccount,
            preferredCurrency: sellerForm.preferredCurrency,
          }
        : {
            accountType: 'business_seller',
            businessType: sellerForm.businessType,
            storeName: sellerForm.storeName,
            businessAddress: sellerForm.businessAddress,
            businessCity: sellerForm.businessCity,
            businessCountry: sellerForm.businessCountry,
            governmentIdNumber: sellerForm.governmentIdNumber,
            businessRegistrationNumber: sellerForm.businessRegistrationNumber,
            taxIdentificationNumber: sellerForm.taxIdentificationNumber,
            payoutMethod: sellerForm.payoutMethod,
            payoutAccount: sellerForm.payoutAccount,
            preferredCurrency: sellerForm.preferredCurrency,
          };

      const data = await authAPI.updateSellerOnboarding(payload);

      if (data?.token) {
        localStorage.setItem('tn_token', data.token);
      }
      setSellerQualification(data.onboarding ?? null);
      setSellerForm(createSellerForm(data.user ?? {}));
      setSuccess(
        data?.onboarding?.canSell
          ? 'Seller qualification completed. You can now list products.'
          : 'Seller qualification saved. Complete remaining fields to unlock selling.'
      );
    } catch (err) {
      setError(err.message ?? 'Failed to save seller qualification details.');
    } finally {
      setSellerQualificationSaving(false);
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

  return (
    <div className="space-y-6 pb-6">
      <div>
        <h1 className={titleClassName}>My Profile</h1>
        <p className="text-slate-muted">Manage your account details, security, and shipping addresses.</p>
      </div>

      {(error || success) && (
        <div
          className={`rounded-xl px-4 py-3 text-sm border ${
            error
              ? 'border-red-500/30 bg-red-500/10 text-red-300'
              : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
          }`}
        >
          {error || success}
        </div>
      )}

      <section className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <div className="space-y-5">
          <article className="glass rounded-2xl border border-navy-400/30 p-5">
            <h2 className="text-xl font-display font-semibold mb-4">Account Information</h2>
            <form onSubmit={handleSaveProfile} className="space-y-3">
              <div className="rounded-xl border border-navy-400/25 bg-navy-800/50 p-3">
                <p className="text-sm font-medium mb-3">Profile Picture</p>
                <div className="flex flex-wrap items-center gap-3">
                  <div className="h-16 w-16 rounded-xl border border-navy-400/35 bg-navy-700/70 overflow-hidden flex items-center justify-center text-sm font-semibold text-gold-300">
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

          <article className="glass rounded-2xl border border-navy-400/30 p-5">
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

          <article className="glass rounded-2xl border border-navy-400/30 p-5">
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
              <Input
                label="Live In"
                placeholder="City / Province / Country"
                value={personalForm.livesIn}
                onChange={(event) => setPersonalForm((prev) => ({ ...prev, livesIn: event.target.value }))}
              />
              <Button type="submit" loading={personalSaving}>Save Personal Information</Button>
            </form>
          </article>

          {showSellerQualification && (
            <article className="glass rounded-2xl border border-navy-400/30 p-5">
              <h2 className="text-xl font-display font-semibold mb-2">
                {isReseller ? 'Reseller Qualification Requirements' : 'Seller Qualification Requirements'}
              </h2>
              <p className="text-sm text-slate-muted mb-4">
                Complete skipped onboarding requirements here. Selling stays locked until all required fields are completed.
              </p>

              <div className="rounded-xl border border-navy-400/30 bg-navy-800/40 px-4 py-3 mb-4">
                <p className="text-xs uppercase tracking-wide text-slate-dim">Qualification Status</p>
                <p className="font-medium mt-1">
                  {sellerQualification?.canSell
                    ? 'Qualified to sell'
                    : `Step ${sellerQualification?.step ?? 2} still needs completion`}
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
                <form onSubmit={handleSaveSellerQualification} className="space-y-4">
                  {isReseller ? (
                    <>
                      <h3 className="font-display font-semibold">Step 2: Reseller Requirements</h3>
                      <Input
                        label="Reseller Type"
                        helper="Example: Used / Pre-owned / Personal items."
                        value={sellerForm.resellerType}
                        onChange={(event) => setSellerForm((prev) => ({ ...prev, resellerType: event.target.value }))}
                      />
                      <Input
                        label="Location / Address"
                        value={sellerForm.resellerAddress}
                        onChange={(event) => setSellerForm((prev) => ({ ...prev, resellerAddress: event.target.value }))}
                      />
                      <Input
                        label="City"
                        value={sellerForm.resellerCity}
                        onChange={(event) => setSellerForm((prev) => ({ ...prev, resellerCity: event.target.value }))}
                      />
                      <CountrySelectWithLocation
                        label="Country"
                        value={sellerForm.resellerCountry}
                        onChange={(event) => {
                          const selectedCountry = normalizeCountryName(event.target.value);
                          const nextCurrency = getCurrencyForCountry(selectedCountry);
                          setSellerForm((prev) => ({
                            ...prev,
                            resellerCountry: selectedCountry,
                            preferredCurrency: nextCurrency || prev.preferredCurrency,
                          }));
                        }}
                        onShareLocation={() => handleShareLocation('reseller')}
                        helper="Country picker with automatic location detection."
                      />
                      <div className="grid gap-3 md:grid-cols-2">
                        <Input
                          label="Government ID Number"
                          value={sellerForm.governmentIdNumber}
                          onChange={(event) => setSellerForm((prev) => ({ ...prev, governmentIdNumber: event.target.value }))}
                        />
                        <Select
                          label="Preferred Currency"
                          value={sellerForm.preferredCurrency}
                          onChange={(event) => setSellerForm((prev) => ({ ...prev, preferredCurrency: event.target.value.toUpperCase() }))}
                        >
                          <option value="">Select currency</option>
                          {CURRENCY_OPTIONS.map((currency) => (
                            <option key={currency.code} value={currency.code}>
                              {currency.code} - {currency.name}
                            </option>
                          ))}
                        </Select>
                      </div>
                      <div className="grid gap-3 md:grid-cols-2">
                        <Select
                          label="Preferred Payout Method"
                          value={sellerForm.payoutMethod}
                          onChange={(event) => setSellerForm((prev) => ({ ...prev, payoutMethod: event.target.value }))}
                        >
                          <option value="">Select method</option>
                          <option value="Bank">Bank Account</option>
                          <option value="E-wallet">E-wallet</option>
                          <option value="PayPal">PayPal</option>
                        </Select>
                        <Input
                          label="Payout Account Details"
                          value={sellerForm.payoutAccount}
                          onChange={(event) => setSellerForm((prev) => ({ ...prev, payoutAccount: event.target.value }))}
                        />
                      </div>
                    </>
                  ) : (
                    <>
                      <h3 className="font-display font-semibold">Step 2: Business Details</h3>
                      <div className="grid gap-3 md:grid-cols-2">
                        <Select
                          label="Business Type"
                          value={sellerForm.businessType}
                          onChange={(event) => setSellerForm((prev) => ({ ...prev, businessType: event.target.value }))}
                        >
                          <option value="">Select</option>
                          <option value="individual">Individual</option>
                          <option value="company">Company</option>
                        </Select>
                        <Input
                          label="Store / Brand Name"
                          value={sellerForm.storeName}
                          onChange={(event) => setSellerForm((prev) => ({ ...prev, storeName: event.target.value }))}
                        />
                      </div>
                      <Input
                        label="Business Address"
                        value={sellerForm.businessAddress}
                        onChange={(event) => setSellerForm((prev) => ({ ...prev, businessAddress: event.target.value }))}
                      />
                      <Input
                        label="Business City"
                        value={sellerForm.businessCity}
                        onChange={(event) => setSellerForm((prev) => ({ ...prev, businessCity: event.target.value }))}
                      />
                      <CountrySelectWithLocation
                        label="Business Country"
                        value={sellerForm.businessCountry}
                        onChange={(event) => {
                          const selectedCountry = normalizeCountryName(event.target.value);
                          const nextCurrency = getCurrencyForCountry(selectedCountry);
                          setSellerForm((prev) => ({
                            ...prev,
                            businessCountry: selectedCountry,
                            preferredCurrency: nextCurrency || prev.preferredCurrency,
                          }));
                        }}
                        onShareLocation={() => handleShareLocation('business')}
                        helper="Country picker with automatic location detection."
                      />

                      <h3 className="font-display font-semibold pt-1">Step 3: Verification & Compliance</h3>
                      <Input
                        label="Government-issued ID Number"
                        value={sellerForm.governmentIdNumber}
                        onChange={(event) => setSellerForm((prev) => ({ ...prev, governmentIdNumber: event.target.value }))}
                      />
                      <Input
                        label="Business Registration Number"
                        value={sellerForm.businessRegistrationNumber}
                        onChange={(event) => setSellerForm((prev) => ({ ...prev, businessRegistrationNumber: event.target.value }))}
                      />
                      <Input
                        label="Tax Identification Number (TIN)"
                        helper="If applicable in your region."
                        value={sellerForm.taxIdentificationNumber}
                        onChange={(event) => setSellerForm((prev) => ({ ...prev, taxIdentificationNumber: event.target.value }))}
                      />

                      <h3 className="font-display font-semibold pt-1">Step 4: Payment & Payout Setup</h3>
                      <div className="grid gap-3 md:grid-cols-2">
                        <Select
                          label="Payout Method"
                          value={sellerForm.payoutMethod}
                          onChange={(event) => setSellerForm((prev) => ({ ...prev, payoutMethod: event.target.value }))}
                        >
                          <option value="">Select method</option>
                          <option value="Bank">Bank Account</option>
                          <option value="PayPal">PayPal</option>
                          <option value="Stripe">Stripe</option>
                          <option value="E-wallet">E-wallet</option>
                        </Select>
                        <Select
                          label="Preferred Currency"
                          value={sellerForm.preferredCurrency}
                          onChange={(event) => setSellerForm((prev) => ({ ...prev, preferredCurrency: event.target.value.toUpperCase() }))}
                        >
                          <option value="">Select currency</option>
                          {CURRENCY_OPTIONS.map((currency) => (
                            <option key={currency.code} value={currency.code}>
                              {currency.code} - {currency.name}
                            </option>
                          ))}
                        </Select>
                      </div>
                      <Input
                        label="Payout Account Details"
                        value={sellerForm.payoutAccount}
                        onChange={(event) => setSellerForm((prev) => ({ ...prev, payoutAccount: event.target.value }))}
                      />
                    </>
                  )}

                  <Button type="submit" loading={sellerQualificationSaving}>
                    Save Qualification Requirements
                  </Button>
                </form>
              )}
            </article>
          )}

          <article className="glass rounded-2xl border border-navy-400/30 p-5">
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
        </div>

        <aside className="space-y-5">
          <article className="glass rounded-2xl border border-navy-400/30 p-5">
            <h2 className="text-xl font-display font-semibold mb-3">Account Snapshot</h2>
            <div className="h-20 w-20 rounded-2xl border border-navy-400/35 bg-navy-700/70 overflow-hidden flex items-center justify-center text-lg font-semibold text-gold-300 mb-3">
              {user?.avatar_url ? (
                <img src={user.avatar_url} alt={user?.name ?? 'Profile'} className="h-full w-full object-cover" />
              ) : (
                initials(user?.name)
              )}
            </div>
            <p className="text-sm">{user?.name}</p>
            <p className="text-sm text-slate-muted">{user?.email}</p>
            <p className="text-xs text-slate-dim mt-2">Role: {user?.role}</p>
            {user?.age ? <p className="text-xs text-slate-dim">Age: {user.age}</p> : null}
            {user?.lives_in ? <p className="text-xs text-slate-dim">Live in: {user.lives_in}</p> : null}
            {user?.preferred_currency ? (
              <p className="text-xs text-slate-dim">Preferred Currency: {user.preferred_currency}</p>
            ) : null}
            {joinedAt ? <p className="text-xs text-slate-dim">Joined: {joinedAt}</p> : null}
            <Button type="button" variant="danger" fullWidth className="mt-4" onClick={handleSignOut}>
              Sign Out
            </Button>
          </article>

          <article className="glass rounded-2xl border border-red-500/30 p-5">
            <h2 className="text-xl font-display font-semibold mb-2 text-red-200">Delete Account</h2>
            <p className="text-sm text-slate-muted mb-3">
              Request account deletion. You can recover your account within 30 days.
            </p>

            {deletionStatus.deletedAt ? (
              <p className="text-sm text-red-300">
                This account has already been permanently deleted.
              </p>
            ) : deletionStatus.pending ? (
              <div className="space-y-3">
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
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

          <article className="glass rounded-2xl border border-navy-400/30 p-5">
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
                  <div key={address.id} className="rounded-lg border border-navy-400/20 bg-navy-800/50 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-medium">{address.full_name}</p>
                        <p className="text-xs text-slate-dim">{address.phone}</p>
                      </div>
                      {address.is_default ? (
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300">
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
                        className="text-xs text-gold-300 hover:text-gold-200"
                        onClick={() => startEditAddress(address)}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="text-xs text-red-300 hover:text-red-200"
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
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">
              {locationError}
            </div>
          ) : null}

          {!locationLoading && !locationError && detectedLocation ? (
            <>
              {mapEmbedUrl ? (
                <div className="overflow-hidden rounded-xl border border-blue-400/30 bg-navy-900/70">
                  <iframe
                    title="Detected map"
                    src={mapEmbedUrl}
                    className="h-72 w-full"
                    loading="lazy"
                  />
                </div>
              ) : null}
              <div className="rounded-lg border border-blue-400/30 bg-blue-500/10 px-3 py-2 text-sm text-blue-100">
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
