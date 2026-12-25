import type { Stored } from "./auto-saver"
import { inBrowser } from "./device"
import type { Blocks } from "./documents"

// Cadangan tulisan di perangkat. Ditulis saat server tidak bisa dihubungi,
// supaya menutup tab tidak menghilangkan tulisan, dan dipulihkan saat halamannya
// dibuka lagi. Di luar browser tidak ada cadangan.

// Tiap tab punya cadangan sendiri. Kuncinya dipegang selama tab hidup, sehingga
// tab lain tidak mengambil tulisan yang masih dikerjakan di sini.

const TAB_ID = crypto.randomUUID()
const tabLock = (tab: string) => `ws-tab:${tab}`
if (inBrowser) {
  void navigator.locks.request(tabLock(TAB_ID), () => new Promise(() => {}))
}

const draftPrefix = (user: string, page: string) => `ws-draft:${user}:${page}:`
const draftKey = (user: string, page: string) =>
  draftPrefix(user, page) + TAB_ID

export function writeDraft(user: string, page: string, draft: Stored<Blocks>) {
  if (!inBrowser) return
  try {
    localStorage.setItem(draftKey(user, page), JSON.stringify(draft))
  } catch {
    // Penyimpanan penuh: peringatan saat menutup tab tetap melindungi.
  }
}

/** Buang cadangan milik tab ini. */
export function removeDraft(user: string, page: string) {
  if (inBrowser) localStorage.removeItem(draftKey(user, page))
}

/** Cadangan yang ditinggalkan tab yang sudah tertutup atau dimuat ulang. */
export async function findOrphanedDraft(user: string, page: string) {
  if (!inBrowser) return null
  const prefix = draftPrefix(user, page)
  const keys = Object.keys(localStorage).filter((k) => k.startsWith(prefix))
  for (const key of keys) {
    const closed = await navigator.locks.request(
      tabLock(key.slice(prefix.length)),
      { ifAvailable: true },
      (lock) => lock !== null
    )
    if (!closed) continue
    try {
      const draft = JSON.parse(localStorage.getItem(key)!) as Stored<Blocks>
      if (draft) return { key, ...draft }
    } catch {
      localStorage.removeItem(key)
    }
  }
  return null
}

/** Buang semua cadangan milik `user` di perangkat ini. */
export function clearDrafts(user: string) {
  Object.keys(localStorage)
    .filter((key) => key.startsWith(`ws-draft:${user}:`))
    .forEach((key) => localStorage.removeItem(key))
}
