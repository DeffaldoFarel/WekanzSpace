import { planPaste, typedColumns, type Grid, type Paste } from "./cell-blocks"
import { isDay } from "./calendar"
import type { NumberFormat } from "./number-format"
import { newId, textReader, uniqueName, type Column } from "./table"

// Kolom file yang diimpor: dicocokkan dengan kolom tabelnya, atau menjadi kolom
// baru yang jenisnya ditebak dari isinya.

/** Lebih dari ini tabelnya sendiri akan berat dibuka. */
export const MAX_IMPORT = 20_000

export const IMPORT_TYPES = [
  "text",
  "number",
  "select",
  "multi",
  "date",
  "checkbox",
  "url",
  "email",
  "phone",
] as const
export type ImportType = (typeof IMPORT_TYPES)[number]
type Guess = Pick<Column, "format" | "dates"> & { type: ImportType }

const CURRENCIES: [RegExp, string][] = [
  [/^-?\s*(rp\.?|idr)|(rp|idr)$/i, "IDR"],
  [/^-?\s*(us\$|\$|usd)|usd$/i, "USD"],
  [/€|eur/i, "EUR"],
  [/£|gbp/i, "GBP"],
]

function numberFormat(texts: string[]): NumberFormat | undefined {
  if (texts.every((text) => /%\s*$/.test(text))) return { style: "percent" }
  const found = CURRENCIES.find(([mark]) =>
    texts.every((text) => mark.test(text) || /^[\s0.,-]+$/.test(text))
  )
  return found && { style: "currency", currency: found[1] }
}

/** "1.500.000" dan "2,5": titik untuk ribuan, koma untuk desimal. */
const COMMA_DECIMAL = /^[+-]?(\d{1,3}(\.\d{3})+|\d+)(,\d+)?$/
/** Tidak mungkin ditulis dengan titik untuk desimal. */
const SURELY = /\.\d{3}[.,]|,(\d{1,2}|\d{4,})$/

/** Angka gaya Indonesia ditulis ulang supaya bisa dibaca; lainnya dibiarkan. */
function plainNumbers(values: string[]): string[] {
  const texts = values.filter(Boolean)
  const isLocal =
    texts.some((text) => SURELY.test(text)) &&
    texts.every((text) => COMMA_DECIMAL.test(text))
  return isLocal
    ? values.map((text) => text.replaceAll(".", "").replace(",", "."))
    : values
}

/** Jenis yang bisa memuat semua isi sebuah kolom tanpa ada yang hilang. */
export function guessColumn(values: string[]): Guess {
  const texts = values.filter(Boolean)
  if (texts.length === 0) return { type: "text" }
  const fits = (column: Guess) => {
    const { read } = textReader(column)
    return texts.every((text) => read(text).value !== null)
  }
  if (
    texts.every((text) => /^(yes|no|true|false|ya|tidak|✓|✅)$/i.test(text))
  ) {
    return { type: "checkbox" }
  }
  // Kode dan nomor telepon kehilangan nol di depannya bila menjadi angka.
  const isCode = texts.some(
    (text) => /^[+-]?0\d/.test(text) || /^\+/.test(text)
  )
  const format = numberFormat(texts)
  const number: Guess = { type: "number", ...(format && { format }) }
  if (!isCode) {
    if (fits(number)) return number
    if (plainNumbers(texts) !== texts) return { type: "number" }
  }
  // "05/12/2026" bisa berarti Mei atau Desember; baris lain yang menentukan.
  const days = texts.map((text) => text.match(/^(\d{1,2})[/.-](\d{1,2})\D/))
  const dayFirst =
    days.some((part) => part && Number(part[1]) > 12) &&
    !days.some((part) => part && Number(part[2]) > 12)
  const date: Guess = {
    type: "date",
    ...(dayFirst && { dates: { date: "dmy" } }),
  }
  if (fits(date)) return date
  if (texts.every((text) => /^https?:\/\/\S+$/i.test(text))) {
    return { type: "url" }
  }
  if (texts.every((text) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text))) {
    return { type: "email" }
  }
  if (texts.every((text) => /^\+?[\d\s().-]{7,20}$/.test(text)) && isCode) {
    return { type: "phone" }
  }
  // Yang isinya berulang-ulang adalah pilihan.
  const kinds = new Set(texts.map((text) => text.toLowerCase())).size
  if (
    texts.length >= 4 &&
    kinds <= Math.min(20, texts.length / 2) &&
    texts.every((text) => text.length <= 40 && !text.includes("\n"))
  ) {
    return { type: "select" }
  }
  return { type: "text" }
}

/** Baris pertamanya nama kolom, bukan isi. */
export function hasHeader(grid: Grid): boolean {
  const [first, ...rest] = grid
  if (rest.length === 0) return false
  if (first.some((text) => text === "" || isDay(text))) return false
  if (first.some((text) => /^[\d.,%\s-]+$/.test(text))) return false
  return new Set(first.map((text) => text.toLowerCase())).size === first.length
}

/** Tujuan sebuah kolom file: kolom yang ada, kolom baru, atau dilewati. */
export type Target =
  | { kind: "column"; id: string }
  | { kind: "new"; type: ImportType }
  | { kind: "skip" }

const lower = (text: string) => text.trim().toLowerCase()

/** Tujuan awalnya: kolom yang senama, lalu nama baris, lalu kolom baru. */
export function matchColumns(
  names: string[],
  body: Grid,
  columns: Column[],
  canAdd: boolean
): Target[] {
  const typed = typedColumns(columns)
  const used = new Set<string>()
  const targets = names.map((name): Target | null => {
    const found = typed.find(
      (c) => lower(c.name) === lower(name) && !used.has(c.id)
    )
    if (!found) return null
    used.add(found.id)
    return { kind: "column", id: found.id }
  })
  const title = typed.find((c) => c.type === "title")
  if (title && !used.has(title.id)) {
    const at = targets.indexOf(null)
    if (at >= 0) targets[at] = { kind: "column", id: title.id }
  }
  return targets.map(
    (target, x) =>
      target ??
      (canAdd
        ? { kind: "new", type: guessColumn(body.map((row) => row[x])).type }
        : { kind: "skip" })
  )
}

export type Import = {
  columns: Column[]
  plan: Paste
}

/** Kolom baru dan baris-baris dari `body`, menurut tujuannya. */
export function planImport(
  body: Grid,
  names: string[],
  targets: Target[],
  columns: Column[],
  fixed: boolean
): Import {
  const added: Column[] = []
  const chosen = targets.flatMap((target, x) => {
    if (target.kind === "skip") return []
    if (target.kind === "column") {
      const column = columns.find((c) => c.id === target.id)
      return column ? [{ x, column }] : []
    }
    const guess = guessColumn(body.map((row) => row[x]))
    const column: Column = {
      id: newId(),
      name: uniqueName(names[x].slice(0, 100) || "Column", [
        ...columns,
        ...added,
      ]),
      ...(guess.type === target.type ? guess : { type: target.type }),
    }
    added.push(column)
    return [{ x, column }]
  })
  const contents = chosen.map(({ x, column }) => {
    const values = body.map((row) => row[x])
    return column.type === "number" ? plainNumbers(values) : values
  })
  const plan = planPaste(
    body.map((_, y) => contents.map((values) => values[y])),
    [],
    chosen.map(({ column }) => column),
    fixed
  )
  return { columns: added, plan }
}
