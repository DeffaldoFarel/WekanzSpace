import { describe, expect, it } from "vitest"
import { isFilterGroup, type Column, type FilterItem } from "../src/lib/table"
import { filterFormula, toFilters, toSingle } from "./conditions"

const columns: Column[] = [
  { id: "title", name: "Name", type: "title" },
  { id: "n", name: "Amount", type: "number" },
  { id: "d", name: "Due", type: "date" },
  { id: "c", name: "Done", type: "checkbox" },
  {
    id: "m",
    name: "Tags",
    type: "multi",
    options: ["Home", "Work", "Fun"].map((name) => ({
      id: name[0].toLowerCase(),
      name,
      color: "gray",
    })),
  },
  {
    id: "s",
    name: "Status",
    type: "select",
    options: [
      { id: "u", name: "Unpaid", color: "red" },
      { id: "p", name: 'Paid "ok" or not', color: "green" },
    ],
  },
]
/** Tanpa ID buatan, supaya mudah dibandingkan. */
const plain = (item: FilterItem): unknown =>
  isFilterGroup(item)
    ? { [item.match]: item.filters.map(plain) }
    : (item.formula ?? [item.column, item.operator, item.value])
const read = (source: string) => {
  const { match, filters } = toFilters(source, columns)
  return { [match]: filters.map(plain) }
}

describe("syarat dari agen", () => {
  it("yang sederhana menjadi filter biasa", () => {
    expect(read('{s} = "unpaid" and {n} >= -5')).toEqual({
      all: [
        ["s", "is", "u"],
        ["n", "gte", -5],
      ],
    })
    expect(read('{s} != "Paid \\"ok\\" or not"')).toEqual({
      all: [["s", "isNot", "p"]],
    })
    expect(
      read('{d} = empty or not {c} or contains({title}, "a or b")')
    ).toEqual({
      any: [
        ["d", "empty", null],
        ["c", "is", false],
        ["title", "contains", "a or b"],
      ],
    })
  })

  it("dan mengikat lebih erat daripada or, kurung tetap satu kelompok", () => {
    expect(read("{c} or {n} > 1 and {n} < 5")).toEqual({
      any: [
        ["c", "is", true],
        {
          all: [
            ["n", "gt", 1],
            ["n", "lt", 5],
          ],
        },
      ],
    })
    expect(read("({c} or {n} > 1) and {n} < 5")).toEqual({
      all: [
        {
          any: [
            ["c", "is", true],
            ["n", "gt", 1],
          ],
        },
        ["n", "lt", 5],
      ],
    })
  })

  it("selebihnya tetap rumus", () => {
    expect(read("{n} * 2 > 10 and {c}")).toEqual({
      all: ["{n} * 2 > 10", ["c", "is", true]],
    })
    expect(read("{d} < adddays(today(), 7)")).toEqual({
      all: ["{d} < adddays(today(), 7)"],
    })
    expect(read("not ({c} or {n} > 1)")).toEqual({
      all: ["not ({c} or {n} > 1)"],
    })
  })

  it("tanggal, rentang, dan awalan menjadi filter biasa", () => {
    const one = (source: string) => plain(toSingle(source, columns))
    expect(one('within({d}, "Last 7 days")')).toEqual(["d", "is", "last-7"])
    expect(one("not within({n}, -1, 5)")).toEqual([
      "n",
      "notBetween",
      ["-1", "5"],
    ])
    expect(one("{d} < today()")).toEqual(["d", "lt", "today"])
    expect(one('{d} > end(period("this month"))')).toEqual([
      "d",
      "gt",
      "this-month",
    ])
    expect(one('not startswith({title}, "a")'.slice(4))).toEqual([
      "title",
      "startsWith",
      "a",
    ])
    expect(one('{title} != "x"')).toEqual(["title", "isNot", "x"])
    // Artinya lain dari filternya: hari mulainya, bukan hari terakhirnya.
    expect(read('{d} > period("this month")')).toEqual({
      all: ['{d} > period("this month")'],
    })
    expect(read("{d} = today()")).toEqual({ all: ["{d} = today()"] })
    expect(read('not startswith({title}, "a")')).toEqual({
      all: ['not startswith({title}, "a")'],
    })
  })

  it("beberapa pilihan di satu kolom menjadi satu syarat", () => {
    const paid = '{s} = "Paid \\"ok\\" or not"'
    expect(read(`({s} = "Unpaid" or ${paid}) and {c}`)).toEqual({
      all: [
        ["s", "is", ["u", "p"]],
        ["c", "is", true],
      ],
    })
    expect(read('contains({m}, "home") and contains({m}, "work")')).toEqual({
      all: [["m", "containsAll", ["h", "w"]]],
    })
    // "Salah satu dari" tidak boleh berubah menjadi "semuanya".
    expect(
      read(
        '(contains({m}, "home") or contains({m}, "work")) and contains({m}, "fun")'
      )
    ).toEqual({
      all: [
        ["m", "contains", ["h", "w"]],
        ["m", "contains", "f"],
      ],
    })
    // Status tidak pernah berisi dua pilihan, jadi tetap dua syarat.
    expect(read(`{s} = "Unpaid" and ${paid}`)).toEqual({
      all: [
        ["s", "is", "u"],
        ["s", "is", "p"],
      ],
    })
    expect(() => read('contains({m}, "Holiday")')).toThrow("Options: Home")
  })

  it("pilihan yang tidak ada dan syarat dua kolom ditolak", () => {
    expect(() => read('{s} = "Lunas"')).toThrow("Options: Unpaid | Paid")
    expect(() => toSingle("{n} > {d}", columns)).toThrow("fixed value")
    expect(() => toSingle("{c} and {n} > 1", columns)).toThrow("fixed value")
    expect(toSingle("{c} = false", columns)).toMatchObject({
      column: "c",
      operator: "is",
      value: false,
    })
  })

  it("ditulis kembali seperti yang diterima", () => {
    for (const source of [
      '{s} = "Unpaid"',
      '{s} != "Paid \\"ok\\" or not"',
      "{n} <= 3.5",
      "{d} != empty",
      '{title} = "x"',
      'contains({title}, "kopi")',
      'not contains({title}, "kopi")',
      'endswith({title}, "kopi")',
      'within({d}, "year to date")',
      'not within({d}, date("2026-12-31"))',
      'within({d}, date("2026-01-01"), date("2026-01-31"))',
      "not within({n}, 1, 5.5)",
      "{d} >= today()",
      '{d} >= period("this week")',
      '{d} <= end(period("this week"))',
      '{d} < date("2026-12-31")',
      '({s} = "Unpaid" or {s} = "Paid \\"ok\\" or not")',
      '(contains({m}, "Home") and contains({m}, "Work"))',
      '(not contains({m}, "Home") and not contains({m}, "Work"))',
    ]) {
      const filter = toSingle(source, columns)
      const column = columns.find((c) => c.id === filter.column)!
      expect(filterFormula(column, `{${column.id}}`, filter)).toBe(source)
    }
  })
})
