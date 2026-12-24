import { expect, test } from "vitest"
import type { Page } from "./page-tree"
import { PIVOT_LIMITS, pivotData, pivotOf } from "./pivot"
import {
  newView,
  replaceColumn,
  type Column,
  type PivotSettings,
  type Row,
  type Values,
  type View,
} from "./table"

const columns: Column[] = [
  { id: "title", name: "Name", type: "title" },
  {
    id: "s",
    name: "Status",
    type: "select",
    options: [
      { id: "b", name: "Baru", color: "gray" },
      { id: "x", name: "Selesai", color: "green" },
    ],
  },
  {
    id: "m",
    name: "Label",
    type: "multi",
    options: [
      { id: "1", name: "Satu", color: "gray" },
      { id: "2", name: "Dua", color: "green" },
    ],
  },
  { id: "d", name: "Date", type: "date" },
  { id: "n", name: "Harga", type: "number" },
  { id: "t", name: "Toko", type: "text" },
]
const row = (values: Values): Row => ({
  page: { id: "r", title: "" } as Page,
  values,
})
const view = (column?: string, pivot: Partial<PivotSettings> = {}): View => ({
  ...newView("pivot", { columns: [], views: [] }),
  column,
  pivot: {
    interval: "month",
    acrossInterval: "month",
    calculation: "count",
    ...pivot,
  },
})
const draw = (rows: Row[], v: View) => {
  const pivot = pivotOf(v, columns)
  const data = pivotData(rows, pivot, v.sorts)
  return {
    ...data,
    pivot,
    grid: [
      ["", ...data.columns.map((c) => c.label), "="],
      ...data.rows.map((r) => [r.label, ...r.cells, r.total]),
      ["=", ...data.totals, data.total],
    ],
  }
}
const rows = [
  row({ s: "x", d: "2026-02-03", n: 10, t: "B" }),
  row({ s: "b", d: "2026-01-09", n: 5, t: "A" }),
  row({ s: "b", d: "2026-02-20", n: 7, t: "B" }),
  row({ n: 1, t: "A" }),
]
const sum = { measure: "n", calculation: "sum" }

test("dihitung di tiap pertemuan, dengan total baris dan kolomnya", () => {
  const { grid, pivot } = draw(rows, view("s", { across: "d", ...sum }))
  expect(pivot.title).toBe("Sum Harga by Status and month")
  expect(grid).toEqual([
    ["", "January 2026", "February 2026", "No Date", "="],
    ["Baru", 5, 7, undefined, 12],
    ["Selesai", undefined, 10, undefined, 10],
    ["No Status", undefined, undefined, 1, 1],
    ["=", 5, 17, 1, 23],
  ])
})

test("total rata-rata dihitung dari barisnya, bukan dari rata-ratanya", () => {
  const { grid } = draw(
    rows,
    view("t", { across: "s", measure: "n", calculation: "average" })
  )
  expect(grid.at(-1)).toEqual(["=", 6, 10, 1, 5.75])
})

test("bawaan, tanpa kolom ke kanan, dan urutan menurun", () => {
  expect(pivotOf(view(), columns).title).toBe("Row count by Status and month")
  const v = view("t", { across: "" })
  expect(draw(rows, v).grid).toEqual([
    ["", "="],
    ["A", 2],
    ["B", 2],
    ["=", 4],
  ])
  v.sorts = [{ column: "t", direction: "desc" }]
  expect(draw(rows, v).rows.map((r) => r.label)).toEqual(["B", "A"])
})

test("pilihan ganda masuk ke tiap pilihannya, tetapi sekali di total", () => {
  const { grid, notes } = draw(
    [row({ m: ["1", "2"], n: 4 }), row({ m: ["2"], n: 3 })],
    view("m", { across: "", ...sum })
  )
  expect(grid).toEqual([
    ["", "="],
    ["Satu", 4],
    ["Dua", 7],
    ["=", 7],
  ])
  expect(notes).toHaveLength(1)
})

test("yang terlalu banyak tidak digambar, tetapi tetap dihitung", () => {
  const many = Array.from({ length: PIVOT_LIMITS.rows + 3 }, (_, i) =>
    row({ t: `T${i}`, n: 1 })
  )
  const data = draw(many, view("t", { across: "", ...sum }))
  expect(data.rows).toHaveLength(PIVOT_LIMITS.rows)
  expect(data.rows[10].label).toBe("T10")
  expect(data.total).toBe(PIVOT_LIMITS.rows + 3)
  expect(data.notes[0]).toContain("3 more rows")
})

test("kolom yang diganti ikut diganti di pengaturannya", () => {
  const v = view("s", { across: "d", ...sum })
  const next = replaceColumn("n", { id: "n2", name: "Harga", type: "number" })({
    columns,
    views: [v],
  }).views[0]
  expect(next.pivot).toMatchObject({ measure: "n2", across: "d" })
})
