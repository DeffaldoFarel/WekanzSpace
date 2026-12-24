import { onContent } from "./documents"
import { allCachedPages, updatePage } from "./pages"
import { markSeen, mergeReminders, type TextReminder } from "./text-dates"

/** Simpan pengingat di isi halaman ke halamannya, hanya bila berubah. */
onContent((id, blocks) => {
  const page = allCachedPages().find((p) => p.id === id)
  if (!page) return
  const reminders = mergeReminders(page.reminders, blocks)
  if (reminders) void updatePage(id, { reminders })
})

export function dismissTextReminder(id: string, reminder: TextReminder) {
  const page = allCachedPages().find((p) => p.id === id)
  if (page) {
    void updatePage(id, { reminders: markSeen(page.reminders, reminder) })
  }
}
