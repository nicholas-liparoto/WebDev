import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from "path"

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Vitest covers src/ and scripts/; test/ uses Node's built-in runner (node --test)
  test: {
    include: ["src/**/*.test.{js,jsx}", "scripts/**/*.test.mjs"],
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
})