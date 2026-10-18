import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import Button from '../../components/ui/Button';
import Input, { Select, Textarea } from '../../components/ui/Input';
import { authAPI, sellerOnboardingAPI } from '../../services/api';
import { getLocationMapEmbedUrl, requestCurrentPosition, reverseGeocode } from '../../utils/location';

const STEPS = [
  { number: 1, title: 'Account Setup', short: 'Account' },
  { number: 2, title: 'Business Identity', short: 'Business' },
  { number: 3, title: 'Ownership & Authorization', short: 'Authority' },
  { number: 4, title: 'Verification & Compliance', short: 'Verify' },
  { number: 5, title: 'Payout Setup', short: 'Payout' },
];

const COMPLETED_STEP_STATUSES = new Set(['SUBMITTED', 'UNDER_REVIEW', 'VERIFIED', 'COMPLETE', 'SELLER_ACTIVATED']);
function isCompletedStep(stepNumber, status, currentStep = Number.POSITIVE_INFINITY) {
  const normalized = String(status ?? 'NOT_STARTED').toUpperCase();
  if (stepNumber === 1) return currentStep > 1 && ['ACCOUNT_CREATED', 'VERIFIED'].includes(normalized);
  return COMPLETED_STEP_STATUSES.has(normalized);
}

function getStepStatuses(onboarding = {}) {
  return {
    1: onboarding.accountStatus ?? 'ACCOUNT_CREATED',
    2: onboarding.businessStatus ?? 'NOT_STARTED',
    3: onboarding.ownershipStatus ?? 'NOT_STARTED',
    4: onboarding.complianceStatus ?? 'NOT_STARTED',
    5: onboarding.payoutStatus ?? 'NOT_STARTED',
  };
}

function getNextRequiredStep(onboarding = {}) {
  const statuses = getStepStatuses(onboarding);
  const currentStep = Number(onboarding.currentStep ?? 1);
  return STEPS.find((step) => !isCompletedStep(step.number, statuses[step.number], currentStep))?.number ?? 5;
}

const emptyForm = {
  business: {
    businessType: '', legalBusinessName: '', storeBrandName: '', businessAddress: '', barangay: '',
    city: 'Davao City', region: 'Davao del Sur', postalCode: '', country: 'Philippines',
    latitude: '', longitude: '',
    businessContactNumber: '', businessEmail: '', websiteSocial: '',
  },
  ownership: {
    isOwner: true, role: 'OWNER', ownerRepresentativeName: '', ownerIdNumber: '', contactNumber: '',
    authorizationType: '', authorizationDocumentId: '', beneficialOwners: [],
  },
  compliance: {
    governmentIdType: '', governmentIdNumber: '', registrationType: '', registrationNumber: '',
    taxIdentificationNumber: '', taxNotApplicable: false, proofOfAddressType: '',
  },
  payout: { method: '', accountHolderName: '', provider: '', accountIdentifier: '', accountIdentifierMasked: '' },
};

// Maps backend status codes to seller-facing labels
const STATUS_LABELS = {
  NOT_STARTED: 'Not Started',
  INCOMPLETE: 'Incomplete',
  ACCOUNT_CREATED: 'Account Created',
  EMAIL_PENDING: 'Email Pending',
  SUBMITTED: 'Submitted',
  UNDER_REVIEW: 'Under Review',
  VERIFIED: 'Verified',
  COMPLETE: 'Complete',
  NEEDS_RESUBMISSION: 'Needs Resubmission',
  REJECTED: 'Rejected',
  SUSPENDED: 'Suspended',
  SELLER_ACTIVATED: 'Approved',
};

function statusLabel(status) {
  const key = String(status ?? 'NOT_STARTED').toUpperCase();
  return STATUS_LABELS[key] ?? String(status ?? 'Not Started').replaceAll('_', ' ');
}

function statusClass(status) {
  const normalized = String(status ?? '').toUpperCase();
  if (normalized === 'VERIFIED' || normalized === 'SELLER_ACTIVATED') return 'border-emerald-200 bg-emerald-50 text-emerald-700';
  if (normalized === 'REJECTED' || normalized === 'NEEDS_RESUBMISSION' || normalized === 'SUSPENDED') return 'border-red-200 bg-red-50 text-red-700';
  if (normalized === 'UNDER_REVIEW' || normalized === 'SUBMITTED') return 'border-blue-200 bg-blue-50 text-blue-700';
  return 'border-slate-200 bg-slate-50 text-slate-600';
}

