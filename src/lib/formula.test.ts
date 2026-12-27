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
  compile(source, (id) => ({ type: cells[id][0] })).run({
    read: (id) => cells[id][1],
    today: "2026-12-24",
  })
const error = (source: string) => {
  try {
    compile(source, (id) => ({ type: cells[id][0] }))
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
  expect(compile("jika(benar, 5, kosong)", () => ({ type: "text" })).type).toBe(
    "number"
  )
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

test("fungsi daftar", () => {
  expect(run('split("c, a,,b", ",")')).toBe("c, a, b")
  expect(run('sort(split("c, a,,b", ","))')).toBe("a, b, c")
  expect(run("first({label})")).toBe("Seni")
  expect(run("at({label}, -1) + at({label}, 9)")).toBe("Kota")
  expect(run('join(reverse({label}), " / ")')).toBe("Kota / Seni")
  expect(run("slice(list(1, 2, 3, 4), 2, 3)")).toBe("2, 3")
  expect(run("slice({nama}, 1, 4)")).toBe("Kopi")
  expect(run("slice({nama}, -4)")).toBe("Susu")
  expect(run("count(unique(list(1, 1, 2)))")).toBe(2)
  // Isi daftar tetap angka, jadi bisa langsung dihitung.
  expect(run("sum(list({harga}, {kosong}, 10))")).toBe(1510.5)
  expect(run("max(list(3, 9), 5)")).toBe(9)
  expect(run("first(sort(list(10, 9))) + 1")).toBe(10)
  expect(run('list(1, "a")')).toBe("1, a")
  expect(run("contains(list(1, 2), 2)")).toBe(true)
  expect(run('trim("  a ")')).toBe("a")

  expect(run("sum(map(list(1, 2, 3), item * index))")).toBe(14)
  expect(run("map(list(1, 2, 3), item > 1)")).toBe("No, Yes, Yes")
  expect(run("filter(list(1, 2, 3), item > {jumlah} - 2)")).toBe("2, 3")
  expect(run("find(list(1, 2, 3), item > 1) + 1")).toBe(3)
  expect(run("some(list(1, 2), item > 1)")).toBe(true)
  expect(run("every(list(1, 2), item > 1)")).toBe(false)
  expect(run('sort(split("ccc,a,bb", ","), 0 - length(item))')).toBe(
    "ccc, bb, a"
  )
  // Yang di dalam memakai item-nya sendiri.
  expect(
    run("sum(map(list(1, 2), item * sum(map(list(10, 20), item + 1))))")
  ).toBe(96)
  expect(run('if({lunas}, {label}, list("x"))')).toBe("Seni, Kota")
  expect(run('ifempty(filter({label}, item = "x"), "none")')).toBe("none")
  expect(run("empty(filter(list(1), item > 1))")).toBe(true)
  // Di sel, daftar ditulis sebagai teks.
  expect(run("map({label}, length(item))")).toBe("4, 4")
})

test("pola teks", () => {
  const code = '"INV-0042, inv-7"'
  expect(run(`regexmatch(${code}, "^INV-\\d+")`)).toBe(true)
  expect(run(`regexextract(${code}, "INV-(\\d+)")`)).toBe("0042")
  expect(run(`regexextract(${code}, "[x-z]")`)).toBeNull()
  expect(run(`regexextractall(${code}, "(?i)inv-\\d+")`)).toBe(
    "INV-0042, inv-7"
  )
  expect(run(`count(regexextractall(${code}, "\\d+"))`)).toBe(2)
  expect(run('regexreplace("Kanza, Farel", "(\\w+), (\\w+)", "$2 $1")')).toBe(
    "Farel Kanza"
  )
  // Pola yang sama dipakai lagi mulai dari awal teks.
  expect(run('map(list("a1", "b2"), regexmatch(item, "\\d"))')).toBe("Yes, Yes")
  // Pola dari sel yang salah menghasilkan kosong, bukan galat.
  expect(run('regexmatch("a", "(" + "")')).toBeNull()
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
    ["item + 1", "only works inside"],
    ["first({nama})", "needs a list"],
    ["filter(list(1), item)", "true/false"],
    ["sum({label})", "a list of text"],
    ['regexmatch({nama}, "(")', "valid pattern"],
    ['regexmatch({nama}, "(a+)+")', "forever"],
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
    "p/nama": ["text", ["Ani, sang pembeli"]],
    "o/label": ["list", [["promo", "baru"], [], ["promo"], null]],
  }
  const own: Record<string, [FormulaType, Value]> = {
    ...cells,
    nama: ["text", "Ani"],
  }
  const typeOf = (id: string) => ({ type: (orders[id] ?? own[id])[0] })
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

  test("menjadi daftar", () => {
    expect(calculate("join(unique({o/pembeli}))")).toBe("Ani, Budi, ani")
    expect(calculate("filter({o/total}, {o/pembeli} = {nama})")).toBe("100, 25")
    expect(calculate("sum(map({o/total}, item * 2))")).toBe(350)
    expect(calculate("sort({o/pembeli}, 0 - {o/total})")).toBe(
      "Ani, Budi, ani, Ani"
    )
    expect(calculate("last(sort({o/tgl}))")).toBe("2026-03-01")
    expect(calculate("sum(filter({o/total}, item > {jumlah} * 10))")).toBe(150)
    // Daftar dalam daftar dihitung untuk tiap isinya, bukan hanya sekali.
    expect(
      calculate(
        "map(unique({o/pembeli}), sumif({o/total}, {o/pembeli} = item))"
      )
    ).toBe("125, 50, 125")
  })

  test("daftar dan teks di tiap baris dibaca per baris", () => {
    // Sebagian tulisan cukup, seperti di kolom barisnya sendiri.
    expect(calculate('countif(contains({o/pembeli}, "an"))')).toBe(3)
    expect(calculate('countif(contains({o/label}, "promo"))')).toBe(2)
    expect(
      calculate('countif(contains({o/label}, "promo") and {o/total} > 50)')
    ).toBe(1)
    expect(calculate('countif(not contains({o/label}, "promo"))')).toBe(2)
    expect(calculate('sumif({o/total}, contains({o/label}, "baru"))')).toBe(100)
    expect(
      calculate('lookup({o/pembeli}, not contains({o/label}, "promo"))')
    ).toBe("Budi")
    expect(calculate('filter({o/total}, contains({o/label}, "baru"))')).toBe(
      "100"
    )
    expect(
      calculate('sum(if(contains({o/label}, "promo"), {o/total}, 0))')
    ).toBe(100)
    expect(calculate("countif(count({o/label}) > 1)")).toBe(1)
    expect(calculate('countif(first({o/label}) = "promo")')).toBe(2)
    expect(calculate('countif(some({o/label}, item = "promo"))')).toBe(2)
    expect(calculate('countif(join({o/label}, "+") = "promo+baru")')).toBe(1)
    expect(calculate("countif(sum(map({o/label}, length(item))) > 5)")).toBe(1)
    expect(
      calculate(
        'sumif({o/total}, if(count(filter({o/label}, item = "promo")) > 0, contains({o/pembeli}, "ni"), 1 > 2))'
      )
    ).toBe(100)
  })

  test("di luar itu, kolom tabel lain tetap daftar isinya", () => {
    expect(calculate('contains({o/pembeli}, "Ani")')).toBe(true)
    expect(calculate('contains({o/pembeli}, "An")')).toBe(false)
    expect(calculate("count({o/label})")).toBe(2)
    expect(calculate("join({o/label})")).toBe("promo, baru, promo")
    expect(calculate('if(contains({o/label}, "baru"), 1, 2)')).toBe(1)
    // Tabel yang bukan sedang dibaca tetap utuh.
    expect(calculate("countif(contains({o/pembeli}, {p/nama}))")).toBe(0)
    expect(
      calculate('countif({p/stok} > 1 and contains({o/pembeli}, "Budi"))')
    ).toBe(1)
    expect(calculate("countif({o/total} = max({o/total}))")).toBe(1)
    expect(calculate("countif({o/pembeli} = first({o/pembeli}))")).toBe(3)
  })

  test("kesalahan dijelaskan sebelum disimpan", () => {
    expect(problem("filter({label}, {o/total} > 1)")).toContain("list comes")
    expect(problem("map({o/total}, {p/stok})")).toContain("one other")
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

test("periode dan rentang", () => {
  expect(run('period("Last 7 days")')).toBe("2026-12-18/2026-12-24")
  expect(run('end(period("this-month"))')).toBe("2026-12-31")
  expect(run('within({tgl}, "today")')).toBe(true)
  expect(run('within({tgl}, date("2026-12-26"), date("2026-12-30"))')).toBe(
    true
  )
  expect(run('within({tgl}, "last month")')).toBe(false)
  expect(run("within({jumlah}, 3, 1)")).toBe(true)
  expect(run("within({kosong}, 1, 3)")).toBe(false)
  expect(error('within({tgl}, "someday")')).toContain("no period “someday”")
  expect(error("within({jumlah}, date(“2026-12-26”))")).toContain("needs date")
})

test("awal dan akhir teks", () => {
  expect(run('startswith({nama}, "kopi")')).toBe(true)
  expect(run('endswith({nama}, "kopi")')).toBe(false)
  expect(run('endswith(kosong, "")')).toBe(false)
})
