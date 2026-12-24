import {
  dayOf,
  formatRange,
  parseRange,
  shiftDay,
  shiftMonth,
  weekdayOf,
} from "./calendar"
import {
  compareRows,
  dataColumns,
  formatValue,
  getValue,
  isActive,
  isChoice,
  isStored,
  matches,
  operatorsFor,
  selectedOptions,
  valueType,
  type ChartSettings,
  type ColorRule,
  type Column,
  type OptionColor,
  type Row,
  type SelectOption,
  type Value,
  type View,
} from "./table"

// Baris yang dikelompokkan menurut isi sebuah kolom: di tabel, grafik, dan
// tabel pivot.

export type Interval = ChartSettings["interval"]

export const INTERVALS: Record<Interval, string> = {
  day: "day",
  week: "week",
  month: "month",
  year: "year",
}

const utc = { timeZone: "UTC" } as const
const shortDay = new Intl.DateTimeFormat("en-US", {
  day: "numeric",
  month: "short",
  ...utc,
})
const shortMonth = new Intl.DateTimeFormat("en-US", {
  month: "short",
  year: "numeric",
  ...utc,
})
const longMonth = new Intl.DateTimeFormat("en-US", {
  month: "long",
  year: "numeric",
  ...utc,
})
export const dateOf = (day: string) => new Date(`${day}T00:00:00Z`)

/** Hari pertama kelompok waktu yang memuat `day`. */
export function bucketOf(day: string, interval: Interval): string {
  if (interval === "week") return shiftDay(day, -weekdayOf(day))
  if (interval === "month") return `${day.slice(0, 7)}-01`
  return interval === "year" ? `${day.slice(0, 4)}-01-01` : day
}

export function previousBucket(bucket: string, interval: Interval): string {
  if (interval === "day") return shiftDay(bucket, -1)
  if (interval === "week") return shiftDay(bucket, -7)
  const months = interval === "month" ? -1 : -12
  return `${shiftMonth(bucket.slice(0, 7), months)}-01`
}

export function bucketLabels(bucket: string, interval: Interval) {
  const date = dateOf(bucket)
  switch (interval) {
    case "day":
      return { label: formatRange(bucket), short: shortDay.format(date) }
    case "week":
      return {
        label: formatRange(`${bucket}/${shiftDay(bucket, 6)}`),
        short: shortDay.format(date),
      }
    case "month":
      return { label: longMonth.format(date), short: shortMonth.format(date) }
    case "year":
      return { label: bucket.slice(0, 4), short: bucket.slice(0, 4) }
  }
}

export type Bucket = {
  /** Kosong untuk baris yang kolomnya belum diisi. */
  key: string
  label: string
  /** Label yang lebih singkat untuk sumbu. */
  short: string
  color?: OptionColor
}

/** Kelompok sebuah nilai; pilihan ganda masuk ke tiap pilihannya. */
export function bucketsOf(
  column: Column,
  value: Value,
  interval: Interval
): Bucket[] {
  const same = (key: string, label: string, color?: OptionColor) => ({
    key,
    label,
    short: label,
    ...(color && { color }),
  })
  if (value === null) return [same("", `No ${column.name}`)]
  const type = valueType(column)
  if (type === "date") {
    const key = bucketOf(dayOf(parseRange(value)!.start), interval)
    return [{ key, ...bucketLabels(key, interval) }]
  }
  if (isChoice(type)) {
    return selectedOptions(column, value).map(({ id, name, color }) =>
      same(id, name || "Untitled", color)
    )
  }
  const text = formatValue(column, value).trim()
  return [same(`=${text}`, text)]
}

// ── Kelompok di tabel ────────────────────────────────────────────────────────

export type RowGroup = {
  key: string
  label: string
  /** Pilihan yang ditampilkan berwarna. */
  options: SelectOption[]
  rows: Row[]
}

/** Kolom yang bisa mengelompokkan baris tabel. */
export const groupColumns = (columns: Column[]) =>
  dataColumns(columns).filter((c) => c.type !== "title" && !c.error)

export const groupColumn = (view: View, columns: Column[]) =>
  groupColumns(columns).find((c) => c.id === view.column)

/**
 * Tiap baris hanya masuk ke satu kelompok, jadi beberapa pilihan sekaligus
 * menjadi kelompok sendiri. Urutannya mengikuti isi kolomnya.
 */
export function rowGroups(rows: Row[], view: View, column: Column): RowGroup[] {
  const groups = new Map<string, RowGroup>()
  for (const row of rows) {
    const value = getValue(row, column)
    const buckets = bucketsOf(column, value, view.interval ?? "month")
    const key = buckets.map((bucket) => bucket.key).join(",")
    const group = groups.get(key)
    if (group) group.rows.push(row)
    else {
      groups.set(key, {
        key,
        label: buckets.map((bucket) => bucket.label).join(", "),
        options:
          column.type === "relation" ? [] : selectedOptions(column, value),
        rows: [row],
      })
    }
  }
  const direction =
    view.sorts.find((s) => s.column === column.id)?.direction ?? "asc"
  return [...groups.values()].sort((a, b) =>
    compareRows(a.rows[0], b.rows[0], { column: column.id, direction }, [
      column,
    ])
  )
}

/** Isi kolom untuk baris baru di kelompok ini; undefined bila tidak bisa. */
export function groupValue(
  { key, rows }: RowGroup,
  view: View,
  column: Column,
  today: string
): Value | undefined {
  if (!isStored(column)) return undefined
  if (column.type !== "date" || key === "") return getValue(rows[0], column)
  return bucketOf(today, view.interval ?? "month") === key ? today : key
}

export type TableItem = { group: RowGroup; open: boolean } | { row: Row }

export const groupKey = (group: RowGroup) => `group:${group.key}`

/** Urutan yang digambar di tabel: judul kelompok dan baris yang terlihat. */
export function tableItems(
  rows: Row[],
  view: View,
  columns: Column[]
): TableItem[] {
  const column = groupColumn(view, columns)
  if (!column) return rows.map((row) => ({ row }))
  return rowGroups(rows, view, column).flatMap((group): TableItem[] => {
    const open = !view.collapsed?.includes(groupKey(group))
    return [
      { group, open },
      ...(open ? group.rows.map((row) => ({ row })) : []),
    ]
  })
}

// ── Warna otomatis ───────────────────────────────────────────────────────────

/** Warna per ID kolom; "" untuk seluruh barisnya. */
export type Tints = Record<string, OptionColor>

/** Syaratnya lengkap, dan masih cocok dengan jenis kolomnya. */
const isRuleReady = ({ when }: ColorRule, columns: Column[]) => {
  const column = columns.find((c) => c.id === when.column)
  return (
    column !== undefined &&
    !column.error &&
    operatorsFor(column).some(([operator]) => operator === when.operator) &&
    isActive(when, columns)
  )
}

/** Pewarna baris menurut aturan sebuah tampilan. */
export function painter({ colors = [] }: View, columns: Column[]) {
  const rules = colors
    .filter((rule) => isRuleReady(rule, columns))
    .map((rule) => ({
      ...rule,
      source: columns.find((c) => c.id === rule.when.column)!,
    }))
  return (row: Row): Tints | undefined => {
    let tints: Tints | undefined
    for (const { when, source, color, column = "" } of rules) {
      if (tints?.[column] || !matches(row, when, source)) continue
      tints = { ...tints, [column]: color }
    }
    return tints
  }
}
export type Painter = ReturnType<typeof painter>
