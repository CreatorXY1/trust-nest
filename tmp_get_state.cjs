const crypto = require('crypto');
const Redis = require('ioredis');

const BASE = 'http://localhost:4000';
const EMAIL = 'trustnest.synthetic.seller.20260917@gmail.com';
const PASSWORD = 'StrongPass!2026';
const REDIS_URL = 'rediss://default:gQAAAAAAAbdaAAIgcDI2ZGExMmIyNTRjZmQ0ODViODU5OGMyZmQyMjY0ODY2MQ@relative-ghost-112474.upstash.io:6379';

async function request(path, init = {}) {
    const res = await fetch(BASE + path, init);
    const text = await res.text();
    let body;
    try { body = JSON.parse(text); } catch { body = text; }
    if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${path}: ${JSON.stringify(body)}`);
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

(async () => {
    const loginReq = await request('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: EMAIL, password: PASSWORD, portal: 'seller' }),
    });
    const otp = await findOtp(loginReq.otpSessionId);
    const verify = await request('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ otpSessionId: loginReq.otpSessionId, code: otp }),
    });
    const token = verify.token;
    const state = await request('/api/seller/onboarding', {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
    });
    console.log(JSON.stringify(state, null, 2));
})().catch(err => {
    console.error(err.stack || err.message);
    process.exit(1);
});
