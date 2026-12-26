import type { Query, QueryClient } from "@tanstack/react-query"
import { bf } from "./baseforge"

// Selama sambungan langsungnya menyala, perubahan dari tempat lain diterapkan
// oleh live.ts, jadi yang sudah dimuat tidak perlu diminta lagi setiap kali
// kembali ke tab ini atau berpindah halaman.

/** Berjaga-jaga bila sambungannya mati tanpa diketahui browser. */
const LONGEST_MS = 10 * 60_000
/** Yang dimuat sebelum sambungannya siap mungkin ketinggalan perubahan. */
const SETTLE_MS = 3000

let since: number | undefined

/** Sambungannya baru siap menerima semua perubahan, atau baru ditutup. */
export const setLive = (live: boolean) => {
  since = live ? Date.now() : undefined
}

/** Kapan terakhir dimuat dari server; perubahan di layar saja tidak dihitung. */
const loads = new WeakMap<object, number>()
export const trackLoads = (client: QueryClient) =>
  client.getQueryCache().subscribe((event) => {
    if (event.type !== "updated" || event.action.type !== "success") return
    if (!event.action.manual) loads.set(event.query, Date.now())
  })

/** `staleTime` untuk data yang diikuti live.ts. */
export function whileLive(query: object): number {
  const loaded = loads.get(query)
  if (since === undefined || loaded === undefined) return 0
  if (!bf.realtime.isConnected || loaded < since + SETTLE_MS) return 0
  // Dihitung dari saat dimuat, bukan dari perubahan terakhir di layar.
  const { dataUpdatedAt } = (query as Query).state
  return Math.max(0, loaded + LONGEST_MS - dataUpdatedAt)
}
