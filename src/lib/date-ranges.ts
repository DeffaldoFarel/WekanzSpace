import {
  formatRange,
  parseRange,
  shiftDay,
  shiftMonth,
  today,
  weekdayOf,
} from "./calendar"

// Rentang tanggal yang disebut dengan namanya, misalnya "last-7". Dipakai
// kontrol, filter tabel, dan rumus.

const lastDays = (days: number) => (now: string) =>
  [shiftDay(now, 1 - days), now] as const
const nextDays = (days: number) => (now: string) =>
  [now, shiftDay(now, days - 1)] as const
const oneDay = (by: number) => (now: string) =>
  [shiftDay(now, by), shiftDay(now, by)] as const
const week = (by: number) => (now: string) => {
  const start = shiftDay(now, by * 7 - weekdayOf(now))
  return [start, shiftDay(start, 6)] as const
}
const month = (by: number) => (now: string) => {
  const first = shiftMonth(now.slice(0, 7), by)
  return [`${first}-01`, shiftDay(`${shiftMonth(first, 1)}-01`, -1)] as const
}
const year = (by: number) => (now: string) => {
  const wanted = Number(now.slice(0, 4)) + by
  return [`${wanted}-01-01`, `${wanted}-12-31`] as const
}
type Preset = [
  id: string,
  label: string,
  range: (now: string) => readonly [start: string, end: string],
]
/** Rentang yang ikut bergeser bersama hari ini. */
export const DATE_RANGES: [group: string, presets: Preset[]][] = [
  [
    "Present",
    [
      ["today", "Today", oneDay(0)],
      ["this-week", "This week", week(0)],
      ["this-month", "This month", month(0)],
      ["this-year", "This year", year(0)],
      [
        "month-to-date",
        "Month to date",
        (now) => [`${now.slice(0, 7)}-01`, now],
      ],
      [
        "year-to-date",
        "Year to date",
        (now) => [`${now.slice(0, 4)}-01-01`, now],
      ],
    ],
  ],
  [
    "Past",
    [
      ["yesterday", "Yesterday", oneDay(-1)],
      ["last-7", "Last 7 days", lastDays(7)],
      ["last-30", "Last 30 days", lastDays(30)],
      ["last-90", "Last 90 days", lastDays(90)],
      ["last-365", "Last 365 days", lastDays(365)],
      ["last-week", "Last week", week(-1)],
      ["last-month", "Last month", month(-1)],
      ["last-year", "Last year", year(-1)],
    ],
  ],
  [
    "Future",
    [
      ["tomorrow", "Tomorrow", oneDay(1)],
      ["next-7", "Next 7 days", nextDays(7)],
      ["next-30", "Next 30 days", nextDays(30)],
      ["next-week", "Next week", week(1)],
      ["next-month", "Next month", month(1)],
      ["next-year", "Next year", year(1)],
    ],
  ],
]
const presets = new Map(
  DATE_RANGES.flatMap(([, list]) => list.map((preset) => [preset[0], preset]))
)

/** "2026-12-20/2026-12-26" untuk rentang relatif maupun yang tetap. */
export function resolveRange(value: string, now = today()): string | null {
  const preset = presets.get(value)
  if (preset) {
    const [start, end] = preset[2](now)
    return start === end ? start : `${start}/${end}`
  }
  return parseRange(value) ? value : null
}

/** "Last 7 days", atau tanggalnya bila rentangnya tetap. */
export const rangeLabel = (value: string) =>
  rangeName(value) ?? formatRange(value)

/** "Last 7 days" untuk rentang relatif saja. */
export const rangeName = (id: string) => presets.get(id)?.[1]

/** ID rentang relatif dari sebutannya: "Last 7 days" maupun "last-7". */
export function findRange(name: string): string | undefined {
  const wanted = name.trim().toLowerCase()
  if (presets.has(wanted)) return wanted
  for (const [id, label] of presets.values()) {
    if (label.toLowerCase() === wanted) return id
  }
}

/** Semua ID rentang relatif. */
export const RANGE_IDS = [...presets.keys()]
