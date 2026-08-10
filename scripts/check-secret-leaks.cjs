'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const DEFAULT_ROOT = path.resolve(__dirname, '..');
const PLACEHOLDER_PATTERN = /^(?:<[^>\r\n]+>|\$\{[^}\r\n]+\}|\.\.\.|-|(?:your|replace|change|insert|set|example|demo|test|fake|dummy|mock|placeholder|redacted)[a-z0-9_:-]*(?:\s+.*)?)$/i;
const ENV_REFERENCE_PATTERN = /^[A-Z][A-Z0-9_]*$/;

const EXISTING_PATTERNS = [
    { name: 'private key material', pattern: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
    { name: 'live Stripe secret', pattern: /\bsk_live_[A-Za-z0-9]{12,}\b/ },
    { name: 'Stripe webhook secret', pattern: /\bwhsec_[A-Za-z0-9]{16,}\b/ },
    { name: 'AWS access key', pattern: /\bAKIA[0-9A-Z]{16}\b/ },
];

const GOOGLE_OAUTH_SECRET_PATTERN = /\bGOCSPX-[A-Za-z0-9_-]{20,}\b/;
const GOOGLE_CLIENT_SECRET_ASSIGNMENT_PATTERN = /\bGOOGLE_CLIENT_SECRET\b\s*[:=]\s*([`'\"]?)([A-Za-z0-9][A-Za-z0-9_~+/=-]{15,})\1/;

function isPlaceholder(value) {
    const normalized = value.trim();
    return ENV_REFERENCE_PATTERN.test(normalized) || PLACEHOLDER_PATTERN.test(normalized);
}

function scanContent(content, relative = '<content>') {
    const findings = [];
    const seen = new Set();
    const lines = content.split(/\r?\n/);

    const addFinding = (line, name) => {
        const key = `${line}:${name}`;
        if (seen.has(key)) return;
        seen.add(key);
        findings.push({ file: relative, line, name });
    };

    lines.forEach((text, index) => {
        const line = index + 1;
        EXISTING_PATTERNS.forEach((entry) => {
            if (entry.pattern.test(text)) addFinding(line, entry.name);
        });

        if (GOOGLE_OAUTH_SECRET_PATTERN.test(text)) {
            addFinding(line, 'Google OAuth client secret');
        }

        const assignment = text.match(GOOGLE_CLIENT_SECRET_ASSIGNMENT_PATTERN);
        if (assignment && !isPlaceholder(assignment[2])) {
            addFinding(line, 'Google OAuth client secret');
        }
    });

    return findings;
}

function getTrackedFiles(root) {
    const result = spawnSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' });
    if (result.status !== 0) throw new Error('Unable to enumerate tracked files for secret scan.');

    return result.stdout
        .split('\0')
        .filter(Boolean)
        .filter((file) => !/(^|[\\/])node_modules([\\/]|$)/i.test(file));
}

function scanTrackedFiles(root = DEFAULT_ROOT) {
    const candidates = getTrackedFiles(root);
    const findings = [];

    for (const relative of candidates) {
        const absolute = path.join(root, relative);
        if (!fs.existsSync(absolute) || !fs.statSync(absolute).isFile()) continue;
        findings.push(...scanContent(fs.readFileSync(absolute, 'utf8'), relative));
    }

    return { candidates, findings };
}

function runScan(root = DEFAULT_ROOT, output = console) {
    const { candidates, findings } = scanTrackedFiles(root);

    if (findings.length) {
        output.error('Tracked-file secret scan failed:');
        findings.forEach((finding) => output.error(`- ${finding.file}:${finding.line}: ${finding.name}`));
        return 1;
    }

    output.log(`Tracked-file secret scan passed (${candidates.length} files inspected; secret values were not printed).`);
    return 0;
}

if (require.main === module) {
    const rootArgument = process.argv[2] === '--root' ? process.argv[3] : undefined;
    if (process.argv.length > 3 && process.argv[2] !== '--root') {
        console.error('Usage: node scripts/check-secret-leaks.cjs [--root <git-root>]');
        process.exitCode = 2;
    } else if (process.argv[2] === '--root' && !rootArgument) {
        console.error('Usage: node scripts/check-secret-leaks.cjs [--root <git-root>]');
        process.exitCode = 2;
    } else {
        try {
            process.exitCode = runScan(rootArgument ? path.resolve(rootArgument) : DEFAULT_ROOT);
        } catch (error) {
            console.error(error.message);
            process.exitCode = 2;
        }
    }
}

module.exports = {
    EXISTING_PATTERNS,
    GOOGLE_CLIENT_SECRET_ASSIGNMENT_PATTERN,
    GOOGLE_OAUTH_SECRET_PATTERN,
    isPlaceholder,
    runScan,
    scanContent,
    scanTrackedFiles,
};
