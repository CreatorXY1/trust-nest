const crypto = require('crypto');
const Redis = require('ioredis');

const BASE = 'http://localhost:4000';
const EMAIL = 'trustnest.synthetic.seller.20260917@gmail.com';
const PASSWORD = 'StrongPass!2026';
const REDIS_URL = 'rediss://default:gQAAAAAAAbdaAAIgcDI2ZGExMmIyNTRjZmQyMjY0ODY2MQ@relative-ghost-112474.upstash.io:6379';

async function request(path, init = {}) {
  const res = await fetch(BASE + path, init);
  const text = await res.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  if (!res.ok) {
    const detail = typeof body === 'string' ? body : JSON.stringify(body);
    throw new Error(`HTTP ${res.status} ${path}: ${detail}`);
  }
  return body;
}

async function findOtp(sessionId) {
  const r = new Redis(REDIS_URL, { lazyConnect: true });
  await r.connect();
  const raw = await r.get(`auth:otp:session:${sessionId}`);
  await r.quit();
  if (!raw) throw new Error(`No OTP session found for ${sessionId}`);
  const session = JSON.parse(raw);
  const target = session.otpHash;
  for (let i = 0; i < 1000000; i++) {
    const code = String(i).padStart(6, '0');
    const hash = crypto.createHash('sha256').update(code).digest('hex');
    if (hash === target) return code;
  }
  throw new Error('OTP not found');
}

async function uploadDocument(token, type, fileName) {
  const pdf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF');
  const form = new FormData();
  const file = new File([pdf], fileName, { type: 'application/pdf' });
  form.append('file', file, fileName);
  form.append('documentType', type);
  const res = await fetch(BASE + '/api/seller/onboarding/documents', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  const text = await res.text();
  let body;
  try { body = JSON.parse(text); } catch { body = text; }
  if (!res.ok) throw new Error(`upload ${type} failed: ${JSON.stringify(body)}`);
  return body;
}

(async () => {
  let token = null;
  try {
    const loginAttempt = await request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: EMAIL, password: PASSWORD, portal: 'seller' }),
    });
    if (loginAttempt.otpRequired) {
      const otp = await findOtp(loginAttempt.otpSessionId);
      const verified = await request('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ otpSessionId: loginAttempt.otpSessionId, code: otp }),
      });
      token = verified.token;
      console.log('LOGGED_IN_WITH_OTP', JSON.stringify({ user: verified.user, onboarding: verified.onboarding }));
    }
  } catch (error) {
    console.log('LOGIN_NOT_AVAILABLE', error.message);
    const reg = await request('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        accountType: 'business_seller',
        firstName: 'Synthetic',
        middleName: 'Test',
        lastName: 'Seller',
        email: EMAIL,
        phone: '+639123456789',
        password: PASSWORD,
        confirmPassword: PASSWORD,
        portal: 'seller',
      }),
    });
    const otp = await findOtp(reg.otpSessionId);
    const verified = await request('/api/auth/verify-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ otpSessionId: reg.otpSessionId, code: otp }),
    });
    token = verified.token;
    console.log('REGISTERED_AND_VERIFIED', JSON.stringify({ user: verified.user, onboarding: verified.onboarding }));
  }

  if (!token) throw new Error('Unable to obtain seller session token.');

  const emailRequest = await request('/api/auth/email-verification/request', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  console.log('EMAIL_VERIFICATION_REQUEST', JSON.stringify(emailRequest));

  const verificationUrl = emailRequest.verificationUrl;
  if (!verificationUrl) throw new Error('No verificationUrl returned; email verification link is not available in this environment.');
  const parsed = new URL(verificationUrl);
  const tokenParam = parsed.searchParams.get('token');
  if (!tokenParam) throw new Error('Email verification token not found in URL.');
  const verifiedEmail = await request('/api/auth/email-verification/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: tokenParam }),
  });
  console.log('EMAIL_VERIFIED', JSON.stringify(verifiedEmail));

  const step2 = await request('/api/seller/onboarding', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      step: 2,
      businessType: 'SOLE_PROPRIETOR',
      legalBusinessName: 'Synthetic Test Seller Enterprise',
      storeBrandName: 'Synthetic Test Store',
      businessAddress: '123 Davao City Test Street',
      barangay: 'Poblacion',
      city: 'Davao City',
      region: 'Davao del Sur',
      postalCode: '8000',
      country: 'Philippines',
      businessContactNumber: '+639123456789',
      businessEmail: 'synthetic@test.example',
      websiteSocial: '@syntheticteststore',
      version: 0,
    }),
  });
  console.log('STEP2', JSON.stringify(step2));

  const step3 = await request('/api/seller/onboarding', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      step: 3,
      isOwner: true,
      role: 'OWNER',
      ownerRepresentativeName: 'Synthetic Test Seller',
      ownerIdNumber: '123456789012',
      contactNumber: '+639123456789',
      beneficialOwners: [{ fullName: 'Synthetic Test Seller', ownershipPercentage: 100 }],
      version: step2.onboarding?.version ?? 0,
    }),
  });
  console.log('STEP3', JSON.stringify(step3));

  await uploadDocument(token, 'GOVERNMENT_ID_FRONT', 'gov-id-front.pdf');
  await uploadDocument(token, 'BUSINESS_REGISTRATION', 'business-registration.pdf');
  await uploadDocument(token, 'PROOF_OF_ADDRESS', 'proof-address.pdf');

  const step4 = await request('/api/seller/onboarding', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      step: 4,
      governmentIdType: 'National ID',
      governmentIdNumber: '123456789012',
      registrationType: 'DTI',
      registrationNumber: 'DTI-TEST-2026-001',
      taxNotApplicable: true,
      proofOfAddressType: 'Utility Bill',
      version: step3.onboarding?.version ?? 0,
    }),
  });
  console.log('STEP4', JSON.stringify(step4));

  const step5 = await request('/api/seller/onboarding', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      step: 5,
      method: 'BANK_ACCOUNT',
      accountHolderName: 'Synthetic Test Seller',
      provider: 'BDO',
      accountIdentifier: '1234567890',
      currency: 'PHP',
      version: step4.onboarding?.version ?? 0,
    }),
  });
  console.log('STEP5', JSON.stringify(step5));

  const submitted = await request('/api/seller/onboarding/submit', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  console.log('SUBMITTED', JSON.stringify(submitted));

  const loginResponse = await request('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD, portal: 'seller' }),
  });
  console.log('LOGIN_REQUEST', JSON.stringify(loginResponse));

  const loginOtp = await findOtp(loginResponse.otpSessionId);
  const loginVerified = await request('/api/auth/verify-otp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ otpSessionId: loginResponse.otpSessionId, code: loginOtp }),
  });
  console.log('LOGIN_VERIFIED', JSON.stringify({
    token: !!loginVerified.token,
    user: loginVerified.user,
    onboarding: loginVerified.onboarding,
    canSell: loginVerified.canSell,
    sellerCanSell: loginVerified.sellerCanSell,
  }));
})();
