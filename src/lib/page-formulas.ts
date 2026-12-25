import { FORMULA, CONTROL, mapNodes, visitNodes } from "./blocks"
import {
  controlColumn,
  controlText,
  controlValue,
  readControl,
  type Control,
} from "./controls"
import type { Blocks } from "./documents"
import type { NumberFormat } from "./number-format"
import { formatValue, type Column } from "./table"
import type { PageFormula, Reader, Tables } from "./tables"

// Rumus di tengah tulisan. Ia membaca kontrol di halamannya sendiri dan tabel
// mana pun; hasilnya tidak disimpan, jadi selalu mengikuti isi terbaru.

export function readFormat(format: unknown): NumberFormat | undefined {
  if (typeof format !== "string" || !format) return undefined
  try {
    const parsed = JSON.parse(format) as NumberFormat | null
    return parsed?.style ? parsed : undefined
  } catch {
    return undefined
  }
}

/** Hasil rumus seperti yang tampil; kosong bila memang tidak ada isinya. */
export function formulaText(
  { formula }: PageFormula,
  reader: Reader,
  controls: Control[],
  format?: NumberFormat
): string {
  if (!formula) return ""
  const values = new Map(
    controls.map((c) => [
      c.id,
      reader.control(controlColumn(c), controlValue(c)),
    ])
  )
  const column: Column = {
    id: "",
    name: "",
    type: "formula",
    result: formula.type,
    format: format ?? formula.format,
  }
  return formatValue(
    column,
    reader.run(formula, (id) => values.get(id) ?? null)
  )
}

export const controlsIn = (blocks: Blocks) => {
  const controls: Control[] = []
  visitNodes(blocks, ({ type, props }) => {
    if (type === CONTROL) controls.push(readControl(props))
  })
  return controls
}

const compiledIn = (blocks: Blocks, tables: Tables) => {
  const columns = controlsIn(blocks).map(controlColumn)
  const compiled = new Map<string, PageFormula>()
  visitNodes(blocks, ({ type, props }) => {
    if (type !== FORMULA) return
    const source = String((props as { formula?: string }).formula ?? "")
    if (!source || compiled.has(source)) return
    compiled.set(source, tables.pageFormula(source, columns))
  })
  return compiled
}

/** Tabel yang harus dimuat untuk menghitung semua rumus di `blocks`. */
export const formulaNeeds = (blocks: Blocks, tables: Tables): string[] => [
  ...new Set(
    [...compiledIn(blocks, tables).values()].flatMap(({ needs }) => needs)
  ),
]

const rowsOf = (table: string): Column => ({
  id: "",
  name: "",
  type: "relation",
  relation: { table },
})

/** `blocks` dengan rumus dan kontrolnya ditulis sebagai teks biasa. */
export function withFormulaTexts(
  blocks: Blocks,
  tables: Tables,
  reader: Reader
): Blocks {
  const controls = controlsIn(blocks)
  const compiled = compiledIn(blocks, tables)
  const text = (text: string) => ({ type: "text", text, styles: {} })
  return mapNodes(blocks, ({ type, props }) => {
    if (type === CONTROL) {
      return text(
        controlText(readControl(props), (table, ids) =>
          [reader.control(rowsOf(table), ids) ?? []].flat().map(String)
        )
      )
    }
    if (type !== FORMULA) return undefined
    const { formula, format } = props as { formula?: string; format?: string }
    const found = compiled.get(formula ?? "")
    return text(
      found ? formulaText(found, reader, controls, readFormat(format)) : ""
    )
  })
}
