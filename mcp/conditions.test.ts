import { describe, expect, it } from "vitest"
import { isFilterGroup, type Column, type FilterItem } from "../src/lib/table"
import { filterFormula, toFilters, toSingle } from "./conditions"

const columns: Column[] = [
  { id: "title", name: "Name", type: "title" },
  { id: "n", name: "Amount", type: "number" },
  { id: "d", name: "Due", type: "date" },
  { id: "c", name: "Done", type: "checkbox" },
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
    ]) {
      const filter = toSingle(source, columns)
      const column = columns.find((c) => c.id === filter.column)!
      expect(filterFormula(column, `{${column.id}}`, filter)).toBe(source)
    }
  })
})
