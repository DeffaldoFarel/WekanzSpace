import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { rewriteBlocks } from "./blocks"
import {
  controlFilters,
  controlText,
  controlValue,
  currentSource,
  initialSource,
  readControl,
  targetOperators,
  writeTargets,
  type ControlKind,
} from "./controls"
import { resolveRange } from "./date-ranges"
import type { Blocks } from "./documents"
import {
  applyView,
  narrowView,
  valuesFromFilters,
  type Column,
  type Operator,
  type Value,
  type View,
} from "./table"
import type { Page } from "./page-tree"

const NOW = "2026-12-26" // Sabtu

// Rentang seperti "minggu depan" dihitung dari hari ini.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${NOW}T12:00`) })
})
afterEach(() => void vi.useRealTimers())

const option = (id: string, name: string) => ({
  id,
  name,
  color: "gray" as const,
})
const columns: Column[] = [
  { id: "title", name: "Name", type: "title" },
  {
    id: "status",
    name: "Status",
    type: "select",
    options: [option("u", "Unpaid"), option("p", "Paid")],
  },
  {
    id: "tags",
    name: "Tags",
    type: "multi",
    options: [option("a", "Home"), option("b", "Work")],
  },
  { id: "amount", name: "Amount", type: "number" },
  { id: "due", name: "Due", type: "date" },
  { id: "done", name: "Done", type: "checkbox" },
  {
    id: "who",
    name: "Who",
    type: "relation",
    relation: { table: "people" },
    options: [option("p1", "Ann"), option("p2", "Bob")],
  },
]
const row = (title: string, values: Record<string, Value>) => ({
  page: { id: title, title, position: title } as unknown as Page,
  values,
})
const rows = [
  row("Rent", {
    status: "u",
    tags: ["a"],
    amount: 100,
    due: "2026-12-26",
    who: ["p1"],
  }),
  row("Power", {
    status: "p",
    tags: ["a", "b"],
    amount: 40,
    due: "2026-12-10/2026-12-20",
    done: true,
    who: ["p2"],
  }),
  row("Water", { amount: 10, due: "2027-01-02" }),
]
const view = { id: "v", name: "", type: "table", filters: [], sorts: [] }

const control = (
  kind: ControlKind,
  value: string,
  column: string,
  operator: Operator,
  more = {}
) =>
  readControl({
    id: "c",
    kind,
    value,
    targets: writeTargets([{ table: "bills", column, operator }]),
    ...more,
  })
const narrowed = (...given: Parameters<typeof control>) => {
  const found = controlFilters([control(...given)], "bills", columns, NOW)
  return {
    ...(view as unknown as View),
    ...narrowView(
      view as unknown as View,
      found.map((f) => f.filter)
    ),
  }
}
const shown = (...given: Parameters<typeof control>) =>
  applyView(rows, narrowed(...given), columns).map((r) => r.page.title)

const filterCount = (value: string, operator: Operator) =>
  controlFilters(
    [control("slider", value, "amount", operator)],
    "bills",
    columns,
    NOW
  ).length

test("rentang relatif mengikuti hari ini", () => {
  expect(resolveRange("today", NOW)).toBe("2026-12-26")
  expect(resolveRange("last-7", NOW)).toBe("2026-12-20/2026-12-26")
  expect(resolveRange("this-week", NOW)).toBe("2026-12-20/2026-12-26")
  expect(resolveRange("next-week", NOW)).toBe("2026-12-27/2027-01-02")
  expect(resolveRange("last-month", NOW)).toBe("2026-11-01/2026-11-30")
  expect(resolveRange("next-month", NOW)).toBe("2027-01-01/2027-01-31")
  expect(resolveRange("last-year", NOW)).toBe("2025-01-01/2025-12-31")
  expect(resolveRange("2026-01-02/2026-01-05", NOW)).toBe(
    "2026-01-02/2026-01-05"
  )
  expect(resolveRange("someday", NOW)).toBeNull()
  // Yang disimpan tetap namanya, bukan tanggalnya hari ini.
  const range = readControl({ kind: "range", value: "last-7", initial: "x" })
  expect(currentSource(range)).toBe("last-7")
  expect(initialSource(range)).toBe("")
  expect(controlText(range)).toBe("Date range: Last 7 days")
})

test("isi tiap jenis kontrol dibaca dengan aman", () => {
  const read = (kind: ControlKind, value: string, more = {}) =>
    controlValue(readControl({ kind, value, ...more }))
  expect(read("multi", "b\nx\na", { options: "a\nb" })).toEqual(["b", "a"])
  expect(read("multi", "x", { options: "a" })).toBeNull()
  // Pilihan sebuah kolom baru dikenali di dekat tabelnya.
  expect(read("select", "x", { source: "t/c" })).toBe("x")
  expect(read("scale", "9", { max: 5 })).toBe(5)
  expect(read("scale", "")).toBeNull()
  expect(read("progress", "")).toBe(0)
  expect(read("toggle", "true")).toBe(true)
  expect(read("time", "14:30")).toBe("14:30")
  expect(read("time", "25:00")).toBeNull()
  expect(readControl({ kind: "constructor" }).kind).toBe("number")
})

