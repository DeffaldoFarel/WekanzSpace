import { byPosition, type Page } from "./page-tree"

export type ColumnType =
  "title" | "text" | "number" | "date" | "select" | "checkbox"

export const OPTION_COLORS = [
  "gray",
  "blue",
  "green",
  "yellow",
  "red",
  "purple",
  "orange",
  "pink",
] as const
export type OptionColor = (typeof OPTION_COLORS)[number]
export type SelectOption = { id: string; name: string; color: OptionColor }

export type Column = {
  id: string
  name: string
  type: ColumnType
  width?: number
  options?: SelectOption[]
}

/** Tanggal disimpan "YYYY-MM-DD", pilihan disimpan sebagai ID-nya. */
export type Value = string | number | boolean | null
export type Values = Record<string, Value>
export type Row = { page: Page; values: Values }

export type Operator =
  | "contains"
  | "is"
  | "isNot"
  | "gt"
  | "gte"
  | "lt"
  | "lte"
  | "empty"
  | "notEmpty"
export type Filter = {
  id: string
  column: string
  operator: Operator
  value: Value
}
export type Sort = { column: string; direction: "asc" | "desc" }
export type ViewType = "table" | "board" | "calendar"
export type View = {
  id: string
  name: string
  type: ViewType
  /** Kolom pilihan untuk kelompok kanban, atau kolom tanggal untuk kalender. */
  column?: string
  filters: Filter[]
  sorts: Sort[]
}
export type DatabaseConfig = { columns: Column[]; views: View[] }

export const TITLE_COLUMN = "title"
export const newId = () => crypto.randomUUID().slice(0, 8)

export function createOption(
  name: string,
  existing: SelectOption[] = []
): SelectOption {
  return {
    id: newId(),
    name,
    color: OPTION_COLORS[existing.length % OPTION_COLORS.length],
  }
}

/** "Angka", lalu "Angka 2" bila sudah terpakai, dan seterusnya. */
export function uniqueName(base: string, used: { name: string }[]): string {
  let name = base
  for (let n = 2; used.some((u) => u.name === name); n++) name = `${base} ${n}`
  return name
}

const statusColumn = (): Column => ({
  id: newId(),
  name: "Status",
  type: "select",
  options: [
    { id: newId(), name: "Belum", color: "gray" },
    { id: newId(), name: "Dikerjakan", color: "blue" },
    { id: newId(), name: "Selesai", color: "green" },
  ],
})
const dateColumn = (): Column => ({
  id: newId(),
  name: "Tanggal",
  type: "date",
})

export function defaultDatabase(): DatabaseConfig {
  return {
    columns: [
      { id: TITLE_COLUMN, name: "Nama", type: "title" },
      statusColumn(),
      dateColumn(),
    ],
    views: [
      { id: newId(), name: "Tabel", type: "table", filters: [], sorts: [] },
    ],
  }
}

/** Nilai sel yang sah untuk tipe kolomnya; selain itu dianggap kosong. */
export function getValue(row: Row, column: Column): Value {
  if (column.type === "title") return row.page.title || null
  const value = row.values[column.id] ?? null
  switch (column.type) {
    case "checkbox":
      return value === true
    case "number":
      return typeof value === "number" && Number.isFinite(value) ? value : null
    case "select":
      return column.options?.some((o) => o.id === value) ? value : null
    default:
      return typeof value === "string" && value !== "" ? value : null
  }
}

// ── Menampilkan dan membaca ketikan ──────────────────────────────────────────

const numberFormat = new Intl.NumberFormat("id-ID", {
  maximumFractionDigits: 10,
})
const dateFormat = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium",
  timeZone: "UTC",
})

export function formatValue(column: Column, value: Value): string {
  if (value === null) return ""
  if (column.type === "number") return numberFormat.format(value as number)
  if (column.type === "date") {
    const date = new Date(`${value}T00:00:00Z`)
    return Number.isNaN(date.getTime()) ? "" : dateFormat.format(date)
  }
  return String(value)
}

/** Teks awal di kotak isian. */
export const editText = (column: Column, value: Value) =>
  value === null
    ? ""
    : column.type === "number"
      ? String(value).replace(".", ",")
      : String(value)

/**
 * Angka gaya Indonesia: koma untuk desimal, titik untuk ribuan. "1.500" berarti
 * seribu lima ratus, sedangkan "1.5" hanya masuk akal sebagai desimal.
 * Mengembalikan undefined bila bukan angka.
 */
