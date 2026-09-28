'use strict';

const esbuild = require('esbuild');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const rootDir = __dirname;
const distDir = path.join(rootDir, 'dist');

// Pre-build main and preload for development
esbuild.buildSync({
  entryPoints: [path.join(rootDir, 'main/index.ts')],
  outfile: path.join(distDir, 'main/index.cjs'),
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  external: ['electron'],
  sourcemap: 'inline',
});

esbuild.buildSync({
  entryPoints: [path.join(rootDir, 'preload/index.ts')],
  outfile: path.join(distDir, 'preload/index.cjs'),
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  external: ['electron'],
  sourcemap: 'inline',
});

function waitForVite(url, timeoutMs = 15000) {
  const start = Date.now();
  return new Promise((resolve) => {
    function tryConnect() {
      const req = http.get(url, (res) => {
        res.resume();
        resolve();
      });
      req.on('error', () => {
        if (Date.now() - start > timeoutMs) {
          console.warn('[dev-runner] Vite server wait timed out, launching Electron anyway...');
          resolve();
        } else {
          setTimeout(tryConnect, 150);
        }
      });
    }
    tryConnect();
  });
}

async function start() {
  await waitForVite('http://localhost:5174');

  // Resolve electron executable path whether run under Node or Electron
  const electron = require('electron');
  const electronPath = typeof electron === 'string' ? electron : process.execPath;

  const electronProcess = spawn(
    electronPath,
    [path.join(distDir, 'main/index.cjs')],
    {
      env: {
        ...process.env,
        NODE_ENV: 'development',
        ELECTRON_RENDERER_URL: 'http://localhost:5174',
      },
      stdio: 'inherit',
    }
  );

  electronProcess.on('close', (code) => {
    process.exit(code || 0);
  });
}

start();
