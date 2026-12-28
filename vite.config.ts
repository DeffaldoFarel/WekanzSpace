import { readFileSync } from "node:fs"
import { Agent } from "node:https"
import { resolve } from "node:path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import type { Plugin } from "vite"
import { defineConfig } from "vitest/config"

/** Diisi oleh scripts/dev.mjs bila datanya di BaseForge online. */
const online = process.env.BASEFORGE_URL

const { version } = JSON.parse(
  readFileSync(resolve(import.meta.dirname, "package.json"), "utf8")
) as { version: string }

/** Dibaca tab yang masih terbuka, untuk tahu ada versi baru. */
const versionFile: Plugin = {
  name: "version-file",
  generateBundle() {
    this.emitFile({
      type: "asset",
      fileName: "version.json",
      source: JSON.stringify({ version }),
    })
  },
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), versionFile],
  define: { __APP_VERSION__: JSON.stringify(version) },
  // Dua server dev bisa menyala bersamaan bila cache-nya terpisah.
  cacheDir: process.env.WS_CACHE_DIR,
  server: {
    ...(online && {
      proxy: {
        // Penjalan jadwal ada di server MCP, di alamat websitenya.
        ...(process.env.WS_GATEWAY_URL && {
          "/oauth": { target: process.env.WS_GATEWAY_URL, changeOrigin: true },
        }),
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
      ignored: [
        "**/.baseforge*/**",
        "**/e2e/**",
        "**/test-results/**",
        "**/src-tauri/**",
      ],
    },
  },
  resolve: {
    alias: [
      { find: "@", replacement: resolve(import.meta.dirname, "./src") },
      // Paket rumus matematika memuatnya sejak awal; lihat berkas penggantinya.
      {
        find: /^katex$/,
        replacement: resolve(import.meta.dirname, "./src/lib/katex.ts"),
      },
    ],
  },
  test: {
    include: ["src/**/*.test.ts", "mcp/**/*.test.ts"],
  },
})
