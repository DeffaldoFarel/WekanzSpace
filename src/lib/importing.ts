import { useSyncExternalStore } from "react"

// Dialognya ada di kerangka aplikasi, karena menu yang membukanya ikut
// tertutup.

/** Ke tabel yang ada, atau menjadi tabel baru di halaman `parent`. */
export type ImportPlace =
  { table: string } | { parent: string; onCreated: (table: string) => void }

let place: ImportPlace | null = null
const listeners = new Set<() => void>()

/** Buka dialog impor, atau tutup dengan null. */
export function askToImport(next: ImportPlace | null) {
  place = next
  listeners.forEach((listener) => listener())
}

export const useImportPlace = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => place
  )
