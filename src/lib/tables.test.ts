import { expect, test } from "vitest"
import { formulaText } from "./page-formulas"
import { nameOf, withNames, type Page } from "./page-tree"
import { footerText } from "./summary"
import {
  applyView,
  convertColumn,
  formatValue,
  numberRows,
  namedValues,
  removeColumn,
  replaceColumn,
  searchRows,
  setDisplayColumn,
  valuesFromFilters,
  type Column,
  type Row,
  type Values,
  type View,
} from "./table"
import {
  Tables,
  copyFormulas,
  copyRelations,
  rowNames,
  type TableConfig,
} from "./tables"

const page = (id: string, parent: string | null, more: Partial<Page> = {}) =>
  ({
    id,
    title: id,
    parent,
    position: id,
    trashedAt: null,
    created: "",
    updated: "",
    ...more,
  }) as Page
const title: Column = { id: "title", name: "Name", type: "title" }

const pages = [
  page("proyek", null),
  page("tugas", null),
  page("Rumah", "proyek"),
  page("Toko", "proyek"),
  page("Lama", "proyek", { trashedAt: "2026-01-01" }),
  page("t1", "tugas"),
  page("t2", "tugas"),
  page("t3", "tugas"),
  page("t4", "tugas", { trashedAt: "2026-01-01" }),
  page("t5", "tugas", { template: true }),
]
const tugas: TableConfig = {
  id: "tugas",
  columns: [
    title,
    {
      id: "p",
      name: "Proyek",
      type: "relation",
      relation: { table: "proyek" },
    },
    {
      id: "s",
      name: "Status",
      type: "select",
      options: [
        { id: "b", name: "Not started", color: "gray" },
        { id: "x", name: "Done", color: "green" },
      ],
    },
    { id: "h", name: "Jam", type: "number" },
    { id: "biaya", name: "Biaya", type: "formula", formula: "{h} * 100" },
  ],
}
const proyek: TableConfig = {
  id: "proyek",
  columns: [
    title,
    {
      id: "r",
      name: "Tugas",
      type: "relation",
      relation: { table: "tugas", column: "p" },
    },
    {
      id: "maju",
      name: "Kemajuan",
      type: "rollup",
      rollup: { relation: "r", column: "s", calculation: "percentIs:x" },
    },
    {
      id: "total",
      name: "Sum",
      type: "rollup",
      rollup: { relation: "r", column: "biaya", calculation: "sum" },
    },
    {
      id: "ket",
      name: "Keterangan",
      type: "formula",
      formula: 'jika({maju} = 100, "Beres", "Sisa " + banyak({r}))',
    },
  ],
}
const stored = new Map<string, Record<string, Values>>([
  [
    "tugas",
    {
      t1: { p: ["Rumah"], s: "x", h: 2 },
      t2: { p: ["Rumah", "Toko", "Lama", "entah"], s: "b", h: 3 },
      t3: { s: "x", h: 5 },
      t4: { p: ["Rumah"], s: "x", h: 100 },
      t5: { p: ["Rumah"], s: "x", h: 100 },
    },
  ],
])

function open(id: string, configs = [tugas, proyek], all = pages) {
  const tables = new Tables(configs, all)
  const row = tables.evaluator(
    (table, id) => stored.get(table)?.[id],
    "2026-12-24"
  )
  const rows = tables.rowPages(id).map((p) => row(id, p))
  return {
    tables,
    rows,
    columns: tables.columns(id),
    get: (name: string) => rows.find((r) => r.page.id === name)!.values,
  }
}
const errorOf = (configs: TableConfig[], id: string, column: string) =>
  open(id, configs).columns.find((c) => c.id === column)!.error

test("proyek merangkum tugasnya, tanpa yang di sampah dan template", () => {
  const { get, tables } = open("proyek")
  expect(get("Rumah")).toEqual({
    r: ["t1", "t2"],
    maju: 50,
    total: 500,
    ket: "Sisa 2",
  })
  expect(get("Toko")).toMatchObject({ r: ["t2"], maju: 0, total: 300 })
  expect(tables.needs("proyek").sort()).toEqual(["proyek", "tugas"])
  // Relasi maju cukup nama baris tujuannya, tidak perlu isinya.
  expect(tables.needs("tugas")).toEqual(["tugas"])
  expect(open("tugas").get("t2")).toMatchObject({
    p: ["Rumah", "Toko"],
    biaya: 300,
  })
  expect(open("tugas").get("t3").p).toBeNull()
})

