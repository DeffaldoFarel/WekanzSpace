import { expect, it } from "vitest"
import { findCells } from "./find-replace"
import type { Column, Row } from "./table"

const columns: Column[] = [
  { id: "title", name: "Name", type: "title" },
  { id: "note", name: "Catatan", type: "text" },
  { id: "n", name: "Harga", type: "number" },
]
const row = (id: string, title: string, note: string | null, n = 5) =>
  ({ page: { id, title }, values: { note, n } }) as unknown as Row
const rows = [
  row("a", "Toko A.B", "toko lama, Toko baru"),
  row("b", "Lain", "AxB"),
]
const values = (...args: [string, string, boolean?]) => {
  const { cells, count } = findCells(rows, columns, ...args)
  return [count, ...cells.map((cell) => cell.value)]
}

it("mengganti semua yang cocok di kolom tulisan", () => {
  expect(values("toko", "Kios")).toEqual([
    3,
    "Kios A.B",
    "Kios lama, Kios baru",
  ])
  expect(values("toko", "Kios", true)).toEqual([1, "Kios lama, Toko baru"])
  expect(values("5", "6")).toEqual([0])
  expect(values("", "6")).toEqual([0])
})

it("tanda khusus dibaca sebagai tulisan biasa", () => {
  expect(values("a.b", "$&")).toEqual([1, "Toko $&"])
})
