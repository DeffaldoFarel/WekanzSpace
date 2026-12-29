import {
  dayInMonth,
  dayOf,
  daysBetween,
  parseRange,
  shiftDay,
  shiftMonth,
  shiftRange,
  timeOf,
  weekdayOf,
} from "./calendar"
import type { Formula } from "./formula"
import type { Page } from "./page-tree"
import {
  allFilters,
  assignableColumns,
  filterTest,
  formatValue,
  getValue,
  isComplete,
  newFilter,
  newId,
  operatorsFor,
  textReader,
  type Assignment,
  type Column,
  type Repeat,
  type Row,
  type Rule,
  type Step,
  type Value,
  type Values,
} from "./table"

// ── Tombol dan aturan ────────────────────────────────────────────────────────

/** Nama baris ikut di `values`, dengan ID kolomnya. */
const rowOf = (values: Values): Row => ({
  page: { title: values.title ?? null } as Page,
  values,
})

/** Yang bisa diisi langkah tombol: juga nama barisnya, di urutan pertama. */
export const fillableColumns = (columns: Column[]) => {
  const assignable = assignableColumns(columns)
  return columns.filter((c) => c.type === "title" || assignable.includes(c))
}

/**
 * Hasil rumus untuk mengisi `column`; undefined bila tidak bisa dihitung.
 * `values` adalah isi barisnya beserta yang sudah diisi sebelumnya.
 */
export type Calculate = (
  column: Column,
  formula: string,
  values: Values
) => Value | undefined

/** Apakah hasil rumus berjenis `result` bisa mengisi kolom ini? */
export function acceptsResult({ type }: Column, result: Formula["type"]) {
  switch (type) {
    case "number":
    case "date":
    case "checkbox":
      return type === result
    case "select":
    case "multi":
      return result === "text" || result === "number"
    default:
      return true
  }
}

