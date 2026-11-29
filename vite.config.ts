/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { port: Number(process.env.VITE_DEV_PORT) || 5173 },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
  },
})
