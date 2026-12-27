import {
  daysBetween,
  isDay,
  shiftDay,
  shiftMonth,
  dayInMonth,
} from "./calendar"
import {
  editableColumns,
  getValue,
  isStored,
  LINK_TYPES,
  plainValue,
  sameValue,
  textReader,
  type Column,
  type Row,
  type SelectOption,
  type Value,
  type Values,
} from "./table"

// Blok sel: disalin sebagai tulisan yang dikenal Excel dan Google Sheets,
// ditempel kembali, dan ditarik untuk mengisi sel di bawahnya.

export type Grid = string[][]
export type CellEdit = {
  row: string
  column: Column
  value: Value
  /** Isi sebelumnya, untuk mengurungkan. */
  before: Value
}

/** Kolom yang selnya bisa diketik, termasuk nama barisnya. */
export const typedColumns = (columns: Column[]) => {
  const editable = new Set(editableColumns(columns))
  return columns.filter((c) => c.type === "title" || editable.has(c))
}

export const copyCells = (rows: Row[], columns: Column[]): Grid =>
  rows.map((row) =>
    columns.map((column) =>
      column.type === "button" ? "" : plainValue(column, getValue(row, column))
    )
  )

/** Sel dipisah tab dan baris dipisah baris baru, seperti salinan dari Excel. */
export const gridText = (grid: Grid) =>
  grid
    .map((row) =>
      row
        .map((text) =>
          /[\t\n\r]|^"/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
        )
        .join("\t")
    )
    .join("\n")

