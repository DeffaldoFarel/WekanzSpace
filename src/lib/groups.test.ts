import { expect, test } from "vitest"
import { groupValue, painter, rowGroups, tableItems } from "./groups"
import type { Page } from "./page-tree"
import {
  activeFilters,
  addFilter,
  applyView,
  editFilters,
  removeColumn,
  replaceColumn,
  valuesFromFilters,
  type Column,
  type Filter,
  type FilterGroup,
  type Row,
  type Values,
  type View,
} from "./table"

const columns: Column[] = [
  { id: "title", name: "Name", type: "title" },
  {
    id: "s",
    name: "Status",
    type: "multi",
    options: [
      { id: "b", name: "Baru", color: "gray" },
      { id: "x", name: "Selesai", color: "green" },
    ],
  },
  { id: "n", name: "Jumlah", type: "number" },
  { id: "t", name: "Tanggal", type: "date" },
]
const row = (id: string, values: Values): Row => ({
  page: { id, title: id, parent: "db", position: id } as Page,
  values,
})
const rows = [
  row("a", { s: ["x"], n: 5, t: "2026-12-24" }),
  row("b", { s: ["b"], n: 20, t: "2026-11-02" }),
  row("c", { n: 7 }),
  row("d", { s: ["b", "x"], n: 1, t: "2026-12-01T09:00" }),
  row("e", { s: ["b"], n: 9, t: "2026-11-30/2026-12-02" }),
]
const view = (more: Partial<View> = {}): View => ({
  id: "v",
  name: "",
  type: "table",
  filters: [],
  sorts: [],
  ...more,
})
const filter = (
  id: string,
  column: string,
  operator: Filter["operator"],
  value: Filter["value"]
): Filter => ({ id, column, operator, value })
const named = (v: View, column: Column) =>
  rowGroups(rows, v, column).map((g) => [
    g.label,
    g.rows.map((r) => r.page.id).join(""),
  ])

test("tiap baris masuk ke satu kelompok, berurutan menurut isinya", () => {
  expect(named(view(), columns[1])).toEqual([
    ["Baru", "be"],
    ["Baru, Selesai", "d"],
    ["Selesai", "a"],
    ["No Status", "c"],
  ])
  expect(named(view(), columns[3])).toEqual([
    ["November 2026", "be"],
    ["December 2026", "ad"],
    ["No Tanggal", "c"],
  ])
  // Urutannya mengikuti "Sort", tetapi yang kosong tetap paling akhir.
  const newest = view({ sorts: [{ column: "t", direction: "desc" }] })
  expect(named({ ...newest, interval: "year" }, columns[3])).toEqual([
    ["2026", "abde"],
    ["No Tanggal", "c"],
  ])
  expect(named(newest, columns[3]).map(([label]) => label)).toEqual([
    "December 2026",
    "November 2026",
    "No Tanggal",
  ])
})

test("kelompok yang dilipat hanya menyisakan judulnya", () => {
  const items = tableItems(
    rows,
    view({ column: "s", collapsed: ["group:b", "group:"] }),
    columns
  )
  expect(
    items.map((i) => ("row" in i ? i.row.page.id : `${i.group.key}:${i.open}`))
  ).toEqual(["b:false", "b,x:true", "d", "x:true", "a", ":false"])
  // Kolom kelompoknya sudah dihapus.
  expect(tableItems(rows, view({ column: "hilang" }), columns)).toHaveLength(5)
})

test("baris baru mendapat isi kelompoknya", () => {
  const [november, december, none] = rowGroups(rows, view(), columns[3])
  const value = (group: typeof november) =>
    groupValue(group, view(), columns[3], "2026-12-25")
  expect(value(november)).toBe("2026-11-01")
  expect(value(december)).toBe("2026-12-25")
  expect(value(none)).toBeNull()
  const formula: Column = { id: "f", name: "F", type: "formula" }
  expect(groupValue(november, view(), formula, "")).toBeUndefined()
})

// (Status berisi Selesai) dan (Jumlah > 4 atau (Tanggal kosong))
const nested = view({
  filters: [
    filter("1", "s", "contains", "x"),
    {
      id: "g",
      match: "any",
      filters: [
        filter("2", "n", "gt", 4),
        { id: "h", match: "all", filters: [filter("3", "t", "empty", null)] },
        // Belum lengkap, jadi tidak ikut dihitung.
        { id: "i", match: "all", filters: [filter("4", "n", "is", null)] },
      ],
    },
  ],
})
const passing = (v: View) =>
  applyView(rows, v, columns)
    .map((r) => r.page.id)
    .join("")

test("filter di dalam kelompok", () => {
  expect(passing(nested)).toBe("a")
  expect(passing({ ...nested, match: "any" })).toBe("abcde")
  expect(activeFilters(nested, columns).map((f) => f.id)).toEqual([
    "1",
    "2",
    "3",
  ])
  const strict = editFilters(nested.filters, "2", (f) => ({
    ...(f as Filter),
    value: 100,
  }))
  expect(passing({ ...nested, filters: strict })).toBe("")
  const wider = addFilter(nested.filters, "g", filter("5", "n", "is", 1))
  expect(passing({ ...nested, filters: wider })).toBe("ad")
  expect(editFilters(wider, "g", () => null)).toHaveLength(1)
})

test("isi baris baru dari filter bertingkat", () => {
  const v = view({
    filters: [
      filter("1", "s", "contains", "x"),
      {
        id: "g",
        match: "any",
        filters: [filter("2", "n", "gt", 4), filter("3", "n", "is", 8)],
      },
    ],
  })
  expect(valuesFromFilters(v, columns)).toEqual({ s: ["x"], n: 8 })
})

test("kolom yang dihapus hilang dari filter dan warna, yang diganti ikut", () => {
  const config = {
    columns,
    views: [
      {
        ...nested,
        colors: [
          {
            id: "w",
            when: filter("w", "n", "gt", 3),
            color: "red" as const,
            column: "t",
          },
        ],
      },
    ],
  }
  const [removed] = removeColumn("n")(config).views
  expect(removed.colors).toEqual([])
  const group = removed.filters[1] as FilterGroup
  expect(group.filters.map((f) => f.id)).toEqual(["h"])
  const [replaced] = replaceColumn("n", { ...columns[2], id: "m" })(
    config
  ).views
  expect(replaced.colors![0].when.column).toBe("m")
  expect(replaced.colors![0].column).toBe("t")
})

test("warna: aturan teratas yang cocok menang, sel terpisah dari baris", () => {
  const paint = painter(
    view({
      colors: [
        { id: "1", when: filter("1", "n", "gt", 8), color: "red" },
        { id: "2", when: filter("2", "n", "gt", 4), color: "yellow" },
        {
          id: "3",
          when: filter("3", "n", "gt", 8),
          color: "blue",
          column: "n",
        },
        // Perbandingannya tidak dikenal kolom angka.
        { id: "4", when: filter("4", "n", "contains", 1), color: "pink" },
      ],
    }),
    columns
  )
  expect(rows.map(paint)).toEqual([
    { "": "yellow" },
    { "": "red", n: "blue" },
    { "": "yellow" },
    undefined,
    { "": "red", n: "blue" },
  ])
})
