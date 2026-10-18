import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: 'jsdom',
    include: ['admin_electron/tests/**/*.{test,spec}.{ts,tsx}'],
    fileParallelism: false,
    maxWorkers: 1,
    minWorkers: 1,
    forks: {
      execArgv: ['--max-old-space-size=4096'],
    },
    setupFiles: [],
  },
  resolve: {
    alias: {
      '@shared': path.resolve(__dirname, 'shared'),
      '@main': path.resolve(__dirname, 'main'),
      '@preload': path.resolve(__dirname, 'preload'),
      '@renderer': path.resolve(__dirname, 'renderer'),
    },
  },
});