test("hasilnya bisa disaring, diurutkan, dan dicari", () => {
  const { rows, columns } = open("proyek")
  const view = (more: Partial<View>): View => ({
    id: "v",
    name: "",
    type: "table",
    filters: [],
    sorts: [],
    ...more,
  })
  const ids = (list: Row[]) => list.map((r) => r.page.id)
  const by = (column: string, operator: "gte" | "contains", value: never) =>
    view({ filters: [{ id: "f", column, operator, value }] })
  expect(ids(applyView(rows, by("maju", "gte", 50 as never), columns))).toEqual(
    ["Rumah"]
  )
  expect(
    ids(applyView(rows, by("r", "contains", "t1" as never), columns))
  ).toEqual(["Rumah"])
  const sorts = [{ column: "total", direction: "asc" as const }]
  expect(ids(applyView(rows, view({ sorts }), columns))).toEqual([
    "Toko",
    "Rumah",
  ])
  expect(ids(searchRows(rows, "t1", columns))).toEqual(["Rumah"])
  // Baris baru mengikuti filter relasi, tetapi tidak bisa mengisi hitungan
  // atau relasi yang disimpan di tabel lain.
  const other = open("tugas").columns
  expect(
    valuesFromFilters(by("p", "contains", "Toko" as never), other)
  ).toEqual({ p: ["Toko"] })
  expect(
    valuesFromFilters(by("r", "contains", "t1" as never), columns)
  ).toEqual({})
})

test("kolom yang tidak bisa dihitung memberi alasan, bukan macet", () => {
  const formula = (id: string, text: string): Column => ({
    id,
    name: id,
    type: "formula",
    formula: text,
  })
  const loop = {
    ...tugas,
    columns: [title, formula("a", "{b} + 1"), formula("b", "{a} + 1")],
  }
  expect(errorOf([loop], "tugas", "a")).toContain("reading itself")
  expect(errorOf([loop], "tugas", "b")).toContain("reading itself")
  expect(open("tugas", [loop]).get("t1").a).toBeNull()

  // Lingkaran lewat tabel lain.
  const far = {
    ...tugas,
    columns: [
      ...tugas.columns,
      {
        id: "balik",
        name: "Balik",
        type: "rollup" as const,
        rollup: { relation: "p", column: "jam", calculation: "sum" },
      },
    ],
  }
  const near = {
    ...proyek,
    columns: [
      ...proyek.columns,
      {
        id: "jam",
        name: "Jam",
        type: "rollup" as const,
        rollup: { relation: "r", column: "balik", calculation: "sum" },
      },
    ],
  }
  expect(errorOf([far, near], "proyek", "jam")).toContain("reading itself")

  const gone = removeColumn("p")({ ...tugas, views: [] })
  const without = [{ ...tugas, ...gone }, proyek]
  expect(errorOf(without, "proyek", "r")).toContain("deleted")
  expect(errorOf(without, "proyek", "ket")).toContain("deleted")
  const trashed = pages.map((p) =>
    p.id === "tugas" ? { ...p, trashedAt: "2026-01-01" } : p
  )
  expect(open("proyek", [tugas, proyek], trashed).columns[1].error).toContain(
    "Trash"
  )
})

test("tabel yang berhubungan dengan dirinya sendiri", () => {
  const self: TableConfig = {
    id: "tugas",
    columns: [
      title,
      {
        id: "p",
        name: "Parent",
        type: "relation",
        relation: { table: "tugas" },
      },
      {
        id: "r",
        name: "Parts",
        type: "relation",
        relation: { table: "tugas", column: "p" },
      },
    ],
  }
  const tables = new Tables([self], pages)
  const row = tables.evaluator(
    (_, id) => ({ t2: { p: ["t1"] }, t3: { p: ["t1"] } })[id],
    ""
  )
  expect(row("tugas", pages[5]).values.r).toEqual(["t2", "t3"])
})

test("mengganti jenis kolom ikut membetulkan rumus dan hitungan", () => {
  const { column } = convertColumn(tugas.columns[3], "text", {})
  const views: View[] = [
    {
      id: "v",
      name: "",
      type: "table",
      filters: [],
      sorts: [],
      calculations: { h: "sum", s: "count" },
    },
  ]
  const next = replaceColumn("h", column)({ columns: tugas.columns, views })
  expect(next.columns.at(-1)!.formula).toBe(`{${column.id}} * 100`)
  expect(next.views[0].calculations).toEqual({ [column.id]: "sum", s: "count" })
  expect(removeColumn("h")({ columns: [], views }).views[0]).toMatchObject({
    calculations: { s: "count" },
  })
})