export function parseNumber(text: string): number | undefined {
  let clean = text.replace(/\s/g, "")
  if (/^[+-]?\d{1,3}(\.\d{3})+(,\d*)?$/.test(clean)) {
    clean = clean.replaceAll(".", "")
  }
  clean = clean.replace(",", ".")
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(clean)) return undefined
  const number = Number(clean)
  return Number.isFinite(number) ? number : undefined
}

// ── Filter ───────────────────────────────────────────────────────────────────

export const OPERATORS: Record<ColumnType, [Operator, string][]> = {
  title: [
    ["contains", "berisi"],
    ["is", "sama dengan"],
    ["empty", "kosong"],
    ["notEmpty", "tidak kosong"],
  ],
  text: [
    ["contains", "berisi"],
    ["is", "sama dengan"],
    ["empty", "kosong"],
    ["notEmpty", "tidak kosong"],
  ],
  number: [
    ["is", "="],
    ["gt", ">"],
    ["gte", "≥"],
    ["lt", "<"],
    ["lte", "≤"],
    ["empty", "kosong"],
    ["notEmpty", "tidak kosong"],
  ],
  date: [
    ["is", "pada"],
    ["lt", "sebelum"],
    ["gt", "sesudah"],
    ["empty", "kosong"],
    ["notEmpty", "tidak kosong"],
  ],
  select: [
    ["is", "adalah"],
    ["isNot", "bukan"],
    ["empty", "kosong"],
    ["notEmpty", "tidak kosong"],
  ],
  checkbox: [["is", "adalah"]],
}

export const needsValue = (operator: Operator) =>
  operator !== "empty" && operator !== "notEmpty"

export function newFilter(column: Column): Filter {
  return {
    id: newId(),
    column: column.id,
    operator: OPERATORS[column.type][0][0],
    value: column.type === "checkbox" ? true : null,
  }
}

/** Filter yang belum lengkap atau kolomnya sudah dihapus tidak menyaring. */
const isActive = (filter: Filter, columns: Column[]) =>
  columns.some((c) => c.id === filter.column) &&
  (!needsValue(filter.operator) ||
    (filter.value !== null && filter.value !== ""))

export const activeFilters = (view: View, columns: Column[]) =>
  view.filters.filter((f) => isActive(f, columns))

function matches(row: Row, filter: Filter, column: Column): boolean {
  const value = getValue(row, column)
  if (filter.operator === "empty") return value === null
  if (filter.operator === "notEmpty") return value !== null
  if (filter.operator === "isNot") return value !== filter.value
  if (value === null) return false

  const text = column.type === "title" || column.type === "text"
  const left = text ? String(value).toLocaleLowerCase("id") : value
  const right = text
    ? String(filter.value).toLocaleLowerCase("id")
    : filter.value!
  switch (filter.operator) {
    case "contains":
      return String(left).includes(String(right))
    case "is":
      return left === right
    case "gt":
      return left > right
    case "gte":
      return left >= right
    case "lt":
      return left < right
    case "lte":
      return left <= right
  }
}

// ── Urutan ───────────────────────────────────────────────────────────────────

const collator = new Intl.Collator("id", { numeric: true })

function compare(a: Row, b: Row, { column, direction }: Sort, all: Column[]) {
  const definition = all.find((c) => c.id === column)
  if (!definition) return 0
  const left = getValue(a, definition)
  const right = getValue(b, definition)
  // Yang kosong selalu di bawah, ke arah mana pun urutannya.
  if (left === null || right === null) {
    return Number(left === null) - Number(right === null)
  }
  let result: number
  if (definition.type === "select") {
    const order = (id: Value) =>
      definition.options!.findIndex((o) => o.id === id)
    result = order(left) - order(right)
  } else if (typeof left === "string") {
    result = collator.compare(left, String(right))
  } else {
    result = Number(left) - Number(right)
  }
  return direction === "asc" ? result : -result
}

/** Baris yang tampil. `keep` tetap tampil walau tidak lolos filter. */
export function applyView(
  rows: Row[],
  view: View,
  columns: Column[],
  keep: ReadonlySet<string> = new Set()
): Row[] {
  const filters = activeFilters(view, columns).map((filter) => ({
    filter,
    column: columns.find((c) => c.id === filter.column)!,
  }))
  return rows
    .filter(
      (row) =>
        keep.has(row.page.id) ||
        filters.every(({ filter, column }) => matches(row, filter, column))
    )
    .sort((a, b) => {
      for (const sort of view.sorts) {
        const result = compare(a, b, sort, columns)
        if (result !== 0) return result
      }
      return byPosition(a.page, b.page)
    })
}

