import { CONTROL, mapNodes } from "../src/lib/blocks"
import {
  CONTROL_KINDS,
  DATE_RANGES,
  canFill,
  controlColumn,
  controlName,
  controlOptions,
  controlSource,
  fillableControl,
  readControl,
  targetOperators,
  writeTargets,
  type Control,
  type ControlTarget,
} from "../src/lib/controls"
import type { Blocks } from "../src/lib/documents"
import { acceptsResult } from "../src/lib/automation"
import { columnReference } from "../src/lib/formula"
import { controlsIn } from "../src/lib/page-formulas"
import { type Operator } from "../src/lib/table"
import { ToolError, bare, type Workspace } from "./workspace"

// Kontrol yang ditulis agen di Markdown, dengan nama tabel, kolom, dan baris di
// tempat ID-nya. Yang tidak berubah tetap persis sama.

const NUMBERS = ["number", "slider", "progress", "scale"]
const RANGES = DATE_RANGES.flatMap(([, list]) => list.map(([id]) => id))
const SYMBOLS: Record<string, Operator> = {
  "=": "is",
  "!=": "isNot",
  ">": "gt",
  ">=": "gte",
  "<": "lt",
  "<=": "lte",
}

/** "Food|Transport", atau satu per baris seperti yang tersimpan. */
const listOf = (text: string) =>
  text
    .split(text.includes("\n") ? "\n" : "|")
    .map((one) => one.trim())
    .filter(Boolean)

/** "Expenses.Date", atau "tabel/kolom" seperti yang tersimpan. */
function columnOf(space: Workspace, wanted: string) {
  const name = wanted.trim().replace(/^\[(.*)\]$/, "$1")
  const id = /^[\w-]+\/[\w-]+$/.test(name)
    ? name
    : space.store(columnReference(name), {}).slice(1, -1)
  const [table, column] = id.split("/")
  const found =
    space.tables.available().includes(table) &&
    space.tables.columns(table).find((c) => c.id === column)
  if (!found) {
    throw new ToolError(`There’s no “${wanted}” column. Write [Table.Column].`)
  }
  return { table, column: found }
}

function readTargets(space: Workspace, control: Control): string {
  const targets = control.targets
    .split(";")
    .filter((part) => part.trim())
    .map((part): ControlTarget => {
      const [, name, symbol] = part.match(/^(.*?)\s*(!=|>=|<=|=|>|<)?\s*$/s)!
      const { table, column } = columnOf(space, name)
      const operators = targetOperators(control, column).map(([one]) => one)
      if (operators.length === 0) {
        throw new ToolError(
          `a ${control.kind} control can’t filter “${name.trim()}”, a ${column.type} column`
        )
      }
      const wanted = symbol ? SYMBOLS[symbol] : operators[0]
      if (!operators.includes(wanted)) {
        throw new ToolError(`“${name.trim()}” can’t be compared with ${symbol}`)
      }
      return { table, column: column.id, operator: wanted }
    })
  return writeTargets(targets)
}

/** Isi atau isi awalnya, seperti disimpan di dalam blok. */
function readContent(space: Workspace, control: Control, given: string) {
  const { kind, min, max } = control
  if (given === "") return ""
  const wrong = (needs: string) => new ToolError(`“${given}” is not ${needs}`)
  if (kind === "relation") {
    return listOf(given)
      .map((row) => space.row(control.table, row).id)
      .join("\n")
  }
  const written = kind === "multi" ? listOf(given).join("\n") : given.trim()
  const stored = controlSource(control, written)
  if (NUMBERS.includes(kind)) {
    if (stored !== "" && Number(stored) === Number(written)) return stored
    throw wrong(
      kind === "number"
        ? "a number"
        : `from ${kind === "scale" ? 1 : min} to ${max}`
    )
  }
  if (stored === written) return stored
  switch (kind) {
    case "checkbox":
    case "toggle":
      throw wrong("true or false")
    case "select":
    case "multi":
      throw wrong(
        `one of its options: ${controlOptions(control).join(" | ") || "none"}`
      )
    case "date":
      throw wrong("a date like 2026-12-25")
    case "range":
      throw wrong(
        `a range: ${RANGES.join(", ")}, or dates like 2026-12-01/2026-12-31`
      )
    case "time":
      throw wrong("a time like 07:00")
    default:
      return stored
  }
}

