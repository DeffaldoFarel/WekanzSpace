import { parseRange } from "./calendar"
import { formatValue, type Column, type ColumnType, type Value } from "./table"

// Isian kecil di tengah tulisan, misalnya penggeser atau centang. Isinya bisa
// dibaca rumus di halaman yang sama, seperti sebuah kolom.

export const CONTROL = "control"

export type ControlKind =
  "number" | "slider" | "checkbox" | "select" | "date" | "text"
export type Control = {
  id: string
  name: string
  kind: ControlKind
  /** Ditulis seperti di dalam blok: selalu teks. */
  value: string
  /** Pilihan untuk "select", satu per baris. */
  options: string
  min: number
  max: number
  step: number
}

export const CONTROL_KINDS: Record<ControlKind, string> = {
  number: "Number",
  slider: "Slider",
  checkbox: "Checkbox",
  select: "Select",
  date: "Date",
  text: "Text",
}

/** Dari `props` di isi halaman, yang bisa saja tidak lengkap. */
export function readControl(props: unknown): Control {
  const given = (props ?? {}) as Partial<Record<keyof Control, unknown>>
  const text = (value: unknown) => (value === undefined ? "" : String(value))
  const number = (value: unknown, usual: number) =>
    typeof value === "number" && Number.isFinite(value) ? value : usual
  const kind = text(given.kind)
  return {
    id: text(given.id),
    name: text(given.name),
    kind: kind in CONTROL_KINDS ? (kind as ControlKind) : "number",
    value: text(given.value),
    options: text(given.options),
    min: number(given.min, 0),
    max: number(given.max, 100),
    step: number(given.step, 1),
  }
}

export const controlName = ({ name, kind }: Control) =>
  name.trim() || CONTROL_KINDS[kind]

export const controlOptions = ({ options }: Control): string[] => [
  ...new Set(
    options
      .split("\n")
      .map((option) => option.trim())
      .filter(Boolean)
  ),
]

const COLUMN_TYPES: Record<ControlKind, ColumnType> = {
  number: "number",
  slider: "number",
  checkbox: "checkbox",
  select: "text",
  date: "date",
  text: "text",
}

/** Kontrol sebagai kolom, supaya rumus membacanya dengan cara yang sama. */
export const controlColumn = (control: Control): Column => ({
  id: control.id,
  name: controlName(control),
  type: COLUMN_TYPES[control.kind],
})

export function controlValue(control: Control): Value {
  const { kind, value, min, max } = control
  switch (kind) {
    case "checkbox":
      return value === "true"
    case "slider": {
      const number = value === "" ? min : Number(value)
      return Number.isFinite(number)
        ? Math.min(Math.max(number, min), Math.max(min, max))
        : min
    }
    case "number":
      return value.trim() === "" || !Number.isFinite(Number(value))
        ? null
        : Number(value)
    case "select":
      return controlOptions(control).includes(value) ? value : null
    case "date":
      return parseRange(value) ? value : null
    default:
      return value || null
  }
}

/** "Discount: 10", untuk dibaca di luar editor. */
export const controlText = (control: Control) =>
  `${controlName(control)}: ${formatValue(controlColumn(control), controlValue(control)) || "empty"}`
