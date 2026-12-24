import { describe, expect, test } from "vitest"
import {
  addColumn,
  addOption,
  addView,
  applyView,
  formatValue,
  groupRows,
  missingColumn,
  newView,
  parseNumber,
  placeColumn,
  removeColumn,
  removeView,
  valuesFromFilters,
  viewColumn,
  type Column,
  type DatabaseConfig,
  type Filter,
  type Operator,
  type Row,
  type Sort,
  type Value,
  type Values,
  type View,
} from "./table"

const columns: Column[] = [
  { id: "title", name: "Nama", type: "title" },
  { id: "harga", name: "Harga", type: "number" },
  { id: "tgl", name: "Tanggal", type: "date" },
  {
    id: "status",
    name: "Status",
    type: "select",
    options: [
      { id: "z", name: "Belum", color: "gray" },
      { id: "a", name: "Selesai", color: "green" },
    ],
  },
  { id: "lunas", name: "Lunas", type: "checkbox" },
]

let order = 0
const row = (title: string, values: Values): Row => ({
  page: {
    id: title,
    title,
    parent: "db",
    position: `a${order++}`,
    trashedAt: null,
    created: "",
    updated: "",
  },
  values,
})
const rows = [
  row("Kopi", { harga: 20000, tgl: "2026-12-01", status: "a", lunas: true }),
  row("teh 10", { harga: 5000, tgl: "2026-11-30", status: "z" }),
  row("Teh 9", { status: "sudah-dihapus", harga: "bukan angka" }),
]

const view = (filters: Partial<Filter>[] = [], sorts: Sort[] = []): View => ({
  id: "v",
  name: "",
  type: "table",
  filters: filters.map((f, i) => ({ id: `${i}`, ...f }) as Filter),
  sorts,
})
const names = (v: View, keep?: Set<string>) =>
  applyView(rows, v, columns, keep).map((r) => r.page.id)
const where = (column: string, operator: Operator, value: Value = null) =>
  names(view([{ column, operator, value }]))

describe("filter", () => {
  test("tiap tipe kolom", () => {
    expect(where("title", "contains", "TEH")).toEqual(["teh 10", "Teh 9"])
    expect(where("harga", "gte", 5000)).toEqual(["Kopi", "teh 10"])
    expect(where("harga", "lt", 20000)).toEqual(["teh 10"])
    expect(where("tgl", "gt", "2026-11-30")).toEqual(["Kopi"])
    expect(where("status", "is", "a")).toEqual(["Kopi"])
    expect(where("status", "isNot", "a")).toEqual(["teh 10", "Teh 9"])
    expect(where("lunas", "is", false)).toEqual(["teh 10", "Teh 9"])
  })

  test("nilai yang tidak sah dan pilihan yang sudah dihapus dianggap kosong", () => {
    expect(where("harga", "empty")).toEqual(["Teh 9"])
    expect(where("status", "empty")).toEqual(["Teh 9"])
  })

  test("filter belum lengkap atau kolomnya hilang tidak menyembunyikan baris", () => {
    expect(where("title", "contains", null)).toHaveLength(3)
    expect(where("title", "contains", "")).toHaveLength(3)
    expect(where("hilang", "is", "x")).toHaveLength(3)
  })

  test("beberapa filter harus cocok semua, kecuali baris yang dipertahankan", () => {
    const both = view([
      { column: "title", operator: "contains", value: "teh" },
      { column: "harga", operator: "notEmpty", value: null },
    ])
    expect(names(both)).toEqual(["teh 10"])
    expect(names(both, new Set(["Kopi"]))).toEqual(["Kopi", "teh 10"])
  })

  test("baris baru mewarisi nilai filter", () => {
    const filters = view([
      { column: "status", operator: "is", value: "a" },
      { column: "lunas", operator: "is", value: true },
      { column: "harga", operator: "gt", value: 5 },
    ])
    expect(valuesFromFilters(filters, columns)).toEqual({
      status: "a",
      lunas: true,
    })
  })
})

