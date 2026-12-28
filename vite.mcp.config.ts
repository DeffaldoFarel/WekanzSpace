import { resolve } from "node:path"
import { defineConfig } from "vite"

/**
 * Server MCP untuk dijalankan Node, tanpa node_modules: stdio.js untuk komputer
 * sendiri, http.js beserta worker.js, scheduler.js, dan upcoming.js untuk di
 * server.
 */
export default defineConfig({
  resolve: {
    alias: { "@": resolve(import.meta.dirname, "./src") },
  },
  // Berkas di public/ hanya untuk websitenya.
  publicDir: false,
  ssr: { noExternal: true },
  build: {
    ssr: true,
    rollupOptions: {
      input: {
        stdio: "mcp/stdio.ts",
        http: "mcp/http.ts",
        worker: "mcp/worker.ts",
        scheduler: "mcp/scheduler.ts",
        upcoming: "mcp/upcoming.ts",
      },
    },
    outDir: "dist-mcp",
    target: "node22",
  },
})
