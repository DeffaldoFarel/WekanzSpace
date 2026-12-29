import { describe, expect, test } from "vitest"
import {
  applyRules,
  assign,
  initialValues,
  resultValue,
  type Calculate,
} from "./automation"
import { painter } from "./groups"
import type { Page } from "./page-tree"
import {
  applyView,
  formulaFilter,
  isComplete,
  replaceColumn,
  retargetColumn,
  upgradeColumn,
  valuesFromFilters,
  type Column,
  type DatabaseConfig,
  type FormulaTest,
  type Row,
  type Values,
  type View,
} from "./table"
import { Tables, copyFormulas } from "./tables"

const TODAY = "2026-12-25"
const title: Column = { id: "title", name: "Name", type: "title" }
const page = (id: string, parent: string | null): Page => ({
  id,
  parent,
  title: id,
  position: id,
  trashedAt: null,
  created: "",
  updated: "",
})

const barang: Column[] = [
  title,
  { id: "stok", name: "Stok", type: "number" },
  { id: "min", name: "Minimal", type: "number" },
]
const jual: Column[] = [
  title,
  { id: "nama", name: "Barang", type: "text" },
  { id: "qty", name: "Jumlah", type: "number" },
]
const view: View = {
  id: "v",
  name: "Table",
  type: "table",
  filters: [],
  sorts: [],
}
const pages = [
  page("barang", null),
  page("jual", null),
  page("Kopi", "barang"),
  page("Teh", "barang"),
  page("nota", "jual"),
]
const values: Record<string, Values> = {
  Kopi: { stok: 10, min: 4 },
  Teh: { stok: 2, min: 5 },
  nota: { nama: "Kopi", qty: 3 },
}
const tables = new Tables(
  [
    { id: "barang", columns: barang },
    { id: "jual", columns: jual },
  ],
  pages
)
const reader = tables.reader((_, row) => values[row], TODAY)
const rows = tables.rowPages("barang").map((p) => reader.row("barang", p))
const formulaTest: FormulaTest = (source) => {
  const { formula } = tables.expression("barang", source)
  if (formula?.type !== "checkbox") return null
  return (row: Row) =>
    reader.evaluate({ table: "barang", page: row.page }, formula) === true
}
const names = (list: Row[]) => list.map((row) => row.page.title)

describe("rumus di filter dan warna", () => {
  const shown = (...formulas: string[]) =>
    names(
      applyView(
        rows,
        { ...view, filters: formulas.map(formulaFilter) },
        barang,
        undefined,
        formulaTest
      )
    )

  test("membaca beberapa kolom dan tabel lain", () => {
    expect(shown("{stok} < {min}")).toEqual(["Teh"])
    expect(shown("countif({jual/nama} = {title}) > 0")).toEqual(["Kopi"])
    expect(shown("{stok} > 1", "{stok} < 5")).toEqual(["Teh"])
  })

  test("rumus yang rusak atau bukan benar-salah tidak menyaring", () => {
    expect(shown("{hilang} > 1")).toEqual(["Kopi", "Teh"])
    expect(shown("{stok} + 1")).toEqual(["Kopi", "Teh"])
    expect(tables.expression("barang", "{hilang} > 1").error).toContain(
      "deleted"
    )
  })

  test("tabel yang dibaca ikut dimuat", () => {
    const needs = tables.viewNeeds("barang", {
      ...view,
      colors: [
        {
          id: "1",
          color: "red",
          when: formulaFilter("countif({jual/qty} > 1) > 0"),
        },
      ],
    })
    expect(needs).toEqual(["jual"])
  })

  test("nama dari filter hanya dipakai bila diminta", () => {
    const filters = [
      { id: "1", column: "title", operator: "is" as const, value: "Susu" },
      { id: "2", column: "stok", operator: "is" as const, value: 3 },
    ]
    expect(valuesFromFilters({ filters }, barang)).toEqual({ stok: 3 })
    expect(valuesFromFilters({ filters }, barang, true)).toEqual({
      title: "Susu",
      stok: 3,
    })
  })

  test("tidak menentukan isi baris baru", () => {
    expect(
      valuesFromFilters(
        { ...view, filters: [formulaFilter("{stok} = 1")] },
        barang
      )
    ).toEqual({})
  })

  test("mewarnai baris", () => {
    const paint = painter(
      {
        ...view,
        colors: [
          { id: "1", color: "red", when: formulaFilter("{stok} < {min}") },
        ],
      },
      barang,
      formulaTest
    )
    expect(rows.map(paint)).toEqual([undefined, { "": "red" }])
  })
})

