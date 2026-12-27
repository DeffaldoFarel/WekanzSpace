import type { ViewPart, ViewType } from "../src/lib/table"

// Nama untuk agen dari yang tersimpan di tampilan, dipakai saat menulis dan
// membacanya.

/** Bagian yang bisa disembunyikan, dan jenis tampilan yang memilikinya. */
export const PARTS = {
  title: { part: "title" },
  search: { part: "search" },
  filters: { part: "chips" },
  new_button: { part: "new" },
  new_row: { part: "newRow", types: ["table", "list", "gallery"] },
  new_column: { part: "newColumn", types: ["table"] },
  row_lines: { part: "rowLines", types: ["table"] },
  column_lines: { part: "columnLines", types: ["table"] },
} satisfies Record<string, { part: ViewPart; types?: ViewType[] }>
export type PartName = keyof typeof PARTS
export const PART_NAMES = Object.keys(PARTS) as [PartName, ...PartName[]]

/** Baris tulisan paling banyak untuk nama kolom; 0 berarti semuanya. */
export const NAME_HEIGHTS = { one_line: 1, two_lines: 2, whole: 0 }