function fileTypeLabel(type) {
  return String(type).replaceAll('_', ' ').toLowerCase().replace(/(^|\s)\S/g, (letter) => letter.toUpperCase());
}

export default function SellerOnboardingPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const [activeStep, setActiveStep] = useState(Math.min(5, Math.max(1, Number(searchParams.get('step') || 1))));
  const [form, setForm] = useState(emptyForm);
  const [payload, setPayload] = useState(null);
  const [files, setFiles] = useState({});
  const [uploading, setUploading] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [requestingEmailVerification, setRequestingEmailVerification] = useState(false);
  const [locatingBusiness, setLocatingBusiness] = useState(false);

  const documents = payload?.documents ?? [];
  const currentStatus = payload?.onboarding ?? {};
  const account = payload?.user ?? user ?? {};
  const verifiedBusiness = ['VERIFIED', 'SELLER_ACTIVATED'].includes(String(currentStatus.overallStatus ?? '').toUpperCase())
    || ['VERIFIED', 'SELLER_ACTIVATED'].includes(String(payload?.business?.verificationStatus ?? '').toUpperCase());
  const businessMapPreviewUrl = getLocationMapEmbedUrl({
    latitude: form.business.latitude,
    longitude: form.business.longitude,
  });

  async function confirmBusinessLocation() {
    setLocatingBusiness(true);
    setError('');
    try {
      const position = await requestCurrentPosition();
      const latitude = Number(position.coords.latitude.toFixed(6));
      const longitude = Number(position.coords.longitude.toFixed(6));
      const address = await reverseGeocode(latitude, longitude);
      if (address.city.toLowerCase() !== 'davao city'
          || !['davao del sur', 'davao region'].includes(address.region.toLowerCase())
          || address.country.toLowerCase() !== 'philippines') {
        throw new Error('The detected point could not be confirmed as a Davao City, Philippines location.');
      }
      setForm((previous) => ({
        ...previous,
        business: { ...previous.business, latitude: String(latitude), longitude: String(longitude) },
      }));
      setMessage('Map location confirmed in Davao City. Save Step 2 to publish the shop pin.');
    } catch (locationError) {
      setError(locationError.message ?? 'Unable to confirm the business map location.');
    } finally {
      setLocatingBusiness(false);
    }
  }

  function applyPayload(nextPayload) {
    setPayload(nextPayload);
    if (nextPayload?.business) {
      setForm((previous) => ({
        ...previous,
        business: {
          ...previous.business,
          ...nextPayload.business,
          // Locked TrustNest deployment values — always override API response
          city: 'Davao City',
          region: 'Davao del Sur',
          country: 'Philippines',
        },
      }));
    }
    if (nextPayload?.ownership) {
      setForm((previous) => ({
        ...previous,
        ownership: {
          ...previous.ownership,
          ...nextPayload.ownership,
          isOwner: nextPayload.ownership.isOwner ?? previous.ownership.isOwner,
          beneficialOwners: nextPayload.beneficialOwners ?? previous.ownership.beneficialOwners,
        },
      }));
    }
    if (nextPayload?.compliance) {
      setForm((previous) => ({
        ...previous,
        compliance: {
          ...previous.compliance,
          ...nextPayload.compliance,
          taxNotApplicable: nextPayload.compliance.taxNotApplicable ?? previous.compliance.taxNotApplicable,
        },
      }));
    }
    if (nextPayload?.payout) {
      setForm((previous) => ({
        ...previous,
        payout: {
          ...previous.payout,
          method: nextPayload.payout.method ?? '',
          accountHolderName: nextPayload.payout.accountHolderName ?? '',
          provider: nextPayload.payout.provider ?? '',
          accountIdentifier: '',
          accountIdentifierMasked: nextPayload.payout.accountIdentifierMasked ?? nextPayload.payout.accountIdentifier ?? '',
        },
      }));
    }
  }

  useEffect(() => {
    let mounted = true;
    sellerOnboardingAPI.get()
      .then((result) => {
        if (!mounted) return;
        applyPayload(result);
        const requestedStep = Math.min(5, Math.max(1, Number(searchParams.get('step') || 1)));
        const nextRequiredStep = getNextRequiredStep(result.onboarding);
        if (requestedStep > nextRequiredStep) {
          setActiveStep(nextRequiredStep);
          navigate(`/seller/onboarding?step=${nextRequiredStep}`, { replace: true });
        }
      })
      .catch((loadError) => { if (mounted) setError(loadError.message ?? 'Unable to load onboarding.'); })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, [navigate, searchParams]);

  const stepStatus = {
    1: currentStatus.accountStatus ?? 'ACCOUNT_CREATED',
    2: currentStatus.businessStatus ?? 'NOT_STARTED',
    3: currentStatus.ownershipStatus ?? 'NOT_STARTED',
    4: currentStatus.complianceStatus ?? 'NOT_STARTED',
    5: currentStatus.payoutStatus ?? 'NOT_STARTED',
  };

  function update(section, field, value) {
    setForm((previous) => ({ ...previous, [section]: { ...previous[section], [field]: value } }));
  }

  async function resendEmailVerification() {
    try {
      setRequestingEmailVerification(true);
      setError('');
      setMessage('');
      const result = await authAPI.requestEmailVerification();
      if (result.sent) {
        setMessage(result.message ?? 'Verification instructions have been sent to your email.');
      } else {
        setError(result.message ?? 'Verification email could not be sent. Please try again.');
      }
    } catch (verificationError) {
      setError(verificationError.message ?? 'Unable to request an email verification link.');
    } finally {
      setRequestingEmailVerification(false);
    }
  }

  function updateBeneficialOwner(index, field, value) {
    setForm((previous) => {
      const beneficialOwners = previous.ownership.beneficialOwners.map((owner, ownerIndex) => ownerIndex === index ? { ...owner, [field]: value } : owner);
      return { ...previous, ownership: { ...previous.ownership, beneficialOwners } };
    });
  }

  function addBeneficialOwner() {
    setForm((previous) => ({
      ...previous,
      ownership: { ...previous.ownership, beneficialOwners: [...previous.ownership.beneficialOwners, { fullName: '', ownershipPercentage: '' }] },
    }));
  }

  function removeBeneficialOwner(index) {
    setForm((previous) => ({
      ...previous,
      ownership: { ...previous.ownership, beneficialOwners: previous.ownership.beneficialOwners.filter((_, ownerIndex) => ownerIndex !== index) },
    }));
  }

  function validateStep(step) {
    if (step === 2) {
      if (!String(form.business.latitude ?? '').trim() || !String(form.business.longitude ?? '').trim()) return 'Confirm the shop location on the map before continuing.';
      if (verifiedBusiness) return '';
      const required = ['businessType', 'legalBusinessName', 'storeBrandName', 'businessAddress', 'barangay', 'postalCode', 'businessContactNumber'];
      if (required.some((field) => !String(form.business[field] ?? '').trim())) return 'Complete all required Business Identity fields.';
      if (form.business.city !== 'Davao City' || form.business.country !== 'Philippines' || form.business.region !== 'Davao del Sur') return 'TrustNest seller businesses must operate in Davao City, Davao del Sur, Philippines.';
    }
    if (step === 3) {
      const ownership = form.ownership;
      if (!ownership.ownerRepresentativeName.trim() || (!ownership.ownerIdNumber.trim() && !ownership.ownerIdNumberMasked) || !ownership.contactNumber.trim()) return 'Complete the owner or authorized representative details.';
      if (!ownership.isOwner && (!ownership.authorizationType.trim() || (!ownership.authorizationDocumentId && !files.AUTHORIZATION_DOCUMENT))) return 'Non-owner registrants need an authorization type and document.';
    }
    if (step === 4) {
      const compliance = form.compliance;
      if (!compliance.governmentIdType.trim() || (!compliance.governmentIdNumber.trim() && !compliance.governmentIdNumberMasked) || !compliance.registrationType.trim() || (!compliance.registrationNumber.trim() && !compliance.registrationNumberMasked) || !compliance.proofOfAddressType.trim()) return 'Complete the required compliance information.';
      if (!compliance.taxNotApplicable && !compliance.taxIdentificationNumber.trim() && !compliance.taxIdentificationNumberMasked) return 'Provide a TIN or mark tax information as not applicable.';
    }
    if (step === 5) {
      if (!form.payout.method || !form.payout.accountHolderName.trim() || (!form.payout.accountIdentifier.trim() && !form.payout.accountIdentifierMasked)) return 'Complete the required payout fields.';
      if (!form.payout.provider.trim()) return 'Enter the bank name for your payout account.';
    }
    return '';
  }

  async function uploadSelected(type) {
    const file = files[type];
    if (!file) return null;
    setUploading((previous) => ({ ...previous, [type]: true }));
    try {
      const result = await sellerOnboardingAPI.uploadDocument(type, file);
      setFiles((previous) => ({ ...previous, [type]: null }));
      setPayload((previous) => ({ ...previous, documents: [...(previous?.documents ?? []), result.document] }));
      return result.document;
    } finally {
      setUploading((previous) => ({ ...previous, [type]: false }));
    }
  }

  async function uploadForStep(step) {
    let patch = {};
    if (step === 3 && !form.ownership.isOwner && files.AUTHORIZATION_DOCUMENT) {
      const document = await uploadSelected('AUTHORIZATION_DOCUMENT');
      update('ownership', 'authorizationDocumentId', document.id);
      patch.authorizationDocumentId = document.id;
    }
    if (step === 4) {
      for (const type of ['GOVERNMENT_ID_FRONT', 'GOVERNMENT_ID_BACK', 'SELFIE_LIVENESS', 'BUSINESS_REGISTRATION', 'TAX_DOCUMENT', 'PROOF_OF_ADDRESS', 'ADDITIONAL_COMPLIANCE']) {
        if (files[type]) await uploadSelected(type);
      }
    }
    return patch;
  }

  async function saveStep(step, { submit = false } = {}) {
    const validationError = validateStep(step);
    if (validationError) { setError(validationError); return false; }
    try {
      setSaving(true);
      setError('');
      setMessage('');
      const uploadedPatch = await uploadForStep(step);
      const data = step === 2 ? form.business : step === 3 ? { ...form.ownership, ...uploadedPatch } : step === 4 ? form.compliance : form.payout;
      const result = await sellerOnboardingAPI.saveStep({ step, ...data, version: payload?.onboarding?.version });
      applyPayload(result);
      if (submit) {
        const submitted = await sellerOnboardingAPI.submit();
        applyPayload(submitted);
        setMessage('Your application was submitted for compliance review. Selling remains locked until all required approvals are complete.');
      } else {
        setMessage(`Step ${step} saved securely.`);
      }
      return true;
    } catch (saveError) {
      setError(saveError.message ?? 'Unable to save this step. Your previous saved steps were not discarded.');
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function next() {
    if (activeStep === 1) {
      if (!isCompletedStep(1, stepStatus[1], Number(currentStatus.currentStep ?? 1))) {
        setError('Complete Account Setup before continuing.');
        return;
      }
      const nextStep = 2;
      setActiveStep(nextStep);
      navigate(`/seller/onboarding?step=${nextStep}`, { replace: true });
      return;
    }
    if (await saveStep(activeStep)) {
      const nextStep = Math.min(5, activeStep + 1);
      setActiveStep(nextStep);
      navigate(`/seller/onboarding?step=${nextStep}`, { replace: true });
    }
  }

  // Navigate to a specific step via the progress bar — save first to prevent data loss
  async function goToStep(stepNumber) {
    if (stepNumber === activeStep) return;
    if (stepNumber > nextRequiredStep) return;

    // Account Setup and already reached steps are navigated without saving.
    if (stepNumber < nextRequiredStep) {
      setActiveStep(stepNumber);
      navigate(`/seller/onboarding?step=${stepNumber}`, { replace: true });
      return;
    }
    if (await saveStep(activeStep)) {
      setActiveStep(stepNumber);
      navigate(`/seller/onboarding?step=${stepNumber}`, { replace: true });
    }
  }

  async function submit() {
    const saved = await saveStep(5, { submit: true });
    if (saved) setSubmitted(true);
  }

  if (loading) return <div className="seller-page-shell"><div className="seller-card p-6">Loading secure seller onboarding…</div></div>;

  // ── Submission confirmation state ──────────────────────────────
  if (submitted) {
    return (
      <div className="seller-page-shell max-w-5xl mx-auto">
        <article className="seller-card p-5 md:p-7">
          <div className="flex flex-col items-center text-center gap-4 py-8">
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 text-3xl">
              <i className="ti ti-circle-check" />
            </span>
            <div>
              <h2 className="text-2xl font-display font-bold">Application submitted</h2>
              <p className="mt-2 text-slate-muted max-w-md">
                Your seller registration has been submitted for compliance review. TrustNest will verify your business identity, ownership details, and supporting evidence.
              </p>
            </div>
            <div className="rounded-xl border border-blue-200 bg-blue-50 px-5 py-4 text-sm text-blue-800 text-left max-w-md w-full">
              <strong>What happens next?</strong>
              <ul className="mt-2 space-y-1 list-disc list-inside">
                <li>TrustNest reviews your submitted documents and information.</li>
                <li>You will be notified if any step needs resubmission.</li>
                <li>Selling and product listing is enabled only after all verification is complete.</li>
              </ul>
            </div>
            <button
              type="button"
              className="mt-2 rounded-xl bg-emerald-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 transition-colors"
              onClick={() => navigate('/seller/dashboard')}
            >
              Go to dashboard
            </button>
          </div>
        </article>
      </div>
    );
  }

  const completedSteps = new Set(STEPS
    .filter((step) => isCompletedStep(step.number, stepStatus[step.number], Number(currentStatus.currentStep ?? 1)))
    .map((step) => step.number));
  const nextRequiredStep = STEPS.find((step) => !completedSteps.has(step.number))?.number ?? 5;

  function stepState(stepNum) {
    if (completedSteps.has(stepNum)) return 'COMPLETED';
    if (stepNum === nextRequiredStep) return 'ACTIVE';
    return 'FUTURE';
  }

  const uploaded = (type) => documents.find((document) => document.documentType === type && !['REJECTED', 'NEEDS_RESUBMISSION'].includes(document.status));
  const fileField = (type, label, required = false) => (
    <div className="seller-onboarding-upload-card rounded-xl p-3">
      <label className="text-sm font-medium text-slate-muted" htmlFor={`seller-document-${type}`}>{label}{required && <span className="text-red-400 ml-1">*</span>}</label>
      <input id={`seller-document-${type}`} type="file" accept="application/pdf,image/jpeg,image/png,image/webp" className="mt-2 block w-full text-sm" onChange={(event) => setFiles((previous) => ({ ...previous, [type]: event.target.files?.[0] ?? null }))} />
      <p className="mt-1 text-xs text-slate-dim">Private upload. PDF, JPEG, PNG, or WebP up to 12 MB.</p>
      {uploaded(type) && <p className={`mt-2 inline-block rounded-full border px-2 py-1 text-xs ${statusClass(uploaded(type).status)}`}>{fileTypeLabel(uploaded(type).status)}</p>}
      {uploading[type] && <p className="mt-2 text-xs text-blue-700">Uploading securely…</p>}
    </div>
  );

  return (
    <div className="seller-page-shell max-w-5xl mx-auto">
      <article className="seller-card p-5 md:p-7">
        <div className="mb-6">
          <p className="seller-auth-card__eyebrow">TrustNest Seller Portal</p>
          <h1 className="text-3xl font-display font-bold">Seller registration &amp; verification</h1>
          <p className="mt-2 text-slate-muted">Create your account, identify your business, prove your authority, verify your business, configure a verified PHP payout method, and become eligible to sell after approval.</p>
        </div>

        <div className="grid grid-cols-5 gap-2 mb-6" aria-label="Seller registration progress">
          {STEPS.map((step) => (
            <button
              key={step.number}
              type="button"
              className="seller-onboarding-step text-left focus:outline-none disabled:cursor-not-allowed"
              disabled={step.number > nextRequiredStep || saving}
              onClick={() => goToStep(step.number)}
              aria-current={activeStep === step.number ? 'step' : undefined}
              title={`Go to Step ${step.number}: ${step.title}`}
            >
              <div
                className={`seller-onboarding-step__bar seller-onboarding-step__bar--${stepState(step.number).toLowerCase()}`}
                data-step-state={stepState(step.number)}
              />
              <span className="mt-2 block text-xs font-medium text-slate-muted">Step {step.number} of 5</span>
              <span className="hidden md:block text-xs text-slate-dim">{step.short}</span>
            </button>
          ))}
        </div>

        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div><p className="text-xs uppercase tracking-wide text-slate-dim">Current step</p><h2 className="text-xl font-display font-semibold">{STEPS[activeStep - 1].title}</h2></div>
          <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${statusClass(stepStatus[activeStep])}`}>{statusLabel(stepStatus[activeStep])}</span>
        </div>

        {(error || message) && <div className={`mb-5 rounded-xl border px-4 py-3 text-sm ${error ? 'border-red-200 bg-red-50 text-red-700' : 'border-emerald-200 bg-emerald-50 text-emerald-700'}`}>{error || message}</div>}

        {String(account.emailVerificationStatus ?? '').toUpperCase() !== 'VERIFIED' && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            <span><strong>Email verification required.</strong> Verify {account.email} before entering sensitive ownership/compliance information or submitting for review.</span>
            <Button type="button" variant="secondary" size="sm" loading={requestingEmailVerification} onClick={resendEmailVerification}>Resend verification link</Button>
          </div>
        )}

        {activeStep === 1 && (
          <section className="space-y-4">
            <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800"><strong>Account created.</strong> {account.email} is currently {statusLabel(account.emailVerificationStatus ?? 'PENDING').toLowerCase()}. Verify your email before submitting compliance evidence.</div>
            <p className="text-sm text-slate-muted">Account identity is kept separate from your business identity. Use Back/Next to continue with the business steps.</p>
          </section>
        )}

        {activeStep === 2 && (
          <section className="space-y-4">
            <p className="text-sm text-slate-muted">{verifiedBusiness ? 'Add or refresh your shop map pin. Your verified business identity and approval will not change.' : 'Tell buyers and TrustNest which legal business operates the store. Confirm its physical map location so buyers can find the shop.'}</p>
            <div className="rounded-xl border border-slate-200 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-semibold">Shop map location</h3>
                  <p className="text-sm text-slate-muted">Stand at the business location and confirm it with your device. The reverse lookup must identify Davao City.</p>
                  {form.business.latitude && form.business.longitude && <p className="mt-2 text-xs text-emerald-700">Confirmed coordinates: {Number(form.business.latitude).toFixed(6)}, {Number(form.business.longitude).toFixed(6)}</p>}
                </div>
                <Button type="button" variant="secondary" loading={locatingBusiness} onClick={confirmBusinessLocation}>Confirm current location</Button>
              </div>
              {businessMapPreviewUrl && <iframe title="Confirmed shop map location" src={businessMapPreviewUrl} className="mt-4 h-48 w-full rounded-lg border border-slate-200" loading="lazy" referrerPolicy="no-referrer" />}
            </div>
            {verifiedBusiness ? null : <>
            <div className="grid gap-3 md:grid-cols-2">
              <Select label="Business Type" required value={form.business.businessType} onChange={(event) => update('business', 'businessType', event.target.value)}><option value="">Select business type</option><option value="SOLE_PROPRIETOR">Sole Proprietor / Individual</option><option value="PARTNERSHIP">Partnership</option><option value="CORPORATION">Corporation / Company</option><option value="COOPERATIVE">Cooperative</option><option value="OTHER">Other</option></Select>
              <Input label="Legal Business Name" required value={form.business.legalBusinessName} onChange={(event) => update('business', 'legalBusinessName', event.target.value)} helper="As registered, separate from the public store name." />
              <Input label="Store / Brand Name" required value={form.business.storeBrandName} onChange={(event) => update('business', 'storeBrandName', event.target.value)} helper="Public-facing display name." />
              <Input label="Barangay" required value={form.business.barangay} onChange={(event) => update('business', 'barangay', event.target.value)} />
            </div>
            <Textarea label="Business Address" required value={form.business.businessAddress} onChange={(event) => update('business', 'businessAddress', event.target.value)} />
            <div className="grid gap-3 md:grid-cols-4">
              <Input label="City / Municipality" required value={form.business.city} readOnly helper="🔒 Enforced by TrustNest — sellers must operate in Davao City." />
              <Input label="Province / Region" required value={form.business.region} readOnly helper="🔒 Enforced by TrustNest." />
              <Input label="Postal / ZIP Code" required value={form.business.postalCode} onChange={(event) => update('business', 'postalCode', event.target.value)} />
              <Input label="Country" required value={form.business.country} readOnly helper="🔒 Enforced by TrustNest." />
            </div>
            <div className="grid gap-3 md:grid-cols-3"><Input label="Business Contact Number" required value={form.business.businessContactNumber} onChange={(event) => update('business', 'businessContactNumber', event.target.value)} /><Input label="Business Email" helper="Optional" value={form.business.businessEmail} onChange={(event) => update('business', 'businessEmail', event.target.value)} /><Input label="Website / Social Media" helper="Optional" value={form.business.websiteSocial} onChange={(event) => update('business', 'websiteSocial', event.target.value)} /></div>
            </>}
          </section>
        )}

        {activeStep === 3 && (
          <section className="space-y-4">
            <p className="text-sm text-slate-muted">Business membership and authorization are checked by the backend. Entering a business name or ID cannot grant access to someone else’s business.</p>
            <fieldset className="seller-onboarding-choice space-y-2"><legend className="text-sm font-medium text-slate-muted">Are you the owner of the business? <span className="text-red-400">*</span></legend><label className="mr-5 text-sm"><input type="radio" checked={form.ownership.isOwner === true} onChange={() => update('ownership', 'isOwner', true)} /> <span className="ml-1">Yes</span></label><label className="text-sm"><input type="radio" checked={form.ownership.isOwner === false} onChange={() => update('ownership', 'isOwner', false)} /> <span className="ml-1">No</span></label></fieldset>
            <div className="grid gap-3 md:grid-cols-2"><Select label="Your Role in the Business" required value={form.ownership.role} onChange={(event) => update('ownership', 'role', event.target.value)}><option value="OWNER">Owner</option><option value="AUTHORIZED_REPRESENTATIVE">Authorized Representative</option><option value="MANAGER">Manager</option><option value="PARTNER">Partner</option><option value="OTHER">Other</option></Select><Input label="Owner / Representative Full Name" required value={form.ownership.ownerRepresentativeName} onChange={(event) => update('ownership', 'ownerRepresentativeName', event.target.value)} /></div>
            <div className="grid gap-3 md:grid-cols-2"><Input label="Owner / Representative Government ID Number" required value={form.ownership.ownerIdNumber} onChange={(event) => update('ownership', 'ownerIdNumber', event.target.value)} helper={form.ownership.ownerIdNumberMasked ? `Saved securely as ${form.ownership.ownerIdNumberMasked}; leave blank to keep it.` : 'Stored encrypted; seller responses show only a mask after saving.'} /><Input label="Contact Number" required value={form.ownership.contactNumber} onChange={(event) => update('ownership', 'contactNumber', event.target.value)} /></div>
            {!form.ownership.isOwner && <div className="grid gap-3 md:grid-cols-2"><Input label="Authorization Type" required value={form.ownership.authorizationType} onChange={(event) => update('ownership', 'authorizationType', event.target.value)} />{fileField('AUTHORIZATION_DOCUMENT', 'Authorization Document', true)}</div>}
            <div className="rounded-xl border border-slate-200 p-4"><div className="flex items-center justify-between gap-3"><div><h3 className="font-semibold">Ultimate Beneficial Owners</h3><p className="text-xs text-slate-dim">Add applicable owners for companies, partnerships, or other risk-reviewed businesses.</p></div><Button type="button" variant="secondary" size="sm" onClick={addBeneficialOwner}>Add owner</Button></div>{form.ownership.beneficialOwners.map((owner, index) => <div key={`${index}-${owner.id ?? 'new'}`} className="mt-3 grid gap-2 md:grid-cols-[1fr_180px_auto]"><Input label={index === 0 ? 'Full Name' : ''} value={owner.fullName} onChange={(event) => updateBeneficialOwner(index, 'fullName', event.target.value)} /><Input label={index === 0 ? 'Ownership %' : ''} type="number" min="0.01" max="100" step="0.01" value={owner.ownershipPercentage} onChange={(event) => updateBeneficialOwner(index, 'ownershipPercentage', event.target.value)} /><Button type="button" variant="ghost" size="sm" onClick={() => removeBeneficialOwner(index)}>Remove</Button></div>)}</div>
          </section>
        )}

        {activeStep === 4 && (
          <section className="space-y-4">
            <p className="text-sm text-slate-muted">Identifiers support review but do not prove verification by themselves. Upload evidence through private storage; every document receives a review status.</p>
            <div className="grid gap-3 md:grid-cols-2"><Select label="Government ID Type" required value={form.compliance.governmentIdType} onChange={(event) => update('compliance', 'governmentIdType', event.target.value)}><option value="">Select ID type</option><option>Philippine Passport</option><option>Driver&apos;s License</option><option>UMID</option><option>National ID</option><option>Other Government ID</option></Select><Input label="Government ID Number" required value={form.compliance.governmentIdNumber} onChange={(event) => update('compliance', 'governmentIdNumber', event.target.value)} helper={form.compliance.governmentIdNumberMasked ? `Saved securely as ${form.compliance.governmentIdNumberMasked}; leave blank to keep it.` : undefined} /></div>
            <div className="grid gap-3 md:grid-cols-2"><Select label="Business Registration Type" required value={form.compliance.registrationType} onChange={(event) => update('compliance', 'registrationType', event.target.value)}><option value="">Select registration type</option><option>DTI</option><option>SEC</option><option>CDA</option><option>Local Business Permit</option><option>Other</option></Select><Input label="Registration Number" required value={form.compliance.registrationNumber} onChange={(event) => update('compliance', 'registrationNumber', event.target.value)} helper={form.compliance.registrationNumberMasked ? `Saved securely as ${form.compliance.registrationNumberMasked}; leave blank to keep it.` : undefined} /></div>
            <div className="grid gap-3 md:grid-cols-2"><Input label="TIN" value={form.compliance.taxIdentificationNumber} onChange={(event) => update('compliance', 'taxIdentificationNumber', event.target.value)} helper={form.compliance.taxIdentificationNumberMasked ? `Saved securely as ${form.compliance.taxIdentificationNumberMasked}; leave blank to keep it.` : 'Required where applicable.'} /><label className="flex items-center gap-2 self-end pb-2 text-sm text-slate-muted"><input type="checkbox" checked={form.compliance.taxNotApplicable} onChange={(event) => update('compliance', 'taxNotApplicable', event.target.checked)} /> Tax information is not applicable</label></div>
            <Select label="Proof of Business Address Type" required value={form.compliance.proofOfAddressType} onChange={(event) => update('compliance', 'proofOfAddressType', event.target.value)}><option value="">Select proof type</option><option>Utility Bill</option><option>Business Permit</option><option>Lease Document</option><option>Other Approved Proof</option></Select>
            <div className="grid gap-3 md:grid-cols-2">{fileField('GOVERNMENT_ID_FRONT', 'Government ID — Front', true)}{fileField('GOVERNMENT_ID_BACK', 'Government ID — Back, when applicable')}{fileField('BUSINESS_REGISTRATION', 'Business Registration Certificate / Document')}{fileField('PROOF_OF_ADDRESS', 'Proof of Business Address', true)}{fileField('SELFIE_LIVENESS', 'Selfie / Liveness, if requested')}{fileField('TAX_DOCUMENT', 'Tax Document, when applicable')}</div>
          </section>
        )}

        {activeStep === 5 && (
          <section className="space-y-4">
            <p className="text-sm text-slate-muted">Choose a structured payout method. TrustNest stores only what is needed to identify and verify the account; never enter a banking password, PIN, OTP, or authentication secret.</p>
            <div className="rounded-xl border border-violet-200 bg-violet-50 px-4 py-3 text-sm text-violet-800"><strong>Marketplace currency: PHP.</strong> Currency is fixed by TrustNest for this Davao City deployment. There is no currency selection.</div>
            <Select label="Payout Method" required value={form.payout.method} onChange={(event) => update('payout', 'method', event.target.value)}><option value="">Select payout method</option><option value="BANK_ACCOUNT">Bank Account</option></Select>
            <div className="grid gap-3 md:grid-cols-2"><Input label="Account Holder Name" required value={form.payout.accountHolderName} onChange={(event) => update('payout', 'accountHolderName', event.target.value)} /><Input label="Bank Name" required value={form.payout.provider} onChange={(event) => update('payout', 'provider', event.target.value)} /></div>
            <Input label="Bank Account Number" required value={form.payout.accountIdentifier} onChange={(event) => update('payout', 'accountIdentifier', event.target.value)} helper={form.payout.accountIdentifierMasked ? `Saved securely as ${form.payout.accountIdentifierMasked}; leave blank to keep it.` : 'Stored encrypted and masked after saving. Verification is separate from business verification.'} />
            <span className={`inline-block rounded-full border px-3 py-1 text-xs font-semibold ${statusClass(stepStatus[5])}`}>Payout status: {statusLabel(stepStatus[5])}</span>
          </section>
        )}

        <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-5">
          <Button type="button" variant="ghost" disabled={activeStep <= 1 || saving} onClick={() => { const prev = Math.max(1, activeStep - 1); setActiveStep(prev); navigate(`/seller/onboarding?step=${prev}`, { replace: true }); }}>Back</Button>
          <div className="flex flex-wrap gap-2"><Button type="button" variant="secondary" loading={saving} onClick={() => saveStep(activeStep)}>Save Progress</Button>{activeStep < 5 ? <Button type="button" loading={saving} onClick={next}>Next</Button> : <Button type="button" loading={saving} onClick={submit}>Submit for Review</Button>}</div>
        </div>
        <p className="mt-4 text-xs text-slate-dim">Completing the form does not automatically activate selling. The backend activates the seller only after business, ownership, compliance, and payout requirements are verified.</p>
      </article>
    </div>
  );
}
