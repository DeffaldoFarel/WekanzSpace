// Membuat kunci API pribadi untuk server MCP di komputer ini, lalu menyimpannya
// di .env.mcp.local. Kata sandinya hanya dipakai untuk membuat kunci itu.
// Dijalankan lagi untuk mengganti kuncinya; yang lama langsung dicabut.

import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { BaseForge } from "@wekanz/baseforge"
import { ask, askHidden, finish } from "./ask.mjs"
import { readOnline } from "./online.mjs"

const file = path.resolve(import.meta.dirname, "../.env.mcp.local")
const name = `MCP di ${os.hostname()}`

try {
  const online = readOnline()
  if (!online) throw new Error("Jalankan `npm run connect` dulu.")
  console.log(`Akun WekanzSpace di ${online.url}`)
  const email = await ask("Email")
  const password = await askHidden("Kata sandi (tidak terlihat)")
  const choice = await ask(
    "Boleh juga mengubah isinya, bukan hanya membaca? y/t",
    "t"
  )
  const scope = /^y/i.test(choice) ? "write" : "read"
  const bf = new BaseForge({ baseUrl: online.url, projectId: online.project })
  await bf.auth.login(email, password)
  try {
    const old = await bf.auth.listApiKeys().catch((error) => {
      throw error.status === 404
        ? new Error("BaseForge di server itu belum mengenal kunci API pribadi.")
        : error
    })
    const { key, apiKey } = await bf.auth.createApiKey({
      name,
      scope,
      password,
    })
    const replaced = old.filter((other) => other.name === name)
    // Batas halaman dari Settings ikut pindah ke kunci yang baru.
    const limits = bf.collection("agent_access")
    for (const { id } of replaced.slice(0, 1)) {
      try {
        const { userId, mode, pages } = await limits.getOne(id)
        await limits.create({ id: apiKey.id, userId, mode, pages })
      } catch (error) {
        if (error.status === 404) continue
        await bf.auth.revokeApiKey(apiKey.id)
        throw error
      }
    }
    fs.writeFileSync(
      file,
      `WEKANZSPACE_URL=${online.url}\nWEKANZSPACE_PROJECT=${online.project}\nWEKANZSPACE_KEY=${key}\n`,
      { mode: 0o600 }
    )
    for (const { id } of replaced) {
      await bf.auth.revokeApiKey(id)
    }
  } finally {
    await bf.auth.logout().catch(() => {})
  }
  const server = path.resolve(import.meta.dirname, "../dist-mcp/stdio.js")
  console.log(
    `Kunci tersimpan di .env.mcp.local dan ${scope === "write" ? "bisa membaca serta mengubah" : "hanya bisa membaca"}.`
  )
  console.log("Pasang di Claude Code dengan:")
  console.log(
    `  claude mcp add --scope user wekanzspace -- node "${server.replaceAll("\\", "/")}"`
  )
} catch (error) {
  console.error(`Gagal. ${error.message}`)
  process.exitCode = 1
} finally {
  finish()
}
