import {
  dayInMonth,
  dayOf,
  daysBetween,
  parseRange,
  shiftDay,
  shiftRange,
  timeOf,
  weekdayOf,
} from "./calendar"
import type { Page } from "./page-tree"
import {
  assignableColumns,
  getValue,
  isActive,
  matches,
  newFilter,
  operatorsFor,
  type Assignment,
  type Column,
  type Repeat,
  type Row,
  type Rule,
  type Value,
  type Values,
} from "./table"

// ── Tombol dan aturan ────────────────────────────────────────────────────────

/** Isian dan aturan tidak pernah membaca halaman barisnya. */
const rowOf = (values: Values): Row => ({ page: {} as Page, values })

/** Isian awal yang masuk akal untuk kolom ini. */
export function newAssignment(column: Column): Assignment {
  const set = (value: Value): Assignment => ({
    column: column.id,
    kind: "set",
    value,
  })
  // Pilihan paling akhir biasanya tahap terakhirnya, misalnya Selesai.
  const last = column.options?.at(-1)?.id
  switch (column.type) {
    case "date":
      return { column: column.id, kind: "today", value: 0 }
    case "checkbox":
      return set(true)
    case "select":
      return set(last ?? null)
    case "multi":
      return set(last ? [last] : null)
    default:
      return set(null)
  }
}

/** Kolom yang berubah setelah `assignments` dijalankan pada `values`. */
export function assign(
  assignments: Assignment[],
  columns: Column[],
  values: Values,
  today: string
): Values {
  const result: Values = {}
  const assignable = assignableColumns(columns)
  for (const { column: id, kind, value } of assignments) {
    const column = assignable.find((c) => c.id === id)
    if (!column) continue
    if (kind === "today") {
      if (column.type !== "date") continue
      result[id] = shiftDay(today, Number(value) || 0)
    } else if (kind === "add") {
      if (column.type !== "number" || typeof value !== "number") continue
      const current = getValue(rowOf({ ...values, ...result }), column)
      result[id] = (typeof current === "number" ? current : 0) + value
    } else {
      // Isian ditulis sebelum kolomnya berganti antara satu dan banyak pilihan.
      const wanted =
        column.type === "multi" && typeof value === "string"
          ? [value]
          : column.type === "select" && Array.isArray(value)
            ? value[0]
            : value
      // Pilihan yang sudah dihapus tidak boleh mengosongkan selnya.
      const valid = getValue(rowOf({ [id]: wanted }), column)
      if (valid === null && value !== null) continue
      result[id] = valid
    }
  }
  return result
}

/** Isi awal baris baru menurut pengaturan tiap kolomnya. */
export const initialValues = (columns: Column[], today: string): Values =>
  assign(
    columns.flatMap(({ id, initial }) =>
      initial ? [{ column: id, ...initial }] : []
    ),
    columns,
    {},
    today
  )

/** Syaratnya lengkap, dan masih cocok dengan jenis kolomnya. */
export function isRuleActive({ when }: Rule, columns: Column[]): boolean {
  const column = assignableColumns(columns).find((c) => c.id === when.column)
  return (
    column !== undefined &&
    operatorsFor(column).some(([operator]) => operator === when.operator) &&
    isActive(when, columns)
  )
}

export const newRule = (id: string, column: Column): Rule => ({
  id,
  when: { ...newFilter(column), operator: operatorsFor(column)[0][0] },
  then: [],
})

/**
 * Perubahan `patch` ditambah semua yang diisi oleh aturan. Sebuah aturan
 * berjalan saat syaratnya baru terpenuhi, dan boleh memicu aturan lain, tetapi
 * masing-masing paling banyak sekali.
 */
export function applyRules(
  rules: Rule[],
  columns: Column[],
  before: Values,
  patch: Values,
  today: string
): Values {
  let result = patch
  let waiting = rules.filter((rule) => isRuleActive(rule, columns))
  for (;;) {
    const after = { ...before, ...result }
    const rule = waiting.find(({ when }) => {
      if (!(when.column in result)) return false
      const column = columns.find((c) => c.id === when.column)!
      return (
        matches(rowOf(after), when, column) &&
        !matches(rowOf(before), when, column)
      )
    })
    if (!rule) return result
    waiting = waiting.filter((other) => other !== rule)
    result = { ...result, ...assign(rule.then, columns, after, today) }
  }
}

