import { cachedDatabases } from "./databases"
import { onContent } from "./documents"
import { allCachedPages, updatePage } from "./pages"
import { markSeen, mergeReminders, type TextReminder } from "./text-dates"

const MINUTE = 60_000

/**
 * Simpan pengingat di isi halaman ke halamannya, hanya bila berubah. Isi baris
 * tabel disimpan terpisah, jadi waktu diubahnya juga diperbarui di sini, paling
 * sering semenit sekali.
 */
onContent((id, blocks, saved) => {
  const page = allCachedPages().find((p) => p.id === id)
  if (!page) return
  const reminders = mergeReminders(page.reminders, blocks)
  const outdated =
    saved &&
    Date.now() - Date.parse(page.updated) > MINUTE &&
    cachedDatabases().some((d) => d.id === page.parent)
  if (reminders) void updatePage(id, { reminders })
  else if (outdated) void updatePage(id, {})
})

export function dismissTextReminder(id: string, reminder: TextReminder) {
  const page = allCachedPages().find((p) => p.id === id)
  if (page) {
    void updatePage(id, { reminders: markSeen(page.reminders, reminder) })
  }
}
