// Menjalankan websitenya di komputer ini dengan data di BaseForge online.
// Untuk BaseForge lokal, lihat dev-local.mjs.

import { spawn } from "node:child_process"
import path from "node:path"
import { readOnline } from "./online.mjs"

const root = path.resolve(import.meta.dirname, "..")
const port = process.env.WS_WEB_PORT ?? "5173"
const online = readOnline()
if (!online) {
  console.error(
    "BaseForge online belum disiapkan. Jalankan `npm run connect` sekali, atau `npm run dev:local` untuk memakai BaseForge di komputer ini."
  )
  process.exit(1)
}

console.log(`Data tersimpan di ${online.url}`)
const vite = path.join(root, "node_modules/vite/bin/vite.js")
const child = spawn(process.execPath, [vite, "--port", port, "--strictPort"], {
  cwd: root,
  stdio: "inherit",
  env: {
    ...process.env,
    // Vite meneruskan /api ke sana, jadi server tidak perlu mengizinkan
    // alamat localhost.
    BASEFORGE_URL: online.url,
    VITE_BASEFORGE_URL: `http://localhost:${port}`,
    VITE_BASEFORGE_PROJECT: online.project,
    // Jadwal dijalankan server MCP yang memakai BaseForge yang sama.
    WS_GATEWAY_URL: process.env.WS_GATEWAY_URL ?? "https://space.wekanz.id",
  },
})
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => child.kill())
child.on("exit", (code) => process.exit(code ?? 0))
