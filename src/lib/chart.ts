import { plural } from "./utils"
import { monthDays, shiftDay, shiftMonth, weekdayOf } from "./calendar"
import {
  INTERVALS,
  bucketLabels,
  bucketsOf,
  dateOf,
  previousBucket,
  type Bucket,
  type Interval,
} from "./groups"
import { calculationsFor, resultOf, summarize } from "./summary"
import {
  groupableColumns,
  formatValue,
  getValue,
  isChoice,
  valueType,
  type Calculation,
  type ChartSettings,
  type Column,
  type Row,
  type Value,
  type View,
} from "./table"

const DEFAULTS: ChartSettings = {
  kind: "bar",
  interval: "month",
  calculation: "count",
}

export type Chart = Omit<ChartSettings, "measure"> & {
  /** Kolom yang dihitung; kosong berarti jumlah barisnya. */
  measure?: Column
  /** Kolom kelompoknya. Tabel selalu punya kolom nama. */
  group: Column
  /** Misalnya "Total Harga per bulan". */
  title: string
  format: (value: Value) => string
}

export const chartColumns = (columns: Column[]) => groupableColumns(columns)

const ADDITIVE = /^(count|sum|filled|empty|checked|countIs:.*)$/

/** Hitungan yang hasilnya angka dan masuk akal untuk jenis grafiknya. */
export const chartCalculations = (
  kind: ChartSettings["kind"],
  column: Column
): [Calculation, string][] =>
  calculationsFor(column).filter(
    ([id]) =>
      id !== "count" &&
      resultOf(id, column).result === "number" &&
      // Potongan lingkaran harus bisa dijumlahkan menjadi keseluruhannya.
      (kind !== "pie" || ADDITIVE.test(id))
  )

/** Yang dihitung, namanya, dan cara menuliskan hasilnya. */
export function measureOf(
  available: Column[],
  settings: Pick<ChartSettings, "measure" | "calculation">,
  kind: ChartSettings["kind"]
) {
  const wanted = available.find((c) => c.id === settings.measure)
  const choices = wanted ? chartCalculations(kind, wanted) : []
  const chosen =
    choices.find(([id]) => id === settings.calculation) ?? choices[0]
  const measure = chosen && wanted
  const calculation = chosen?.[0] ?? "count"

  const name = !measure
    ? "Row count"
    : calculation.includes(":")
      ? chosen[1]
      : `${chosen[1]} ${measure.name}`
  const result: Column = {
    id: "",
    name: "",
    type: "formula",
    ...(measure ? resultOf(calculation, measure) : { result: "number" }),
  }
  return {
    calculation,
    measure,
    name,
    format: (value: Value) => formatValue(result, value) || "–",
  }
}

/** Kolom yang paling mungkin dimaksud untuk mengelompokkan. */
export const usualGroup = (available: Column[]): Column | undefined =>
  available.find((c) => c.type === "select") ??
  available.find((c) => c.type === "date")

export const groupName = (column: Column, interval: Interval) =>
  valueType(column) === "date" ? INTERVALS[interval] : column.name

/** Pengaturan yang berlaku, juga bila kolomnya sudah dihapus atau berganti. */
export function chartOf(view: View, columns: Column[]): Chart {
  const available = chartColumns(columns)
  const settings = { ...DEFAULTS, ...view.chart }
  const { kind, interval } = settings
  const group =
    available.find((c) => c.id === view.column) ??
    usualGroup(available) ??
    available[0]
  const { name, ...measured } = measureOf(available, settings, kind)
  return {
    kind,
    interval,
    group,
    ...measured,
    title:
      kind === "number" ? name : `${name} by ${groupName(group, interval)}`,
  }
}

export type Point = Bucket & { value: number | null }
export type ChartData = {
  points: Point[]
  /** Penjelasan tentang yang tidak ikut digambar. */
  notes: string[]
}

type Group = Bucket & { values: Value[] }

const LIMITS = { bar: 30, line: 120, pie: 6, number: 0 }

