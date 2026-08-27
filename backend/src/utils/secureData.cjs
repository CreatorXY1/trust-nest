'use strict';

const crypto = require('crypto');

function createSensitiveDataCipher(secret) {
    const key = crypto.createHash('sha256').update(String(secret ?? '')).digest();

    function encrypt(value) {
        const plaintext = String(value ?? '').trim();
        if (!plaintext) return null;
        const iv = crypto.randomBytes(12);
        const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
        const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
        return [iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), encrypted.toString('base64url')].join('.');
    }

    function decrypt(value) {
        if (!value) return null;
        const [ivValue, tagValue, encryptedValue] = String(value).split('.');
        if (!ivValue || !tagValue || !encryptedValue) return null;
        try {
            const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivValue, 'base64url'));
            decipher.setAuthTag(Buffer.from(tagValue, 'base64url'));
            return Buffer.concat([
                decipher.update(Buffer.from(encryptedValue, 'base64url')),
                decipher.final(),
            ]).toString('utf8');
        } catch {
            return null;
        }
    }

    return { encrypt, decrypt };
}

function maskIdentifier(value) {
    const normalized = String(value ?? '').trim();
    if (!normalized) return null;
    const suffix = normalized.slice(-4);
    return `${'*'.repeat(Math.max(0, Math.min(8, normalized.length - suffix.length)))}${suffix}`;
}

module.exports = { createSensitiveDataCipher, maskIdentifier };
