import { describe, expect, test } from "vitest"
import {
  columnLabels,
  compile,
  toEditable,
  toStored,
  type FormulaType,
} from "./formula"
import type { Column, Value } from "./table"

const cells: Record<string, [FormulaType, Value]> = {
  harga: ["number", 1500.5],
  jumlah: ["number", 3],
  kosong: ["number", null],
  nama: ["text", "Kopi Susu"],
  tgl: ["date", "2026-12-24T09:00/2026-12-26"],
  lunas: ["checkbox", true],
  label: ["list", ["Seni", "Kota"]],
}
const run = (source: string) =>
  compile(source, (id) => cells[id][0]).run({
    read: (id) => cells[id][1],
    today: "2026-12-24",
  })
const error = (source: string) => {
  try {
    compile(source, (id) => cells[id][0])
  } catch (e) {
    return (e as Error).message
  }
}

test("hitungan memakai urutan yang lazim", () => {
  expect(run("1 + 2 * 3 - 4 / 2")).toBe(5)
  expect(run("(1 + 2) * 3")).toBe(9)
  expect(run("-2 ^ 2 + 2 ^ -1")).toBe(-3.5)
  expect(run("2 ^ 3 ^ 2")).toBe(512)
  expect(run("10 - 3 - 2")).toBe(5)
  expect(run("{harga} * {jumlah}")).toBe(4501.5)
  expect(run("7 % 4")).toBe(3)
  // Dibagi nol atau dari sel kosong: kosong, bukan Infinity atau NaN.
  expect(run("1 / 0")).toBeNull()
  expect(run("{harga} + {kosong}")).toBeNull()
  expect(run("total({harga}, {kosong}, 1)")).toBe(1501.5)
  expect(run("jikakosong({kosong}, 0) + 1")).toBe(1)
  expect(run("bulatkan(1.005, 2)")).toBe(1.01)
  expect(run("bulatkan(-2.5)")).toBe(-3)
})

test("syarat, logika, dan perbandingan", () => {
  expect(run('jika({harga} > 1000 dan {lunas}, "mahal", "murah")')).toBe(
    "mahal"
  )
  expect(run("bukan {lunas} atau 1 = 2")).toBe(false)
  expect(run('{nama} = "kopi susu"')).toBe(true)
  expect(run("{kosong} = kosong")).toBe(true)
  expect(run("{kosong} < 5")).toBe(false)
  expect(run('jika({lunas}, 5, "-")')).toBe("5")
  expect(run("jika(salah, 5)")).toBeNull()
  expect(compile("jika(benar, 5, kosong)", () => "text").type).toBe("number")
  // Nama Inggris dan Indonesia sama-sama diterima.
  expect(run("if(not false and true, round(1.6), 0)")).toBe(2)
})

test("teks dan daftar", () => {
  expect(run('{nama} + ": " + {harga}')).toBe("Kopi Susu: 1,500.5")
  expect(run('"a\\"b" + {kosong}')).toBe('a"b')
  expect(run('berisi({label}, "seni")')).toBe(true)
  // Di daftar harus pilihan yang utuh, di teks boleh sebagian.
  expect(run('berisi({label}, "sen")')).toBe(false)
  expect(run('berisi({nama}, "sus")')).toBe(true)
  expect(run("banyak({label})")).toBe(2)
  expect(run("{label}")).toBe("Seni, Kota")
  expect(run('ganti({nama}, "Susu", "$&")')).toBe("Kopi $&")
  expect(run('number("1,500.5") + 1')).toBe(1501.5)
  expect(run('""')).toBeNull()
})

test("tanggal", () => {
  expect(run("{tgl} - hariini()")).toBe(0)
  expect(run("selisihhari(hariini(), selesai({tgl}))")).toBe(2)
  expect(run("hariini() + 7")).toBe("2026-12-31")
  expect(run("mulai({tgl}) - 24")).toBe("2026-11-30T09:00")
  // Tanpa jam berarti sepanjang hari itu.
  expect(run("{tgl} = hariini()")).toBe(true)
  expect(run("{tgl} < hariini()")).toBe(false)
  expect(run('tambahbulan(tanggal("1/31/2026"), 1)')).toBe("2026-02-28")
  expect(run('tanggal("bukan tanggal")')).toBeNull()
  expect(run("namahari(hariini())")).toBe("Thursday")
  expect(run("tahun({tgl}) * 100 + bulan({tgl})")).toBe(202612)
  expect(run("hariini() + 99999999")).toBeNull()
  expect(run("tambahbulan(hariini(), 99999999999)")).toBeNull()
})

describe("kesalahan ketahuan sebelum dihitung", () => {
  test.each([
    ["", "is empty"],
    ["1 +", "isn’t finished"],
    ["(1 + 2", "is missing"],
    ["1,5 * 2", "Use a dot"],
    ["harga * 2", "[harga]"],
    ["{harga} {jumlah}", "isn’t connected"],
    ['"abc', "quote"],
    ["1 $ 2", "“$”"],
    ["entah(1)", "no entah"],
    ["if(1, 2, 3)", "true/false"],
    ['{harga} * "2"', "needs number, not text"],
    ['{harga} = "2"', "compare number with text"],
    ["round()", "round(number, decimals)"],
    ["if + 1", "parentheses"],
    ["{tgl} * 2", "not date"],
  ])("%s", (source, message) => {
    expect(error(source)).toContain(message)
  })
})

