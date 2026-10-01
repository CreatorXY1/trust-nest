'use strict';
require('dotenv').config();
const { spawn } = require('node:child_process');
const TEST = process.env.TEST_DATABASE_URL; // postgresql://trustnest_test:...
const env = { ...process.env, DATABASE_URL: TEST, RELEASE_DATABASE_URL: TEST, REDIS_URL: 'redis://localhost:6479', STARTUP_DB_MODE: 'verify', PORT: '40199' };
const child = spawn(process.execPath, ['server.cjs'], { cwd: process.cwd(), env, stdio: ['ignore','pipe','pipe'] });
let out = '';
child.stdout.on('data', c => { out += c; const s = c.toString(); process.stdout.write('OUT:'+s); });
child.stderr.on('data', c => { out += c; const s = c.toString(); process.stderr.write('ERR:'+s); });
child.on('exit', (code, signal) => { console.log('EXIT', code, signal); console.log('BUFFERED:', JSON.stringify(out.slice(-2000))); process.exit(0); });
setTimeout(() => {
  fetch('http://127.0.0.1:40199/api/health').then(r=>r.text()).then(b=>{ console.log('HEALTH', b.slice(0,200)); }).catch(e=>console.log('HEALTH_ERR', e.message));
  setTimeout(() => { child.kill('SIGKILL'); }, 2000);
}, 8000);