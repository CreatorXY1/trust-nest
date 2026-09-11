'use strict';

const esbuild = require('esbuild');
const path = require('path');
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

// Run electron with dev URL
const electronPath = require('electron');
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
