import { parseRange } from "./calendar"
import {
  formatValue,
  groupOf,
  isChoice,
  valueType,
  type Calculation,
  type Column,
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
  min: "Min",
  max: "Max",
  earliest: "Earliest date",
  latest: "Latest date",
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
      ? named(["sum", "average", "min", "max"])
      : type === "date"
        ? named(["earliest", "latest"])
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
    calculation === "average" &&
    (!style ||
      style === "rating" ||
      ((style === "plain" || style === "slider") &&
        format?.decimals === undefined))
  ) {
    return { result: "number", format: { style: "average" } }
  }
  // Jumlah beberapa persen bukan persen.
  const kept =
    calculation === "sum"
      ? style === "currency" ||
        style === "duration" ||
        style === "average" ||
        style === "plain"
      : ["average", "min", "max"].includes(calculation)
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