describe("urutan", () => {
  const sorted = (...sorts: Sort[]) => names(view([], sorts))
  test("angka di dalam teks, urutan pilihan, dan yang kosong di bawah", () => {
    expect(sorted({ column: "title", direction: "asc" })).toEqual([
      "Kopi",
      "Teh 9",
      "teh 10",
    ])
    expect(sorted({ column: "status", direction: "asc" })).toEqual([
      "teh 10",
      "Kopi",
      "Teh 9",
    ])
    expect(sorted({ column: "harga", direction: "asc" }).at(-1)).toBe("Teh 9")
    expect(sorted({ column: "harga", direction: "desc" }).at(-1)).toBe("Teh 9")
  })

  test("urutan kedua dipakai saat yang pertama sama", () => {
    expect(
      sorted(
        { column: "lunas", direction: "asc" },
        { column: "title", direction: "asc" }
      )
    ).toEqual(["Teh 9", "teh 10", "Kopi"])
  })
})

test("membaca angka gaya Indonesia", () => {
  const cases: [string, number | undefined][] = [
    ["1.500", 1500],
    ["1.234.567,89", 1234567.89],
    ["1,5", 1.5],
    ["1.5", 1.5],
    ["-2", -2],
    ["0,25", 0.25],
    ["10 000", 10000],
    ["abc", undefined],
    ["1,2,3", undefined],
    ["", undefined],
  ]
  for (const [text, expected] of cases) {
    expect(parseNumber(text), text).toBe(expected)
  }
  expect(formatValue(columns[1], 1234.5)).toBe("1.234,5")
  expect(formatValue(columns[2], "2026-12-01")).toBe("1 Des 2026")
})

describe("susunan kolom", () => {
  const config: DatabaseConfig = {
    columns,
    views: [
      view(
        [{ column: "harga", operator: "empty", value: null }],
        [{ column: "harga", direction: "asc" }]
      ),
    ],
  }
  const ids = (c: DatabaseConfig) => c.columns.map((x) => x.id)

  test("menghapus kolom ikut membersihkan filter dan urutannya", () => {
    const next = removeColumn("harga")(config)
    expect(ids(next)).not.toContain("harga")
    expect(next.views[0].filters).toEqual([])
    expect(next.views[0].sorts).toEqual([])
    expect(ids(removeColumn("title")(config))).toContain("title")
  })

  test("memindahkan kolom", () => {
    expect(ids(placeColumn("lunas", "harga")(config))).toEqual([
      "title",
      "lunas",
      "harga",
      "tgl",
      "status",
    ])
    expect(ids(placeColumn("harga", null)(config)).at(-1)).toBe("harga")
  })

  test("menambah kolom atau pilihan dua kali tidak menggandakan", () => {
    const add = addColumn({ id: "baru", name: "", type: "text" })
    expect(add(add(config)).columns).toHaveLength(6)
    const option = addOption("status", { id: "n", name: "N", color: "red" })
    expect(option(option(config)).columns[3].options).toHaveLength(3)
  })
})

describe("kanban dan kalender", () => {
  const config: DatabaseConfig = { columns, views: [view()] }

  test("pilihan yang sudah dihapus masuk kelompok tanpa pilihan", () => {
    const groups = groupRows(rows, columns[3])
    expect(
      [...groups].map(([id, list]) => [id, list.map((r) => r.page.id)])
    ).toEqual([
      ["a", ["Kopi"]],
      ["z", ["teh 10"]],
      [null, ["Teh 9"]],
    ])
  })

  test("kolom penyusun beralih ke kolom sejenis bila yang lama dihapus", () => {
    const board = { ...newView("board", config), column: "hilang" }
    expect(viewColumn(board, columns)?.id).toBe("status")
    expect(viewColumn(newView("calendar", config), columns)?.id).toBe("tgl")
    expect(viewColumn(view(), columns)).toBeUndefined()
  })

  test("kolom baru hanya dibuat bila memang belum ada", () => {
    const board = newView("board", config)
    expect(missingColumn(board, columns)).toBeUndefined()
    expect(missingColumn(board, [columns[0]])?.type).toBe("select")
    expect(missingColumn(view(), [columns[0]])).toBeUndefined()
  })

  test("tampilan tidak ganda dan yang terakhir tidak bisa dihapus", () => {
    const board = newView("board", config)
    const two = addView(board)(addView(board)(config))
    expect(two.views).toHaveLength(2)
    expect(newView("board", two).name).toBe("Kanban 2")
    const one = removeView("v")(two)
    expect(one.views).toEqual([board])
    expect(removeView(board.id)(one).views).toEqual([board])
  })
})