function read(space: Workspace, given: Control, before?: Control): Control {
  // Yang rusak sejak dulu tidak menghalangi perubahan di bagian lain.
  const keys = Object.keys(given) as (keyof Control)[]
  if (before && keys.every((key) => before[key] === given[key])) return given
  // Jenis yang tidak dikenal akan tampil sebagai angka di aplikasinya.
  if (!Object.hasOwn(CONTROL_KINDS, given.kind)) {
    throw new ToolError(
      `there’s no kind “${given.kind}”. Kinds: ${Object.keys(CONTROL_KINDS).join(", ")}`
    )
  }
  const control = { ...given }
  const { kind } = control
  const isChanged = (...keys: (keyof Control)[]) =>
    !before || keys.some((key) => before[key] !== given[key])
  if (!(control.min <= control.max) || !(control.step > 0)) {
    throw new ToolError("min can’t be above max, and step has to be above 0")
  }
  if (isChanged("options", "kind")) {
    control.options = listOf(control.options).join("\n")
  }
  if (control.source && isChanged("source")) {
    const { table, column } = columnOf(space, control.source)
    control.source = `${table}/${column.id}`
  }
  if (kind === "select" || kind === "multi") {
    if (!control.options && !control.source && isChanged("options", "source")) {
      throw new ToolError("it needs options, or source with a column")
    }
  }
  if (isChanged("table", "kind")) {
    if (kind === "relation" && !control.table) {
      throw new ToolError("it needs table, whose rows can be picked")
    }
    control.table = control.table && space.table(control.table).id
  }
  if (control.targets && isChanged("targets", "kind", "table")) {
    const stored = control.targets.trim().startsWith("[{")
    if (!stored) control.targets = readTargets(space, control)
  }
  const shape = ["kind", "options", "min", "max", "table"] as const
  for (const key of ["value", "initial"] as const) {
    if (isChanged(key, ...shape)) {
      control[key] = readContent(space, control, control[key])
    }
  }
  return control
}

/** Kontrol yang ditulis agen, dengan ID di tempat namanya. */
export function storeControls(
  space: Workspace,
  before: Blocks,
  after: Blocks
): Blocks {
  const known = new Map(controlsIn(before).map((c) => [c.id, c]))
  const convert = (
    blocks: Blocks,
    change: (control: Control, before?: Control) => Control
  ) =>
    mapNodes(blocks, (node) => {
      if (node.type !== CONTROL) return undefined
      const { kind } = node.props as { kind?: string }
      const props = {
        ...readControl(node.props),
        ...(kind && { kind }),
      } as Control
      try {
        return { ...node, props: change(props, known.get(props.id)) }
      } catch (error) {
        if (!(error instanceof ToolError)) throw error
        throw new ToolError(`Control “${controlName(props)}”: ${error.message}`)
      }
    })
  const stored = convert(after, (control, old) => read(space, control, old))
  const button = controlsIn(stored).map(controlColumn)
  // Rumus isi awalnya bisa membaca kontrol lain di halaman yang sama.
  return convert(stored, (control, old) => {
    const { formula } = control
    if (!formula || formula === old?.formula) return control
    if (!canFill(control)) {
      throw new ToolError("a relation can’t start with a formula")
    }
    const compiled = space.compile(bare(formula), { button })
    const { type } = compiled.formula
    if (!acceptsResult(fillableControl(control), type)) {
      throw new ToolError(`its formula gives a ${type}`)
    }
    return { ...control, formula: compiled.stored }
  })
}
