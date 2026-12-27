import { expect, test } from "vitest"
import { describeFilter } from "./filter-text"
import { newFilter, type Column, type Operator, type Value } from "./table"

const tags: Column = {
  id: "t",
  name: "Tags",
  type: "multi",
  options: [
    { id: "h", name: "Home", color: "gray" },
    { id: "w", name: "Work", color: "gray" },
  ],
}
const due: Column = { id: "d", name: "Due", type: "date" }
const price: Column = { id: "p", name: "Price", type: "number" }
const text = (column: Column, operator: Operator, value: Value) =>
  describeFilter({ ...newFilter(column), operator, value }, [tags, due, price])

test("syarat dibaca sebagai satu kalimat", () => {
  expect(text(tags, "contains", ["h", "w"])).toBe("Tags contains Home or Work")
  expect(text(tags, "containsAll", ["h", "w"])).toBe(
    "Tags contains all of Home and Work"
  )
  expect(text(due, "is", "last-7")).toBe("Due is Last 7 days")
  expect(text(due, "gte", "2026-12-24")).toBe("Due is on or after Dec 24, 2026")
  expect(text(price, "between", ["1000", "5"])).toBe(
    "Price is between 1,000 and 5"
  )
  expect(text(due, "between", ["2026-12-24", ""])).toBe("Due is between")
})