const escapeHtml = (text: string) =>
  text.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`)

/** Tanpa gaya ini Excel memecahnya menjadi beberapa sel. */
const BREAK = '<br style="mso-data-placement:same-cell">'

/** Untuk program yang menempel tabel, misalnya Word atau halaman di sini. */
export const gridHtml = (grid: Grid) =>
  `<table>${grid
    .map(
      (row) =>
        `<tr>${row.map((text) => `<td>${escapeHtml(text).replaceAll("\n", BREAK)}</td>`).join("")}</tr>`
    )
    .join("")}</table>`

/** Kebalikan gridText. Barisnya selalu sama panjang. */
export function parseGrid(source: string): Grid {
  const text = source.replace(/\r\n?/g, "\n").replace(/\n$/, "")
  // Tanda kutip hanya berarti bila membungkus seluruh isi selnya.
  const cell = /(?:"((?:[^"]|"")*)"(?=[\t\n]|$)|([^\t\n]*))([\t\n]|$)/y
  const grid: Grid = [[]]
  for (;;) {
    const [, quoted, plain, end] = cell.exec(text)!
    grid.at(-1)!.push(quoted?.replaceAll('""', '"') ?? plain)
    if (!end) break
    if (end === "\n") grid.push([])
  }
  const width = Math.max(...grid.map((row) => row.length))
  return grid.map((row) => [
    ...row,
    ...Array<string>(width - row.length).fill(""),
  ])
}

/** Ulangi `grid` memenuhi blok yang dipilih bila ukurannya pas berkelipatan. */
export function tileGrid(grid: Grid, rows: number, columns: number): Grid {
  const fit = (size: number, own: number) => (size % own === 0 ? size : own)
  const height = fit(rows, grid.length)
  const width = fit(columns, grid[0].length)
  return Array.from({ length: height }, (_, y) =>
    Array.from(
      { length: width },
      (_, x) => grid[y % grid.length][x % grid[0].length]
    )
  )
}

export type Paste = {
  edits: CellEdit[]
  /** Baris baru untuk yang melewati baris terakhir. */
  rows: { title: string; values: Values; links: [Column, Value][] }[]
  /** Pilihan yang belum ada di kolomnya. */
  options: { column: string; option: SelectOption }[]
  /** Sel yang tulisannya tidak cocok dengan jenis kolomnya; isinya dibiarkan. */
  unread: number
}

const MAX_TITLE = 500
const MAX_TEXT = 5000

/**
 * Yang berubah bila `grid` ditempel mulai dari baris pertama `rows` dan kolom
 * pertama `columns`. Yang melewati kolom terakhir, dan kolom hitungan, dilewati.
 * `fixed` berarti kolomnya tidak boleh mendapat pilihan baru.
 */
export function planPaste(
  grid: Grid,
  rows: Row[],
  columns: Column[],
  fixed = false
): Paste {
  const paste: Paste = { edits: [], rows: [], options: [], unread: 0 }
  const typed = new Set(typedColumns(columns))
  const targets = columns.slice(0, grid[0].length).map((column) => {
    if (!typed.has(column)) return null
    const reader = textReader(column, fixed || column.type === "relation")
    return { column, reader }
  })
  grid.forEach((line, y) => {
    const row = rows[y] as Row | undefined
    const added: Paste["rows"][number] = { title: "", values: {}, links: [] }
    targets.forEach((target, x) => {
      if (!target) return
      const { column, reader } = target
      const long = column.type === "text" || LINK_TYPES.includes(column.type)
      const text = (
        column.type === "text" ? line[x] : line[x].replace(/\s*\n\s*/g, " ")
      )
        .trim()
        .slice(
          0,
          long ? MAX_TEXT : column.type === "title" ? MAX_TITLE : undefined
        )
      const result = text
        ? reader.read(text)
        : { value: column.type === "checkbox" ? false : null }
      if (text && (result.value === null || result.partial)) paste.unread++
      if (text && result.value === null) return
      const { value } = result
      if (row) {
        const before = getValue(row, column)
        if (sameValue(before, value)) return
        paste.edits.push({ row: row.page.id, column, value, before })
      } else if (column.type === "title") added.title = text
      else if (!isStored(column)) added.links.push([column, value])
      // Yang kosong di tempelannya tetap mendapat isi awal kolomnya.
      else if (text) added.values[column.id] = value
    })
    if (!row) paste.rows.push(added)
  })
  for (const target of targets) {
    if (!target) continue
    const { column, reader } = target
    for (const option of reader.options.slice(column.options?.length ?? 0)) {
      paste.options.push({ column: column.id, option })
    }
  }
  return paste
}

/** Mengosongkan sel; kolom hitungan dilewati. */
export const clearCells = (rows: Row[], columns: Column[]): CellEdit[] =>
  rows.flatMap((row) =>
    typedColumns(columns).flatMap((column) => {
      const before = getValue(row, column)
      const value = column.type === "checkbox" ? false : null
      return before === value
        ? []
        : [{ row: row.page.id, column, value, before }]
    })
  )

const close = (a: number, b: number) => Math.abs(a - b) < 1e-9
const steady = (steps: number[]) => steps.every((step) => close(step, steps[0]))
const monthOf = (day: string) =>
  Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7))

/** Isi ke-`n` setelah `values`, atau null bila bukan deret angka atau tanggal. */
function series(values: Value[]): ((n: number) => Value) | null {
  if (values.length < 2) return null
  const last = values.at(-1)!
  const steps = <T>(list: T[], step: (a: T, b: T) => number) =>
    list.slice(1).map((value, i) => step(list[i], value))
  if (values.every((value) => typeof value === "number")) {
    const [step, ...rest] = steps(values, (a, b) => b - a)
    if (!steady([step, ...rest])) return null
    // 0,1 + 0,2 tidak perlu menjadi 0,30000000000000004.
    return (n) => Number(((last as number) + step * n).toPrecision(12))
  }
  if (values.every(isDay)) {
    // Tanggal yang sama tiap bulan, atau akhir bulan bila bulannya pendek.
    const date = Math.max(...values.map((day) => Number(day.slice(8))))
    const months = steps(values, (a, b) => monthOf(b) - monthOf(a))
    const monthly =
      months[0] !== 0 &&
      steady(months) &&
      values.every((day) => dayInMonth(day.slice(0, 7), date) === day)
    if (monthly) {
      const month = String(last).slice(0, 7)
      return (n) => dayInMonth(shiftMonth(month, months[0] * n), date)
    }
    const days = steps(values, daysBetween)
    if (steady(days)) return (n) => shiftDay(String(last), days[0] * n)
  }
  return null
}

/** `count` isi berikutnya: melanjutkan deretnya, atau mengulang polanya. */
export function continueValues(values: Value[], count: number): Value[] {
  const next = series(values)
  return Array.from({ length: count }, (_, i) =>
    next ? next(i + 1) : values[i % values.length]
  )
}

/** Isi `targets` dengan lanjutan `source`. Keduanya berurutan menjauh. */
export const fillCells = (
  source: Row[],
  targets: Row[],
  columns: Column[]
): CellEdit[] =>
  typedColumns(columns).flatMap((column) => {
    const values = continueValues(
      source.map((row) => getValue(row, column)),
      targets.length
    )
    return targets.flatMap((row, i) => {
      const before = getValue(row, column)
      return sameValue(before, values[i])
        ? []
        : [{ row: row.page.id, column, value: values[i], before }]
    })
  })
