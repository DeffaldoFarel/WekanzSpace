import { createContext } from "react"

/** Yang bisa dilakukan menu baris di tampilan yang menyusun sub-baris. */
export type SubItems = {
  add?: (parent: string) => void
  /** Kosong bila belum ada baris yang punya bagian. */
  foldAll?: (closed: boolean) => void
}

export const SubItemsContext = createContext<SubItems | null>(null)
