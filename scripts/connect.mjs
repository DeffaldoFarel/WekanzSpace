// Menyiapkan proyek WekanzSpace di BaseForge online, lalu mengingat alamatnya
// untuk `npm run dev`. Dijalankan lagi setiap kali isi backend/ berubah.
// Kata sandi admin hanya dipakai untuk masuk, tidak disimpan di mana pun.

import { provision } from "../backend/provision.mjs"
import { ask, askHidden, finish } from "./ask.mjs"
import { readOnline, writeOnline } from "./online.mjs"

/** Hanya HTTPS, kecuali di komputer ini: kata sandi admin lewat sini. */
function readAddress(text) {
  const url = new URL(text.includes("://") ? text : `https://${text}`)
  const local = ["localhost", "127.0.0.1"].includes(url.hostname)
  if (url.protocol !== "https:" && !local) {
    throw new Error("Alamatnya harus memakai https://.")
  }
  return url.origin
}

async function call(url, path, { token, method = "POST", body } = {}) {
  const response = await fetch(`${url}/api/admin${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body && JSON.stringify(body),
  })
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    throw new Error(
      data?.error?.message ?? `Server menjawab ${response.status}`
    )
  }
  return data
}

try {
  const url = readAddress(await ask("Alamat BaseForge", readOnline()?.url))
  const email = await ask("Email admin BaseForge")
  const password = await askHidden("Kata sandi admin (tidak terlihat)")
  const { token } = await call(url, "/auth/login", {
    body: { email, password },
  })
  try {
    console.log("Menyiapkan proyek, koleksi, dan fungsi…")
    const project = await provision(url, token)
    const backup = `/projects/${project}/backup/config`
    const { schedule } = await call(url, backup, { token, method: "GET" })
    if (schedule === "off") {
      await call(url, backup, {
        token,
        method: "PUT",
        body: { schedule: "daily", retention: 14 },
      })
      console.log("Cadangan harian database dinyalakan, disimpan 14 hari.")
    }
    writeOnline({ url, project })
  } finally {
    await call(url, "/auth/logout", { token }).catch(() => {})
  }
  console.log("Siap. Jalankan `npm run dev`, lalu buka http://localhost:5173.")
} catch (error) {
  console.error(`Gagal. ${error.message}`)
  process.exitCode = 1
} finally {
  finish()
}
