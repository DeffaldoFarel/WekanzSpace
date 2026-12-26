import {
  dayOf,
  formatRange,
  formatTime,
  parseRange,
  shiftDay,
  shiftMonth,
  today,
  weekdayOf,
} from "./calendar"
import {
  LINK_TYPES,
  formatValue,
  newFilter,
  operatorsFor,
  valueType,
  type Column,
  type ColumnType,
  type Filter,
  type FilterGroup,
  type FilterItem,
  type Operator,
  type Value,
  type Values,
} from "./table"

// Isian kecil di tengah tulisan, misalnya penggeser atau centang. Isinya bisa
// dibaca rumus di halaman yang sama, seperti sebuah kolom, dan bisa menyaring
// tabel yang tampil di halaman itu.

export const CONTROL = "control"

export type ControlKind =
  | "text"
  | "number"
  | "select"
  | "multi"
  | "relation"
  | "slider"
  | "progress"
  | "scale"
  | "checkbox"
  | "toggle"
  | "date"
  | "range"
  | "time"
export type Control = {
  id: string
  name: string
  kind: ControlKind
  /**
   * Ditulis seperti di dalam blok: selalu teks. Pilihan ganda dan relasi satu
   * per baris, dan rentang relatif sebagai namanya di DATE_RANGES.
   */
  value: string
  /** Isinya setelah dikembalikan ke awal, ditulis seperti `value`. */
  initial: string
  /** Rumus isi awalnya, menggantikan `initial`. */
  formula: string
  /** Pilihan untuk "select" dan "multi", satu per baris. */
  options: string
  /** Kolom yang pilihannya dipakai, "tabel/kolom", menggantikan `options`. */
  source: string
  /** Tabel yang barisnya dipilih, untuk "relation". */
  table: string
  /** Kolom yang disaringnya, sebagai JSON; lihat controlTargets. */
  targets: string
  min: number
  max: number
  step: number
  hideName: boolean
  /** Angka di sebelah penggeser dan bilah kemajuan. */
  hideNumber: boolean
}

export const CONTROL_KINDS: Record<ControlKind, string> = {
  text: "Text",
  number: "Number",
  select: "Select",
  multi: "Multiple select",
  relation: "Relation",
  slider: "Slider",
  progress: "Progress",
  scale: "Scale",
  checkbox: "Checkbox",
  toggle: "Toggle",
  date: "Date",
  range: "Date range",
  time: "Time",
}
export const SCALE_SIZES = [3, 5, 10]

/** Dari `props` di isi halaman, yang bisa saja tidak lengkap. */
export function readControl(props: unknown): Control {
  const given = (props ?? {}) as Partial<Record<keyof Control, unknown>>
  const text = (value: unknown) => (value === undefined ? "" : String(value))
  const number = (value: unknown, usual: number) =>
    typeof value === "number" && Number.isFinite(value) ? value : usual
  const flag = (value: unknown) => value === true || value === "true"
  const kind = text(given.kind)
  return {
    id: text(given.id),
    name: text(given.name),
    kind: Object.hasOwn(CONTROL_KINDS, kind) ? (kind as ControlKind) : "number",
    value: text(given.value),
    initial: text(given.initial),
    formula: text(given.formula),
    options: text(given.options),
    source: text(given.source),
    table: text(given.table),
    targets: text(given.targets),
    min: number(given.min, 0),
    max: number(given.max, 100),
    step: number(given.step, 1),
    hideName: flag(given.hideName),
    hideNumber: flag(given.hideNumber),
  }
}

export const controlName = ({ name, kind }: Control) =>
  name.trim() || CONTROL_KINDS[kind]

/** Teks satu per baris, tanpa baris kosong dan yang berulang. */
const lines = (text: string): string[] => [
  ...new Set(
    text
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
  ),
]

/** Pilihan yang ditulis sendiri. */
export const controlOptions = ({ options }: Control) => lines(options)

// ── Rentang tanggal ──────────────────────────────────────────────────────────

const lastDays = (days: number) => (now: string) =>
  [shiftDay(now, 1 - days), now] as const
const nextDays = (days: number) => (now: string) =>
  [now, shiftDay(now, days - 1)] as const
const oneDay = (by: number) => (now: string) =>
  [shiftDay(now, by), shiftDay(now, by)] as const