test("hitungan di bawah kolom", () => {
  const { rows, columns } = open("tugas")
  const foot = (id: string, calculation: string) =>
    footerText(
      calculation,
      columns.find((c) => c.id === id)!,
      rows.map((r) => r.values[id] ?? null)
    )?.text
  expect(foot("h", "sum")).toBe("10")
  expect(foot("h", "average")).toBe("3.33")
  expect(foot("h", "max")).toBe("5")
  expect(foot("biaya", "sum")).toBe("1,000")
  expect(foot("s", "percentIs:x")).toBe("66.7%")
  expect(foot("s", "unique")).toBe("2")
  expect(foot("p", "empty")).toBe("1")
  // Hitungan yang tidak lagi cocok dengan jenis kolomnya diabaikan.
  expect(foot("s", "sum")).toBeUndefined()
  expect(foot("s", "percentIs:hilang")).toBeUndefined()

  const date: Column = { id: "d", name: "D", type: "date" }
  const days = ["2026-12-24/2026-12-30", null, "2026-12-20"]
  expect(footerText("earliest", date, days)?.text).toContain("Dec 20")
  expect(footerText("latest", date, days)?.text).toContain("Dec 30")
  expect(footerText("latest", date, [])?.text).toBe("–")
})

test("salinan tabel membawa relasinya", () => {
  const copies = new Map(
    ["proyek", "tugas", "Rumah", "t1", "t2"].map((id) => [id, `${id}'`])
  )
  const both = copyRelations(tugas.columns, copies)
  expect(both.columns[1].relation).toEqual({ table: "proyek'" })
  expect(both.values({ p: ["Rumah"], s: "x" }, {})).toEqual({
    p: ["Rumah'"],
    s: "x",
  })
  expect(copyRelations(proyek.columns, copies).columns[1].relation).toEqual({
    table: "tugas'",
    column: "p",
  })

  // Hanya Proyek: tugasnya tetap terlihat di salinannya.
  const alone = copyRelations(
    proyek.columns,
    new Map([
      ["proyek", "proyek'"],
      ["Rumah", "Rumah'"],
    ])
  )
  expect(alone.columns[1].relation).toEqual({ table: "tugas" })
  expect(alone.values({}, open("proyek").get("Rumah"))).toEqual({
    r: ["t1", "t2"],
  })
})

test("format angka terbawa sampai ke hitungannya", () => {
  const harga: Column = {
    id: "h",
    name: "Harga",
    type: "number",
    format: { style: "currency", currency: "USD" },
  }
  const bintang: Column = { ...harga, format: { style: "rating" } }
  const text = (calculation: string, column: Column, values: number[]) =>
    footerText(calculation, column, values)?.text
  expect(text("sum", harga, [1, 2.5])).toBe("$3.50")
  expect(text("percentFilled", harga, [1, 2])).toBe("100%")
  expect(text("max", bintang, [2, 4])).toBe("★★★★☆")
  expect(text("average", bintang, [2, 3])).toBe("2.5")
  expect(text("average", bintang, [4, 4, 5])).toBe("4.33")
  expect(text("average", harga, [1, 2, 2])).toBe("$1.67")
  // Beberapa persen dijumlahkan bukan lagi persen dari satu hal.
  expect(
    text("sum", { ...harga, format: { style: "percent" } }, [40, 70])
  ).toBe("110")
})

test("tahun ditulis tanpa pemisah ribuan", () => {
  const tables = new Tables(
    [
      {
        id: "buku",
        columns: [
          title,
          { id: "tgl", name: "Terbit", type: "date" },
          { id: "thn", name: "Tahun", type: "formula", formula: "year({tgl})" },
          { id: "lagi", name: "Lagi", type: "formula", formula: "{thn} + 1" },
        ],
      },
    ],
    ["buku", "A", "B"].map((id) => ({
      ...pages[0],
      id,
      title: id,
      parent: id === "buku" ? null : "buku",
      trashedAt: null,
    }))
  )
  const dates: Values = { A: "1998-05-01", B: "2024-02-03" }
  const reader = tables.reader((_, id) => ({ tgl: dates[id] }), "2026-12-25")
  const text = (source: string) =>
    formulaText(tables.pageFormula(source, []), reader, [])

  expect(text("year(today())")).toBe("2026")
  expect(text("year(today()) + 1")).toBe("2027")
  expect(text("1 + year(today())")).toBe("2027")
  expect(text('"Laporan " + year(today())')).toBe("Laporan 2026")
  expect(text("if(1 > 2, 5, year(today()))")).toBe("2026")
  // Selisih dan jumlah dua tahun adalah angka biasa.
  expect(text("year(today()) - year(today()) + 1500")).toBe("1,500")
  expect(text("year(today()) + year(today())")).toBe("4,052")
  expect(text("2026")).toBe("2,026")
  // Lewat kolom, daftar, dan fungsi yang memilih salah satunya.
  expect(text("max({buku/thn})")).toBe("2024")
  expect(text("sum({buku/thn})")).toBe("4,022")
  expect(text('lookup({buku/lagi}, {buku/title} = "A")')).toBe("1999")
  expect(text("join(sort({buku/thn}))")).toBe("1998, 2024")
  expect(text("first(list(year(today())))")).toBe("2026")
  expect(text("join(map({buku/tgl}, year(item)))")).toBe("1998, 2024")
  expect(text("contains({buku/thn}, 2024)")).toBe("Yes")
  expect(text('contains({buku/thn}, "2024")')).toBe("Yes")

  const columns = tables.columns("buku")
  const row = reader.row("buku", tables.rowPages("buku")[0])
  expect(columns.slice(2).map((c) => formatValue(c, row.values[c.id]))).toEqual(
    ["1998", "1999"]
  )
  const column = columns[2]
  expect(footerText("max", column, [1998, 2024])?.text).toBe("2024")
  expect(footerText("average", column, [1998, 2024])?.text).toBe("2011")
  // Format yang dipilih pengguna tetap didahulukan.
  expect(
    formulaText(tables.pageFormula("year(today())", []), reader, [], {
      style: "percent",
    })
  ).toBe("2,026%")
})

