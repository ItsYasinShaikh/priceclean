import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // pdfjs-dist ships a large worker; keep it as its own long-lived asset.
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 1400,
  },
});