describe("rumus di isian", () => {
  const pilihan: Column = {
    id: "p",
    name: "Pilihan",
    type: "select",
    options: [{ id: "a", name: "Tinggi", color: "red" }],
  }

  test("hasilnya mengikuti jenis kolomnya", () => {
    expect(resultValue(pilihan, "tinggi", "text")).toBe("a")
    expect(
      resultValue({ ...pilihan, type: "multi" }, "Tinggi", "text")
    ).toEqual(["a"])
    // Pilihan yang tidak ada tidak mengosongkan selnya, yang kosong iya.
    expect(resultValue(pilihan, "Rendah", "text")).toBeUndefined()
    expect(resultValue(pilihan, null, "text")).toBeNull()
    expect(resultValue(barang[1], 5, "number")).toBe(5)
    expect(resultValue(barang[1], "5", "text")).toBeUndefined()
    expect(resultValue(jual[1], 1234, "number")).toBe("1,234")
    expect(resultValue(jual[1], 2026, "number", { style: "year" })).toBe("2026")
    const centang: Column = { id: "c", name: "C", type: "checkbox" }
    expect(resultValue(centang, null, "checkbox")).toBe(false)
  })

  /** Seperti di databases.ts, dengan isi baris yang belum tersimpan. */
  const calculator =
    (columns: Column[]): Calculate =>
    (column, source, current) => {
      const own = new Tables([{ id: "t", columns }], [page("t", null)])
      const { formula } = own.expression("t", source)
      if (!formula) return undefined
      const value = own
        .reader(() => current, TODAY)
        .evaluate({ table: "t", page: page("baru", "t") }, formula)
      return resultValue(column, value, formula.type)
    }

  test("isi awal boleh membaca isi awal kolom lain", () => {
    const columns: Column[] = [
      title,
      {
        id: "total",
        name: "Total",
        type: "number",
        initial: { kind: "formula", value: "{harga} * 2" },
      },
      {
        id: "harga",
        name: "Harga",
        type: "number",
        initial: { kind: "set", value: 5 },
      },
      {
        id: "tempo",
        name: "Tempo",
        type: "date",
        initial: { kind: "formula", value: "today() + 7" },
      },
    ]
    const calculate = calculator(columns)
    expect(initialValues(columns, TODAY, {}, calculate)).toEqual({
      harga: 5,
      total: 10,
      tempo: "2027-01-01",
    })
    // Yang sudah diisi tidak ditimpa, dan ikut dibaca.
    expect(
      initialValues(columns, TODAY, { harga: 1, tempo: null }, calculate)
    ).toEqual({ harga: 1, total: 2, tempo: null })
    // Tanpa penghitung, yang dari rumus dibiarkan kosong.
    expect(initialValues(columns, TODAY)).toEqual({ harga: 5 })
  })

  test("aturan membaca isi yang baru", () => {
    expect(
      applyRules(
        [
          {
            id: "1",
            when: { id: "w", column: "qty", operator: "gt", value: 0 },
            then: [{ column: "nama", kind: "formula", value: '"x" + {qty}' }],
          },
        ],
        jual,
        {},
        { qty: 4 },
        TODAY,
        calculator(jual)
      ).values
    ).toEqual({ qty: 4, nama: "x4" })
  })

  test("nama baris bisa diisi", () => {
    expect(
      assign([{ column: "title", kind: "set", value: "Baru" }], jual, {}, TODAY)
    ).toEqual({ title: "Baru" })
  })

  test("baris yang diubah tombol dan baris tombolnya dibedakan", () => {
    const source = "{stok} - {button:qty}"
    const { formula, needs } = tables.expression("barang", source, "jual")
    expect([...needs].sort()).toEqual(["barang", "jual"])
    expect(
      reader.evaluate({ table: "barang", page: rows[0].page }, formula!, {
        table: "jual",
        page: pages[4],
      })
    ).toBe(7)
    // Di luar tombol, barisnya tidak dikenal.
    expect(tables.expression("barang", source).error).toBeDefined()
  })
})

