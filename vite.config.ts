import { Agent } from "node:https"
import { resolve } from "node:path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vitest/config"

/** Diisi oleh scripts/dev.mjs bila datanya di BaseForge online. */
const online = process.env.BASEFORGE_URL

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Dua server dev bisa menyala bersamaan bila cache-nya terpisah.
  cacheDir: process.env.WS_CACHE_DIR,
  server: {
    ...(online && {
      proxy: {
        "/api": {
          target: online,
          changeOrigin: true,
          // Tanpa ini tiap permintaan membuka sambungan baru.
          ...(online.startsWith("https:") && {
            agent: new Agent({ keepAlive: true }),
          }),
        },
      },
    }),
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
    include: ["src/**/*.test.ts", "mcp/**/*.test.ts"],
  },
})
