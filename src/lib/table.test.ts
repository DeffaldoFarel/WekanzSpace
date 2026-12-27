import { describe, expect, test } from "vitest"
import {
  addColumn,
  addOption,
  addView,
  applyView,
  changeOperator,
  changeForm,
  changeMany,
  convertColumn,
  copyView,
  defaultDatabase,
  formatValue,
  getValue,
  groupRows,
  hideColumn,
  insertColumn,
  linkTarget,
  lockTable,
  missingColumn,
  narrowView,
  newFilter,
  newView,
  plainValue,
  placeColumn,
  placeView,
  readAnswers,
  removeColumn,
  removeView,
  replaceColumn,
  retypeView,
  searchRows,
  sharedValue,
  valueFilters,
  valuesFromFilters,
  viewColumn,
  visibleColumns,
  alwaysHidden,
  columnOrder,
  orderedColumns,
  changeColumn,
  cellLink,
  placeOption,
  setStatus,
  sortOptions,
  textReader,
  placeInRows,
  rowColumns,
  type Column,
  type DatabaseConfig,
  type Filter,
  type Operator,
  type Row,
  type Sort,
  type StatusGroup,
  type Value,
  type Values,
  type View,
} from "./table"
import { parseNumber } from "./number-format"
import { calculationsFor, footerText } from "./summary"

