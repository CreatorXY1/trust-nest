'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const result = spawnSync('git', ['ls-files', '-z'], { cwd: root });
if (result.status !== 0) throw new Error('Unable to enumerate tracked files for secret scan.');

const candidates = String(result.stdout)
    .split('\0')
    .filter(Boolean)
    .filter((file) => !/^\.env(?:\.|$)/i.test(file) || file.toLowerCase() === '.env.example')
    .filter((file) => !/(^|\/)(node_modules|coverage|dist|build)(\/|$)/i.test(file));

const patterns = [
    { name: 'private key material', pattern: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
    { name: 'live Stripe secret', pattern: /\bsk_live_[A-Za-z0-9]{12,}\b/ },
    { name: 'Stripe webhook secret', pattern: /\bwhsec_[A-Za-z0-9]{16,}\b/ },
    { name: 'AWS access key', pattern: /\bAKIA[0-9A-Z]{16}\b/ },
];
const findings = [];

for (const relative of candidates) {
    const absolute = path.join(root, relative);
    if (!fs.existsSync(absolute) || !fs.statSync(absolute).isFile()) continue;
    const content = fs.readFileSync(absolute, 'utf8');
    for (const entry of patterns) {
        if (entry.pattern.test(content)) findings.push(`${relative}: ${entry.name}`);
    }
}

if (findings.length) {
    console.error('Tracked-file secret scan failed:');
    findings.forEach((finding) => console.error(`- ${finding}`));
    process.exitCode = 1;
} else {
    console.log(`Tracked-file secret scan passed (${candidates.length} files inspected; secret values were not printed).`);
}
