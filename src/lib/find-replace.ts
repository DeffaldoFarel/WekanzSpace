import type { CellEdit } from "./cell-blocks"
import { getValue, isOff, type Column, type Row } from "./table"

// Cari dan ganti tulisan di sel yang isinya diketik apa adanya.

const LIMITS: Partial<Record<Column["type"], number>> = {
  title: 500,
  text: 5000,
  url: 5000,
  email: 5000,
  phone: 5000,
}

export const searchable = (columns: Column[]) =>
  columns.filter((c) => c.type in LIMITS && !c.error)

export type Found = CellEdit & { row: string; before: string; value: string }

/**
 * Sel yang memuat `find`, dengan isinya setelah diganti `replacement`. `count`
 * banyaknya tempat yang cocok; satu sel bisa memuat beberapa.
 */
export function findCells(
  rows: Row[],
  columns: Column[],
  find: string,
  replacement: string,
  matchCase = false
): { cells: Found[]; count: number } {
  if (find === "") return { cells: [], count: 0 }
  const pattern = new RegExp(
    find.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
    matchCase ? "gu" : "giu"
  )
  let count = 0
  const cells = rows.flatMap((row) =>
    searchable(columns).flatMap((column): Found[] => {
      const before = getValue(row, column)
      if (typeof before !== "string" || isOff(row, column)) return []
      let own = 0
      // Lewat fungsi, supaya "$&" di penggantinya tetap tulisan biasa.
      const value = before.replace(pattern, () => {
        own++
        return replacement
      })
      if (own === 0) return []
      count += own
      return [
        {
          row: row.page.id,
          column,
          before,
          value: value.slice(0, LIMITS[column.type]),
        },
      ]
    })
  )
  return { cells, count }
}
