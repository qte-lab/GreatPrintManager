import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Plain Vite config for the browser app: `npm run dev` / `npm run build`.
export default defineConfig({
  plugins: [react()],
  build: {
    target: 'es2021',
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
  },
});
