import { resolve } from "node:path"
import { defineConfig } from "vite"

/** Server MCP menjadi satu berkas yang dijalankan Node: dist-mcp/stdio.js. */
export default defineConfig({
  resolve: {
    alias: { "@": resolve(import.meta.dirname, "./src") },
  },
  // Berkas di public/ hanya untuk websitenya.
  publicDir: false,
  ssr: { noExternal: true },
  build: {
    ssr: "mcp/stdio.ts",
    outDir: "dist-mcp",
    target: "node22",
  },
})
