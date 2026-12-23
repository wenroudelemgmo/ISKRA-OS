import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  plugins: [react()],
  publicDir: 'assets',
  resolve: {
    alias: {
      '@engine': path.resolve(__dirname, 'src/engine'),
      '@client': path.resolve(__dirname, 'src/client'),
      '@data': path.resolve(__dirname, 'data')
    }
  },
  server: {
    port: 5173,
    strictPort: false
  }
});