test("rumus membaca tabel lain, mengikuti salinan dan sampahnya", () => {
  const configs: TableConfig[] = [
    {
      id: "beli",
      columns: [
        title,
        { id: "n", name: "Harga", type: "number" },
        { id: "k", name: "Pos", type: "text" },
      ],
    },
    {
      id: "pos",
      columns: [
        title,
        {
          id: "f",
          name: "Terpakai",
          type: "formula",
          formula: "sumif({beli/n}, {beli/k} = {title})",
        },
        {
          id: "g",
          name: "Bagian",
          type: "formula",
          formula: "{f} / sum({pos/f})",
        },
        {
          id: "putar",
          name: "Putar",
          type: "formula",
          formula: "sum({pos/putar})",
        },
      ],
    },
  ]
  const list = [
    page("beli", null),
    page("pos", null),
    ...["b1", "b2", "b3"].map((id) => page(id, "beli")),
    page("Makan", "pos"),
    page("Rumah", "pos"),
  ]
  const values: Record<string, Values> = {
    b1: { n: 30, k: "makan" },
    b2: { n: 10, k: "Rumah" },
    b3: { n: 60, k: "Makan" },
  }
  const tables = new Tables(configs, list)
  expect(tables.needs("pos").sort()).toEqual(["beli", "pos"])
  expect(tables.columns("pos")[3].error).toContain("reading itself")
  const read = tables.evaluator((_, row) => values[row], "2026-12-24")
  const result = list.slice(5).map((p) => read("pos", p).values)
  expect(result.map((v) => [v.f, v.g])).toEqual([
    [90, 0.9],
    [10, 0.1],
  ])

  const { columns } = copyFormulas(
    { ...configs[1], views: [] },
    new Map([["beli", "beli'"]])
  )
  expect(columns[1].formula).toBe("sumif({beli'/n}, {beli'/k} = {title})")
  expect(columns[2].formula).toContain("{pos/f}")

  const trashed = list.map((p) =>
    p.id === "beli" ? { ...p, trashedAt: "2026-01-01" } : p
  )
  expect(new Tables(configs, trashed).columns("pos")[1].error).toContain(
    "Trash"
  )
})

test("waktu dibuat, waktu diubah, dan nomor otomatis dibaca sebagai isi sel", () => {
  const columns: Column[] = [
    title,
    { id: "c", name: "Dibuat", type: "created" },
    { id: "u", name: "Diubah", type: "updated" },
    { id: "n", name: "Nomor", type: "serial", prefix: "TGS" },
    { id: "f", name: "Rumus", type: "formula", formula: "{n} * 2" },
  ]
  // Tanpa zona waktu berarti jam perangkat, jadi hasilnya sama di mana pun.
  const baris = page("a", "db", {
    created: "2026-12-01T08:30:00",
    updated: "2026-12-02T09:00:00",
  })
  const tables = new Tables(
    [{ id: "db", columns }],
    [page("db", null), baris, page("b", "db")]
  )
  const at = (saved?: string) =>
    tables.evaluator(
      () => ({ n: 7 }),
      "2026-12-24",
      () => saved
    )("db", baris).values
  expect(at()).toEqual({
    c: "2026-12-01T08:30",
    u: "2026-12-02T09:00",
    n: 7,
    f: 14,
  })
  expect(at("2026-12-03T10:00:00").u).toBe("2026-12-03T10:00")
  // Halaman yang baru dibuat belum punya waktu dari server.
  expect(
    tables.evaluator(() => undefined, "")("db", page("b", "db")).values
  ).toMatchObject({ c: null, u: null, n: null })
  expect(formatValue(columns[3], 7)).toBe("TGS-7")
})

