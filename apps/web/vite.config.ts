import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const proxy = { '/api': 'http://127.0.0.1:8000' };
const productionHeaders = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
};

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1', port: 5173, strictPort: true, proxy,
    fs: { strict: true, allow: ['.'], deny: ['.env', '.env.*', '*.{crt,pem,key}', '**/.git/**', '**/data/local/**', '**/experiments/runtime/**', '**/*.sqlite*', '**/*.jsonl'] },
  },
  preview: {
    host: '127.0.0.1', port: 5173, strictPort: true, proxy,
    headers: productionHeaders,
  },
  build: {
    sourcemap: false,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'legacy-deck', test: /node_modules[\\/]@deck\.gl[\\/]/, priority: 2 },
            { name: 'legacy-gpu', test: /node_modules[\\/]@luma\.gl[\\/]/, priority: 2 },
            { name: 'legacy-loaders', test: /node_modules[\\/]@loaders\.gl[\\/]/, priority: 2 },
          ],
        },
      },
    },
  },
});