const week = (by: number) => (now: string) => {
  const start = shiftDay(now, by * 7 - weekdayOf(now))
  return [start, shiftDay(start, 6)] as const
}
const month = (by: number) => (now: string) => {
  const first = shiftMonth(now.slice(0, 7), by)
  return [`${first}-01`, shiftDay(`${shiftMonth(first, 1)}-01`, -1)] as const
}
const year = (by: number) => (now: string) => {
  const wanted = Number(now.slice(0, 4)) + by
  return [`${wanted}-01-01`, `${wanted}-12-31`] as const
}
type Preset = [
  id: string,
  label: string,
  range: (now: string) => readonly [start: string, end: string],
]
/** Rentang yang ikut bergeser bersama hari ini. */
export const DATE_RANGES: [group: string, presets: Preset[]][] = [
  [
    "Present",
    [
      ["today", "Today", oneDay(0)],
      ["this-week", "This week", week(0)],
      ["this-month", "This month", month(0)],
      ["this-year", "This year", year(0)],
    ],
  ],
  [
    "Past",
    [
      ["yesterday", "Yesterday", oneDay(-1)],
      ["last-7", "Last 7 days", lastDays(7)],
      ["last-30", "Last 30 days", lastDays(30)],
      ["last-90", "Last 90 days", lastDays(90)],
      ["last-365", "Last 365 days", lastDays(365)],
      ["last-week", "Last week", week(-1)],
      ["last-month", "Last month", month(-1)],
      ["last-year", "Last year", year(-1)],
    ],
  ],
  [
    "Future",
    [
      ["tomorrow", "Tomorrow", oneDay(1)],
      ["next-7", "Next 7 days", nextDays(7)],
      ["next-30", "Next 30 days", nextDays(30)],
      ["next-week", "Next week", week(1)],
      ["next-month", "Next month", month(1)],
      ["next-year", "Next year", year(1)],
    ],
  ],
]
const presets = new Map(
  DATE_RANGES.flatMap(([, list]) => list.map((preset) => [preset[0], preset]))
)

/** "2026-12-20/2026-12-26" untuk rentang relatif maupun yang tetap. */
export function resolveRange(value: string, now = today()): string | null {
  const preset = presets.get(value)
  if (preset) {
    const [start, end] = preset[2](now)
    return start === end ? start : `${start}/${end}`
  }
  return parseRange(value) ? value : null
}

/** "Last 7 days", atau tanggalnya bila rentangnya tetap. */
export const rangeLabel = (value: string) =>
  presets.get(value)?.[1] ?? formatRange(value)

// ── Isi ──────────────────────────────────────────────────────────────────────

const COLUMN_TYPES: Record<ControlKind, ColumnType> = {
  text: "text",
  number: "number",
  select: "text",
  multi: "multi",
  relation: "relation",
  slider: "number",
  progress: "number",
  scale: "number",
  checkbox: "checkbox",
  toggle: "checkbox",
  date: "date",
  range: "date",
  time: "text",
}

/** Kontrol sebagai kolom, supaya rumus membacanya dengan cara yang sama. */
export const controlColumn = (control: Control): Column => ({
  id: control.id,
  name: controlName(control),
  type: COLUMN_TYPES[control.kind],
  ...(control.kind === "relation" && { relation: { table: control.table } }),
})

/** Isinya sekarang. Relasi sebagai ID barisnya, pilihan sebagai namanya. */
export function controlValue(control: Control): Value {
  const { kind, value, min, max } = control
  switch (kind) {
    case "checkbox":
    case "toggle":
      return value === "true"
    case "slider":
    case "progress": {
      const number = value === "" ? min : Number(value)
      return Number.isFinite(number)
        ? Math.min(Math.max(number, min), Math.max(min, max))
        : min
    }
    case "scale": {
      const number = Math.round(Number(value))
      return number > 0 ? Math.min(number, max) : null
    }
    case "number":
      return value.trim() === "" || !Number.isFinite(Number(value))
        ? null
        : Number(value)
    case "select":
      return isOption(control, value) ? value : null
    case "multi":
    case "relation": {
      const chosen = lines(value).filter(
        (one) => kind === "relation" || isOption(control, one)
      )
      return chosen.length > 0 ? chosen : null
    }
    case "date":
      return parseRange(value) ? value : null
    case "range":
      return resolveRange(value)
    case "time":
      return /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : null
    default:
      return value || null
  }
}

/** Pilihan dari sebuah kolom tidak dikenal di sini, jadi dipercaya saja. */
const isOption = (control: Control, name: string) =>
  name !== "" &&
  (control.source !== "" || controlOptions(control).includes(name))

