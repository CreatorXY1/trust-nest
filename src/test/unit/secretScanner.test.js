import { createRequire } from 'node:module';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const {
    runScan,
    scanContent,
    scanTrackedFiles,
} = require('../../../scripts/check-secret-leaks.cjs');

const makeSynthetic = (...parts) => parts.join('');

describe('tracked-file secret scanner', () => {
    test('continues detecting the existing supported secret categories', () => {
        const content = [
            makeSynthetic('-----BEGIN RSA ', 'PRIVATE KEY-----'),
            makeSynthetic('sk_', 'live_', 'SyntheticStripeSecret1234'),
            makeSynthetic('whsec_', 'SyntheticWebhookSecret123456'),
            makeSynthetic('AKIA', '1234567890ABCDEF'),
        ].join('\n');

        expect(scanContent(content).map(({ name }) => name)).toEqual(expect.arrayContaining([
            'private key material',
            'live Stripe secret',
            'Stripe webhook secret',
            'AWS access key',
        ]));
    });

    test('detects Google OAuth client-secret-shaped values without depending on a filename', () => {
        const prefixedSecret = makeSynthetic('GOCSPX-', 'SyntheticGoogleSecret1234567890');
        const contextualSecret = makeSynthetic('SyntheticUnprefixedGoogleSecret123456');
        const findings = scanContent([
            `example.txt: ${prefixedSecret}`,
            `GOOGLE_CLIENT_SECRET="${contextualSecret}"`,
        ].join('\n'), 'example.txt');

        expect(findings).toHaveLength(2);
        expect(findings.every(({ name }) => name === 'Google OAuth client secret')).toBe(true);
    });

    test('does not flag clearly fake Google OAuth placeholders', () => {
        const content = [
            'GOOGLE_CLIENT_SECRET=YOUR_GOOGLE_CLIENT_SECRET',
            'GOOGLE_CLIENT_SECRET=<your production client secret>',
            'GOOGLE_CLIENT_SECRET=<REDACTED>',
            'GOOGLE_CLIENT_SECRET=${GOOGLE_CLIENT_SECRET}',
            'GOOGLE_CLIENT_SECRET=your-production-client-secret',
        ].join('\n');

        expect(scanContent(content)).toEqual([]);
    });

    test('does not flag client IDs, OAuth documentation, URLs, or ordinary configuration', () => {
        const googleClientId = makeSynthetic('119525369742-', 'syntheticclientid.apps.googleusercontent.com');
        const content = [
            `GOOGLE_CLIENT_ID=${googleClientId}`,
            'Google OAuth uses GOOGLE_CLIENT_SECRET from the environment.',
            'https://accounts.google.com/o/oauth2/v2/auth',
            'SERVER_URL=https://trustnest.example.test',
            'OAUTH_SCOPES=openid profile email',
        ].join('\n');

        expect(scanContent(content)).toEqual([]);
    });

    test('fails with a non-zero exit code without printing secret values', () => {
        const root = mkdtempSync(path.join(tmpdir(), 'trustnest-secret-scan-'));
        const secret = makeSynthetic('GOCSPX-', 'SyntheticCliSecret1234567890');
        try {
            execFileSync('git', ['init', '--quiet'], { cwd: root });
            writeFileSync(path.join(root, 'fixture.txt'), secret, 'utf8');
            execFileSync('git', ['add', 'fixture.txt'], { cwd: root });

            const result = spawnSync(process.execPath, [
                path.resolve('scripts/check-secret-leaks.cjs'),
                '--root',
                root,
            ], { encoding: 'utf8' });
            const output = `${result.stdout}${result.stderr}`;

            expect(result.status).toBe(1);
            expect(output).toContain('Google OAuth client secret');
            expect(output).not.toContain(secret);
        } finally {
            rmSync(root, { recursive: true, force: true });
        }
    });

    test('clean tracked repositories pass the scanner', () => {
        const result = scanTrackedFiles(path.resolve('.'));
        expect(result.findings).toEqual([]);

        const messages = [];
        expect(runScan(path.resolve('.'), {
            log: (message) => messages.push(message),
            error: (message) => messages.push(message),
        })).toBe(0);
        expect(messages.join('\n')).toContain('secret values were not printed');
    });
});
