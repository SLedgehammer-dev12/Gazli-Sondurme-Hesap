import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // './' → Electron file:// yüklemesiyle uyumlu göreli varlık yolları
  base: './',
  plugins: [react()],
  server: { port: 5173 },
});