/** Kontrol yang bisa dibaca rumus, dengan isinya sekarang. */
export type ControlPlace = { controls: Column[]; values: Values }
export const controlPlace = (controls: Control[]): ControlPlace => ({
  controls: controls.map(controlColumn),
  values: Object.fromEntries(controls.map((c) => [c.id, controlValue(c)])),
})

/** Kolom untuk mengisi kontrolnya; pilihannya dikenali dari namanya. */
export function fillableControl(control: Control): Column {
  const column = controlColumn(control)
  const { kind, source } = control
  if (kind !== "select" && kind !== "multi") return column
  // Pilihan yang diambil dari sebuah kolom cukup disebut namanya.
  if (source) return { ...column, type: "text" }
  const options = controlOptions(control).map((name) => ({
    id: name,
    name,
    color: "gray" as const,
  }))
  return { ...column, type: kind, options }
}

/** Baris tidak bisa disebut lewat namanya, jadi tombol tidak mengisinya. */
export const canFill = ({ kind }: Control) => kind !== "relation"

/** Tulisan yang disimpan, tanpa yang tidak cocok dengan kontrolnya. */
function tidy(control: Control, value: string): string {
  const next = { ...control, value }
  // Rentang relatif tetap relatif.
  if (control.kind === "range") return resolveRange(value) ? value : ""
  const read = controlValue(next)
  return Array.isArray(read) ? read.join("\n") : String(read ?? "")
}

/** Seperti disimpan di dalam blok, dan tidak melewati batas penggesernya. */
export const controlSource = (control: Control, value: Value): string =>
  tidy(control, Array.isArray(value) ? value.join("\n") : String(value ?? ""))

/** Isinya sekarang, seperti disimpan di dalam blok. */
export const currentSource = (control: Control) => tidy(control, control.value)

/** Isi awalnya, seperti disimpan di dalam blok. */
export const initialSource = (control: Control) =>
  tidy(control, control.initial)

/** "Discount: 10", untuk dibaca di luar editor. */
export function controlText(
  control: Control,
  rowNames?: (table: string, ids: string[]) => string[]
): string {
  const value = controlValue(control)
  const { kind, table } = control
  let text: string
  if (Array.isArray(value)) {
    text =
      kind !== "relation"
        ? value.join(", ")
        : (rowNames?.(table, value).join(", ") ??
          `${value.length} ${value.length === 1 ? "row" : "rows"}`)
  } else if (kind === "range") text = rangeLabel(control.value)
  else if (kind === "time" && value) text = formatTime(String(value))
  else text = formatValue(controlColumn(control), value)
  return `${controlName(control)}: ${text || "empty"}`
}

// ── Menyaring tabel ──────────────────────────────────────────────────────────

/** Kolom yang disaring sebuah kontrol di tabel yang tampil di halamannya. */
export type ControlTarget = {
  table: string
  column: string
  operator: Operator
}

export function controlTargets({ targets }: Control): ControlTarget[] {
  if (!targets) return []
  try {
    const list = JSON.parse(targets) as unknown
    return Array.isArray(list)
      ? list.filter(
          (t): t is ControlTarget =>
            typeof t?.table === "string" &&
            typeof t.column === "string" &&
            typeof t.operator === "string"
        )
      : []
  } catch {
    return []
  }
}

export const writeTargets = (targets: ControlTarget[]) =>
  targets.length > 0 ? JSON.stringify(targets) : ""

const NUMBERS: ControlKind[] = ["number", "slider", "progress", "scale"]
const TEXTS: ColumnType[] = ["title", "text", ...LINK_TYPES]

/**
 * Perbandingan yang mungkin antara kontrol ini dan sebuah kolom; yang pertama
 * yang paling lazim. Kosong bila keduanya tidak cocok.
 */
