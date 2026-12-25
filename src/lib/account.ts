import { ClientResponseError } from "@wekanz/baseforge"
import { fetchAgentRecords } from "./agents"
import { bf, inTransactions } from "./baseforge"
import { clearDrafts } from "./drafts"
import { fetchAllPages } from "./pages"

/**
 * Hapus akun beserta semua catatannya. Bila terhenti di tengah jalan, akunnya
 * masih ada dan penghapusan bisa diulang.
 */
export async function deleteAccount(password: string) {
  const user = bf.auth.user!
  // Kata sandi diperiksa sebelum ada yang dihapus.
  await bf.auth.login(user.email, password).catch((error) => {
    const wrong =
      error instanceof ClientResponseError &&
      error.code === "INVALID_CREDENTIALS"
    throw wrong ? new Error("Incorrect password.") : error
  })
  for (;;) {
    const pages = await fetchAllPages()
    if (pages.length === 0) break
    const ids = new Set(pages.map((page) => page.id))
    const roots = pages.filter((page) => !page.parent || !ids.has(page.parent))
    // Isi, file, dan sub-halamannya ikut terhapus di server.
    await inTransactions(
      (roots.length > 0 ? roots : pages.slice(0, 1)).map(({ id }) => ({
        action: "delete",
        collection: "pages",
        id,
      }))
    )
  }
  await inTransactions(
    (await fetchAgentRecords()).map((record) => ({
      action: "delete",
      ...record,
    }))
  )
  await bf.auth.deleteAccount(password)
  clearDrafts(user.id)
}
