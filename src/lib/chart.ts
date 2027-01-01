import { plural } from "./utils"
import {
  dayOf,
  daysBetween,
  formatRange,
  monthDays,
  parseRange,
  shiftDay,
  shiftMonth,
  today,
  weekdayOf,
} from "./calendar"
import {
  INTERVALS,
  WEEKDAYS,
  bucketLabels,
  bucketOf,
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

export const CHART_DEFAULTS: ChartSettings = {
  kind: "bar",
  interval: "month",
  calculation: "count",
}

type Measure = {
  /** Kolom yang dihitung; kosong berarti jumlah barisnya. */
  measure?: Column
  calculation: Calculation
  /** Misalnya "Sum Harga". */
  name: string
  format: (value: Value) => string
}
export type Chart = Measure &
  Pick<
    ChartSettings,
    "kind" | "interval" | "order" | "target" | "color" | "size" | "labels"
  > & {
    /** Kolom kelompoknya. Tabel selalu punya kolom nama. */
    group: Column
    /** Misalnya "Total Harga per bulan". */
    title: string
    second?: Measure
    split?: { column: Column; interval: Interval }
    beside: boolean
    running: boolean
    hidden: string[]
    /** Digambar dengan sumbu tegak, bukan sebagai batang mendatar. */
    upright: boolean
    compare?: Omit<NonNullable<ChartSettings["compare"]>, "column"> & {
      column: Column
    }
    /** Sumbu datar dan tegak diagram sebar. */
    axes?: { x: Column; y: Column }
  }
type Kind = ChartSettings["kind"]

export const chartColumns = (columns: Column[]) => groupableColumns(columns)
/** Kolom untuk sumbu diagram sebar. */
export const axisColumns = (columns: Column[], dates: boolean) =>
  chartColumns(columns).filter((c) => {
    const type = valueType(c)
    return type === "number" || (dates && type === "date")
  })

const ADDITIVE = /^(count|sum|filled|empty|checked|countIs:.*)$/
/** Hasil tiap bagian bisa dijumlahkan menjadi hasil keseluruhannya. */
export const isAdditive = (calculation: Calculation) =>
  ADDITIVE.test(calculation)

/** Hitungan yang hasilnya angka dan masuk akal untuk jenis grafiknya. */
export const chartCalculations = (
  kind: Kind,
  column: Column
): [Calculation, string][] =>
  calculationsFor(column).filter(
    ([id]) =>
      id !== "count" &&
      resultOf(id, column).result === "number" &&
      (kind !== "pie" || isAdditive(id))
  )

/** Yang dihitung, namanya, dan cara menuliskan hasilnya. */
export function measureOf(
  available: Column[],
  settings: Pick<ChartSettings, "measure" | "calculation">,
  kind: Kind
): Measure {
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

/** Kelompoknya berurutan di kalender, jadi yang kosong juga punya tempat. */
export const isTimeline = ({
  kind,
  group,
  interval,
}: Pick<Chart, "kind" | "group" | "interval">) =>
  kind !== "pie" && valueType(group) === "date" && interval !== "weekday"

/** Bisa dibagi lagi atau mendapat ukuran kedua. */
export const hasSeries = (kind: Kind) =>
  kind === "bar" || kind === "line" || kind === "area"

/** Pengaturan yang berlaku, juga bila kolomnya sudah dihapus atau berganti. */
export function chartOf(view: View, columns: Column[]): Chart {
  const available = chartColumns(columns)
  const settings = { ...CHART_DEFAULTS, ...view.chart }
  const { kind, interval, order, target, color, size, labels } = settings
  const find = (id?: string) => available.find((c) => c.id === id)
  const group = find(view.column) ?? usualGroup(available) ?? available[0]
  const measured = measureOf(available, settings, kind)
  const splitBy =
    hasSeries(kind) || kind === "scatter" ? find(settings.split) : undefined
  const split = splitBy && {
    column: splitBy,
    interval: settings.splitInterval ?? "month",
  }
  const second =
    settings.second && !split && hasSeries(kind)
      ? measureOf(available, settings.second, kind)
      : undefined
  const timeline = isTimeline({ kind, group, interval })
  const running =
    settings.running === true &&
    hasSeries(kind) &&
    timeline &&
    [measured, ...(second ? [second] : [])].every((m) =>
      isAdditive(m.calculation)
    )
  const day = find(settings.compare?.column)
  const compare =
    kind === "number" && settings.compare && day && valueType(day) === "date"
      ? { ...settings.compare, column: day }
      : undefined
  const axes = kind === "scatter" ? axesOf(columns, settings) : undefined

  const named = [measured, ...(second ? [second] : [])]
    .map((m) => m.name)
    .join(" and ")
  const counted = running ? `Running ${lowerFirst(named)}` : named
  const title =
    kind === "scatter"
      ? axes
        ? `${axes.y.name} by ${axes.x.name}`
        : "Scatter"
      : kind === "number"
        ? compare
          ? `${named} ${THIS[compare.interval]}`
          : named
        : `${counted} by ${groupName(group, interval)}`
  return {
    kind,
    interval,
    order: timeline && (kind !== "bar" || running) ? undefined : order,
    target: kind === "pie" || kind === "scatter" ? undefined : target,
    color,
    size,
    labels,
    group,
    ...measured,
    second,
    split,
    beside: settings.beside === true,
    running,
    hidden: settings.hidden ?? [],
    upright:
      kind === "line" ||
      kind === "area" ||
      (kind === "bar" &&
        (settings.direction
          ? settings.direction === "up"
          : valueType(group) === "date")),
    compare,
    axes,
    title:
      split && hasSeries(kind)
        ? `${title} and ${groupName(split.column, split.interval)}`
        : title,
  }
}

const lowerFirst = (text: string) => text[0].toLowerCase() + text.slice(1)
const THIS = {
  day: "today",
  week: "this week",
  month: "this month",
  quarter: "this quarter",
  year: "this year",
}

/** Sumbu diagram sebar; undefined bila tabelnya tidak punya dua angka. */
function axesOf(columns: Column[], { measure, x }: ChartSettings) {
  const numbers = axisColumns(columns, false)
  const y = numbers.find((c) => c.id === measure) ?? numbers[0]
  const beside = axisColumns(columns, true)
  const across =
    beside.find((c) => c.id === x) ??
    numbers.find((c) => c !== y) ??
    beside.find((c) => c !== y)
  return y && across && { x: across, y }
}

export type Point = Bucket & {
  value: number | null
  /** Baris yang dihitung di titik ini. */
  rows: Row[]
}
/** Satu garis, atau satu warna batang; isinya sejajar dengan titik-titiknya. */
export type Series = {
  key: string
  label: string
  /** Nama warnanya di index.css, tanpa "--chart-". */
  color: string
  values: (number | null)[]
  rows: Row[][]
  format: Chart["format"]
}
export type Comparison = {
  /** Misalnya "December 1 – 28, 2026". */
  label: string
  previous: number | null
  previousLabel: string
  /** Dalam persen; null bila sebelumnya kosong atau nol. */
  change: number | null
}
export type ChartData = {
  points: Point[]
  /** Kosong untuk lingkaran dan satu angka. */
  series: Series[]
  /** Deretnya ditumpuk menjadi satu batang. */
  stacked: boolean
  /** Warna tiap titik, bila tidak sama semua. */
  colors?: string[]
  /** Hitungan semua baris yang digambar; tiap baris sekali. */
  total: number | null
  comparison?: Comparison
  /** Penjelasan tentang yang tidak ikut digambar. */
  notes: string[]
}

type Group = Bucket & { rows: Row[] }

const LIMITS = { bar: 30, line: 120, area: 120, pie: 6, number: 0, scatter: 0 }
const SERIES_LIMIT = 7
const SLOTS = ["blue", "orange", "aqua", "yellow", "pink", "green", "purple"]

/** Warna pilihannya sendiri, kecuali ada yang kembar. */
export function groupColors(list: Pick<Bucket, "key" | "color">[]): string[] {
  const isGray = (key: string) => key === "" || key === "other"
  const own = list.map(({ key, color }) => (isGray(key) ? "gray" : color))
  if (own.every((color) => color) && new Set(own).size === own.length) {
    return own as string[]
  }
  // Abu-abu hanya untuk satu potongan: sisanya, atau yang kosong.
  const last = list.at(-1)?.key
  return list.map(({ key }, index) =>
    key === last && isGray(key) ? "gray" : SLOTS[index % SLOTS.length]
  )
}

/** Warna batang yang tidak dibagi lagi: milik pilihannya, atau bergiliran. */
const barColorsOf = (points: Point[]) =>
  points.some((p) => p.color)
    ? points.map((p) => p.color ?? "gray")
    : points.map(({ key }, index) =>
        key === "" || key === "other" ? "gray" : SLOTS[index % SLOTS.length]
      )

const unique = (rows: Row[]) => [...new Set(rows)]

/** Isi grafiknya. `rows` sudah disaring dan diurutkan. */
export function chartData(rows: Row[], chart: Chart, day = today()): ChartData {
  const { kind, group, interval, hidden } = chart
  const calculate = (rows: Row[], by: Measure = chart) => {
    const { measure } = by
    return summarize(
      by.calculation,
      measure ?? group,
      rows.map((row) => (measure ? getValue(row, measure) : null))
    ) as number | null
  }

  if (kind === "number") return numberData(rows, chart, calculate, day)

  const groups = new Map<string, Group>()
  const type = valueType(group)
  const notes: string[] = []
  const left = new Set<string>()
  let missing = 0
  let repeated = false
  for (const row of rows) {
    const value = getValue(row, group)
    if (value === null && type === "date") {
      missing++
      continue
    }
    const buckets = bucketsOf(group, value, interval).filter(({ key }) => {
      if (!hidden.includes(key)) return true
      left.add(key)
      return false
    })
    if (buckets.length > 1) repeated = true
    for (const bucket of buckets) {
      const found = groups.get(bucket.key)
      if (found) found.rows.push(row)
      else groups.set(bucket.key, { ...bucket, rows: [row] })
    }
  }
  if (missing > 0)
    notes.push(`${plural(missing, "row")} without ${group.name}.`)
  if (left.size > 0) notes.push(`${plural(left.size, "group")} hidden.`)
  if (repeated) {
    notes.push(
      kind === "pie"
        ? "Rows with several options count in each, but once in the total."
        : "Rows with several options count in each."
    )
  }

  const finish = (group: Group): Point => ({
    ...group,
    value: calculate(group.rows),
  })
  const timeline = isTimeline(chart)
  const limit = type === "date" && kind !== "pie" ? LIMITS.line : LIMITS[kind]
  let points: Point[]
  /** Baris sebelum titik pertama, untuk jumlah yang berjalan. */
  let before: Row[] = []

  if (timeline && !chart.order) {
    // Waktu yang kosong tetap mendapat tempat, supaya jaraknya jujur.
    const keys = [...groups.keys()].sort()
    points = []
    let key = keys.at(-1)
    while (key && key >= keys[0] && points.length < limit) {
      points.push(
        finish(
          groups.get(key) ?? { key, rows: [], ...bucketLabels(key, interval) }
        )
      )
      key = previousBucket(key, interval)
    }
    if (key && key >= keys[0]) {
      notes.push(`Only the last ${limit} ${INTERVALS[interval]}s.`)
      const first = points.at(-1)!.key
      before = keys.flatMap((k) => (k < first ? groups.get(k)!.rows : []))
    }
    points.reverse()
  } else {
    if (type === "date" && interval === "weekday" && kind !== "pie") {
      for (const key of WEEKDAYS) {
        if (groups.size > 0 && !groups.has(key) && !hidden.includes(key)) {
          groups.set(key, { key, rows: [], ...bucketLabels(key, interval) })
        }
      }
    }
    const bySize = (a: Point, b: Point) =>
      (b.value ?? -Infinity) - (a.value ?? -Infinity) || 0
    const place = orderOf(group, type, rows, kind)
    const compare = {
      largest: bySize,
      smallest: (a: Point, b: Point) =>
        (a.value ?? Infinity) - (b.value ?? Infinity) || 0,
      name: (a: Point, b: Point) => collator.compare(a.label, b.label),
      usual: (a: Point, b: Point) =>
        place ? place(a.key) - place(b.key) : bySize(a, b),
    }[chart.order ?? "usual"]
    const sorted = [...groups.values()].map(finish).sort((a, b) =>
      // Kelompok kosong selalu paling akhir.
      a.key === "" || b.key === ""
        ? Number(a.key === "") - Number(b.key === "")
        : compare(a, b)
    )
    let drawn = sorted
    if (kind === "pie") {
      drawn = sorted.filter(({ value }) => (value ?? 0) > 0)
      if (sorted.some(({ value }) => (value ?? 0) < 0)) {
        notes.push("Values below zero can’t be drawn in a pie chart.")
      }
    }
    if (drawn.length <= limit) points = drawn
    else if (kind === "line" || kind === "area") {
      notes.push(`Only the first ${limit}.`)
      points = drawn.slice(0, limit)
    } else {
      const kept = new Set([...drawn].sort(bySize).slice(0, limit - 1))
      const rest = drawn.filter((point) => !kept.has(point))
      points = [
        ...drawn.filter((point) => kept.has(point)),
        finish({
          key: "other",
          ...same(`Other (${rest.length})`),
          rows: unique(rest.flatMap((point) => point.rows)),
        }),
      ]
    }
  }

  const total = calculate(unique(points.flatMap((point) => point.rows)))
  if (kind === "pie") {
    return {
      points,
      series: [],
      stacked: false,
      colors: groupColors(points),
      total,
      notes,
    }
  }
  const series = chart.split
    ? splitSeries(points, before, chart, chart.split, calculate)
    : measuredSeries(points, before, chart, calculate)
  if (chart.running) {
    // Yang tampil di tiap titik adalah jumlahnya sampai di sana.
    const values = runningOf(
      points.map((p) => p.value),
      calculate(before)
    )
    points = points.map((point, index) => ({ ...point, value: values[index] }))
  }
  const negative = series.some((s) => s.values.some((v) => (v ?? 0) < 0))
  return {
    points,
    series,
    stacked:
      chart.split !== undefined &&
      !chart.beside &&
      isAdditive(chart.calculation) &&
      // Luas di bawah nol akan menutupi yang di atasnya.
      (kind === "bar" || (kind === "area" && !negative)),
    ...(chart.color === "group" &&
      kind === "bar" &&
      type !== "date" &&
      series.length === 1 &&
      !chart.split && { colors: barColorsOf(points) }),
    total,
    notes,
  }
}

type Calculate = (rows: Row[], by?: Measure) => number | null

const runningOf = (values: (number | null)[], start: number | null) => {
  let sum = start ?? 0
  return values.map((value) => (sum += value ?? 0))
}

function measuredSeries(
  points: Point[],
  before: Row[],
  chart: Chart,
  calculate: Calculate
): Series[] {
  const main = !chart.color || chart.color === "group" ? "blue" : chart.color
  const list: Measure[] = [chart, ...(chart.second ? [chart.second] : [])]
  return list.map((by, index) => {
    const values = points.map(({ rows }) => calculate(rows, by))
    return {
      key: String(index),
      label: by.name,
      color: index === 0 ? main : main === "orange" ? "blue" : "orange",
      values: chart.running ? runningOf(values, calculate(before, by)) : values,
      rows: points.map(({ rows }) => rows),
      format: by.format,
    }
  })
}

/** Kelompok pembagi yang terbesar; sisanya digabung. */
function splitGroups(
  rows: Row[],
  { column, interval }: NonNullable<Chart["split"]>,
  kind: Kind,
  calculate: Calculate
): (Bucket & { keys: string[] })[] {
  const found = new Map<string, Group>()
  for (const row of rows) {
    for (const bucket of bucketsOf(column, getValue(row, column), interval)) {
      const group = found.get(bucket.key)
      if (group) group.rows.push(row)
      else found.set(bucket.key, { ...bucket, rows: [row] })
    }
  }
  const sized = [...found.values()]
    .map((group) => ({ group, size: Math.abs(calculate(group.rows) ?? 0) }))
    .sort((a, b) => b.size - a.size)
    .map(({ group }) => group)
  const kept =
    sized.length > SERIES_LIMIT ? sized.slice(0, SERIES_LIMIT - 1) : sized
  const rest = sized.slice(kept.length)
  const place = orderOf(column, valueType(column), rows, kind)
  const list = kept
    .sort((a, b) =>
      a.key === "" || b.key === ""
        ? Number(a.key === "") - Number(b.key === "")
        : place
          ? place(a.key) - place(b.key)
          : 0
    )
    .map((group) => ({ ...group, keys: [group.key] }))
  return rest.length === 0
    ? list
    : [
        ...list,
        {
          key: "other",
          ...same(`Other (${rest.length})`),
          keys: rest.map(({ key }) => key),
        },
      ]
}

function splitSeries(
  points: Point[],
  before: Row[],
  chart: Chart,
  split: NonNullable<Chart["split"]>,
  calculate: Calculate
): Series[] {
  const everything = unique([...before, ...points.flatMap((p) => p.rows)])
  const groups = splitGroups(everything, split, chart.kind, calculate)
  const seriesOf = new Map(
    groups.flatMap(({ keys }, index) => keys.map((key) => [key, index]))
  )
  /** Baris sebuah titik, dipisah menurut deretnya. */
  const divide = (rows: Row[]) => {
    const parts = groups.map((): Row[] => [])
    const { column, interval } = split
    for (const row of rows) {
      const places = bucketsOf(column, getValue(row, column), interval).map(
        ({ key }) => seriesOf.get(key)!
      )
      new Set(places).forEach((place) => parts[place].push(row))
    }
    return parts
  }
  const cells = points.map(({ rows }) => divide(rows))
  const earlier = divide(before)
  const colors = groupColors(groups)
  return groups.map(({ key, label }, index) => {
    const values = cells.map((parts) => calculate(parts[index]))
    return {
      key,
      label,
      color: colors[index],
      values: chart.running
        ? runningOf(values, calculate(earlier[index]))
        : values,
      rows: cells.map((parts) => parts[index]),
      format: chart.format,
    }
  })
}

type Span = [from: number, to: number]
/** Dari mana sampai mana tiap nilai digambar; yang bertumpuk menyambung. */
export function spansOf({
  points,
  series,
  stacked,
}: Pick<ChartData, "points" | "series" | "stacked">): (Span | null)[][] {
  const up = points.map(() => 0)
  const down = points.map(() => 0)
  return series.map(({ values }) =>
    values.map((value, index): Span | null => {
      if (!stacked) return value === null ? null : [0, value]
      const ends = (value ?? 0) < 0 ? down : up
      const from = ends[index]
      ends[index] += value ?? 0
      return [from, ends[index]]
    })
  )
}

// ── Satu angka ───────────────────────────────────────────────────────────────

function numberData(
  rows: Row[],
  chart: Chart,
  calculate: Calculate,
  day: string
): ChartData {
  const { compare, title } = chart
  const result = (rows: Row[], comparison?: Comparison): ChartData => {
    const value = calculate(rows)
    return {
      points: [{ key: "", ...same(title), value, rows }],
      series: [],
      stacked: false,
      total: value,
      ...(comparison && { comparison }),
      notes: [],
    }
  }
  if (!compare) return result(rows)
  const { column, interval, whole } = compare
  const start = bucketOf(day, interval)
  const before = previousBucket(start, interval)
  // Bulan yang lebih pendek berakhir di hari terakhirnya.
  const until = [
    shiftDay(before, daysBetween(start, day)),
    shiftDay(start, -1),
  ].sort()[0]
  const between = (from: string, to?: string) =>
    rows.filter((row) => {
      const range = parseRange(getValue(row, column))
      if (!range) return false
      const at = dayOf(range.start)
      return bucketOf(at, interval) === from && (to === undefined || at <= to)
    })
  const label = (from: string, to: string) =>
    whole || interval === "day"
      ? bucketLabels(from, interval).label
      : formatRange(from === to ? from : `${from}/${to}`)
  const current = between(start, whole ? undefined : day)
  const value = calculate(current)
  const previous = calculate(between(before, whole ? undefined : until))
  return result(current, {
    label: label(start, day),
    previous,
    previousLabel: label(before, until),
    change:
      value === null || !previous
        ? null
        : ((value - previous) / Math.abs(previous)) * 100,
  })
}

// ── Sebar ────────────────────────────────────────────────────────────────────

export type Dot = { row: Row; x: number; y: number; color: string }
export type ScatterData = {
  dots: Dot[]
  /** Warna dan namanya, bila diwarnai menurut kolom. */
  legend: { key: string; label: string; color: string }[]
  notes: string[]
}
export const DOT_LIMIT = 1000
const DAY = 86_400_000
const DATE_AXIS = new Intl.DateTimeFormat("en-US", {
  day: "numeric",
  month: "short",
  year: "2-digit",
  timeZone: "UTC",
})

/** Letak sebuah nilai di sumbunya; tanggal menjadi jumlah hari. */
function axisNumber(column: Column, value: Value): number | null {
  if (valueType(column) !== "date") return value === null ? null : Number(value)
  const range = parseRange(value)
  return range && dateOf(dayOf(range.start)).getTime() / DAY
}
export const axisText = (column: Column, at: number) =>
  valueType(column) === "date"
    ? DATE_AXIS.format(at * DAY)
    : formatValue(column, at)

export function scatterData(rows: Row[], chart: Chart): ScatterData {
  const { axes, split } = chart
  if (!axes) return { dots: [], legend: [], notes: [] }
  const placed = rows.flatMap((row) => {
    const x = axisNumber(axes.x, getValue(row, axes.x))
    const y = axisNumber(axes.y, getValue(row, axes.y))
    return x === null || y === null ? [] : [{ row, x, y }]
  })
  const notes: string[] = []
  const missing = rows.length - placed.length
  if (missing > 0) {
    notes.push(
      `${plural(missing, "row")} without ${axes.x.name} or ${axes.y.name}.`
    )
  }
  if (placed.length > DOT_LIMIT) notes.push(`Only the first ${DOT_LIMIT} rows.`)
  const shown = placed.slice(0, DOT_LIMIT)
  const main = !chart.color || chart.color === "group" ? "blue" : chart.color
  if (!split) {
    return {
      dots: shown.map((p) => ({ ...p, color: main })),
      legend: [],
      notes,
    }
  }
  const groups = splitGroups(
    shown.map(({ row }) => row),
    split,
    "scatter",
    (rows) => rows.length
  )
  const colors = groupColors(groups)
  const { column, interval } = split
  return {
    dots: shown.map((p) => {
      // Yang punya beberapa pilihan memakai warna pilihan pertamanya.
      const [first] = bucketsOf(column, getValue(p.row, column), interval)
      const at = groups.findIndex((g) => g.keys.includes(first?.key))
      return { ...p, color: colors[at] ?? "gray" }
    }),
    legend: groups.map(({ key, label }, index) => ({
      key,
      label,
      color: colors[index],
    })),
    notes,
  }
}

const collator = new Intl.Collator("en", { numeric: true })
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
  if (kind !== "line" && kind !== "area") return undefined
  return column.type === "relation"
    ? rank((column.options ?? []).map((option) => option.id))
    : rank([...new Set(rows.map(key))])
}

// ── Sumbu ────────────────────────────────────────────────────────────────────

/**
 * Angka bulat untuk sumbu, yang memuat semua nilainya. Nol selalu ikut kecuali
 * `zero` salah, misalnya untuk tanggal.
 */
export function niceTicks(
  values: (number | null)[],
  count = 4,
  zero = true
): number[] {
  const numbers = values.filter((v) => v !== null)
  const from = zero ? 0 : (numbers[0] ?? 0)
  const low = numbers.reduce((least, n) => Math.min(least, n), from)
  const high = numbers.reduce((most, n) => Math.max(most, n), from)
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

const DAY_STEPS = [1, 2, 7, 14]
const MONTH_STEPS = [1, 2, 3, 6, 12, 24, 60, 120, 240]
const MONTH_AXIS = new Intl.DateTimeFormat("en-US", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
})

/** Sumbu tanggal, dalam hari sejak 1970: awal hari, minggu, atau bulan. */
export function dateTicks(values: number[], count: number) {
  const low = values.reduce((least, n) => Math.min(least, n), Infinity)
  const high = values.reduce((most, n) => Math.max(most, n), -Infinity)
  // Satu tanggal saja tetap mendapat lebar.
  const span = low === high ? [low - 1, high + 1] : [low, high]
  const [from, to] = span
  const days = DAY_STEPS.find((step) => (to - from) / step <= count)
  const ticks: number[] = []
  if (days) {
    for (let at = from; at <= to; at += days) ticks.push(at)
  } else {
    const step =
      MONTH_STEPS.find((months) => (to - from) / 30.44 / months <= count) ??
      MONTH_STEPS.at(-1)!
    const start = new Date(from * DAY)
    let month = start.getUTCFullYear() * 12 + start.getUTCMonth()
    month = Math.ceil(month / step) * step
    for (; ; month += step) {
      const at = Date.UTC(Math.floor(month / 12), month % 12, 1) / DAY
      if (at > to) break
      if (at >= from) ticks.push(at)
    }
  }
  return {
    span,
    ticks,
    text: (at: number) => (days ? DATE_AXIS : MONTH_AXIS).format(at * DAY),
  }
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