export function targetOperators(
  { kind, table }: Pick<Control, "kind" | "table">,
  column: Column
): [Operator, string][] {
  if (column.error || column.type === "button") return []
  const type = valueType(column)
  const usual = operatorsFor(column).filter(
    ([operator]) => operator !== "empty" && operator !== "notEmpty"
  )
  const first = (operator: Operator) => [
    ...usual.filter(([one]) => one === operator),
    ...usual.filter(([one]) => one !== operator),
  ]
  if (NUMBERS.includes(kind)) {
    if (type !== "number") return []
    return kind === "number" ? usual : first("gte")
  }
  switch (kind) {
    case "checkbox":
    case "toggle":
      return type === "checkbox"
        ? [
            ["is", "only checked"],
            ["isNot", "only unchecked"],
          ]
        : []
    case "date":
      return type === "date" ? usual : []
    case "range":
      return type === "date" ? [["is", "is within"]] : []
    case "relation":
      return column.type === "relation" &&
        (!table || column.relation?.table === table)
        ? usual
        : []
    case "select":
    case "multi":
      if (column.type === "relation") return []
      if (TEXTS.includes(type)) return first("is")
      return type === "select" || type === "multi" ? usual : []
    case "text":
      return TEXTS.includes(type) ? usual : []
    default:
      return []
  }
}

const NEVER: [Operator, Operator] = ["empty", "notEmpty"]

/** Syarat dari satu kontrol untuk satu kolom; null selama ia kosong. */
function targetFilter(
  control: Control,
  { operator }: ControlTarget,
  column: Column,
  id: string,
  now: string
): FilterItem | null {
  const value = controlValue(control)
  const make = (
    operator: Operator,
    value: Filter["value"] = null,
    part = 0
  ): Filter => ({ ...newFilter(column), id: `${id}.${part}`, operator, value })
  const group = (
    match: FilterGroup["match"],
    filters: FilterItem[]
  ): FilterGroup => ({ id, match, filters })

  if (typeof value === "boolean") {
    return value ? make("is", operator === "is") : null
  }
  if (value === null) return null
  // Penggeser di ujungnya berarti semuanya, juga baris yang angkanya kosong.
  if (control.kind === "slider" || control.kind === "progress") {
    const { min, max } = control
    if (operator === "gte" && value === min) return null
    if (operator === "lte" && value === Math.max(min, max)) return null
  }
  if (control.kind === "range") {
    const { start, end } = parseRange(value)!
    const [from, to] = [dayOf(start), dayOf(end ?? start)]
    const inside = from <= now && now <= to ? now : from
    // Baris baru mendapat hari ini bila masih di dalam rentangnya.
    return group("all", [
      make("lt", shiftDay(to, 1), 0),
      group("any", [
        make("is", inside, 1),
        make("gt", shiftDay(from, -1), 2),
        make("is", from, 3),
      ]),
    ])
  }
  if (control.kind === "date") {
    return make(operator, dayOf(parseRange(value)!.start))
  }
  const type = valueType(column)
  const choice =
    control.kind !== "relation" && (type === "select" || type === "multi")
  const chosen = [value].flat().flatMap((one) => {
    if (!choice) return [one]
    const name = String(one).toLowerCase()
    return (column.options ?? [])
      .filter((option) => option.name.toLowerCase() === name)
      .map((option) => option.id)
  })
  const negative = operator === "isNot" || operator === "notContains"
  // Pilihan yang tidak dimiliki kolomnya tidak cocok dengan baris mana pun.
  if (chosen.length === 0) {
    return negative
      ? null
      : group(
          "all",
          NEVER.map((one, part) => make(one, null, part))
        )
  }
  return group(
    negative ? "all" : "any",
    chosen.map((one, part) => make(operator, one, part))
  )
}

/** Kontrol yang sedang menyaring `table`, masing-masing dengan syaratnya. */
export const controlFilters = (
  controls: Control[],
  table: string,
  columns: Column[],
  now = today()
): { control: Control; filter: FilterItem }[] =>
  controls.flatMap((control) =>
    controlTargets(control).flatMap((target, index) => {
      if (target.table !== table) return []
      const column = columns.find(
        (c) => c.id === target.column || c.was?.includes(target.column)
      )
      const fits =
        column &&
        targetOperators(control, column).some(([o]) => o === target.operator)
      if (!fits) return []
      const id = `${control.id}:${index}`
      const filter = targetFilter(control, target, column, id, now)
      return filter ? { control, filter } : []
    })
  )

/** Kontrol yang sama, untuk salinan tabel-tabelnya. */
export const moveControl = (
  control: Control,
  database: (id: string) => string,
  formula: (source: string) => string
): Control => {
  const [table, column] = control.source.split("/")
  return {
    ...control,
    table: control.table && database(control.table),
    source: control.source && `${database(table)}/${column}`,
    targets: writeTargets(
      controlTargets(control).map((t) => ({ ...t, table: database(t.table) }))
    ),
    formula: control.formula && formula(control.formula),
  }
}
