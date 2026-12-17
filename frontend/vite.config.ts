import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwind()],
  server: {
    proxy: Object.fromEntries(['/api', '/on-tap-hsk1.html', '/audio', '/vendor', '/frontend/src'].map(path => [path, 'http://127.0.0.1:3000'])),
  },
});
