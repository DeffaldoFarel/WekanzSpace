import { describe, expect, it } from "vitest"
import {
  guessColumn,
  hasHeader,
  matchColumns,
  planImport,
} from "./import-table"
import { decodeText, excelDate, parseCsv, tidyGrid } from "./read-sheet"
import type { Column } from "./table"

const columns: Column[] = [
  { id: "title", name: "Name", type: "title" },
  { id: "n", name: "Harga", type: "number" },
  { id: "f", name: "Hasil", type: "formula" },
]

describe("parseCsv", () => {
  it("membaca kutipan, koma, dan baris baru di dalam sel", () => {
    expect(parseCsv('a,"b, ""c""\nd"\r\n1,2')).toEqual([
      ["a", 'b, "c"\nd'],
      ["1", "2"],
    ])
  })
  it("mengenali pemisahnya", () => {
    expect(parseCsv("a;b\n1,5;2")).toEqual([
      ["a", "b"],
      ["1,5", "2"],
    ])
    expect(parseCsv("sep=|\na|b,c")).toEqual([["a", "b,c"]])
    expect(parseCsv("\ufeffa\tb")).toEqual([["a", "b"]])
  })
  it("membuang baris dan kolom kosong", () => {
    expect(tidyGrid([["a", "", "b"], ["", "", ""], ["1"]])).toEqual([
      ["a", "b"],
      ["1", ""],
    ])
  })
  it("membaca CSV lama yang bukan UTF-8", () => {
    expect(decodeText(new Uint8Array([0x63, 0x61, 0x66, 0xe9]))).toBe("café")
  })
})

it("tanggal Excel dihitung dari 1900 atau 1904", () => {
  expect(excelDate(46381)).toBe("2026-12-25")
  expect(excelDate(46381.375)).toBe("2026-12-25 09:00")
  expect(excelDate(46381 - 1462, true)).toBe("2026-12-25")
  expect(excelDate(0.5)).toBe("12:00")
})

describe("guessColumn", () => {
  const type = (...values: string[]) => guessColumn(values)
  it("angka dan mata uang", () => {
    expect(type("1,500", "", "2.5")).toEqual({ type: "number" })
    expect(type("Rp 15.000", "Rp2.000")).toEqual({
      type: "number",
      format: { style: "currency", currency: "IDR" },
    })
    expect(type("10%", "2.5%").format).toEqual({ style: "percent" })
  })
  it("angka gaya Indonesia, bila barisnya memastikannya", () => {
    expect(type("1.500", "2,5", "1.250.000")).toEqual({ type: "number" })
    expect(type("1.500", "2.5")).toEqual({ type: "number" })
    const { plan } = planImport(
      [
        ["a", "1.500"],
        ["b", "2,5"],
      ],
      ["Name", "Harga"],
      [
        { kind: "column", id: "title" },
        { kind: "column", id: "n" },
      ],
      columns,
      false
    )
    expect(plan.rows.map((row) => row.values.n)).toEqual([1500, 2.5])
  })
  it("kode yang diawali nol bukan angka", () => {
    expect(type("0012", "0450").type).toBe("text")
    expect(type("0812 3456 789", "+62 812-0000").type).toBe("phone")
  })
  it("urutan hari dan bulan dilihat dari semua barisnya", () => {
    expect(type("05/12/2026", "25/12/2026")).toEqual({
      type: "date",
      dates: { date: "dmy" },
    })
    expect(type("05/12/2026", "12/25/2026")).toEqual({ type: "date" })
  })
  it("tanggal berjam dari Excel, dan rupiah jutaan", () => {
    expect(type("2026-12-25 09:30", "2026-12-26").type).toBe("date")
    const { plan } = planImport(
      [["a", "Rp 1.500.000", "2026-12-25 09:30"]],
      ["Name", "Total", "Waktu"],
      [
        { kind: "column", id: "title" },
        { kind: "new", type: "number" },
        { kind: "new", type: "date" },
      ],
      columns,
      false
    )
    expect(Object.values(plan.rows[0].values)).toEqual([
      1500000,
      "2026-12-25T09:30",
    ])
  })
  it("isi yang berulang menjadi pilihan", () => {
    expect(type("Makan", "Transport", "Makan", "makan").type).toBe("select")
    expect(type("Beras", "Gula", "Teh", "Kopi").type).toBe("text")
    expect(type("Yes", "No", "").type).toBe("checkbox")
    expect(type("https://a.com", "http://b.id/x").type).toBe("url")
    expect(type("a@b.com").type).toBe("email")
    expect(type("", "").type).toBe("text")
  })
})

it("baris pertama dikenali sebagai nama kolom", () => {
  expect(
    hasHeader([
      ["Nama", "Harga"],
      ["Teh", "5"],
    ])
  ).toBe(true)
  expect(
    hasHeader([
      ["Teh", "5"],
      ["Gula", "7"],
    ])
  ).toBe(false)
  expect(hasHeader([["Nama"]])).toBe(false)
})

describe("planImport", () => {
  const names = ["Barang", "harga", "Jenis", "Hasil"]
  const body = [
    ["Teh", "5,000", "Minum", "1"],
    ["Gula", "mahal", "Makan", "2"],
    ["Kopi", "", "Minum", "3"],
    ["Susu", "7", "minum", "4"],
  ]
  it("mencocokkan kolom, dan yang lain menjadi kolom baru", () => {
    const targets = matchColumns(names, body, columns, true)
    expect(targets).toEqual([
      { kind: "column", id: "title" },
      { kind: "column", id: "n" },
      { kind: "new", type: "select" },
      // Kolom hitungan tidak bisa diisi, jadi menjadi kolom sendiri.
      { kind: "new", type: "number" },
    ])
    const { columns: added, plan } = planImport(
      body,
      names,
      targets,
      columns,
      false
    )
    expect(added.map((c) => c.name)).toEqual(["Jenis", "Hasil 2"])
    expect(plan.options.map((o) => o.option.name)).toEqual(["Minum", "Makan"])
    expect(plan.unread).toBe(1)
    expect(plan.rows.map((row) => row.title)).toEqual([
      "Teh",
      "Gula",
      "Kopi",
      "Susu",
    ])
    expect(plan.rows[0].values.n).toBe(5000)
    expect(plan.rows[1].values).not.toHaveProperty("n")
    expect(plan.rows[3].values[added[0].id]).toBe(plan.options[0].option.id)
  })
  it("tabel yang susunannya dikunci tidak mendapat kolom", () => {
    expect(matchColumns(names, body, columns, false)[2]).toEqual({
      kind: "skip",
    })
  })
})
