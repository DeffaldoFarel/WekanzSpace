// Hari ditulis "YYYY-MM-DD" dan bulan "YYYY-MM", sama seperti isi sel tanggal.
// Hitungannya memakai UTC supaya pergantian jam musim panas tidak menggesernya.

const DAY = 24 * 60 * 60 * 1000
const parse = (day: string) => new Date(`${day}T00:00:00Z`)
const format = (time: number) => new Date(time).toISOString().slice(0, 10)

/** Hari ini menurut jam perangkat, bukan UTC. */
export function today(now = new Date()): string {
  return format(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()))
}

/** Saat ini sampai menitnya, seperti isi sel tanggal dengan jam. */
export function thisMinute(now = new Date()): string {
  const pad = (part: number) => String(part).padStart(2, "0")
  return `${today(now)}T${pad(now.getHours())}:${pad(now.getMinutes())}`
}

/** 0 = Minggu sampai 6 = Sabtu. */
export const weekdayOf = (day: string) => parse(day).getUTCDay()

export const shiftDay = (day: string, by: number) =>
  format(parse(day).getTime() + by * DAY)

/** Tanggal `date` di bulan ini, atau hari terakhirnya bila bulannya pendek. */
export function dayInMonth(month: string, date: number): string {
  const last = Number(shiftDay(`${shiftMonth(month, 1)}-01`, -1).slice(8))
  return `${month}-${String(Math.min(date, last)).padStart(2, "0")}`
}

export const isDay = (value: unknown): value is string =>
  typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(parse(value).getTime()) &&
  format(parse(value).getTime()) === value

export function shiftMonth(month: string, by: number): string {
  const date = parse(`${month}-01`)
  date.setUTCMonth(date.getUTCMonth() + by)
  return format(date.getTime()).slice(0, 7)
}

/** Minggu-minggu penuh, mulai hari Minggu, yang memuat bulan ini. */
export function monthDays(month: string): string[] {
  const first = parse(`${month}-01`)
  const last = parse(`${shiftMonth(month, 1)}-01`).getTime() - DAY
  const days: string[] = []
  let time = first.getTime() - first.getUTCDay() * DAY
  while (time <= last || days.length % 7 !== 0) {
    days.push(format(time))
    time += DAY
  }
  return days
}

// ── Isi sel tanggal ──────────────────────────────────────────────────────────
// Satu hari "2026-12-24", dengan jam "2026-12-24T09:00", atau rentang keduanya
// yang dipisah garis miring. Jamnya jam dinding: tidak bergeser bila perangkat
// berpindah zona waktu.

export type DateRange = { start: string; end: string | null }

export const dayOf = (moment: string) => moment.slice(0, 10)
export const timeOf = (moment: string) => moment.slice(11)

const isMoment = (text: string) =>
  isDay(dayOf(text)) &&
  (text.length === 10 || /^T([01]\d|2[0-3]):[0-5]\d$/.test(text.slice(10)))

export function parseRange(value: unknown): DateRange | null {
  if (typeof value !== "string") return null
  const [start, end = null, ...rest] = value.split("/")
  const valid =
    rest.length === 0 && isMoment(start) && (end === null || isMoment(end))
  return valid ? { start, end } : null
}

/** Ujung yang terbalik ditukar, dan rentang kosong menjadi satu waktu. */
export function joinRange({ start, end }: DateRange): string {
  if (!end || end === start) return start
  return start < end ? `${start}/${end}` : `${end}/${start}`
}

const toDate = (moment: string) =>
  new Date(`${dayOf(moment)}T${timeOf(moment) || "00:00"}:00Z`)
const dateOnly = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeZone: "UTC",
})
const dateAndTime = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
})

const clock = new Intl.DateTimeFormat("en-US", {
  timeStyle: "short",
  timeZone: "UTC",
})

/** "14:30" menjadi "2:30 PM". */
export const formatTime = (time: string) =>
  clock.format(toDate(`2000-01-01T${time}`))

