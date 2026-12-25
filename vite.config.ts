import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    // `vite` does not run api/, so local pages use the published API.
    proxy: {
      '/api': { target: 'https://international-ai-translator-app-ash.vercel.app', changeOrigin: true },
    },
  },
});
