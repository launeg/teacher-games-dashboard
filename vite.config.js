import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Served from the domain root on Cloud Run. Set VITE_BASE to host under a sub-path.
  base: process.env.VITE_BASE ?? '/',
})
