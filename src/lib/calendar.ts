// Hari ditulis "YYYY-MM-DD" dan bulan "YYYY-MM", sama seperti isi sel tanggal.
// Hitungannya memakai UTC supaya pergantian jam musim panas tidak menggesernya.

const DAY = 24 * 60 * 60 * 1000
const parse = (day: string) => new Date(`${day}T00:00:00Z`)
const format = (time: number) => new Date(time).toISOString().slice(0, 10)

/** Hari ini menurut jam perangkat, bukan UTC. */
export function today(now = new Date()): string {
  return format(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()))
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