export function formatRange(value: string): string {
  const range = parseRange(value)
  if (!range) return ""
  const { start, end } = range
  const format = timeOf(start) || (end && timeOf(end)) ? dateAndTime : dateOnly
  return end
    ? format.formatRange(toDate(start), toDate(end))
    : format.format(toDate(start))
}

export const daysBetween = (from: string, to: string) =>
  Math.round((parse(to).getTime() - parse(from).getTime()) / DAY)

/** Geser seluruh rentang; jam dan panjangnya tetap. */
export function shiftRange(value: string, days: number): string {
  const range = parseRange(value)
  if (!range) return value
  const shift = (moment: string) =>
    format(parse(dayOf(moment)).getTime() + days * DAY) + moment.slice(10)
  return joinRange({
    start: shift(range.start),
    end: range.end && shift(range.end),
  })
}

/** Geser satu ujungnya. Ujung itu berhenti di ujung lainnya. */
export function resizeRange(
  value: string,
  edge: "start" | "end",
  days: number
): string {
  const range = parseRange(value)
  if (!range || days === 0) return value
  const { start, end } = range
  const moved = shiftRange((edge === "end" && end) || start, days)
  if (edge === "start") {
    const last = end ?? start
    return joinRange({ start: moved < last ? moved : last, end: last })
  }
  return joinRange({ start, end: moved > start ? moved : start })
}

const MONTHS =
  "jan feb mar apr mei jun jul agu sep okt nov des may aug ags oct dec".split(
    " "
  )
const MONTH_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 5, 8, 8, 10, 12]

function readMoment(text: string): string | null {
  const [, date = "", typedHour, minute, half] =
    text
      .trim()
      .match(
        /^(.*?)(?:(?:[T,\s]|\sat\s)+(\d{1,2})[:.](\d{2})(?:\s*([ap])m)?)?$/i
      ) ?? []
  // Jam 12 pagi adalah 00, jam 12 siang tetap 12.
  const hour =
    half && typedHour
      ? String((Number(typedHour) % 12) + (half.toLowerCase() === "p" ? 12 : 0))
      : typedHour
  const iso = date.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  const short = date.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/)
  const dayFirst = date.match(/^(\d{1,2})\s+([a-z]{3,})\.?,?\s+(\d{4})$/i)
  const monthFirst = date.match(/^([a-z]{3,})\.?\s+(\d{1,2}),?\s+(\d{4})$/i)
  const long = dayFirst
    ? [dayFirst[1], dayFirst[2], dayFirst[3]]
    : monthFirst && [monthFirst[2], monthFirst[1], monthFirst[3]]
  const month = long
    ? MONTH_NUMBERS[MONTHS.indexOf(long[1].slice(0, 3).toLowerCase())]
    : undefined
  // Bulan di depan seperti kebiasaan Inggris, kecuali angkanya tidak mungkin.
  const swapped = short && Number(short[1]) > 12
  const parts = iso
    ? [iso[1], iso[2], iso[3]]
    : short
      ? [short[3], short[swapped ? 2 : 1], short[swapped ? 1 : 2]]
      : long && month
        ? [long[2], String(month), long[0]]
        : null
  if (!parts) return null
  const day = parts.map((part) => part.padStart(2, "0")).join("-")
  const moment = hour ? `${day}T${hour.padStart(2, "0")}:${minute}` : day
  return isMoment(moment) ? moment : null
}

/**
 * Tanggal dari tulisan bebas, misalnya "12/24/2026" atau "Dec 24, 2026 9:00 AM".
 * Bulan di depan hari, kecuali angka pertamanya di atas 12. Rentang ditulis
 * dengan "→".
 */
export function readRange(text: string): string | null {
  const [first, second, ...rest] = text.split("→")
  const start = readMoment(first)
  if (!start || rest.length > 0) return null
  if (second === undefined) return start
  const end = readMoment(second)
  return end && joinRange({ start, end })
}
