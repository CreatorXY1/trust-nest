'use strict';

const esbuild = require('esbuild');
const path = require('path');
const fs = require('fs');
const { execSync } = require('child_process');

const rootDir = path.resolve(__dirname, '..');
const distDir = path.resolve(rootDir, 'dist');

console.log('[Build] Cleaning output directory:', distDir);
if (fs.existsSync(distDir)) {
  fs.rmSync(distDir, { recursive: true, force: true });
}
fs.mkdirSync(path.join(distDir, 'main'), { recursive: true });
fs.mkdirSync(path.join(distDir, 'preload'), { recursive: true });

// 1. Bundle Main Process
console.log('[Build] Bundling Main process...');
esbuild.buildSync({
  entryPoints: [path.join(rootDir, 'main/index.ts')],
  outfile: path.join(distDir, 'main/index.cjs'),
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  external: ['electron'],
  sourcemap: true,
  logLevel: 'info',
});

// 2. Bundle Preload Script
console.log('[Build] Bundling Preload script...');
esbuild.buildSync({
  entryPoints: [path.join(rootDir, 'preload/index.ts')],
  outfile: path.join(distDir, 'preload/index.cjs'),
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  external: ['electron'],
  sourcemap: true,
  logLevel: 'info',
});

// 3. Bundle React Renderer with Vite
console.log('[Build] Bundling React Renderer with Vite...');
const viteConfigPath = path.join(rootDir, 'vite.config.ts');
const viteBin = path.resolve(rootDir, '../node_modules/vite/bin/vite.js');
execSync(`node "${viteBin}" build --config "${viteConfigPath}"`, {
  cwd: path.resolve(rootDir, '..'),
  stdio: 'inherit',
});

console.log('[Build] ✓ Electron Admin System Shell build complete!');
