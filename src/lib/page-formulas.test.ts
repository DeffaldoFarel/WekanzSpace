import { expect, test } from "vitest"
import { blocksToText } from "./block-text"
import { CONTROL, FORMULA, plainBlocks, rewriteBlocks } from "./blocks"
import { controlText, controlValue, readControl } from "./controls"
import type { Blocks } from "./documents"
import { formulaNeeds, withFormulaTexts } from "./page-formulas"
import type { Page } from "./page-tree"
import { Tables } from "./tables"
import { replaceColumn, type Column, type Values } from "./table"

const columns: Column[] = [
  { id: "title", name: "Name", type: "title" },
  { id: "n", name: "Total", type: "number" },
]
const page = (id: string, parent: string | null) =>
  ({ id, title: id, parent, position: id }) as Page
const values: Record<string, Values> = { a: { n: 10 }, b: { n: 30 } }
const pages = [page("db", null), page("a", "db"), page("b", "db")]
const tablesOf = (columns: Column[]) =>
  new Tables([{ id: "db", columns }], pages)
const tables = tablesOf(columns)
const reader = tables.reader((_, row) => values[row], "2026-12-25")

const formula = (formula: string, format = "") => ({
  type: FORMULA,
  props: { formula, format },
})
const control = (props: object) => ({ type: CONTROL, props })
const line = (...content: unknown[]) =>
  [{ id: "x", type: "paragraph", props: {}, content, children: [] }] as Blocks
const text = (blocks: Blocks) =>
  blocksToText(withFormulaTexts(blocks, tables, reader))

const count = { id: "q", name: "Count", kind: "slider", value: "3" }

test("rumus di tulisan membaca kontrol dan tabel", () => {
  const blocks = line(
    control(count),
    " = ",
    formula("{q} * sum({db/n})", '{"style":"currency","currency":"USD"}')
  )
  expect(text(blocks)).toBe("Count: 3 = $120")
  expect(formulaNeeds(blocks, tables)).toEqual(["db"])
  expect(formulaNeeds(line(formula("1 + 1")), tables)).toEqual([])
  // Yang belum diisi, salah, atau kontrolnya hilang tidak menghasilkan apa-apa.
  expect(text(line("a", formula(""), formula("{hilang}"), "b"))).toBe("ab")
  expect(tables.pageFormula("{hilang} + 1", []).error).toContain("control")
  // Sebelum dihitung pun isi halamannya tetap bisa dibaca di luar.
  expect(blocksToText(plainBlocks(blocks))).toBe("Count: 3 = ")
  expect(blocksToText(blocks)).toBe("Count: 3 = ")
})

test("isi kontrol dibaca menurut jenisnya", () => {
  const value = (props: object) => controlValue(readControl(props))
  expect(value(count)).toBe(3)
  expect(value({ kind: "slider", value: "500", max: 50 })).toBe(50)
  expect(value({ kind: "slider", value: "", min: 5 })).toBe(5)
  expect(value({ kind: "number", value: "" })).toBeNull()
  expect(value({ kind: "number", value: "2.5" })).toBe(2.5)
  expect(value({ kind: "checkbox", value: "true" })).toBe(true)
  expect(value({ kind: "checkbox" })).toBe(false)
  expect(value({ kind: "select", value: "M", options: "S\n M \n" })).toBe("M")
  // Pilihan yang sudah dihapus tidak dihitung lagi.
  expect(value({ kind: "select", value: "L", options: "S\nM" })).toBeNull()
  expect(value({ kind: "date", value: "bukan" })).toBeNull()
  expect(value({ kind: "asing", value: "7" })).toBe(7)
  expect(controlText(readControl({ kind: "date", value: "2026-12-25" }))).toBe(
    "Date: Dec 25, 2026"
  )
  expect(controlText(readControl({ kind: "text", name: "Who" }))).toBe(
    "Who: empty"
  )
})

test("rumus mengikuti kolom yang jenisnya diganti dan tabel yang disalin", () => {
  const next: Column = { id: "baru", name: "Total", type: "number" }
  const replaced = replaceColumn("n", next)({ columns, views: [] })
  const after = tablesOf(replaced.columns)
  expect(after.current("sum({db/n})")).toBe("sum({db/baru})")
  expect(after.pageFormula("sum({db/n})", []).error).toBeUndefined()
  // Yang benar-benar dihapus tetap dilaporkan.
  expect(tablesOf([columns[0]]).pageFormula("sum({db/n})", []).error).toContain(
    "deleted"
  )
  const [copy] = rewriteBlocks(line(formula("sum({db/n}) + {q}")), {
    database: (id) => `${id}2`,
  }) as unknown as { content: ReturnType<typeof formula>[] }[]
  expect(copy.content[0].props.formula).toBe("sum({db2/n}) + {q}")
})