test("nomor diberikan menurut urutan dibuat dan tidak pernah dipakai ulang", () => {
  const made = (id: string, created: string) => page(id, "db", { created })
  const list = [made("c", "3"), made("a", "1"), made("b", "2"), made("d", "4")]
  expect(numberRows(list, {}, () => undefined)).toEqual({
    numbers: [
      ["a", 1],
      ["b", 2],
      ["c", 3],
      ["d", 4],
    ],
    next: 5,
  })
  // "d" salinan "b", dan nomor 9 pernah dipakai baris yang sudah dihapus.
  const numbers: Values = { a: 1, b: 2, c: null, d: 2 }
  expect(numberRows(list, { next: 10 }, (id) => numbers[id])).toEqual({
    numbers: [
      ["c", 10],
      ["d", 11],
    ],
    next: 12,
  })
})

test("nama baris diambil dari kolom yang dipilih, juga di relasi dan rumus", () => {
  const show = (config: TableConfig, id: string) =>
    setDisplayColumn(id)({ ...config, views: [] }).columns
  const kode: Column = { id: "k", name: "Kode", type: "text" }
  const named = {
    ...proyek,
    columns: show({ ...proyek, columns: [title, kode] }, "k"),
  }
  // Nama tugasnya disusun dari nama proyeknya, yang juga bukan judulnya.
  const label: Column = {
    id: "l",
    name: "Label",
    type: "formula",
    formula: 'join({p}, ", ") + " / " + {title}',
  }
  const tasks = {
    ...tugas,
    columns: show({ ...tugas, columns: [...tugas.columns, label] }, "l"),
  }
  const stored: Record<string, Values> = {
    Rumah: { k: " R-1\n baru " },
    t1: { p: ["Rumah"] },
    t2: { p: ["Toko"] },
  }
  const names = rowNames([named, tasks], pages, (_, row) => stored[row], "")
  expect(names.get("Rumah")).toBe("R-1 baru")
  // Yang kosong tetap memakai judulnya.
  expect(names.has("Toko")).toBe(false)
  expect(names.get("t1")).toBe("R-1 baru / t1")
  expect(names.get("t2")).toBe("Toko / t2")

  const shown = withNames(pages, names)
  expect(shown.map(nameOf)).toContain("R-1 baru")
  const options = new Tables([named, tasks], shown).columns("tugas")[1].options
  expect(options?.map((o) => o.name)).toEqual(["R-1 baru", "Toko"])
})

test("dua tabel yang saling menamai tidak berputar tanpa henti", () => {
  const link = (id: string, table: string): Column => ({
    id,
    name: id,
    type: "relation",
    relation: { table },
    display: true,
  })
  const list = [
    page("a", null),
    page("b", null),
    page("a1", "a"),
    page("b1", "b"),
  ]
  const names = rowNames(
    [
      { id: "a", columns: [title, link("x", "b")] },
      { id: "b", columns: [title, link("y", "a")] },
    ],
    list,
    (_, row): Values => (row === "a1" ? { x: ["b1"] } : { y: ["a1"] }),
    ""
  )
  expect(names.size).toBe(2)
})

test("hanya satu kolom yang menamai baris, dan menghapusnya mengembalikan judul", () => {
  const kode: Column = { id: "k", name: "Kode", type: "text" }
  const harga: Column = { id: "h", name: "Harga", type: "number" }
  const config = { columns: [title, kode, harga], views: [] }
  const flags = (c: { columns: Column[] }) =>
    c.columns.filter((column) => column.display).map(({ id }) => id)
  const first = setDisplayColumn("k")(config)
  expect(flags(first)).toEqual(["k"])
  expect(flags(setDisplayColumn("h")(first))).toEqual(["h"])
  expect(setDisplayColumn("title")(first)).toEqual(config)
  expect(flags(removeColumn("k")(first))).toEqual([])

  // Nama baris baru masuk ke kolom itu bila bisa diketik di sana.
  expect(namedValues(first.columns, "A")).toEqual({
    title: "",
    values: { k: "A" },
  })
  expect(namedValues(setDisplayColumn("h")(config).columns, "A")).toEqual({
    title: "A",
    values: {},
  })
})
