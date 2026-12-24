import {
  chartColumns,
  groupName,
  measureOf,
  orderOf,
  usualGroup,
} from "./chart"
import { bucketsOf, type Bucket, type Interval } from "./groups"
import { summarize } from "./summary"
import {
  getValue,
  valueType,
  type Calculation,
  type Column,
  type PivotSettings,
  type Row,
  type Sort,
  type Value,
  type View,
} from "./table"
import { plural } from "./utils"

// Tabel pivot: baris dikelompokkan ke bawah dan ke kanan, lalu dihitung di
// tiap pertemuannya.

export type Axis = { column: Column; interval: Interval }
export type Pivot = {
  down: Axis
  across?: Axis
  measure?: Column
  calculation: Calculation
  /** Misalnya "Sum Harga by Kategori and month". */
  title: string
  format: (value: Value) => string
}

const DEFAULTS: PivotSettings = {
  interval: "month",
  acrossInterval: "month",
  calculation: "count",
}
export const pivotSettings = (view: View): PivotSettings => ({
  ...DEFAULTS,
  ...view.pivot,
})

export function pivotOf(view: View, columns: Column[]): Pivot {
  const available = chartColumns(columns)
  const settings = pivotSettings(view)
  const find = (id?: string) => available.find((c) => c.id === id)
  const down = {
    column: find(view.column) ?? usualGroup(available) ?? available[0],
    interval: settings.interval,
  }
  const beside =
    settings.across === ""
      ? undefined
      : (find(settings.across) ??
        usualGroup(available.filter((c) => c !== down.column)))
  const across = beside && { column: beside, interval: settings.acrossInterval }
  const { name, ...measured } = measureOf(available, settings, "bar")
  const names = [down, ...(across ? [across] : [])].map((axis) =>
    groupName(axis.column, axis.interval)
  )
  return {
    down,
    across,
    ...measured,
    title: `${name} by ${names.join(" and ")}`,
  }
}

export type PivotData = {
  columns: Bucket[]
  rows: (Bucket & {
    /** Sejajar dengan `columns`; undefined bila tidak ada barisnya. */
    cells: (Value | undefined)[]
    total: Value
  })[]
  totals: Value[]
  total: Value
  notes: string[]
}

export const PIVOT_LIMITS = { rows: 200, columns: 50 }

/** Hasil pivot. `rows` sudah disaring. */
export function pivotData(
  rows: Row[],
  { down, across, measure, calculation }: Pivot,
  sorts: Sort[] = []
): PivotData {
  const calculate = (values: Value[] = []) =>
    summarize(calculation, measure ?? down.column, values)
  const push = (map: Map<string, Value[]>, key: string, value: Value) => {
    const values = map.get(key)
    if (values) values.push(value)
    else map.set(key, [value])
  }

  const downs = new Map<string, Bucket>()
  const acrosses = new Map<string, Bucket>()
  const cells = new Map<string, Value[]>()
  const downValues = new Map<string, Value[]>()
  const acrossValues = new Map<string, Value[]>()
  const everything: Value[] = []
  let repeated = false
  const bucketsAt = (row: Row, axis?: Axis) =>
    axis
      ? bucketsOf(axis.column, getValue(row, axis.column), axis.interval)
      : []
  const cellKey = (a: string, b: string) => JSON.stringify([a, b])

  for (const row of rows) {
    const value = measure ? getValue(row, measure) : null
    const left = bucketsAt(row, down)
    const top = bucketsAt(row, across)
    if (left.length > 1 || top.length > 1) repeated = true
    everything.push(value)
    for (const bucket of top) {
      acrosses.set(bucket.key, bucket)
      push(acrossValues, bucket.key, value)
    }
    for (const bucket of left) {
      downs.set(bucket.key, bucket)
      push(downValues, bucket.key, value)
      for (const other of top) {
        push(cells, cellKey(bucket.key, other.key), value)
      }
    }
  }

  const notes: string[] = []
  const fit = (found: Bucket[], limit: number, name: string) => {
    if (found.length > limit) {
      notes.push(
        `${plural(found.length - limit, `more ${name}`)} not shown, but counted in the totals.`
      )
    }
    return found.slice(0, limit)
  }
  const shownRows = fit(
    arrange([...downs.values()], down, rows, sorts),
    PIVOT_LIMITS.rows,
    "row"
  )
  const columns = across
    ? fit(
        arrange([...acrosses.values()], across, rows, sorts),
        PIVOT_LIMITS.columns,
        "column"
      )
    : []
  if (repeated) {
    notes.push("Rows with several options count in each, but once in totals.")
  }
  return {
    columns,
    rows: shownRows.map((bucket) => ({
      ...bucket,
      cells: columns.map(({ key }) => {
        const values = cells.get(cellKey(bucket.key, key))
        return values && calculate(values)
      }),
      total: calculate(downValues.get(bucket.key)),
    })),
    totals: columns.map(({ key }) => calculate(acrossValues.get(key))),
    total: calculate(everything),
    notes,
  }
}

const collator = new Intl.Collator("en", { numeric: true })

/** Menurut isi kolomnya; yang kosong selalu paling akhir. */
function arrange(
  buckets: Bucket[],
  { column }: Axis,
  rows: Row[],
  sorts: Sort[]
) {
  const place = orderOf(column, valueType(column), rows, "bar")
  const descending =
    sorts.find((s) => s.column === column.id)?.direction === "desc"
  // Urutannya dihitung sekali per kelompok, bukan di tiap perbandingan.
  const places = new Map(buckets.map(({ key }) => [key, key && place?.(key)]))
  return buckets.sort((a, b) => {
    if (a.key === "" || b.key === "") {
      return Number(a.key === "") - Number(b.key === "")
    }
    const order = place
      ? Number(places.get(a.key)) - Number(places.get(b.key))
      : collator.compare(a.label, b.label)
    return descending ? -order : order
  })
}
