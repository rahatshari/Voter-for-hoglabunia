import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// https://vitejs.dev/config/
export default defineConfig({
  base: './',
  plugins: [
    react(),
    tailwindcss(),
  ],
  optimizeDeps: {
    entries: ['index.html'],
  },
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
    hmr: false,
    ws: false,
    watch: {
      ignored: [
        '**/android/**',
        '**/docs/**',
        '**/dist/**',
        '**/villages/**',
        '**/public/villages/**',
        '**/public/assets/aistudio/**',
        '**/.playwright-cli/**',
      ],
    },
  },
});
