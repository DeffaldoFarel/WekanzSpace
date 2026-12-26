// Menyiapkan proyek, koleksi, dan fungsi WekanzSpace di sebuah server BaseForge.
// Aman dijalankan berulang: yang sudah ada tidak dibuat ulang.
//
//   BASEFORGE_URL=... BASEFORGE_ADMIN_TOKEN=... npm run provision

import { pathToFileURL } from "node:url"
import { linkPreviewFunction } from "./link-preview.mjs"
import { PROJECT_NAME, collections } from "./schema.mjs"

export async function provision(url, adminToken) {
  const call = async (method, path, body) => {
    const res = await fetch(`${url}/api/admin/projects${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: body && JSON.stringify(body),
    })
    const data = await res.json().catch(() => null)
    if (!res.ok) {
      throw new Error(
        `${method} ${path || "/"}: ${res.status} ${data?.error?.message ?? ""}`
      )
    }
    return data
  }

  const { projects } = await call("GET", "")
  const project =
    projects.find((p) => p.name === PROJECT_NAME) ??
    (await call("POST", "", { name: PROJECT_NAME })).project

  const existing = (await call("GET", `/${project.id}/collections`)).collections
  for (const def of collections) {
    const current = existing.find((c) => c.name === def.name)
    if (!current) {
      await call("POST", `/${project.id}/collections`, def)
      continue
    }
    await call(
      "PATCH",
      `/${project.id}/collections/${def.name}/rules`,
      def.rules
    )
    const missing = def.fields.filter(
      (f) => !current.fields.some((c) => c.name === f.name)
    )
    // Batas panjang yang diperlonggar; isi yang ada tetap sah.
    const longer = current.fields.filter((field) => {
      const max = def.fields.find((f) => f.name === field.name)?.options?.max
      return field.type === "text" && max > field.options?.max
    })
    if (missing.length === 0 && longer.length === 0) continue
    if (missing.some((f) => f.required)) {
      // Baris lama tidak punya isinya, jadi perlu keputusan sendiri.
      throw new Error(
        `Koleksi ${def.name} belum punya kolom wajib: ${missing.map((f) => f.name).join(", ")}`
      )
    }
    // PATCH hanya menambah kolom kosong dan mengganti batasnya; isi yang ada
    // tidak disentuh.
    await call("PATCH", `/${project.id}/collections/${def.name}`, {
      fields: [
        ...current.fields.map((field) =>
          longer.includes(field)
            ? {
                ...field,
                options: {
                  ...field.options,
                  max: def.fields.find((f) => f.name === field.name).options
                    .max,
                },
              }
            : field
        ),
        ...missing,
      ],
    })
    const names = (fields) => fields.map((f) => f.name).join(", ")
    if (missing.length > 0) {
      console.log(`Kolom baru di ${def.name}: ${names(missing)}`)
    }
    if (longer.length > 0) {
      console.log(`Batas panjang baru di ${def.name}: ${names(longer)}`)
    }
  }
  const { functions } = await call("GET", `/${project.id}/functions`)
  for (const def of [linkPreviewFunction]) {
    // PATCH juga memulihkan pengaturan yang diubah di luar berkas ini.
    if (functions.some((f) => f.name === def.name)) {
      await call("PATCH", `/${project.id}/functions/${def.name}`, def)
    } else await call("POST", `/${project.id}/functions`, def)
  }
  return project.id
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { BASEFORGE_URL, BASEFORGE_ADMIN_TOKEN } = process.env
  if (!BASEFORGE_URL || !BASEFORGE_ADMIN_TOKEN) {
    console.error("Isi BASEFORGE_URL dan BASEFORGE_ADMIN_TOKEN lebih dulu.")
    process.exit(1)
  }
  const id = await provision(BASEFORGE_URL, BASEFORGE_ADMIN_TOKEN)
  console.log(`Siap. VITE_BASEFORGE_PROJECT=${id}`)
}