/** Hasil rumus sebagai isi `column`; pilihan dikenali dari namanya. */
export function resultValue(
  column: Column,
  value: Value,
  result: Formula["type"],
  format?: Formula["format"]
): Value | undefined {
  if (!acceptsResult(column, result)) return undefined
  if (value === null) return column.type === "checkbox" ? false : null
  if (column.type === result) return value
  const text = formatValue({ id: "", name: "", type: result, format }, value)
  if (column.type !== "select" && column.type !== "multi") return text
  // Nama yang tidak dikenal tidak boleh mengosongkan selnya.
  return textReader(column, true).read(text).value ?? undefined
}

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
  today: string,
  calculate?: Calculate
): Values {
  const result: Values = {}
  const fillable = fillableColumns(columns)
  for (const { column: id, kind, value } of assignments) {
    const column = fillable.find((c) => c.id === id)
    if (!column) continue
    if (kind === "formula") {
      const found = calculate?.(column, String(value), {
        ...values,
        ...result,
      })
      if (found !== undefined) result[id] = found
    } else if (kind === "today") {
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

/**
 * Isi baris baru: `given` ditambah isi awal kolom yang tidak disebut di sana.
 * Rumus dihitung terakhir, supaya bisa membaca isi awal kolom lainnya.
 */
export function initialValues(
  columns: Column[],
  today: string,
  given: Values = {},
  calculate?: Calculate
): Values {
  const initials = columns.flatMap(({ id, initial }): Assignment[] =>
    initial && !(id in given) ? [{ column: id, ...initial }] : []
  )
  const isFormula = ({ kind }: Assignment) => kind === "formula"
  const plain = assign(
    initials.filter((a) => !isFormula(a)),
    columns,
    given,
    today
  )
  const known = { ...plain, ...given }
  return {
    ...known,
    ...assign(initials.filter(isFormula), columns, known, today, calculate),
  }
}

/** Syaratnya lengkap, dan masih cocok dengan jenis kolomnya. */
export function isRuleActive({ on, when }: Rule, columns: Column[]): boolean {
  const filters = allFilters([when])
  const usable = assignableColumns(columns)
  return (
    (filters.length > 0 || on === "add") &&
    filters.every((f) => f.formula === undefined && isComplete(f, usable))
  )
}

/** Tanda di isi baris bahwa aturan itu sudah berjalan di sana. */
export const ranKey = (rule: string) => `ran:${rule}`
export const isRanKey = (key: string) => key.startsWith("ran:")
/** Langkahnya hanya boleh berjalan sekali di tiap baris. */
export const runsOnce = ({ on, steps, again }: Rule) =>
  on !== "add" && !again && Boolean(steps?.length)

export const newRule = (id: string, column: Column): Rule => ({
  id,
  when: { ...newFilter(column), operator: operatorsFor(column)[0][0] },
  then: [],
})
export const newAddRule = (id: string): Rule => ({
  id,
  on: "add",
  when: { id: newId(), match: "all", filters: [] },
  then: [],
})

/** Semua yang dikerjakan sebuah aturan, seperti langkah-langkah tombol. */
export const ruleSteps = ({ then, steps = [] }: Rule): Step[] =>
  then.length > 0 ? [{ kind: "fill", values: then }, ...steps] : steps

/**
 * Isian di awal disimpan bersama perubahan barisnya. Judul baris tersimpan di
 * halamannya, jadi mengisinya selalu langkah tersendiri.
 */
export function splitSteps(
  all: Step[],
  columns: Column[]
): Pick<Rule, "then" | "steps"> {
  const [first, ...rest] = all
  const own = new Set(assignableColumns(columns).map(({ id }) => id))
  const together =
    first?.kind === "fill" && first.values.every((v) => own.has(v.column))
  const steps = together ? rest : all
  return {
    then: together ? first.values : [],
    ...(steps.length > 0 && { steps }),
  }
}

/**
 * Perubahan `patch` ditambah semua yang diisi oleh aturan. Sebuah aturan
 * berjalan saat syaratnya baru terpenuhi, dan boleh memicu aturan lain, tetapi
 * masing-masing paling banyak sekali. `fired` adalah yang langkah-langkahnya
 * masih harus dijalankan setelah barisnya tersimpan.
 */
export function applyRules(
  rules: Rule[],
  columns: Column[],
  before: Values,
  patch: Values,
  today: string,
  calculate?: Calculate,
  isNew = false
): { values: Values; fired: Rule[] } {
  let result = patch
  const fired: Rule[] = []
  const test = ({ when }: Rule, values: Values) =>
    filterTest(when, columns, undefined, today)?.(rowOf(values)) ?? true
  let waiting = rules.filter(
    (rule) =>
      isRuleActive(rule, columns) &&
      (isNew || rule.on !== "add") &&
      !(runsOnce(rule) && before[ranKey(rule.id)])
  )
  for (;;) {
    const after = { ...before, ...result }
    const rule = waiting.find((rule) =>
      rule.on === "add"
        ? test(rule, after)
        : allFilters([rule.when]).some(({ column }) => column in result) &&
          test(rule, after) &&
          !test(rule, before)
    )
    if (!rule) return { values: result, fired }
    waiting = waiting.filter((other) => other !== rule)
    result = {
      ...result,
      ...assign(rule.then, columns, after, today, calculate),
      ...(runsOnce(rule) && { [ranKey(rule.id)]: true }),
    }
    if (rule.steps?.length) fired.push(rule)
  }
}

// ── Baris berulang ───────────────────────────────────────────────────────────

type Days = Pick<Repeat, "every" | "days" | "interval" | "from">
export function occursOn(repeat: Days, day: string): boolean {
  const { interval = 1, from } = repeat
  if (from && day < from) return false
  return (
    isListed(repeat, day) &&
    (interval === 1 ||
      !from ||
      distance(repeat.every, from, day) % interval === 0)
  )
}

/** Harinya cocok, tanpa melihat jaraknya. */
function isListed({ every, days, from }: Days, day: string): boolean {
  switch (every) {
    case "day":
      return true
    case "week":
      return days.includes(weekdayOf(day))
    case "month":
      return days.some((date) => dayInMonth(day.slice(0, 7), date) === day)
    case "year": {
      if (!from) return false
      const month = `${day.slice(0, 5)}${from.slice(5, 7)}`
      return dayInMonth(month, Number(from.slice(8))) === day
    }
  }
}

/** Berapa hari, minggu (mulai Senin), bulan, atau tahun di antaranya. */
function distance(every: Repeat["every"], from: string, to: string): number {
  if (every === "day") return daysBetween(from, to)
  if (every === "week") {
    const monday = (day: string) => shiftDay(day, -((weekdayOf(day) + 6) % 7))
    return daysBetween(monday(from), monday(to)) / 7
  }
  const years = Number(to.slice(0, 4)) - Number(from.slice(0, 4))
  if (every === "year") return years
  return years * 12 + Number(to.slice(5, 7)) - Number(from.slice(5, 7))
}

export const MAX_INTERVAL = 99

/** Hari mulai untuk formulirnya; jadwal lama belum menyimpannya. */
export function startOfRepeat({ every, days, from }: Days, today: string) {
  if (from || every !== "month") return from ?? today
  // Bulan pendek tidak punya tanggal 31, jadi mundur ke yang punya.
  for (let back = 0; ; back--) {
    const day = dayInMonth(shiftMonth(today.slice(0, 7), back), days[0])
    if (Number(day.slice(8)) === days[0] || back === -2) return day
  }
}

/** Sebanyak ini hari pasti memuat satu kali jadwalnya. */
const PERIOD = { day: 1, week: 7, month: 31, year: 366 }
const longest = ({ every, interval = 1 }: Days) =>
  // Satu putaran lagi bila hari pertamanya sudah lewat di putaran ini.
  PERIOD[every] * (interval + 1)

/**
 * Hari yang barisnya perlu dibuat sekarang. Bila aplikasi lama tidak dibuka,
 * hanya yang paling akhir, supaya tabelnya tidak dibanjiri baris lama.
 */
export function dueDay(repeat: Repeat, today: string): string | null {
  const { last, from = "" } = repeat
  for (let back = 0; back <= longest(repeat); back++) {
    const day = shiftDay(today, -back)
    if (day <= last || day < from) return null
    if (occursOn(repeat, day)) return day
  }
  return null
}

export function nextDay(
  repeat: Omit<Repeat, "template">,
  today: string
): string | null {
  const { last, from = "" } = repeat
  const first = from > today ? from : today
  for (let ahead = 0; ahead <= longest(repeat); ahead++) {
    const day = shiftDay(first, ahead)
    if (day > last && occursOn(repeat, day)) return day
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

const dayOfYear = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
})

export function describeRepeat(repeat: Days): string {
  const { every, days, interval = 1, from } = repeat
  const spaced = interval > 1 && `Every ${interval} ${every}s`
  if (every === "day") return spaced || "Every day"
  if (every === "month") {
    return `${spaced || "Monthly"} on day ${days[0]}`
  }
  if (every === "year") {
    const on = from ? ` on ${dayOfYear.format(new Date(from))}` : ""
    return `${spaced || "Yearly"}${on}`
  }
  // Minggu ditulis paling akhir, seperti di kalender kerja.
  const sorted = [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))
  const names = list.format(sorted.map((day) => WEEKDAYS[day]))
  return spaced ? `${spaced} on ${names}` : `Every ${names}`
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