/** Nilai awal baris baru supaya cocok dengan filter yang sedang aktif. */
export function valuesFromFilters(view: View, columns: Column[]): Values {
  const values: Values = {}
  for (const filter of activeFilters(view, columns)) {
    const column = columns.find((c) => c.id === filter.column)!
    if (filter.operator !== "is" || column.type === "title") continue
    values[column.id] = filter.value
  }
  return values
}

// ── Kanban dan kalender ──────────────────────────────────────────────────────

const VIEW_COLUMN = { table: null, board: "select", calendar: "date" } as const

/** Kolom yang bisa dipakai tampilan ini untuk menyusun barisnya. */
export const viewColumns = (view: View, columns: Column[]) =>
  columns.filter((c) => c.type === VIEW_COLUMN[view.type])

/** Bila kolom pilihannya sudah dihapus, pakai kolom lain yang sejenis. */
export function viewColumn(view: View, columns: Column[]): Column | undefined {
  const candidates = viewColumns(view, columns)
  return candidates.find((c) => c.id === view.column) ?? candidates[0]
}

/** Baris per nilai kolomnya, dengan urutan yang dipertahankan. */
export function groupRows(rows: Row[], column: Column): Map<Value, Row[]> {
  const groups = new Map<Value, Row[]>()
  for (const row of rows) {
    const value = getValue(row, column)
    const group = groups.get(value)
    if (group) group.push(row)
    else groups.set(value, [row])
  }
  return groups
}

export function newView(type: ViewType, { views }: DatabaseConfig): View {
  const names = { table: "Tabel", board: "Kanban", calendar: "Kalender" }
  return {
    id: newId(),
    name: uniqueName(names[type], views),
    type,
    filters: [],
    sorts: [],
  }
}

/** Kolom baru bila tabelnya belum punya kolom yang dibutuhkan tampilan ini. */
export function missingColumn(view: View, columns: Column[]) {
  if (view.type === "table" || viewColumn(view, columns)) return undefined
  return view.type === "board" ? statusColumn() : dateColumn()
}

// ── Mengubah susunan kolom ───────────────────────────────────────────────────
// Semuanya aman diterapkan ulang ke versi yang lebih baru dari tab lain.

type Change = (config: DatabaseConfig) => DatabaseConfig

export const addColumn =
  (column: Column): Change =>
  (config) =>
    config.columns.some((c) => c.id === column.id)
      ? config
      : { ...config, columns: [...config.columns, column] }

export const changeColumn =
  (id: string, change: (column: Column) => Partial<Column>): Change =>
  (config) => ({
    ...config,
    columns: config.columns.map((c) =>
      c.id === id ? { ...c, ...change(c) } : c
    ),
  })

export const addOption = (id: string, option: SelectOption) =>
  changeColumn(id, ({ options = [] }) => ({
    options: options.some((o) => o.id === option.id)
      ? options
      : [...options, option],
  }))

export const changeOption = (
  id: string,
  optionId: string,
  patch: Partial<SelectOption>
) =>
  changeColumn(id, ({ options = [] }) => ({
    options: options.map((o) => (o.id === optionId ? { ...o, ...patch } : o)),
  }))

export const removeOption = (id: string, optionId: string) =>
  changeColumn(id, ({ options = [] }) => ({
    options: options.filter((o) => o.id !== optionId),
  }))

/** Pindahkan kolom ke sebelah kiri `before`, atau ke paling kanan. */
export const placeColumn =
  (id: string, before: string | null): Change =>
  (config) => {
    const column = config.columns.find((c) => c.id === id)
    if (!column || id === before) return config
    const columns = config.columns.filter((c) => c.id !== id)
    const index = columns.findIndex((c) => c.id === before)
    columns.splice(index < 0 ? columns.length : index, 0, column)
    return { ...config, columns }
  }

export const removeColumn =
  (id: string): Change =>
  (config) => ({
    columns: config.columns.filter((c) => c.id !== id || c.type === "title"),
    views: config.views.map((view) => ({
      ...view,
      filters: view.filters.filter((f) => f.column !== id),
      sorts: view.sorts.filter((s) => s.column !== id),
    })),
  })

export const addView =
  (view: View): Change =>
  (config) =>
    config.views.some((v) => v.id === view.id)
      ? config
      : { ...config, views: [...config.views, view] }

/** Tampilan terakhir tidak bisa dihapus; barisnya sendiri tidak terpengaruh. */
export const removeView =
  (id: string): Change =>
  (config) => {
    const views = config.views.filter((v) => v.id !== id)
    return views.length === 0 ? config : { ...config, views }
  }

export const changeView =
  (id: string, change: (view: View) => Partial<View>): Change =>
  (config) => ({
    ...config,
    views: config.views.map((v) => (v.id === id ? { ...v, ...change(v) } : v)),
  })
