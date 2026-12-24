import { resolve } from "node:path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vitest/config"

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // Data lokal dan hasil uji bukan kode; perubahannya tidak perlu memuat
    // ulang halaman yang sedang dibuka.
    watch: {
      ignored: ["**/.baseforge*/**", "**/e2e/**", "**/test-results/**"],
    },
  },
  resolve: {
    alias: {
      "@": resolve(import.meta.dirname, "./src"),
    },
  },
  test: {
    include: ["src/**/*.test.ts"],
  },
})
