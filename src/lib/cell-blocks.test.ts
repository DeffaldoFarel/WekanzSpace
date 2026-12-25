import { expect, test } from "vitest"
import {
  clearCells,
  continueValues,
  copyCells,
  fillCells,
  gridHtml,
  gridText,
  parseGrid,
  planPaste,
  tileGrid,
} from "./cell-blocks"
import type { Page } from "./page-tree"
import type { Column, Row, Values } from "./table"

const columns: Column[] = [
  { id: "title", name: "Name", type: "title" },
  {
    id: "s",
    name: "Status",
    type: "select",
    options: [{ id: "b", name: "Baru", color: "gray" }],
  },
  {
    id: "h",
    name: "Harga",
    type: "number",
    format: { style: "currency", currency: "IDR" },
  },
  { id: "f", name: "Rumus", type: "formula", result: "number" },
  { id: "c", name: "Lunas", type: "checkbox" },
  { id: "t", name: "Tanggal", type: "date" },
  {
    id: "r",
    name: "Toko",
    type: "relation",
    relation: { table: "toko" },
    options: [
      { id: "1", name: "Maju, Jaya", color: "gray" },
      { id: "2", name: "Kembar", color: "gray" },
      { id: "3", name: "Kembar", color: "gray" },
    ],
  },
]
const row = (id: string, title: string, values: Values = {}): Row => ({
  page: { id, title, parent: "db", position: id } as Page,
  values,
})
const rows = [
  row("a", "Beras", { s: "b", h: 15000, f: 1, c: true, t: "2026-12-24" }),
  row("b", "Gula", { r: ["1"] }),
]

test("blok sel menjadi tulisan yang dikenal Excel dan kembali lagi", () => {
  const grid = copyCells(rows, columns)
  expect(grid).toEqual([
    ["Beras", "Baru", "15000", "1", "Yes", "2026-12-24", ""],
    ["Gula", "", "", "", "No", "", "Maju, Jaya"],
  ])
  expect(parseGrid(gridText(grid))).toEqual(grid)
  const odd = [
    ["a\tb", 'dua\nbaris "kutip"'],
    ['"awal', 'te"ngah'],
  ]
  expect(parseGrid(gridText(odd))).toEqual(odd)
  // Dari Excel: diakhiri baris baru, dan lebar barisnya bisa berbeda.
  expect(parseGrid("a\tb\r\nc\r\n")).toEqual([
    ["a", "b"],
    ["c", ""],
  ])
  expect(parseGrid("")).toEqual([[""]])
  expect(parseGrid('5" pipa')).toEqual([['5" pipa']])
  expect(gridHtml([["<b>&"]])).toBe(
    "<table><tr><td>&#60;b&#62;&#38;</td></tr></table>"
  )
})

test("satu sel memenuhi blok, yang tidak berkelipatan tidak diulang", () => {
  expect(tileGrid([["x"]], 2, 2)).toEqual([
    ["x", "x"],
    ["x", "x"],
  ])
  expect(tileGrid([["a"], ["b"]], 3, 1)).toEqual([["a"], ["b"]])
})

test("tempelan dibaca menurut jenis kolomnya", () => {
  const grid = [
    ["Beras", "Lama", "Rp 20.000", "9", "TRUE", "24/12/2026", "Maju, Jaya"],
    ["Gula", "lama", "mahal", "9", "x", "", "Kembar"],
    ["Teh", "", "5", "9", "", "", ""],
  ]
  const { edits, rows: added, options, unread } = planPaste(grid, rows, columns)
  // "Lama" dibuat sekali; "mahal" dan "Kembar" yang rancu dibiarkan.
  expect(options.map((o) => [o.column, o.option.name])).toEqual([["s", "Lama"]])
  const lama = options[0].option.id
  expect(edits.map((e) => [e.row, e.column.id, e.value])).toEqual([
    ["a", "s", lama],
    ["a", "h", 20000],
    ["a", "r", ["1"]],
    ["b", "s", lama],
    ["b", "c", true],
  ])
  expect(unread).toBe(2)
  expect(added).toEqual([{ title: "Teh", values: { h: 5 }, links: [] }])
  // Kolomnya dikunci: pilihan yang belum ada tidak dibuat.
  const fixed = planPaste(grid, rows, columns, true)
  expect(fixed.options).toEqual([])
  expect(fixed.edits.some((e) => e.column.id === "s")).toBe(false)
  expect(fixed.unread).toBe(4)
  // Melewati kolom terakhir.
  expect(planPaste([["x", "y"]], rows, columns.slice(6)).edits).toEqual([])
})

test("mengosongkan melewati kolom hitungan dan yang sudah kosong", () => {
  expect(
    clearCells(rows, columns).map((e) => [e.row, e.column.id, e.value])
  ).toEqual([
    ["a", "title", null],
    ["a", "s", null],
    ["a", "h", null],
    ["a", "c", false],
    ["a", "t", null],
    ["b", "title", null],
    ["b", "r", null],
  ])
})

test("deret dilanjutkan, selain itu polanya diulang", () => {
  expect(continueValues([5], 2)).toEqual([5, 5])
  expect(continueValues([1, 3], 3)).toEqual([5, 7, 9])
  expect(continueValues([0.1, 0.2], 1)).toEqual([0.3])
  expect(continueValues([1, 2, 5], 4)).toEqual([1, 2, 5, 1])
  expect(continueValues(["2026-12-30", "2026-12-31"], 2)).toEqual([
    "2027-01-01",
    "2027-01-02",
  ])
  expect(continueValues(["2026-01-31", "2026-02-28"], 2)).toEqual([
    "2026-03-31",
    "2026-04-30",
  ])
  expect(continueValues(["2026-10-15", "2026-11-15"], 2)).toEqual([
    "2026-12-15",
    "2027-01-15",
  ])
  expect(continueValues(["a", null], 3)).toEqual(["a", null, "a"])
  // Ke atas: sumbernya dibalik.
  const up = fillCells(
    [row("4", "", { h: 40 }), row("3", "", { h: 30 })],
    [row("5", ""), row("6", "")],
    [columns[2]]
  )
  expect(up.map((e) => e.value)).toEqual([20, 10])
})
