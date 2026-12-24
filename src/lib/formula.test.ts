import { describe, expect, test } from "vitest"
import { compile, toEditable, toStored, type FormulaType } from "./formula"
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
  const stored = toStored(text, columns)
  expect(stored).toBe('{a} * {b} + {c} + panjang("[Harga]")')
  expect(toEditable(stored, columns)).toBe(
    '[Harga] * [Harga 2] + [Isi [kg\\]] + panjang("[Harga]")'
  )
  expect(toStored(toEditable(stored, columns), columns)).toBe(stored)
  expect(() => toStored("[Ongkir]", columns)).toThrow("Ongkir")
  expect(toEditable("{hilang}", columns)).toContain("deleted")
})
