import { daysBetween, parseRange } from "./calendar"
import {
  formatValue,
  getValue,
  groupOf,
  isChoice,
  valueType,
  type Calculation,
  type Column,
  type Row,
  type Value,
} from "./table"

// Hitungan atas isi satu kolom di banyak baris: di bawah tabel, dan di kolom
// ringkasan untuk baris yang terhubung.

const LABELS: Record<string, string> = {
  show: "Show content",
  count: "Count all",
  filled: "Count filled",
  empty: "Count empty",
  unique: "Count unique values",
  percentFilled: "Percent filled",
  sum: "Sum",
  average: "Average",
  median: "Median",
  min: "Min",
  max: "Max",
  range: "Range",
  earliest: "Earliest date",
  latest: "Latest date",
  days: "Range in days",
  checked: "Checked",
  percentChecked: "Percent checked",
  percentDone: "Percent complete",
}

/** Pasangan [hitungan, namanya] yang masuk akal untuk kolom ini. */
export function calculationsFor(column: Column): [Calculation, string][] {
  if (column.type === "button") return []
  const type = valueType(column)
  const named = (ids: string[]) =>
    ids.map((id): [string, string] => [id, LABELS[id]])
  if (type === "checkbox") return named(["count", "checked", "percentChecked"])
  const special =
    type === "number"
      ? named(["sum", "average", "median", "min", "max", "range"])
      : type === "date"
        ? named(["earliest", "latest", "days"])
        : // Baris yang terhubung bisa ribuan, jadi tidak dihitung satu per satu.
          isChoice(type) && column.type !== "relation"
          ? [
              ...(column.status ? named(["percentDone"]) : []),
              ...(column.options ?? []).flatMap(({ id, name }) => [
                [`percentIs:${id}`, `Percent ${name}`] as [string, string],
                [`countIs:${id}`, `Count ${name}`] as [string, string],
              ]),
            ]
          : []
  return [
    ...special,
    ...named(["count", "filled", "empty", "percentFilled", "unique"]),
  ]
}

export const showCalculation: [Calculation, string] = ["show", LABELS.show]

/** Kolom semu yang menggambarkan jenis dan format hasil hitungannya. */
export function resultOf(
  calculation: Calculation,
  column: Column
): Pick<Column, "result" | "format" | "dates"> {
  if (calculation === "show") return { result: "text" }
  if (calculation === "earliest" || calculation === "latest") {
    return { result: "date", dates: column.dates }
  }
  if (calculation.startsWith("percent")) {
    return { result: "number", format: { style: "progress" } }
  }
  const { format } = column
  const style = valueType(column) === "number" ? format?.style : undefined
  // Rata-rata bintang bisa pecahan, dan 10 / 3 tidak perlu ditulis utuh.
  if (
    (calculation === "average" || calculation === "median") &&
    (!style ||
      style === "rating" ||
      ((style === "plain" || style === "slider") &&
        format?.decimals === undefined))
  ) {
    return { result: "number", format: { style: "average" } }
  }
  // Jumlah beberapa persen bukan persen.
  const isAmount =
    style === "currency" ||
    style === "duration" ||
    style === "average" ||
    style === "plain"
  const kept =
    calculation === "sum"
      ? isAmount
      : ["average", "median", "min", "max"].includes(calculation) ||
        // Selisih dua persen bukan persen, sama seperti jumlahnya.
        (calculation === "range" && isAmount)
  return { result: "number", format: kept ? format : undefined }
}

const isFilled = (value: Value) => value !== null && value !== false

