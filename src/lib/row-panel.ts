import { createContext, useCallback, useContext } from "react"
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

/** Buka baris di panel samping, tanpa meninggalkan halaman ini. */
export function useOpenRow() {
  const navigate = useNavigate()
  return useCallback(
    (id: string) => {
      opener = document.activeElement
      return hasRoom()
        ? navigate({ to: ".", search: { row: id } })
        : navigate({ to: "/p/$pageId", params: { pageId: id } })
    },
    [navigate]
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
