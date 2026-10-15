import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // 5187 / 4187 (preview, in package.json) / 8791 (preview:worker). The
  // siblings hold 5183–5186, 4183–4186 and 8787–8790, and `strictPort` turns a
  // collision into a refusal to start rather than a silent hop to a port that
  // is serving a different tool.
  server: { port: 5187, strictPort: true },
  preview: { port: 4187, strictPort: true },
  build: { target: 'es2022', sourcemap: true },
});