export function summarize(
  calculation: Calculation,
  column: Column,
  values: Value[]
): Value {
  const filled = values.filter(isFilled)
  const [name, option] = calculation.split(":")
  const has = (value: Value) =>
    Array.isArray(value) ? value.includes(option) : value === option
  const percent = (part: number) =>
    values.length === 0 ? null : (part / values.length) * 100
  const numbers = () => filled.filter((v) => typeof v === "number")
  const sum = () => numbers().reduce((total, n) => total + n, 0)
  const moments = (end: boolean) =>
    filled
      .flatMap((value) => {
        const range = parseRange(value)
        return range ? [(end && range.end) || range.start] : []
      })
      .sort()

  switch (name) {
    case "show":
      return (
        filled.map((value) => formatValue(column, value)).join(", ") || null
      )
    case "count":
      return values.length
    case "filled":
    case "checked":
      return filled.length
    case "empty":
      return values.length - filled.length
    case "percentFilled":
    case "percentChecked":
      return percent(filled.length)
    case "unique":
      return new Set(
        filled.flatMap((v) => (typeof v === "string" ? v.trim() : v))
      ).size
    case "percentDone": {
      const done = new Set(
        column.options?.filter((o) => groupOf(o) === "done").map((o) => o.id)
      )
      return percent(filled.filter((v) => done.has(String(v))).length)
    }
    case "countIs":
      return filled.filter(has).length
    case "percentIs":
      return percent(filled.filter(has).length)
    case "sum":
      return sum()
    case "average":
      return numbers().length > 0 ? sum() / numbers().length : null
    // Bukan Math.min(...): ribuan argumen bisa melewati batas tumpukan.
    case "min":
      return numbers().reduce<number | null>(
        (least, n) => (least === null || n < least ? n : least),
        null
      )
    case "max":
      return numbers().reduce<number | null>(
        (most, n) => (most === null || n > most ? n : most),
        null
      )
    case "range": {
      const [least, most] = ["min", "max"].map((id) =>
        summarize(id, column, values)
      )
      return least === null
        ? null
        : // 0,3 - 0,1 tidak perlu menjadi 0,19999999999999998.
          Number((Number(most) - Number(least)).toPrecision(12))
    }
    case "median": {
      const sorted = numbers().sort((a, b) => a - b)
      const middle = sorted.length / 2
      if (sorted.length === 0) return null
      return Number.isInteger(middle)
        ? (sorted[middle - 1] + sorted[middle]) / 2
        : sorted[Math.floor(middle)]
    }
    case "days": {
      const first = moments(false)[0]
      return first ? daysBetween(first, moments(true).at(-1)!) : null
    }
    case "earliest":
      return moments(false)[0] ?? null
    case "latest":
      return moments(true).at(-1) ?? null
    default:
      return null
  }
}

/** Hasil hitungan di bawah kolom, atau null bila hitungannya tidak berlaku. */
export function footerText(
  calculation: Calculation | undefined,
  column: Column,
  values: Value[]
): { label: string; text: string } | null {
  const label = calculationsFor(column).find(([id]) => id === calculation)?.[1]
  if (!calculation || !label) return null
  const result: Column = {
    id: "",
    name: "",
    type: "formula",
    ...resultOf(calculation, column),
  }
  const value = summarize(calculation, column, values)
  return { label, text: formatValue(result, value) || "–" }
}

/**
 * Yang ditampilkan selagi beberapa sel dipilih: banyaknya, lalu jumlah dan
 * kawan-kawannya bila ada angkanya.
 */
export function summarizeCells(
  columns: Column[],
  rows: Row[]
): { label: string; text: string }[] {
  const cells = columns
    .filter((column) => column.type !== "button")
    .map((column) => ({
      column,
      values: rows.map((row) => getValue(row, column)),
    }))
  const filled = cells.flatMap(({ values }) => values.filter(isFilled)).length
  const numeric = cells.filter(
    ({ column, values }) =>
      valueType(column) === "number" &&
      column.type !== "serial" &&
      values.some((value) => typeof value === "number")
  )
  const values = numeric.flatMap((cell) => cell.values)
  const [first] = numeric
  const alike = numeric.every(
    ({ column }) =>
      JSON.stringify(column.format) === JSON.stringify(first.column.format)
  )
  // Rupiah dan persen yang dijumlahkan bersama tidak punya satuan.
  const column: Column | undefined = first && {
    ...first.column,
    format: alike ? first.column.format : undefined,
  }
  const total = (id: string) => {
    const { label, text } = footerText(id, column, values)!
    return { label, text }
  }
  return [
    { label: "Cells", text: String(rows.length * cells.length) },
    { label: "Filled", text: String(filled) },
    ...(values.filter((value) => value !== null).length > 1
      ? ["sum", "average", "min", "max"].map(total)
      : []),
  ]
}
