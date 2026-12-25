import { createContext, useContext } from "react"
import type { TableLock } from "@/lib/table"

/** Kunci tabel yang sedang ditampilkan; kosong bila tidak dikunci. */
export const LockContext = createContext<TableLock | undefined>(undefined)

/** Yang tidak boleh diubah di tabel ini. */
export function useTableLock() {
  const lock = useContext(LockContext)
  return { setup: lock !== undefined, rows: lock === "rows" }
}