// ── Baris berulang ───────────────────────────────────────────────────────────

function occursOn({ every, days }: Repeat, day: string): boolean {
  if (every === "day") return true
  if (every === "week") return days.includes(weekdayOf(day))
  return days.some((date) => dayInMonth(day.slice(0, 7), date) === day)
}

/** Lebih dari ini pasti sudah melewati satu kali jadwal bulanan. */
const LONGEST = 31

/**
 * Hari yang barisnya perlu dibuat sekarang. Bila aplikasi lama tidak dibuka,
 * hanya yang paling akhir, supaya tabelnya tidak dibanjiri baris lama.
 */
export function dueDay(repeat: Repeat, today: string): string | null {
  for (let back = 0; back <= LONGEST; back++) {
    const day = shiftDay(today, -back)
    if (day <= repeat.last) return null
    if (occursOn(repeat, day)) return day
  }
  return null
}

export function nextDay(repeat: Repeat, today: string): string | null {
  for (let ahead = 0; ahead <= LONGEST; ahead++) {
    const day = shiftDay(today, ahead)
    if (day > repeat.last && occursOn(repeat, day)) return day
  }
  return null
}

export const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
]
const list = new Intl.ListFormat("en-US")

export function describeRepeat({ every, days }: Repeat): string {
  if (every === "day") return "Every day"
  if (every === "month") return `Monthly on day ${days[0]}`
  // Minggu ditulis paling akhir, seperti di kalender kerja.
  const sorted = [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))
  return `Every ${list.format(sorted.map((day) => WEEKDAYS[day]))}`
}

/** ID baris untuk satu hari. Dua perangkat tidak bisa membuatnya dua kali. */
export const repeatId = (template: string, day: string) =>
  `${template}-${day.replaceAll("-", "")}`

// ── Pengingat ────────────────────────────────────────────────────────────────

/** Tanda di isi baris bahwa pengingat untuk tanggal ini sudah dilihat. */
export const seenKey = (column: string) => `seen:${column}`

/** Tanggal yang sudah lewat lebih lama dari ini tidak lagi diingatkan. */
const FORGET_AFTER = 30

/** Pilihan berapa hari sebelumnya, untuk kolom tanggal dan tanggal di tulisan. */
export const REMINDER_DAYS: [number, string][] = [
  [0, "On the day"],
  [1, "1 day before"],
  [3, "3 days before"],
  [7, "1 week before"],
]

/**
 * Sejak kapan tanggal ini perlu diingatkan, atau null bila belum waktunya atau
 * sudah lama lewat. `now` berbentuk "2026-12-24T09:00".
 */
export function dueState(
  value: unknown,
  days: number,
  now: string
): { from: string; late: boolean } | null {
  const range = parseRange(value)
  if (!range) return null
  const today = dayOf(now)
  const { start } = range
  const from = shiftRange(start, -days)
  if (!hasCome(from, now)) return null
  if (daysBetween(dayOf(start), today) > FORGET_AFTER) return null
  return { from, late: start < (timeOf(start) ? now : today) }
}

/** Apakah hari atau jam `moment` sudah tiba? */
export const hasCome = (moment: string, now: string) =>
  moment <= (timeOf(moment) ? now : dayOf(now))

export type DueReminder = {
  page: Page
  column: Column
  value: string
  /** Sejak kapan diingatkan. */
  from: string
  late: boolean
}

const contains = (value: Value, wanted: Value) =>
  Array.isArray(value) ? value.includes(String(wanted)) : value === wanted

/** Pengingat kolom tanggal yang waktunya sudah tiba. */
export function dueReminders(
  columns: Column[],
  rows: Row[],
  now: string
): DueReminder[] {
  return columns.flatMap((column) => {
    const { reminder } = column
    if (!reminder || column.type !== "date") return []
    const unless = columns.find((c) => c.id === reminder.unless?.column)
    return rows.flatMap((row): DueReminder[] => {
      const value = getValue(row, column)
      const due = dueState(value, reminder.days, now)
      if (!due || row.values[seenKey(column.id)] === value) return []
      if (unless && contains(getValue(row, unless), reminder.unless!.value)) {
        return []
      }
      return [{ page: row.page, column, value: String(value), ...due }]
    })
  })
}
