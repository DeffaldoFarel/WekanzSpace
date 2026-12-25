import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useSyncExternalStore,
} from "react"
import { useNavigate, useSearch } from "@tanstack/react-router"

/**
 * ID baris yang terbuka di panel samping ada di alamatnya (`?row=…`), supaya
 * tombol Kembali menutupnya dan memuat ulang halaman tidak menghilangkannya.
 */
export type RowSearch = { row?: string }

export const useOpenedRow = () => useSearch({ strict: false }).row

/** Di layar sempit panelnya tidak muat, jadi baris dibuka sebagai halaman. */
const hasRoom = () => window.matchMedia("(min-width: 1024px)").matches

/** Yang ditekan untuk membuka panel; fokusnya kembali ke sana saat ditutup. */
let opener: Element | null = null

// ── Baris di sebelahnya ──────────────────────────────────────────────────────

/** Tabel yang sama bisa tampil beberapa kali, dengan urutan yang berbeda. */
export const RowListContext = createContext("")

/** ID baris tiap tampilan yang sedang terlihat, sesuai urutannya di sana. */
const lists = new Map<string, string[]>()
const listeners = new Set<() => void>()
/** Tampilan tempat baris yang terbuka ditekan. */
let source = ""

/** Catat urutan baris sebuah tampilan, untuk tombol di panel samping. */
export function useRowList(list: string, ids: string[] | undefined) {
  useEffect(() => {
    if (!ids) return
    lists.set(list, ids)
    listeners.forEach((listener) => listener())
    return () => {
      lists.delete(list)
      listeners.forEach((listener) => listener())
    }
  }, [list, ids])
}

function neighbor(id: string, step: 1 | -1): string | undefined {
  const candidates = [lists.get(source), ...lists.values()]
  const list = candidates.find((ids) => ids?.includes(id))
  return list?.[list.indexOf(id) + step]
}
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/** Baris sebelum dan sesudah `id` di tampilan asalnya. */
export const useNeighbors = (id: string) => ({
  previous: useSyncExternalStore(subscribe, () => neighbor(id, -1)),
  next: useSyncExternalStore(subscribe, () => neighbor(id, 1)),
})

/** Ganti baris di panelnya; tombol Kembali tetap menutup panelnya. */
export function useSwitchRow() {
  const navigate = useNavigate()
  return (id: string) =>
    void navigate({ to: ".", search: { row: id }, replace: true })
}

/** Buka baris di panel samping, tanpa meninggalkan halaman ini. */
export function useOpenRow() {
  const navigate = useNavigate()
  const list = useContext(RowListContext)
  return useCallback(
    (id: string) => {
      opener = document.activeElement
      source = list
      return hasRoom()
        ? navigate({ to: ".", search: { row: id } })
        : navigate({ to: "/p/$pageId", params: { pageId: id } })
    },
    [navigate, list]
  )
}

export function useCloseRow() {
  const navigate = useNavigate()
  return useCallback(async () => {
    await navigate({ to: ".", search: {} })
    if (opener instanceof HTMLElement && opener.isConnected) opener.focus()
    opener = null
  }, [navigate])
}

/**
 * Halaman tempat sebuah isi berada. Alamatnya tidak cukup, karena panel samping
 * menampilkan halaman lain.
 */
export const CurrentPageContext = createContext("")
export const useCurrentPage = () => useContext(CurrentPageContext)
