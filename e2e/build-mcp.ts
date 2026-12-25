import { build } from "vite"

/** Ujiannya menjalankan berkas yang sama dengan yang dipakai agen. */
export default async function buildMcp() {
  await build({ configFile: "vite.mcp.config.ts", logLevel: "error" })
}