test("nama kolom disimpan sebagai ID", () => {
  const columns: Column[] = [
    { id: "a", name: "Harga", type: "number" },
    { id: "b", name: "Harga", type: "number" },
    { id: "c", name: "Isi [kg]", type: "number" },
  ]
  const text = '[harga] * [Harga 2] + [Isi [kg\\]] + panjang("[Harga]")'
  const labels = columnLabels(columns)
  const stored = toStored(text, labels)
  expect(stored).toBe('{a} * {b} + {c} + panjang("[Harga]")')
  expect(toEditable(stored, labels)).toBe(
    '[Harga] * [Harga 2] + [Isi [kg\\]] + panjang("[Harga]")'
  )
  expect(toStored(toEditable(stored, labels), labels)).toBe(stored)
  expect(() => toStored("[Ongkir]", labels)).toThrow("Ongkir")
  expect(toEditable("{hilang}", labels)).toContain("deleted")
})

describe("tabel lain", () => {
  const orders: Record<string, [FormulaType, Value[]]> = {
    "o/total": ["number", [100, 50, null, 25]],
    "o/pembeli": ["text", ["Ani", "Budi", "Ani", "ani"]],
    "o/tgl": ["date", ["2026-01-05", "2026-02-01", null, "2026-03-01"]],
    "p/stok": ["number", [7]],
  }
  const own: Record<string, [FormulaType, Value]> = {
    ...cells,
    nama: ["text", "Ani"],
  }
  const typeOf = (id: string) => (orders[id] ?? own[id])[0]
  const calculate = (source: string) =>
    compile(source, typeOf).run({
      read: (id) => own[id][1],
      today: "2026-12-24",
      list: (id) => orders[id][1],
      memo: new Map(),
    })
  const problem = (source: string) => {
    try {
      compile(source, typeOf)
    } catch (e) {
      return (e as Error).message
    }
  }

  test("dijumlah, disaring, dan dicari", () => {
    expect(calculate("sum({o/total})")).toBe(175)
    expect(calculate("sum({o/total} * 2, {jumlah})")).toBe(353)
    expect(calculate("max({o/total}) - min({o/total})")).toBe(75)
    expect(calculate("count({o/total})")).toBe(3)
    expect(calculate("sumif({o/total}, {o/pembeli} = {nama})")).toBe(125)
    expect(calculate("averageif({o/total}, {o/pembeli} = {nama})")).toBe(62.5)
    expect(calculate("countif({o/pembeli} = {nama} and {o/total} > 30)")).toBe(
      1
    )
    expect(calculate('lookup({o/tgl}, {o/pembeli} = "budi")')).toBe(
      "2026-02-01"
    )
    expect(calculate('lookup({o/tgl}, {o/pembeli} = "x")')).toBeNull()
    // Nol, supaya anggaran dikurangi pengeluaran yang belum ada tetap terisi.
    expect(calculate('sumif({o/total}, {o/pembeli} = "x")')).toBe(0)
    expect(calculate('maxif({o/total}, {o/pembeli} = "x")')).toBeNull()
    // Hitungan di dalam syarat membaca tabelnya sendiri dari awal.
    expect(calculate("lookup({o/pembeli}, {o/total} = max({o/total}))")).toBe(
      "Ani"
    )
    expect(calculate("sumif({o/total}, {o/total} > sum({p/stok}))")).toBe(175)
  })

  test("kesalahan dijelaskan sebelum disimpan", () => {
    expect(problem("{o/total} + 1")).toContain("many values")
    expect(problem("round({o/total})")).toContain("many values")
    expect(problem("sumif({harga}, {lunas})")).toContain("another table")
    expect(problem("sumif({o/total}, {p/stok} > 1)")).toContain("one other")
    expect(problem("sum({o/pembeli})")).toContain("needs number")
    expect(problem("countif({o/total})")).toContain("condition")
  })

  test("isi yang sama hanya dihitung sekali", () => {
    const formula = compile("sumif({o/total}, {o/pembeli} = {nama})", typeOf)
    let reads = 0
    const memo = new Map()
    const at = (name: string) =>
      formula.run({
        read: () => name,
        today: "",
        memo,
        list: (id) => {
          reads++
          return orders[id][1]
        },
      })
    expect([at("Ani"), at("Budi")]).toEqual([125, 50])
    const before = reads
    expect([at("Ani"), at("Budi")]).toEqual([125, 50])
    expect(reads).toBe(before)
  })

  test("ditulis dengan nama tabelnya", () => {
    const column = (id: string, name: string): Column => ({
      id,
      name,
      type: "number",
    })
    const labels = columnLabels(
      [column("a", "Total"), column("b", "Order.Total")],
      [
        { id: "o", name: "Order", columns: [column("t", "Total")] },
        { id: "q", name: "Order", columns: [column("t", "Total")] },
      ]
    )
    const text = "sum([Order.Total 2]) + sum([order 2.total]) + [Order.Total]"
    const stored = toStored(text, labels)
    expect(stored).toBe("sum({o/t}) + sum({q/t}) + {b}")
    expect(toStored(toEditable(stored, labels), labels)).toBe(stored)
  })
})
