import { dayOf, daysBetween, parseRange, shiftRange, timeOf } from "./calendar"
import { getValue, type Column, type Row, type Value, type View } from "./table"

// Baris linimasa yang baru bisa dimulai setelah baris lain selesai. Kaitannya
// relasi biasa ke tabel yang sama, disimpan di baris yang menunggu.

/** Relasi "menunggu" yang dipakai tampilan ini. */
export const dependencyColumn = ({ dependency }: View, columns: Column[]) =>
  columns.find((c) => c.id === dependency?.column && !c.error)

/** ID baris yang ditunggu `row`. */
export const blockersOf = (row: Row, column: Column): string[] => {
  const value = getValue(row, column)
  return Array.isArray(value) ? value.filter((id) => id !== row.page.id) : []
}

/**
 * Berapa hari `after` harus mundur supaya dimulai setelah `before` selesai; 0
 * bila sudah. Tanpa jam, hari terakhir ikut terpakai penuh.
 */
export function delayNeeded(before: Value, after: Value): number {
  const first = parseRange(before)
  const second = parseRange(after)
  if (!first || !second) return 0
  const end = first.end ?? first.start
  const { start } = second
  const days = daysBetween(dayOf(start), dayOf(end))
  const timed = timeOf(end) !== "" && timeOf(start) !== ""
  const sameDay = timed && timeOf(start) >= timeOf(end) ? 0 : 1
  return Math.max(0, days + sameDay)
}

/** Baris yang menunggu tiap baris. */
function waitingFor(rows: Row[], column: Column) {
  const waiting = new Map<string, Row[]>()
  for (const row of rows) {
    for (const id of blockersOf(row, column)) {
      waiting.set(id, [...(waiting.get(id) ?? []), row])
    }
  }
  return waiting
}

/** Apakah `row` akhirnya menunggu dirinya sendiri bila menunggu `blocker`. */
export function wouldLoop(
  rows: Row[],
  column: Column,
  row: string,
  blocker: string
): boolean {
  const waiting = waitingFor(rows, column)
  const seen = new Set<string>()
  const reaches = (id: string): boolean => {
    if (id === blocker) return true
    if (seen.has(id)) return false
    seen.add(id)
    return (waiting.get(id) ?? []).some((next) => reaches(next.page.id))
  }
  return reaches(row)
}

/**
 * Tanggal baru untuk semua yang menunggu `moved` setelah isinya menjadi
 * `value`. Hanya yang terlalu awal yang digeser, sejauh yang diperlukan.
 */
export function pushLater(
  rows: Row[],
  date: Column,
  dependency: Column,
  moved: string,
  value: Value
): [row: string, value: string][] {
  const waiting = waitingFor(rows, dependency)
  // Yang ditunggu selalu dihitung sebelum yang menunggunya. Kaitan yang
  // melingkar diputus di baris yang pertama kali bertemu lagi.
  const order: Row[] = []
  const seen = new Set([moved])
  const visit = (id: string) => {
    for (const row of waiting.get(id) ?? []) {
      if (seen.has(row.page.id)) continue
      seen.add(row.page.id)
      visit(row.page.id)
      order.unshift(row)
    }
  }
  visit(moved)

  const byId = new Map(rows.map((row) => [row.page.id, row]))
  const dates = new Map<string, Value>([[moved, value]])
  const dateOf = (id: string) => {
    const row = byId.get(id)
    return dates.get(id) ?? (row ? getValue(row, date) : null)
  }
  const done = new Set([moved])
  return order.flatMap((row): [string, string][] => {
    const { id } = row.page
    done.add(id)
    const current = getValue(row, date)
    if (current === null) return []
    const delay = Math.max(
      ...blockersOf(row, dependency)
        // Yang tidak ikut bergeser bukan urusan perpindahan ini.
        .filter((blocker) => done.has(blocker) && dates.has(blocker))
        .map((blocker) => delayNeeded(dateOf(blocker), current)),
      0
    )
    if (delay === 0) return []
    const next = shiftRange(String(current), delay)
    dates.set(id, next)
    return [[id, next]]
  })
}
