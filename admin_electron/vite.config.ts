import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'dev-csp-adjust',
      transformIndexHtml(html, ctx) {
        if (ctx.server) {
          return html.replace(
            /<meta\s+http-equiv="Content-Security-Policy"[^>]*>/i,
            '<meta http-equiv="Content-Security-Policy" content="default-src \'self\' http://localhost:5174; script-src \'self\' \'unsafe-inline\' \'unsafe-eval\' http://localhost:5174; style-src \'self\' \'unsafe-inline\' http://localhost:5174; connect-src \'self\' ws://localhost:5174 http://localhost:5174 ws://127.0.0.1:5174 http://127.0.0.1:5174; img-src \'self\' https://d3p3zgauwny08l.cloudfront.net;" />'
          );
        }
        return html;
      },
    },
  ],
  root: path.resolve(__dirname, 'renderer'),
  base: './',
  server: {
    port: 5174,
    strictPort: true,
  },
  build: {
    outDir: path.resolve(__dirname, 'dist/renderer'),
    emptyOutDir: true,
  },
});