const columns: Column[] = [
  { id: "title", name: "Name", type: "title" },
  { id: "harga", name: "Harga", type: "number" },
  { id: "tgl", name: "Date", type: "date" },
  {
    id: "status",
    name: "Status",
    type: "select",
    options: [
      { id: "z", name: "Not started", color: "gray" },
      { id: "a", name: "Done", color: "green" },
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

  test("menyaring menurut isi sebuah sel, tanpa melonggarkan syarat lain", () => {
    const like = (title: string, id: string, from = view()) => {
      const column = columns.find((c) => c.id === id)!
      const source = rows.find((r) => r.page.id === title)!
      const filters = valueFilters(column, getValue(source, column))
      return names({ ...from, ...narrowView(from, filters) })
    }
    expect(like("Kopi", "status")).toEqual(["Kopi"])
    expect(like("Teh 9", "status")).toEqual(["Teh 9"])
    expect(like("Kopi", "tgl")).toEqual(["Kopi"])
    expect(like("teh 10", "lunas")).toEqual(["teh 10", "Teh 9"])
    const any = {
      ...view([
        { column: "harga", operator: "is", value: 5000 },
        { column: "title", operator: "contains", value: "kopi" },
      ]),
      match: "any" as const,
    }
    expect(like("Kopi", "lunas", any)).toEqual(["Kopi"])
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

test("tampilan disalin di sebelahnya, dipindah, dan dikembalikan", () => {
  const named = (name: string): View => ({ ...view(), id: name, name })
  const start = { columns, views: ["A", "B", "C"].map(named) }
  const list = (config: { views: View[] }) => config.views.map((v) => v.name)
  const copy = copyView(start.views[0], start.views)
  expect(copy.id).not.toBe("A")
  const copied = addView(copy, "A")(start)
  expect(list(copied)).toEqual(["A", "A (copy)", "B", "C"])
  expect(addView(copy, "A")(copied)).toBe(copied)
  expect(list(placeView("C", "A")(start))).toEqual(["C", "A", "B"])
  expect(list(placeView("A", null)(start))).toEqual(["B", "C", "A"])
  const without = removeView("A")(start)
  expect(list(addView(start.views[0], null)(without))).toEqual(["A", "B", "C"])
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

test("membaca angka gaya Inggris", () => {
  const cases: [string, number | undefined][] = [
    ["1,500", 1500],
    ["1,234,567.89", 1234567.89],
    ["1.5", 1.5],
    ["1.500", 1.5],
    ["-2", -2],
    ["0.25", 0.25],
    ["10 000", 10000],
    ["1,5", undefined],
    ["abc", undefined],
    ["1,2,3", undefined],
    ["", undefined],
  ]
  for (const [text, expected] of cases) {
    expect(parseNumber(text), text).toBe(expected)
  }
  expect(formatValue(columns[1], 1234.5)).toBe("1,234.5")
  expect(formatValue(columns[2], "2026-12-01")).toBe("Dec 1, 2026")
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

  test("memindahkan kolom di satu tampilan saja", () => {
    const [first] = config.views
    const two = { ...config, views: [first, { ...first, id: "lain" }] }
    const shown = (c: DatabaseConfig, index = 0) =>
      orderedColumns(c.columns, columnOrder(c.views, c.views[index])).map(
        (x) => x.id
      )
    const place = (id: string, before: string | null) =>
      placeColumn(first.id, id, before)
    const next = place("lunas", "harga")(two)
    const moved = ["title", "lunas", "harga", "tgl", "status"]
    expect(shown(next)).toEqual(moved)
    expect(shown(next, 1)).toEqual(ids(config))
    expect(shown(place("harga", null)(two)).at(-1)).toBe("harga")
    expect(place("hilang", "harga")(two)).toEqual(two)
    // Nama barisnya ikut bisa digeser, dan kolom lain bisa di kirinya.
    expect(shown(place("title", "tgl")(two)).slice(0, 3)).toEqual([
      "harga",
      "title",
      "tgl",
    ])
    const left = place("lunas", "title")(two)
    expect(shown(left).slice(0, 2)).toEqual(["lunas", "title"])
    expect(shown(left, 1)).toEqual(ids(config))
    expect(
      ids({ ...two, columns: orderedColumns(config.columns, []) })[0]
    ).toBe("title")

    // Tampilan selain tabel dan tabel baru mengikuti tabel yang pertama.
    const board = newView("board", next)
    expect(columnOrder([...next.views, board], board)).toEqual(moved)
    expect(newView("table", next).order).toEqual(moved)
    expect(newView("table", two)).not.toHaveProperty("order")

    // Kolom baru, pengganti, dan yang dihapus menyesuaikan di tiap tampilan.
    const added: Column = { id: "baru", name: "New", type: "text" }
    const inserted = insertColumn(added, "right", "lunas")(next)
    expect(shown(inserted).slice(0, 3)).toEqual(["title", "lunas", "baru"])
    expect(shown(inserted, 1).at(-1)).toBe("baru")
    expect(shown(addColumn(added)(next)).at(-1)).toBe("baru")
    expect(shown(replaceColumn("lunas", added)(next))[1]).toBe("baru")
    expect(shown(removeColumn("lunas")(next))).toEqual(
      moved.filter((id) => id !== "lunas")
    )

    // Batas kolom beku tidak terbawa oleh kolom yang dipindah.
    const frozen = { ...config, views: [{ ...first, frozen: "tgl" }] }
    const limit = (change: ReturnType<typeof placeColumn>) =>
      change(frozen).views[0].frozen
    expect(limit(place("tgl", null))).toBe("harga")
    expect(limit(place("tgl", "harga"))).toBe("harga")
    expect(limit(place("status", "harga"))).toBe("tgl")
    const reordered = place("status", "harga")(frozen)
    expect(removeColumn("tgl")(reordered).views[0].frozen).toBe("harga")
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

  test("jenis tampilan diganti dan kembali tanpa kehilangan pengaturannya", () => {
    const own = { ...view(), column: "s", hidden: ["x"], name: "Table 2" }
    const calendar = retypeView(own, "calendar", [own])
    // Kolom kelompok bukan kolom tanggal.
    expect(calendar).toMatchObject({
      id: own.id,
      type: "calendar",
      name: "Calendar",
      hidden: ["x"],
    })
    expect(calendar.column).toBeUndefined()
    const dated = { ...calendar, column: "d" }
    const board = retypeView(dated, "board", [dated])
    expect(board.column).toBeUndefined()
    expect(retypeView(board, "calendar", [board]).column).toBe("d")
    expect(retypeView(dated, "table", [dated]).column).toBe("s")
    // Papan memakai kelompok yang sama, dan nama buatan sendiri tetap.
    const named = { ...own, name: "Belanja" }
    expect(retypeView(named, "board", [named])).toMatchObject({
      name: "Belanja",
      column: "s",
    })
  })

  test("halaman baris punya urutan dan kolom terlipatnya sendiri", () => {
    const [table] = config.views
    const start = { ...config, views: [{ ...table, hidden: ["tgl"] }] }
    const shown = (c: DatabaseConfig, values: Values = {}) => {
      const row = { page: { title: "A" }, values } as unknown as Row
      const { columns, tucked } = rowColumns(c.columns, c, row)
      return [columns.map((x) => x.id).join(" "), tucked.join(" ")]
    }
    expect(shown(start)).toEqual(["harga tgl status lunas", "tgl"])
    const moved = placeInRows("lunas", "harga")(start)
    expect(shown(moved)[0]).toBe("lunas harga tgl status")
    expect(shown(placeInRows("lunas", null)(moved))[0]).toBe(
      "harga tgl status lunas"
    )
    // Tampilan tabelnya tidak ikut berubah, dan sebaliknya.
    expect(moved.views).toEqual(start.views)
    expect(shown(placeColumn(table.id, "status", "harga")(moved))[0]).toBe(
      "lunas harga tgl status"
    )
    expect(placeInRows("hilang", null)(start)).toEqual(start)

    const set = (id: string, onPage: Column["onPage"]) =>
      changeColumn(id, () => ({ onPage }))
    expect(shown(set("tgl", "always")(start))[1]).toBe("")
    const filled = set("harga", "filled")(start)
    expect(shown(filled)[1]).toBe("harga tgl")
    expect(shown(filled, { harga: 0 })[1]).toBe("tgl")

    // Pengganti menempati tempat yang sama, dan yang dihapus tidak tertinggal.
    const added: Column = { id: "baru", name: "New", type: "text" }
    expect(shown(replaceColumn("lunas", added)(moved))[0]).toBe(
      "baru harga tgl status"
    )
    expect(removeColumn("lunas")(moved).automations?.rowOrder).not.toContain(
      "lunas"
    )
  })

  test("kunci tidak menghapus aturan, dan aturan tidak membuka kunci", () => {
    const rules = [{ id: "r", when: { column: "s" }, then: [] }] as never
    const locked = lockTable("setup")({ ...config, automations: { rules } })
    expect(locked.automations).toEqual({ rules, lock: "setup" })
    expect(removeColumn("s")(locked).automations?.lock).toBe("setup")
    expect(lockTable(undefined)(locked).automations?.lock).toBeUndefined()
  })

  test("tampilan tidak ganda dan yang terakhir tidak bisa dihapus", () => {
    const board = newView("board", config)
    const two = addView(board)(addView(board)(config))
    expect(two.views).toHaveLength(2)
    expect(newView("board", two).name).toBe("Board 2")
    const one = removeView("v")(two)
    expect(one.views).toEqual([board])
    expect(removeView(board.id)(one).views).toEqual([board])
  })
})

describe("pilihan ganda, tautan, dan rentang tanggal", () => {
  const tags: Column = {
    id: "label",
    name: "Label",
    type: "multi",
    options: [
      { id: "u", name: "Urgen", color: "red" },
      { id: "r", name: "Rumah", color: "blue" },
      { id: "k", name: "Kantor", color: "green" },
    ],
  }
  const time: Column = { id: "waktu", name: "Waktu", type: "date" }
  const all = [columns[0], tags, time]
  const list = [
    row("A", { label: ["r", "u"], waktu: "2026-12-24T09:00" }),
    row("B", { label: ["k", "hilang"], waktu: "2026-12-20/2026-12-26" }),
    row("C", { label: ["hilang"], waktu: "2026-13-40" }),
  ]
  const show = (v: View) => applyView(list, v, all).map((r) => r.page.id)
  const find = (column: string, operator: Operator, value: Value = null) =>
    show(view([{ column, operator, value }]))

  test("filter", () => {
    expect(find("label", "contains", "u")).toEqual(["A"])
    expect(find("label", "notContains", "u")).toEqual(["B", "C"])
    expect(find("label", "empty")).toEqual(["C"])
    expect(find("waktu", "is", "2026-12-24")).toEqual(["A", "B"])
    expect(find("waktu", "lt", "2026-12-24")).toEqual(["B"])
    expect(find("waktu", "gt", "2026-12-23")).toEqual(["A"])
    expect(find("waktu", "empty")).toEqual(["C"])
  })

  test("beberapa pilihan sekaligus", () => {
    expect(find("label", "contains", ["u", "k"])).toEqual(["A", "B"])
    expect(find("label", "containsAll", ["u", "r"])).toEqual(["A"])
    expect(find("label", "containsAll", ["u", "k"])).toEqual([])
    expect(find("label", "notContains", ["u", "k"])).toEqual(["C"])
    // Daftar yang kosong belum menyaring apa pun.
    expect(find("label", "contains", [])).toHaveLength(3)
  })

  test("perbandingan tanggal", () => {
    expect(find("waktu", "lte", "2026-12-24")).toEqual(["A", "B"])
    expect(find("waktu", "gte", "2026-12-21")).toEqual(["A"])
    // Yang kosong ikut, seperti di jenis kolom lainnya.
    expect(find("waktu", "isNot", "2026-12-26")).toEqual(["A", "C"])
    const between = ["2026-12-25", "2026-12-30"]
    expect(find("waktu", "between", between)).toEqual(["B"])
    expect(find("waktu", "between", between.toReversed())).toEqual(["B"])
    expect(find("waktu", "notBetween", between)).toEqual(["A", "C"])
    // Belum lengkap, jadi belum menyaring.
    expect(find("waktu", "between", ["2026-12-25", ""])).toHaveLength(3)
  })

  test("rentang tanggal yang mengikuti hari ini", () => {
    const at = (now: string, operator: Operator, value: Value) =>
      applyView(
        list,
        view([{ column: "waktu", operator, value }]),
        all,
        undefined,
        undefined,
        now
      ).map((r) => r.page.id)
    expect(at("2026-12-24", "is", "today")).toEqual(["A", "B"])
    expect(at("2026-12-27", "is", "today")).toEqual([])
    expect(at("2026-12-27", "is", "last-week")).toEqual(["A", "B"])
    expect(at("2027-01-01", "is", "last-month")).toEqual(["A", "B"])
    expect(at("2026-12-22", "is", "year-to-date")).toEqual(["B"])
    // Sebelum dan sesudah berarti di luar seluruh rentangnya.
    expect(at("2026-12-14", "gt", "this-week")).toEqual(["A", "B"])
    expect(at("2026-12-21", "gt", "this-week")).toEqual([])
    expect(at("2026-12-21", "lte", "this-week")).toEqual(["A", "B"])
    expect(at("2026-12-27", "lt", "this-week")).toEqual(["A", "B"])
  })

  test("mengganti perbandingan membawa nilainya", () => {
    const filter = (operator: Operator, value: Value) => ({
      ...newFilter(time),
      operator,
      value,
    })
    expect(changeOperator(filter("is", "2026-12-24"), "between").value).toEqual(
      ["2026-12-24", ""]
    )
    expect(changeOperator(filter("is", "today"), "gt").value).toBe("today")
    expect(
      changeOperator(filter("between", ["2026-12-24", ""]), "is").value
    ).toBe("2026-12-24")
    // Lewat "is empty", pasangan nilainya tidak tertinggal di "is".
    const emptied = changeOperator(filter("between", ["5", "7"]), "empty")
    expect(changeOperator(emptied, "is").value).toBeNull()
    expect(changeOperator(filter("gt", 5), "between").value).toEqual(["5", ""])
    expect(changeOperator(filter("between", ["5", "7"]), "is").value).toBe(5)
  })

  test("baris baru mengikuti pilihan pertama dan rentangnya", () => {
    const values = (column: string, operator: Operator, value: Value) =>
      valuesFromFilters(
        view([{ column, operator, value }]),
        all,
        false,
        "2026-12-24"
      )
    expect(values("label", "contains", ["k", "u"])).toEqual({ label: ["k"] })
    expect(values("label", "containsAll", ["k", "u"])).toEqual({
      label: ["k", "u"],
    })
    expect(values("waktu", "is", "this-year")).toEqual({ waktu: "2026-12-24" })
    expect(values("waktu", "is", "next-year")).toEqual({ waktu: "2027-01-01" })
  })

  test("teks dan angka", () => {
    const names = (operator: Operator, value: Value) =>
      applyView(list, view([{ column: "title", operator, value }]), all).map(
        (r) => r.page.id
      )
    expect(names("isNot", "a")).toEqual(["B", "C"])
    expect(names("startsWith", "b")).toEqual(["B"])
    expect(names("endsWith", "C")).toEqual(["C"])
    const count: Column = { id: "n", name: "N", type: "number" }
    const numbers = [1, 5, 9, null].map((n) => row(String(n), { n }))
    const has = (operator: Operator, value: Value) =>
      applyView(numbers, view([{ column: "n", operator, value }]), [count]).map(
        (r) => r.values.n
      )
    expect(has("isNot", 5)).toEqual([1, 9, null])
    expect(has("between", ["9", "5"])).toEqual([5, 9])
    expect(has("notBetween", ["2", "10"])).toEqual([1, null])
  })

  test("urutan mengikuti pilihan dan waktu mulainya", () => {
    expect(show(view([], [{ column: "label", direction: "asc" }]))).toEqual([
      "A",
      "B",
      "C",
    ])
    expect(show(view([], [{ column: "waktu", direction: "asc" }]))).toEqual([
      "B",
      "A",
      "C",
    ])
  })

  test("cukup satu syarat yang cocok", () => {
    const either = {
      ...view([
        { column: "label", operator: "contains", value: "u" },
        { column: "label", operator: "contains", value: "k" },
        { column: "title", operator: "contains", value: null },
      ]),
      match: "any" as const,
    }
    expect(show(either)).toEqual(["A", "B"])
    expect(valuesFromFilters(either, all)).toEqual({ label: ["u"] })
    expect(valuesFromFilters({ ...either, match: "all" }, all)).toEqual({
      label: ["u", "k"],
    })
    expect(show({ ...view(), match: "any" })).toHaveLength(3)
  })

  test("pencarian mencocokkan setiap kata di sel mana pun", () => {
    const search = (query: string, keep?: Set<string>) =>
      searchRows(list, query, all, keep).map((r) => r.page.id)
    expect(search("urgen")).toEqual(["A"])
    expect(search("  URGEN rumah ")).toEqual(["A"])
    expect(search("urgen kantor")).toEqual([])
    expect(search("dec 24")).toEqual(["A"])
    expect(search("2026-12-24")).toEqual(["A"])
    expect(search(" ")).toHaveLength(3)
    expect(search("urgen", new Set(["C"]))).toEqual(["A", "C"])
  })

  test("teks untuk ekspor", () => {
    expect(plainValue(tags, ["r", "u"])).toBe("Rumah, Urgen")
    expect(plainValue(time, "2026-12-24T09:00/2026-12-25T10:30")).toBe(
      "2026-12-24 09:00 → 2026-12-25 10:30"
    )
  })

  test("hanya tautan yang aman yang bisa dibuka", () => {
    expect(linkTarget("contoh.com/a")).toBe("https://contoh.com/a")
    expect(linkTarget("http://contoh.com")).toBe("http://contoh.com")
    expect(linkTarget("mailto:a@example.com")).toBe("mailto:a@example.com")
    expect(linkTarget("javascript:alert(1)")).toBeUndefined()
    expect(linkTarget("data:text/html,x")).toBeUndefined()
    expect(linkTarget("dua kata")).toBeUndefined()
  })
})

describe("mengganti jenis kolom", () => {
  const text: Column = { id: "t", name: "T", type: "text", width: 90 }
  const convert = (
    column: Column,
    type: Column["type"],
    ...values: Value[]
  ) => {
    const result = convertColumn(
      column,
      type,
      Object.fromEntries(values.map((v, i) => [i, { [column.id]: v }]))
    )
    return {
      ...result,
      shown: values.map((_, i) =>
        formatValue(result.column, result.values[i] ?? null)
      ),
    }
  }

  test("teks menjadi angka, tanggal, dan centang", () => {
    const number = convert(text, "number", "1,500", "2.5", "abc", null)
    expect(number.values).toEqual({ 0: 1500, 1: 2.5 })
    expect(number.lost).toBe(1)
    expect(number.column).toMatchObject({ name: "T", width: 90 })
    expect(number.column.id).not.toBe("t")
    expect(
      convert(
        text,
        "date",
        "12/24/2026",
        "Dec 1, 2026 9:30 AM",
        "2026-12-24 → 2026-12-20",
        "31/02/2026",
        "besok\nlusa"
      )
    ).toMatchObject({
      values: {
        0: "2026-12-24",
        1: "2026-12-01T09:30",
        2: "2026-12-20/2026-12-24",
      },
      lost: 2,
    })
    expect(convert(text, "checkbox", "Yes", "tidak", "mungkin")).toMatchObject({
      values: { 0: true, 1: false },
      lost: 1,
    })
  })

  test("teks menjadi pilihan tanpa pilihan kembar", () => {
    const select = convert(text, "select", "Rumah", "rumah", "x".repeat(101))
    expect(select.column.options).toHaveLength(1)
    expect(select.shown).toEqual(["Rumah", "Rumah", ""])
    expect(select.lost).toBe(1)
    const multi = convert(text, "multi", "a, b", "b,, b", ",")
    expect(multi.shown).toEqual(["a, b", "b", ""])
    expect(multi.lost).toBe(1)
  })

  test("pilihan tetap memakai pilihan yang sama", () => {
    const status = columns[3]
    const multi = convert(status, "multi", "a", "sudah-dihapus")
    expect(multi.values).toEqual({ 0: ["a"] })
    expect(multi.lost).toBe(0)
    const single = convert(multi.column, "select", ["z", "a"], ["a"])
    expect(single.values).toEqual({ 0: "z", 1: "a" })
    expect(single.lost).toBe(1)
    expect(convert(status, "text", "a").values).toEqual({ 0: "Done" })
  })

  test("angka bolak-balik lewat teks tidak berubah", () => {
    const numbers = [1.234, 1500, -0.5]
    const asText = convert(columns[1], "text", ...numbers)
    const back = convert(
      asText.column,
      "number",
      ...Object.values(asText.values)
    )
    expect(Object.values(back.values)).toEqual(numbers)
  })

  test("kolom diganti di tempatnya, dan bisa dikembalikan", () => {
    const sorts: Sort[] = [{ column: "harga", direction: "asc" }]
    const config: DatabaseConfig = { columns, views: [view([], sorts)] }
    const next: Column = { id: "baru", name: "Harga", type: "text" }
    const changed = replaceColumn("harga", next)(config)
    // ID lamanya dicatat untuk rumus di tengah tulisan.
    expect(changed.columns[1]).toEqual({ ...next, was: ["harga"] })
    expect(changed.views[0].sorts[0].column).toBe("baru")
    expect(replaceColumn("baru", columns[1])(changed)).toEqual(config)
  })
})

describe("kolom tersembunyi, beku, dan sisipan", () => {
  const config: DatabaseConfig = {
    columns,
    views: [{ ...view([]), hidden: ["tgl"], frozen: "status" }],
  }
  const ids = (list: Column[]) => list.map((c) => c.id)

  test("disembunyikan per tampilan, kecuali nama barisnya", () => {
    expect(ids(visibleColumns(columns, ["title", "tgl"]))).toEqual([
      "title",
      "harga",
      "status",
      "lunas",
    ])
    expect(visibleColumns(columns, ["sudah-dihapus"])).toBe(columns)
    // Halaman baris melipat yang tersembunyi di semua tampilan tabelnya.
    const [table] = config.views
    const other = { ...table, id: "lain", hidden: ["harga", "tgl"] }
    const board = { ...newView("board", config), hidden: [] }
    expect(alwaysHidden([board, table, other])).toEqual(["tgl"])
    expect(alwaysHidden([table, { ...other, hidden: undefined }])).toEqual([])
    expect(alwaysHidden([board])).toEqual([])
    const id = config.views[0].id
    const hidden = hideColumn(id, "harga", true)(config)
    expect(hidden.views[0].hidden).toEqual(["tgl", "harga"])
    expect(hideColumn(id, "tgl", false)(hidden).views[0].hidden).toEqual([
      "harga",
    ])
  })

  test("kolom baru masuk tepat di sebelahnya, sekali saja", () => {
    const added: Column = { id: "baru", name: "New", type: "text" }
    const left = insertColumn(added, "left", "tgl")(config)
    expect(ids(left.columns).slice(1, 4)).toEqual(["harga", "baru", "tgl"])
    expect(insertColumn(added, "left", "tgl")(left)).toBe(left)
    const right = insertColumn(added, "right", "tgl")(config)
    expect(ids(right.columns).slice(2, 5)).toEqual(["tgl", "baru", "status"])
    // Kolom sebelahnya baru saja dihapus di tab lain.
    const lost = insertColumn(added, "left", "sudah-dihapus")(config)
    expect(ids(lost.columns).at(-1)).toBe("baru")
  })

  test("mengikuti kolom yang diganti atau dihapus", () => {
    const next: Column = { id: "baru", name: "New", type: "text" }
    expect(replaceColumn("tgl", next)(config).views[0].hidden).toEqual(["baru"])
    expect(replaceColumn("status", next)(config).views[0].frozen).toBe("baru")
    expect(removeColumn("tgl")(config).views[0].hidden).toEqual([])
    // Yang beku mundur ke kolom di kirinya.
    expect(removeColumn("status")(config).views[0].frozen).toBe("tgl")
  })
})

describe("mengubah banyak baris", () => {
  test("isi bersama hanya yang sama di semua baris", () => {
    const rows = [
      row("a", { harga: 1, status: "z" }),
      row("b", { harga: 2, status: "z" }),
    ]
    expect(sharedValue(rows, columns[1])).toBeNull()
    expect(sharedValue(rows, columns[3])).toBe("z")
  })

  test("daftar hanya bertambah atau berkurang, tidak ditimpa", () => {
    expect(changeMany(["z", null], "a")).toEqual(["a", "a"])
    expect(changeMany([["x"], null], ["y"])).toEqual([["x", "y"], ["y"]])
    // "x" ada di semuanya, lalu dilepas; "y" milik satu baris tetap.
    expect(changeMany([["x", "y"], ["x"]], null)).toEqual([["y"], null])
    expect(changeMany([["x", "y"], ["x"]], ["x", "z"])).toEqual([
      ["x", "y", "z"],
      ["x", "z"],
    ])
  })
})

describe("formulir", () => {
  test("isian diperiksa dan diubah menjadi isi baris", () => {
    const questions = columns.filter((c) => c.id !== "status")
    expect(
      readAnswers(
        { title: " Kopi ", harga: "1.5", lunas: false },
        questions,
        []
      )
    ).toEqual({ title: "Kopi", values: { harga: 1.5 }, errors: {} })
    const { values, errors } = readAnswers(
      { title: "  ", harga: "mahal" },
      questions,
      ["title", "harga", "lunas"]
    )
    expect(values).toEqual({})
    expect(Object.keys(errors).sort()).toEqual(["harga", "lunas", "title"])
    expect(errors.harga).toBe("Enter a number.")
  })

  test("yang salah pertama menurut urutan pertanyaan, juga bila ID-nya angka", () => {
    const questions: Column[] = [
      { id: "title", name: "Nama", type: "title" },
      { id: "85224836", name: "Status", type: "text" },
    ]
    const required = ["title", "85224836"]
    expect(readAnswers({}, questions, required).wrong).toBe("title")
    expect(readAnswers({ title: "Rani" }, questions, required).wrong).toBe(
      "85224836"
    )
  })

  test("tabel baru dari formulir punya tampilan untuk membaca jawabannya", () => {
    expect(defaultDatabase("form").views.map((v) => v.type)).toEqual([
      "form",
      "table",
    ])
  })

  test("pertanyaan wajib mengikuti kolomnya yang diganti atau dihapus", () => {
    const form = { ...newView("form", { columns, views: [] }) }
    const config = changeForm(form.id, () => ({
      description: "Isi",
      required: ["title", "harga"],
    }))({ columns, views: [form] })
    const next = { id: "baru", name: "Harga", type: "text" } as const
    expect(
      replaceColumn("harga", next)(config).views[0].form?.required
    ).toEqual(["title", "baru"])
    expect(removeColumn("harga")(config).views[0].form).toEqual({
      description: "Isi",
      required: ["title"],
    })
  })
})

describe("pengaturan tiap jenis kolom", () => {
  const tags: Column = {
    id: "tag",
    name: "Tag",
    type: "select",
    options: ["Beta", "alfa", "Citra"].map((name) => ({
      id: name[0],
      name,
      color: "gray",
    })),
  }
  const after = (...changes: ReturnType<typeof addOption>[]) =>
    changes.reduce((config, change) => change(config), {
      columns: [tags],
      views: [],
    } as DatabaseConfig).columns[0]
  const names = ({ options }: Column) => options!.map((o) => o.name).join(" ")
  const added = (name: string, group?: StatusGroup) =>
    addOption("tag", { id: name, name, color: "red", ...(group && { group }) })

  test("pilihan diurutkan menurut abjad, juga yang baru", () => {
    const sorted = after(sortOptions("tag", "asc"), added("Bima"))
    expect(names(sorted)).toBe("alfa Beta Bima Citra")
    expect(names(after(sortOptions("tag", "desc")))).toBe("Citra Beta alfa")
    // Menyusunnya sendiri melepas urutan abjadnya.
    const placed = after(
      sortOptions("tag", "asc"),
      placeOption("tag", "C", "a")
    )
    expect(names(placed)).toBe("Citra alfa Beta")
    expect(placed.sorted).toBeUndefined()
    expect(names(after(placeOption("tag", "B", null)))).toBe("alfa Citra Beta")
    expect(names(after(placeOption("tag", "B", "B")))).toBe("Beta alfa Citra")
  })

  test("status membagi pilihannya ke dalam tahap", () => {
    const status = after(setStatus("tag", true))
    expect(status.options!.map((o) => o.group)).toEqual([
      "todo",
      "progress",
      "done",
    ])
    // Yang baru masuk ke tahap pertama, bukan setelah yang selesai.
    expect(names(after(setStatus("tag", true), added("Dian")))).toBe(
      "Beta Dian alfa Citra"
    )
    const moved = after(
      setStatus("tag", true),
      placeOption("tag", "B", null, "done")
    )
    expect(names(moved)).toBe("alfa Citra Beta")
    expect(after(setStatus("tag", true), setStatus("tag", false)).status).toBe(
      undefined
    )
  })

  test("tahap yang selesai dihitung persennya", () => {
    const status = after(setStatus("tag", true), added("Batal", "done"))
    const values = ["C", "Batal", "a", null]
    expect(calculationsFor(status)[0]).toEqual([
      "percentDone",
      "Percent complete",
    ])
    expect(footerText("percentDone", status, values)?.text).toBe("50%")
  })

  test("yang terawal memakai format tanggal kolomnya", () => {
    const due: Column = {
      id: "d",
      name: "Due",
      type: "date",
      dates: { date: "dmy" },
    }
    const days = ["2026-12-31", "2026-12-05"]
    expect(footerText("earliest", due, days)?.text).toBe("05/12/2026")
    // Yang diekspor tetap bisa dibaca program lain.
    expect(plainValue(due, days[0])).toBe("2026-12-31")
    const text = convertColumn(due, "text", { a: { d: days[0] } })
    expect(text.values).toEqual({ a: "2026-12-31" })
    expect(text.column.dates).toBeUndefined()
  })

  test("tautan, email, dan telepon dibuka dengan cara masing-masing", () => {
    expect(cellLink({ type: "url" }, "contoh.com")).toBe("https://contoh.com")
    expect(cellLink({ type: "email" }, "budi@contoh.com")).toBe(
      "mailto:budi@contoh.com"
    )
    expect(cellLink({ type: "email" }, "budi")).toBeUndefined()
    expect(cellLink({ type: "phone" }, "+62 812-3456-789")).toBe(
      "tel:+628123456789"
    )
    expect(cellLink({ type: "phone" }, "nanti")).toBeUndefined()
    const site: Column = {
      id: "u",
      name: "Situs",
      type: "url",
      appearance: "site",
    }
    expect(formatValue(site, "https://www.contoh.com/a?b=1")).toBe("contoh.com")
    expect(plainValue(site, "https://www.contoh.com/a")).toBe(
      "https://www.contoh.com/a"
    )
  })

  test("relasi satu baris hanya mengambil yang pertama", () => {
    const options = tags.options
    const one = {
      type: "relation",
      options,
      relation: { table: "t", single: true },
    } as const
    expect(textReader(one, true).read("Beta, Citra")).toEqual({
      value: ["B"],
      partial: true,
    })
  })
})
