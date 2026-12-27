import { expect, test } from "vitest"
import {
  besideDepth,
  besideSpans,
  drawnGroupings,
  groupBlocks,
  groupValues,
  loadItems,
  movedGroup,
  nestRows,
  orderGroups,
  painter,
  rowGroups,
  tableItems,
  ungroup,
  limitItems,
  withParents,
  type Grouping,
} from "./groups"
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
const by = (column: Column, interval: Grouping["interval"] = "month") => ({
  column,
  interval,
})
const named = (v: View, column: Column) =>
  rowGroups(rows, v, by(column, v.interval)).map((g) => [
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
    nestRows(rows, undefined),
    view({ column: "s", collapsed: ["group:b", "group:"] }),
    columns
  )
  expect(
    items.map((i) => ("row" in i ? i.row.page.id : `${i.group.key}:${i.open}`))
  ).toEqual(["b:false", "b,x:true", "d", "x:true", "a", ":false"])
  // Kolom kelompoknya sudah dihapus.
  expect(
    tableItems(nestRows(rows, undefined), view({ column: "hilang" }), columns)
  ).toHaveLength(5)
})

test("batas baris menyisakan yang pertama dan baris yang baru dibuat", () => {
  const text = (limit: number, kept: string[] = [], v = view()) =>
    limitItems(
      tableItems(nestRows(rows, undefined), v, columns),
      limit,
      new Set(kept)
    ).map((i) => ("row" in i ? i.row.page.id : `${i.group.key}:`))
  const all = rows.map((row) => row.page.id)
  expect(text(2)).toEqual(all.slice(0, 2))
  expect(text(9)).toEqual(all)
  expect(text(2, [all[4]])).toEqual([...all.slice(0, 2), all[4]])
  // Judul kelompok tidak dihitung, dan hanya ikut bila ada barisnya.
  const grouped = view({ column: "s" })
  const full = text(9, [], grouped)
  const last = full.at(-1)!
  const upTo = full.indexOf(full.filter((x) => !x.endsWith(":"))[1]) + 1
  expect(text(2, [], grouped)).toEqual(full.slice(0, upTo))
  expect(text(2, [last], grouped)).toEqual([
    ...full.slice(0, upTo),
    ...full.slice(-2),
  ])
})

test("kelompok yang berjajar punya batas baris sendiri", () => {
  const v = view({ column: "s", side: "top" })
  const layout = drawnGroupings(v, columns)
  const items = tableItems(nestRows(rows, undefined), v, columns)
  const loaded = loadItems(items, 1, new Set(), besideDepth(layout))
  const blocks = groupBlocks(loaded, 0)
  expect(blocks.map((b) => [b.group.label, b.items.length])).toEqual([
    ["Baru", 1],
    ["Baru, Selesai", 1],
    ["Selesai", 1],
    ["No Status", 1],
  ])
  expect(besideSpans(items, 0)).toEqual([
    { from: 0, to: 1 },
    { from: 2, to: 2 },
    { from: 3, to: 3 },
    { from: 4, to: 4 },
  ])
  // Selain itu semuanya satu tabel.
  expect(besideDepth(drawnGroupings(view({ column: "s" }), columns))).toBe(-1)
  expect(besideSpans(items, -1)).toBeUndefined()
})

test("atas lalu kiri digambar per baris, dan selnya tidak bisa dilipat", () => {
  const v = view({
    column: "s",
    side: "top",
    subgroup: { column: "t", side: "left" },
  })
  expect(drawnGroupings(v, columns).map((by) => by.column.id)).toEqual([
    "t",
    "s",
  ])
  const items = tableItems(
    nestRows(rows, undefined),
    { ...v, collapsed: ["group:2026-11/b"] },
    columns
  )
  const [november] = groupBlocks(items, 0)
  expect(groupBlocks(november.items, 1)[0].items).toHaveLength(2)
})

test("baris baru mendapat isi kelompoknya", () => {
  const [november, december, none] = rowGroups(rows, view(), by(columns[3]))
  const value = (group: typeof november) => groupValues(group, "2026-12-25")
  expect(value(november)).toEqual({ t: "2026-11-01" })
  expect(value(december)).toEqual({ t: "2026-12-25" })
  expect(value(none)).toEqual({ t: null })
  const formula: Column = { id: "f", name: "F", type: "formula" }
  expect(groupValues({ ...november, by: by(formula) }, "")).toBeUndefined()
})

