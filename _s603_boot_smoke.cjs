'use strict';
// S6-03 rehearsal harness (temporary): boot server.cjs, observe the startup release
// verification outcome, probe /api/health if it starts serving, then exit.
const { spawn } = require('node:child_process');

const port = process.env.PORT || '10000';
const child = spawn(process.execPath, ['server.cjs'], { env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
let out = '';
child.stdout.on('data', (chunk) => { out += chunk; });
child.stderr.on('data', (chunk) => { out += chunk; });
let finished = false;
const finish = (reason) => {
    if (finished) return;
    finished = true;
    console.log(`SMOKE_RESULT ${reason}`);
    const interesting = out.split(/\r?\n/).filter((line) => /ReleaseBoundary|verification|Database startup mode|TrustNest API running|Database:/.test(line));
    for (const line of interesting) console.log(`SMOKE_LOG ${line.trim()}`);
    child.kill('SIGKILL');
    setTimeout(() => process.exit(0), 250);
};
child.on('exit', (code) => finish(`exit ${code}`));
setTimeout(async () => {
    try {
        const response = await fetch(`http://127.0.0.1:${port}/api/health`);
        const body = await response.text();
        console.log(`SMOKE_HEALTH ${response.status} ${body.slice(0, 200)}`);
    } catch (error) {
        console.log(`SMOKE_HEALTH error ${error.message}`);
    }
    finish('still-running');
}, 9000);
