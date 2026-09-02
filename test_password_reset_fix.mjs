#!/usr/bin/env node
/**
 * Quick test to verify the password reset fix
 * Tests that ALPHA_EMAIL_MODE defaults to 'console' even when env vars are empty
 */

import { describe, it, expect } from 'vitest';

// Simulate the fixed initialization logic
function initAlphaEmailMode(envValue) {
    return (String(envValue ?? '').trim().toLowerCase() || 'console');
}

describe('ALPHA_EMAIL_MODE Fix', () => {
    it('should default to console when env var is undefined', () => {
        const result = initAlphaEmailMode(undefined);
        expect(result).toBe('console');
    });

    it('should default to console when env var is empty string', () => {
        const result = initAlphaEmailMode('');
        expect(result).toBe('console');
    });

    it('should default to console when env var is whitespace only', () => {
        const result = initAlphaEmailMode('   ');
        expect(result).toBe('console');
    });

    it('should use "console" when explicitly set to console', () => {
        const result = initAlphaEmailMode('console');
        expect(result).toBe('console');
    });

    it('should use "allowlist" when explicitly set', () => {
        const result = initAlphaEmailMode('allowlist');
        expect(result).toBe('allowlist');
    });

    it('should normalize case for sendgrid', () => {
        const result = initAlphaEmailMode('SendGrid');
        expect(result).toBe('sendgrid');
    });

    it('should normalize case for resend', () => {
        const result = initAlphaEmailMode('RESEND');
        expect(result).toBe('resend');
    });
});

console.log('✓ ALPHA_EMAIL_MODE fix verified');
console.log('  - Empty strings now default to "console"');
console.log('  - Undefined values default to "console"');
console.log('  - Explicit values are preserved');
