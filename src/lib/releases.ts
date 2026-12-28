import { useSyncExternalStore } from "react"
import data from "@/releases.json"

export type Release = {
  version: string
  /** Diisi `npm run deploy`; kosong berarti belum dirilis. */
  date?: string
  /** Judul dan isinya. Tombol papan ketik ditulis `Mod+Z`. */
  notes: [title: string, text: string][]
}

/** Yang terbaru di atas. */
export const RELEASES = (data as unknown as Release[]).filter((r) => r.date)

const KEY = "ws-seen-release"
const listeners = new Set<() => void>()

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  // Bisa dibuka di tab lain.
  window.addEventListener("storage", listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener("storage", listener)
  }
}

/** Ada catatan versi yang belum dibuka di perangkat ini. */
export const useUnread = () =>
  useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(KEY) !== RELEASES[0].version
  )

export function markRead() {
  localStorage.setItem(KEY, RELEASES[0].version)
  listeners.forEach((listener) => listener())
}
