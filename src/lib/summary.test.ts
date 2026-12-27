import { expect, it } from "vitest"
import { calculationsFor, footerText, summarizeCells } from "./summary"
import type { Column, Row, Value } from "./table"

const price: Column = { id: "p", name: "Harga", type: "number" }
const day: Column = { id: "d", name: "Tanggal", type: "date" }
const text = (id: string, column: Column, values: Value[]) =>
  footerText(id, column, values)?.text

it("median dan rentang angka", () => {
  expect(calculationsFor(price).map(([id]) => id)).toEqual(
    expect.arrayContaining(["median", "range"])
  )
  expect(text("median", price, [9, 1, null, 5])).toBe("5")
  expect(text("median", price, [1, 2, 10, 3])).toBe("2.5")
  expect(text("range", price, [9, -1, 5])).toBe("10")
})

it("rentang tanggal dalam hari", () => {
  expect(text("days", day, ["2026-12-01", "2026-12-25", null])).toMatch(/^24/)
})

it("ringkasan sel yang dipilih", () => {
  const rows = [3, 5, null].map(
    (p, i) => ({ page: { id: `${i}`, title: "x" }, values: { p } }) as never
  ) as Row[]
  expect(
    summarizeCells([price], rows).map(({ label, text }) => `${label} ${text}`)
  ).toEqual(["Cells 3", "Filled 2", "Sum 8", "Average 4", "Min 3", "Max 5"])
  expect(summarizeCells([price], rows.slice(1))).toHaveLength(2)
})
