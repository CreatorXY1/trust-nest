'use strict';

const crypto = require('crypto');

const QR_TOKEN_VERSION = 1;
const MAX_QR_TOKEN_LENGTH = 4096;

function encode(value) {
    return Buffer.from(value).toString('base64url');
}

function decode(value) {
    return Buffer.from(value, 'base64url').toString('utf8');
}

function signBody(body, secret) {
    return crypto.createHmac('sha256', String(secret)).update(body).digest('base64url');
}

function createQrToken({ orderId, buyerId, secret, ttlSeconds = 3600, now = Date.now(), nonce }) {
    if (!orderId || !buyerId || !secret) throw new Error('QR token inputs are incomplete');

    const issuedAt = Math.floor(now / 1000);
    const payload = {
        v: QR_TOKEN_VERSION,
        orderId: String(orderId),
        buyerId: String(buyerId),
        nonce: nonce || crypto.randomBytes(32).toString('base64url'),
        iat: issuedAt,
        exp: issuedAt + Math.max(60, Number(ttlSeconds) || 3600),
    };
    const body = encode(JSON.stringify(payload));
    return `${body}.${signBody(body, secret)}`;
}

function verifyQrToken(token, { secret, now = Date.now(), clockSkewSeconds = 30 } = {}) {
    if (typeof token !== 'string' || token.length === 0 || token.length > MAX_QR_TOKEN_LENGTH || !secret) {
        throw new Error('Invalid QR payload');
    }

    const parts = token.split('.');
    if (parts.length !== 2 || !parts[0] || !parts[1]) throw new Error('Invalid QR payload');

    const [body, signature] = parts;
    const bodyBuffer = Buffer.from(body, 'base64url');
    const signatureBuffer = Buffer.from(signature, 'base64url');
    if (bodyBuffer.toString('base64url') !== body || signatureBuffer.toString('base64url') !== signature) {
        throw new Error('Invalid QR payload');
    }
    const expected = Buffer.from(signBody(body, secret), 'base64url');
    const actual = signatureBuffer;
    if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
        throw new Error('Invalid QR payload');
    }

    let payload;
    try {
        payload = JSON.parse(decode(body));
    } catch {
        throw new Error('Invalid QR payload');
    }

    const nowSeconds = Math.floor(now / 1000);
    if (
        payload?.v !== QR_TOKEN_VERSION
        || typeof payload.orderId !== 'string'
        || typeof payload.buyerId !== 'string'
        || typeof payload.nonce !== 'string'
        || !Number.isInteger(payload.iat)
        || !Number.isInteger(payload.exp)
        || payload.exp <= nowSeconds
        || payload.iat > nowSeconds + clockSkewSeconds
    ) {
        throw new Error('Expired or invalid QR payload');
    }

    return payload;
}

function hashQrToken(token) {
    return crypto.createHash('sha256').update(String(token)).digest('hex');
}

module.exports = {
    createQrToken,
    verifyQrToken,
    hashQrToken,
};
