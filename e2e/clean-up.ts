import { PROJECT_NAME } from "../backend/schema.mjs"
import { admin } from "./server"

/** Hanya akun yang dibuat `register()` di helpers.ts. */
const TEST_EMAIL =
  /^uji-[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}@example\.com$/

/**
 * Hapus akun uji beserta halamannya, juga yang tertinggal dari uji yang
 * terhenti. Datanya bercampur dengan catatan sungguhan, jadi pemilik tiap
 * halaman diperiksa lagi sebelum dihapus.
 */
export default async function cleanUp() {
  const call = await admin()
  const { projects } = await call<{
    projects: { id: string; name: string }[]
  }>("/projects")
  const project = projects.find(({ name }) => name === PROJECT_NAME)
  if (!project) return
  const base = `/projects/${project.id}`

  const removeUser = async (user: string) => {
    const pages = `${base}/collections/pages/records`
    const filter = encodeURIComponent(`userId = "${user}"`)
    for (;;) {
      const { items } = await call<{ items: { id: string; userId: string }[] }>(
        `${pages}?perPage=100&filter=${filter}`
      )
      if (items.length === 0) break
      if (items.some(({ userId }) => userId !== user)) {
        throw new Error("Halaman milik akun lain; pembersihan dihentikan.")
      }
      // Isi, file, dan sub-halamannya ikut terhapus.
      const { deletedCount } = await call<{ deletedCount: number }>(
        `${pages}/batch-delete`,
        { ids: items.map(({ id }) => id) }
      )
      if (deletedCount === 0) throw new Error("Halaman uji gagal dihapus.")
    }
    await call(`${base}/auth-users/${user}`, undefined, "DELETE")
  }

  for (;;) {
    const { items } = await call<{ items: { id: string; email: string }[] }>(
      `${base}/auth-users?perPage=500&search=uji-`
    )
    const users = items.filter(({ email }) => TEST_EMAIL.test(email))
    if (users.length === 0) return
    for (const { id } of users) await removeUser(id)
  }
}