/** Isi grafiknya. `rows` sudah disaring dan diurutkan. */
export function chartData(rows: Row[], chart: Chart): ChartData {
  const { kind, group, measure, calculation, interval } = chart
  const valueOf = (row: Row) => (measure ? getValue(row, measure) : null)
  const calculate = (values: Value[]) =>
    summarize(calculation, measure ?? group, values) as number | null

  if (kind === "number") {
    const value = calculate(rows.map(valueOf))
    return {
      points: [{ key: "", label: chart.title, short: "", value }],
      notes: [],
    }
  }

  const groups = new Map<string, Group>()
  const type = valueType(group)
  const notes: string[] = []
  let missing = 0
  for (const row of rows) {
    const value = getValue(row, group)
    if (value === null && type === "date") {
      missing++
      continue
    }
    for (const bucket of bucketsOf(group, value, interval)) {
      const found = groups.get(bucket.key)
      if (found) found.values.push(valueOf(row))
      else groups.set(bucket.key, { ...bucket, values: [valueOf(row)] })
    }
  }
  if (missing > 0)
    notes.push(`${plural(missing, "row")} without ${group.name}.`)

  const finish = ({ values, ...group }: Group): Point => ({
    ...group,
    value: calculate(values),
  })
  const limit = type === "date" ? LIMITS.line : LIMITS[kind]

  if (type === "date" && kind !== "pie") {
    // Waktu yang kosong tetap mendapat tempat, supaya jaraknya jujur.
    const keys = [...groups.keys()].sort()
    const points: Point[] = []
    let key = keys.at(-1)
    while (key && key >= keys[0] && points.length < limit) {
      points.push(
        finish(
          groups.get(key) ?? {
            key,
            values: [],
            ...bucketLabels(key, interval),
          }
        )
      )
      key = previousBucket(key, interval)
    }
    if (key && key >= keys[0]) {
      notes.push(`Only the last ${limit} ${INTERVALS[interval]}s.`)
    }
    return { points: points.reverse(), notes }
  }

  // Urutan yang punya arti dipertahankan; selebihnya yang terbesar dulu.
  const all = [...groups.values()].map((group) => ({
    group,
    point: finish(group),
  }))
  type Item = (typeof all)[number]
  const bySize = (a: Item, b: Item) =>
    (b.point.value ?? -Infinity) - (a.point.value ?? -Infinity) || 0
  const order = orderOf(group, type, rows, kind)
  const sorted = all.sort((a, b) =>
    // Kelompok kosong selalu paling akhir.
    a.group.key === "" || b.group.key === ""
      ? Number(a.group.key === "") - Number(b.group.key === "")
      : order
        ? order(a.group.key) - order(b.group.key)
        : bySize(a, b)
  )
  if (kind === "line") {
    if (sorted.length > limit) notes.push(`Only the first ${limit}.`)
    return { points: sorted.slice(0, limit).map(({ point }) => point), notes }
  }

  let drawn = sorted
  if (kind === "pie") {
    drawn = sorted.filter(({ point }) => (point.value ?? 0) > 0)
    if (sorted.some(({ point }) => (point.value ?? 0) < 0)) {
      notes.push("Values below zero can’t be drawn in a pie chart.")
    }
  }
  if (drawn.length <= limit) {
    return { points: drawn.map(({ point }) => point), notes }
  }
  const kept = new Set([...drawn].sort(bySize).slice(0, limit - 1))
  const rest = drawn.filter((item) => !kept.has(item))
  const other = finish({
    key: "other",
    ...same(`Other (${rest.length})`),
    values: rest.flatMap(({ group }) => group.values),
  })
  return {
    points: [
      ...drawn.filter((item) => kept.has(item)).map(({ point }) => point),
      other,
    ],
    notes,
  }
}

const same = (text: string) => ({ label: text, short: text })

/** Letak tiap kelompok, atau undefined bila diurutkan menurut besarnya. */
export function orderOf(
  column: Column,
  type: Column["type"],
  rows: Row[],
  kind: Chart["kind"]
): ((key: string) => number) | undefined {
  const rank = (keys: string[]) => {
    const places = new Map(keys.map((key, index) => [key, index]))
    return (key: string) => places.get(key) ?? keys.length
  }
  if (isChoice(type) && column.type !== "relation") {
    return rank((column.options ?? []).map((option) => option.id))
  }
  if (type === "checkbox") return rank(["=Yes", "=No"])
  if (type === "date") return (key) => dateOf(key).getTime()
  const key = (row: Row) =>
    `=${formatValue(column, getValue(row, column)).trim()}`
  if (type === "number") {
    const number = (row: Row) => Number(getValue(row, column) ?? 0)
    return rank([
      ...new Set([...rows].sort((a, b) => number(a) - number(b)).map(key)),
    ])
  }
  // Garis mengikuti urutan barisnya, misalnya nama bulan yang diketik.
  if (kind !== "line") return undefined
  return column.type === "relation"
    ? rank((column.options ?? []).map((option) => option.id))
    : rank([...new Set(rows.map(key))])
}

// ── Sumbu ────────────────────────────────────────────────────────────────────

/** Angka bulat untuk sumbu, dari bawah nol sampai melewati nilai terbesar. */
export function niceTicks(values: (number | null)[], count = 4): number[] {
  const numbers = values.filter((v) => v !== null)
  const low = numbers.reduce((least, n) => Math.min(least, n), 0)
  const high = numbers.reduce((most, n) => Math.max(most, n), 0)
  const rough = (high - low || 1) / count
  const power = 10 ** Math.floor(Math.log10(rough))
  let step = [1, 2, 5, 10].find((n) => n * power >= rough * 0.999)! * power
  if (numbers.every(Number.isInteger)) step = Math.max(1, step)
  const first = Math.floor(low / step + 1e-9)
  const last = Math.max(first + 1, Math.ceil(high / step - 1e-9))
  return Array.from({ length: last - first + 1 }, (_, i) =>
    // Buang sisa pembulatan seperti 0.30000000000000004.
    Number(((first + i) * step).toPrecision(12))
  )
}

// ── Linimasa ─────────────────────────────────────────────────────────────────

export type Scale = NonNullable<View["scale"]>
export const SCALES: Record<
  Scale,
  { label: string; months: number; step: number; before: number }
> = {
  month: { label: "Month", months: 1, step: 1, before: 0 },
  quarter: { label: "3 months", months: 3, step: 1, before: 1 },
  year: { label: "Year", months: 12, step: 3, before: 3 },
}

export type Mark = { day: string; label: string }

/** Rentang waktu yang terlihat, dari bulan `from`. `end` tidak termasuk. */
export function timelineSpan(from: string, scale: Scale) {
  const { months } = SCALES[scale]
  const list = Array.from({ length: months }, (_, i) => shiftMonth(from, i))
  const start = `${from}-01`
  const end = `${shiftMonth(from, months)}-01`
  let marks: Mark[] = []
  if (scale !== "year") {
    const days = [...new Set(list.flatMap(monthDays))].filter(
      (day) => start <= day && day < end
    )
    // Minggu yang mulai tepat di ujung tidak punya tempat untuk angkanya.
    const weeks = days.filter((d) => !weekdayOf(d) && shiftDay(d, 1) < end)
    marks = (scale === "month" ? days : weeks).map((day) => ({
      day,
      label: String(Number(day.slice(8))),
    }))
  }
  return { start, end, months: list, marks }
}
