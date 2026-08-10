'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const requiredArtifacts = [path.join(root, 'dist', 'index.html'), path.join(root, 'Dockerfile'), path.join(root, 'render.yaml')];
const missing = requiredArtifacts.filter((file) => !fs.existsSync(file));
if (missing.length) {
    console.error(`Production build verification failed: missing ${missing.map((file) => path.relative(root, file)).join(', ')}`);
    process.exit(1);
}

const syntaxTargets = [
    'server.cjs',
    ...fs.readdirSync(path.join(root, 'backend'), { recursive: true })
        .filter((file) => file.endsWith('.cjs'))
        .map((file) => path.join('backend', file)),
    ...fs.readdirSync(path.join(root, 'scripts'), { recursive: true })
        .filter((file) => file.endsWith('.cjs'))
        .map((file) => path.join('scripts', file)),
];

for (const relative of syntaxTargets) {
    const result = spawnSync(process.execPath, ['--check', path.join(root, relative)], { encoding: 'utf8' });
    if (result.status !== 0) {
        console.error(`Syntax verification failed: ${relative}`);
        process.stderr.write(result.stderr || '');
        process.exit(1);
    }
}

console.log(`Production build verified: dist/index.html present and ${syntaxTargets.length} CommonJS files passed syntax checks.`);