test("kontrol menyaring tabel menurut jenisnya", () => {
  const options = { options: "Unpaid\nPaid\nLate\nHome\nWork" }
  expect(shown("select", "", "status", "is", options)).toHaveLength(3)
  expect(shown("select", "Unpaid", "status", "is", options)).toEqual(["Rent"])
  expect(shown("select", "Unpaid", "status", "isNot", options)).toEqual([
    "Power",
    "Water",
  ])
  // Pilihan yang tidak dikenal kolomnya bukan berarti semuanya tampil.
  expect(shown("select", "Late", "status", "is", options)).toEqual([])
  expect(shown("select", "Late", "status", "isNot", options)).toHaveLength(3)
  expect(shown("multi", "Paid\nUnpaid", "status", "is", options)).toEqual([
    "Power",
    "Rent",
  ])
  expect(shown("multi", "Work", "tags", "contains", options)).toEqual(["Power"])
  expect(shown("multi", "Work", "tags", "notContains", options)).toEqual([
    "Rent",
    "Water",
  ])
  expect(shown("relation", "p2", "who", "contains")).toEqual(["Power"])
  expect(shown("slider", "40", "amount", "gte")).toEqual(["Power", "Rent"])
  // Di ujungnya tidak ada yang disembunyikan.
  expect(filterCount("0", "gte")).toBe(0)
  expect(filterCount("100", "lte")).toBe(0)
  expect(filterCount("0", "lte")).toBe(1)
  expect(shown("text", "wat", "title", "contains")).toEqual(["Water"])
  expect(shown("toggle", "false", "done", "is")).toHaveLength(3)
  expect(shown("toggle", "true", "done", "is")).toEqual(["Power"])
  expect(shown("toggle", "true", "done", "isNot")).toEqual(["Rent", "Water"])
})

test("rentang tanggal menyaring yang bersinggungan dengannya", () => {
  expect(shown("range", "last-7", "due", "is")).toEqual(["Power", "Rent"])
  expect(shown("range", "today", "due", "is")).toEqual(["Rent"])
  expect(shown("range", "next-week", "due", "is")).toEqual(["Water"])
  expect(shown("range", "2026-12-12/2026-12-13", "due", "is")).toEqual([
    "Power",
  ])
  expect(shown("date", "2026-12-26", "due", "gt")).toEqual(["Water"])
})

test("baris baru cocok dengan kontrol yang sedang menyaring", () => {
  const defaults = (...given: Parameters<typeof control>) =>
    valuesFromFilters(narrowed(...given), columns)
  const options = { options: "Unpaid\nLate" }
  expect(defaults("select", "Unpaid", "status", "is", options)).toEqual({
    status: "u",
  })
  expect(defaults("select", "Late", "status", "is", options)).toEqual({})
  expect(defaults("range", "this-month", "due", "is")).toEqual({ due: NOW })
  expect(defaults("range", "next-week", "due", "is")).toEqual({
    due: "2026-12-27",
  })
})

test("kontrol yang tidak cocok atau milik tabel lain tidak menyaring", () => {
  const filters = (...given: Parameters<typeof control>) =>
    controlFilters([control(...given)], "other", columns, NOW)
  expect(filters("slider", "40", "amount", "gte")).toEqual([])
  expect(shown("slider", "40", "title", "gte")).toHaveLength(3)
  expect(shown("slider", "40", "gone", "gte")).toHaveLength(3)
  const broken = readControl({ kind: "slider", targets: "{oops" })
  expect(controlFilters([broken], "bills", columns, NOW)).toEqual([])
  expect(
    targetOperators({ kind: "relation", table: "x" }, columns.at(-1)!)
  ).toEqual([])
})

test("salinan halaman menyaring salinan tabelnya", () => {
  const original = control("select", "a", "status", "is", {
    source: "bills/status",
    table: "bills",
    formula: "max({bills/amount})",
  })
  const [copy] = rewriteBlocks(
    [{ type: "control", props: original }] as unknown as Blocks,
    {
      database: (id) => (id === "bills" ? "copy" : id),
    }
  ) as unknown as { props: typeof original }[]
  expect(copy.props).toMatchObject({
    source: "copy/status",
    table: "copy",
    formula: "max({copy/amount})",
    targets: writeTargets([
      { table: "copy", column: "status", operator: "is" },
    ]),
  })
})
