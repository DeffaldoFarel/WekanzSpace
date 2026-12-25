import {
  deletePages,
  ensureTestAccount,
  forgetPages,
  notedPages,
  project,
} from "./server"

/** Hanya akun yang dibuat `register()` di helpers.ts. */
const TEST_EMAIL =
  /^uji-[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}@example\.com$/

/**
 * Berjalan sebelum dan sesudah semua uji. Datanya bercampur dengan catatan
 * sungguhan, jadi yang dihapus hanya halaman yang tercatat dibuat oleh uji dan
 * akun sekali pakai.
 */
export default async function cleanUp() {
  await deletePages(notedPages())
  forgetPages()

  const { call } = await project()
  const removeUser = async (user: string) => {
    const filter = encodeURIComponent(`userId = "${user}"`)
    for (;;) {
      const { items } = await call<{ items: { id: string; userId: string }[] }>(
        `/collections/pages/records?perPage=100&filter=${filter}`
      )
      if (items.length === 0) break
      if (items.some(({ userId }) => userId !== user)) {
        throw new Error("Halaman milik akun lain; pembersihan dihentikan.")
      }
      await deletePages(items.map(({ id }) => id))
    }
    for (const collection of ["agent_access", "agent_changes"]) {
      const { items } = await call<{ items: { id: string }[] }>(
        `/collections/${collection}/records?perPage=100&filter=${filter}`
      )
      if (items.length === 0) continue
      await call(`/collections/${collection}/records/batch-delete`, {
        ids: items.map(({ id }) => id),
      })
    }
    await call(`/auth-users/${user}`, undefined, "DELETE")
  }
  for (;;) {
    const { items } = await call<{ items: { id: string; email: string }[] }>(
      "/auth-users?perPage=500&search=uji-"
    )
    const users = items.filter(({ email }) => TEST_EMAIL.test(email))
    if (users.length === 0) break
    for (const { id } of users) await removeUser(id)
  }
  await ensureTestAccount()
}