test("kelompok tingkat kedua ada di dalam kelompoknya masing-masing", () => {
  const v = view({ column: "s", subgroup: { column: "t" } })
  const items = (collapsed: string[] = []) =>
    tableItems(nestRows(rows, undefined), { ...v, collapsed }, columns)
  const text = (collapsed?: string[]) =>
    items(collapsed).map((i) =>
      "row" in i
        ? i.row.page.id
        : `${i.group.within ? "- " : ""}${i.group.label} (${i.group.rows.length})`
    )
  expect(text()).toEqual([
    "Baru (2)",
    "- November 2026 (2)",
    "b",
    "e",
    "Baru, Selesai (1)",
    "- December 2026 (1)",
    "d",
    "Selesai (1)",
    "- December 2026 (1)",
    "a",
    "No Status (1)",
    "- No Tanggal (1)",
    "c",
  ])
  // Bulan yang sama di kelompok lain tidak ikut terlipat.
  const folded = text(["group:x/2026-12-01", "group:b"])
  expect(folded).toEqual([
    "Baru (2)",
    "Baru, Selesai (1)",
    "- December 2026 (1)",
    "d",
    "Selesai (1)",
    "- December 2026 (1)",
    "No Status (1)",
    "- No Tanggal (1)",
    "c",
  ])
  const inner = items().flatMap((i) => ("group" in i ? [i.group] : []))[1]
  expect(groupValues(inner, "2026-12-25")).toEqual({
    s: ["b"],
    t: "2026-11-01",
  })
  // Kolom yang sama dua kali hanya berguna untuk tanggal.
  expect(
    tableItems(
      nestRows(rows, undefined),
      view({ column: "s", subgroup: { column: "s" } }),
      columns
    )
  ).toHaveLength(9)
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

test("sub-baris tersusun di bawah induknya, juga saat dikelompokkan", () => {
  const list = [
    row("1", { s: ["b"] }),
    row("2", { up: ["1"], s: ["x"], n: 4 }),
    row("3", { up: ["2"] }),
    row("4", { s: ["x"] }),
    // Induknya tidak tampil.
    row("5", { up: ["hilang"], s: ["b"] }),
    // Saling menjadi induk: salah satunya tetap di tingkat teratas.
    row("6", { up: ["7"] }),
    row("7", { up: ["6"] }),
  ]
  const nesting = nestRows(list, "up")
  const shown = (v: View) =>
    tableItems(nesting, v, columns).map((i) =>
      "row" in i
        ? "-".repeat(i.depth) +
          i.row.page.id +
          (i.branch === "closed" ? "+" : "")
        : `[${i.group.label} ${i.group.rows.length}]`
    )
  expect(shown(view())).toEqual(["1", "-2", "--3", "4", "5", "7", "-6"])
  expect(shown(view({ collapsed: ["row:1"] }))).toEqual([
    "1+",
    "4",
    "5",
    "7",
    "-6",
  ])
  expect(shown(view({ column: "s" }))).toEqual([
    "[Baru 4]",
    "1",
    "-2",
    "--3",
    "5",
    "[Selesai 1]",
    "4",
    "[No Status 2]",
    "7",
    "-6",
  ])
  expect(nesting.parentOf("3")).toBe("2")
})

test("induk dari baris yang cocok tetap tampil, terbuka, dan tidak dihitung", () => {
  const family = [
    row("a", { up: null }),
    row("b", { up: ["a"] }),
    row("c", { up: ["b"] }),
    row("d", { up: null }),
  ]
  const tree = withParents([family[2]], family, "up")
  expect(tree.rows.map((r) => r.page.id)).toEqual(["a", "b", "c"])
  expect([...tree.context]).toEqual(["b", "a"])
  // Induk yang dilipat tidak menyembunyikan baris yang dicari.
  const items = tableItems(
    nestRows(tree.rows, "up"),
    view({ nest: "up", collapsed: ["row:a"] }),
    columns,
    tree.context
  )
  expect(items.map((i) => ("row" in i ? i.depth : -1))).toEqual([0, 1, 2])
  expect(withParents(family, family, "up").context.size).toBe(0)
  expect(withParents([family[2]], family, undefined).rows).toHaveLength(1)
})

test("urutan kelompok bisa ditentukan sendiri", () => {
  const status = by(columns[1])
  const labels = (order: Grouping["order"], v = view()) =>
    rowGroups(rows, v, { ...status, order }).map((g) => g.label)
  // Pilihan kelompoknya mengalahkan urutan barisnya.
  const sorted = view({ sorts: [{ column: "s", direction: "desc" }] })
  expect(labels("asc", sorted)).toEqual(labels("asc"))
  expect(labels("desc")).toEqual(labels(undefined, sorted))
  expect(labels(["", "x"])).toEqual([
    "No Status",
    "Selesai",
    "Baru",
    "Baru, Selesai",
  ])

  const move = (
    order: Grouping["order"],
    key: string,
    to: string,
    after = false
  ) => movedGroup(rows, view(), { ...status, order }, key, to, after)
  expect(move(undefined, "x", "b")).toEqual(["x", "b", "b,x", ""])
  expect(move(undefined, "b", "x", true)).toEqual(["b,x", "x", "b", ""])
  // Yang sedang tidak terlihat tetap diingat tempatnya.
  expect(move(["", "lain", "x"], "x", "")).toEqual([
    "x",
    "",
    "lain",
    "b",
    "b,x",
  ])
})

test("urutan disimpan di tingkatnya, dan naik saat tingkat atasnya dilepas", () => {
  const v = view({ column: "s", subgroup: { column: "t", side: "top" } })
  const config = { columns, views: [v] }
  const [first, second] = drawnGroupings(v, columns)
  const inner = orderGroups("v", second, ["b"])(config)
  expect(inner.views[0]).toEqual({
    ...v,
    subgroup: { column: "t", side: "top", order: ["b"] },
  })
  expect(orderGroups("v", first, "desc")(config).views[0]).toEqual({
    ...v,
    groupOrder: "desc",
  })
  expect(ungroup("v", first)(inner).views[0]).toMatchObject({
    column: "t",
    side: "top",
    groupOrder: ["b"],
    subgroup: undefined,
  })
  expect(ungroup("v", second)(inner).views[0]).toMatchObject({
    column: "s",
    subgroup: undefined,
  })
})
