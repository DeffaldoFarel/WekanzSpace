import { useSyncExternalStore } from "react"

// Dialognya ada di kerangka aplikasi, karena menu yang membukanya ikut
// tertutup.

let moving: string | null = null
const listeners = new Set<() => void>()

/** Buka pilihan tempat baru untuk sebuah halaman, atau tutup dengan null. */
export function askToMove(page: string | null) {
  moving = page
  listeners.forEach((listener) => listener())
}

export const useMovingPage = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => moving
  )