describe("rumus mengikuti kolom dan tabelnya", () => {
  const formula = (value: string) => ({
    column: "stok",
    kind: "formula" as const,
    value,
  })
  const config: DatabaseConfig = {
    columns: [
      ...jual,
      {
        id: "tombol",
        name: "Jual",
        type: "button",
        steps: [
          {
            kind: "fill",
            values: [{ ...formula("{qty} + 1"), column: "qty" }],
          },
          {
            kind: "change",
            table: "barang",
            filters: [
              {
                id: "g",
                match: "any",
                filters: [
                  { ...formulaFilter("{title} = {button:nama}"), id: "f" },
                ],
              },
            ],
            values: [formula("{stok} - {button:qty}")],
          },
        ],
      },
    ],
    views: [
      {
        ...view,
        filters: [{ ...formulaFilter("{qty} > sum({barang/stok})"), id: "f" }],
      },
    ],
  }

  test("kolom tabel tombolnya diganti", () => {
    const text = JSON.stringify(
      replaceColumn("qty", { ...jual[2], id: "baru" })(config)
    )
    expect(text).toContain("{baru} + 1")
    expect(text).toContain("{stok} - {button:baru}")
    expect(text).toContain("{baru} > sum({barang/stok})")
  })

  test("kolom tabel yang diubah diganti", () => {
    const text = JSON.stringify(
      retargetColumn("barang", "stok", "baru")(config)
    )
    expect(text).toContain('{"column":"baru","kind":"formula"')
    expect(text).toContain("{baru} - {button:qty}")
    expect(text).toContain("{qty} > sum({barang/baru})")
    // Kolom ber-ID sama di tabel lain tidak ikut berubah.
    expect(retargetColumn("lain", "stok", "baru")(config)).toEqual(config)
  })

  test("salinan tabel mengubah salinannya", () => {
    const text = JSON.stringify(
      copyFormulas(config, new Map([["barang", "salinan"]]))
    )
    expect(text).toContain('"table":"salinan"')
    expect(text).toContain("sum({salinan/stok})")
    expect(text).not.toContain("barang")
  })
})

test("tombol lama menjadi tombol dengan satu langkah", () => {
  const old = { id: "b", name: "B", type: "button" as const }
  const values = [{ column: "qty", kind: "set" as const, value: 1 }]
  expect(upgradeColumn({ ...old, button: values })).toEqual({
    ...old,
    steps: [{ kind: "fill", values }],
  })
  expect(
    upgradeColumn({ ...old, button: undefined, action: { kind: "delete" } })
  ).toEqual({ ...old, steps: [{ kind: "delete" }] })
  expect(upgradeColumn(title)).toBe(title)
})

test("syarat tombol harus utuh sebelum dipakai", () => {
  const filter = { id: "1", column: "stok", operator: "gt" as const, value: 1 }
  expect(isComplete(filter, barang)).toBe(true)
  expect(isComplete({ ...filter, value: null }, barang)).toBe(false)
  expect(isComplete({ ...filter, column: "hilang" }, barang)).toBe(false)
  expect(isComplete({ ...filter, operator: "contains" }, barang)).toBe(false)
})
