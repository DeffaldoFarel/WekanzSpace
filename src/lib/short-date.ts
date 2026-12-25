import { today } from "./calendar"

const sameYear = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
})
const otherYear = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
})

/** Tanggal singkat untuk daftar: Today, Yesterday, Dec 20, Dec 20, 2025. */
export function shortDate(time: string, now = new Date()): string {
  const date = new Date(time)
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (today(date) === today(now)) return "Today"
  if (today(date) === today(yesterday)) return "Yesterday"
  const format = date.getFullYear() === now.getFullYear() ? sameYear : otherYear
  return format.format(date)
}
