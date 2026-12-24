import { dueState } from "./automation"
import { DATE } from "./blocks"
import { blocksToText } from "./block-text"
import {
  dayOf,
  formatRange,
  parseRange,
  readRange,
  shiftDay,
  timeOf,
  weekdayOf,
} from "./calendar"
import type { Blocks } from "./documents"
import type { Page } from "./page-tree"

/** Tanggal di tengah tulisan yang minta diingatkan. */
export type TextReminder = {
  /** ID blok tempatnya berada. */
  block: string
  date: string
  /** Berapa hari sebelumnya. */
  days: number
  text: string
  seen?: boolean
}

type Node = Record<string, unknown>

/** Semua pengingat di isi halaman, masing-masing sekali. */
export function findReminders(blocks: Blocks): TextReminder[] {
  const found = new Map<string, TextReminder>()
  const inline = (value: unknown, block: Node) => {
    if (Array.isArray(value)) return value.forEach((v) => inline(v, block))
    if (typeof value !== "object" || value === null) return
    const node = value as Node
    const props = (node.props ?? {}) as Node
    if (node.type !== DATE) {
      return Object.values(node).forEach((v) => inline(v, block))
    }
    const { date, remind } = props
    if (!remind || !parseRange(date)) return
    const reminder = {
      block: String(block.id),
      date: String(date),
      days: Number(remind),
      // Tanggalnya sendiri sudah tampil di daftar pengingat.
      text: blocksToText([
        { content: withoutDates(block.content), props: {}, children: [] },
      ])
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 200),
    }
    found.set(keyOf(reminder), reminder)
  }
  const visit = (list: unknown) => {
    for (const block of (list ?? []) as Node[]) {
      inline(block.content, block)
      visit(block.children)
    }
  }
  visit(blocks)
  return [...found.values()]
}

const withoutDates = (value: unknown): unknown =>
  Array.isArray(value)
    ? value
        .filter((item) => (item as Node | null)?.type !== DATE)
        .map(withoutDates)
    : typeof value === "object" && value !== null
      ? Object.fromEntries(
          Object.entries(value).map(([key, item]) => [key, withoutDates(item)])
        )
      : value

const keyOf = ({ block, date, days }: TextReminder) =>
  `${block}/${date}/${days}`

/**
 * Pengingat yang harus disimpan setelah isi halaman berubah, atau undefined
 * bila tidak ada yang berbeda. Yang sudah ditandai selesai tetap begitu.
 */
export function mergeReminders(
  stored: TextReminder[] | null | undefined,
  blocks: Blocks
): TextReminder[] | undefined {
  const before = stored ?? []
  const seen = new Set(before.filter((r) => r.seen).map(keyOf))
  const after = findReminders(blocks).map((reminder) =>
    seen.has(keyOf(reminder)) ? { ...reminder, seen: true } : reminder
  )
  const same =
    before.length === after.length &&
    before.every((r, i) => {
      const next = after[i]
      return (
        keyOf(r) === keyOf(next) &&
        r.text === next.text &&
        Boolean(r.seen) === Boolean(next.seen)
      )
    })
  return same ? undefined : after
}

export type DueTextReminder = {
  page: Page
  reminder: TextReminder
  from: string
  late: boolean
}

/** Pengingat dalam tulisan yang waktunya sudah tiba. */
export const dueTextReminders = (
  pages: Page[],
  now: string
): DueTextReminder[] =>
  pages.flatMap((page) =>
    (page.reminders ?? []).flatMap((reminder) => {
      if (reminder.seen) return []
      const due = dueState(reminder.date, reminder.days, now)
      return due ? [{ page, reminder, ...due }] : []
    })
  )

/** Tandai selesai; tanggalnya di dalam tulisan tidak berubah. */
export const markSeen = (
  reminders: TextReminder[] | null | undefined,
  done: TextReminder
): TextReminder[] =>
  (reminders ?? []).map((reminder) =>
    keyOf(reminder) === keyOf(done) ? { ...reminder, seen: true } : reminder
  )

// ── Menulis tanggal ──────────────────────────────────────────────────────────

/** "Besok 09.00" untuk hari yang dekat, selain itu tanggal lengkapnya. */
export function friendlyDate(value: string, today: string): string {
  const range = parseRange(value)
  if (!range) return "Tanggal"
  const near = new Map([
    [shiftDay(today, -1), "Kemarin"],
    [today, "Hari ini"],
    [shiftDay(today, 1), "Besok"],
  ])
  const name = near.get(dayOf(range.start))
  if (!name || range.end) return formatRange(value)
  const time = timeOf(range.start).replace(":", ".")
  return time ? `${name} ${time}` : name
}

export type DateSuggestion = { title: string; date: string; remind: string }

const DAYS = ["minggu", "senin", "selasa", "rabu", "kamis", "jumat", "sabtu"]

/** Nama hari yang dikenali beserta tanggalnya, dihitung dari `today`. */
function namedDays(today: string): [string, string][] {
  const next = (weekday: number) =>
    shiftDay(today, ((weekday - weekdayOf(today) + 6) % 7) + 1)
  return [
    ["hari ini", today],
    ["besok", shiftDay(today, 1)],
    ["lusa", shiftDay(today, 2)],
    ["kemarin", shiftDay(today, -1)],
    ["minggu depan", shiftDay(today, 7)],
    ...DAYS.map((name, index): [string, string] => [name, next(index)]),
  ]
}

const MORNING = "T09:00"

const capital = (text: string) => text[0].toUpperCase() + text.slice(1)

/**
 * Tanggal yang cocok dengan ketikan setelah "@", misalnya "bes", "senin 14.30",
 * "24 Des", atau "ingatkan lusa".
 */
export function suggestDates(query: string, now: string): DateSuggestion[] {
  const today = dayOf(now)
  const text = query.trim().toLowerCase()
  if (!text) {
    return [
      { title: "Hari ini", date: today, remind: "" },
      { title: "Besok", date: shiftDay(today, 1), remind: "" },
      remindAt("besok", shiftDay(today, 1)),
    ]
  }
  // Pengingat ditawarkan sejak huruf ketiganya.
  const [first, ...rest] = text.split(/\s+/)
  const reminding = first.length >= 3 && "ingatkan".startsWith(first)
  const wanted = reminding ? rest.join(" ") : text

  const [, words = "", hour, minute = "00"] =
    wanted.match(
      /^(.*?)(?:\s+(?:jam\s+|pukul\s+)?(\d{1,2})(?:[.:](\d{2}))?)?$/
    ) ?? []
  const time =
    hour && Number(hour) < 24 && Number(minute) < 60
      ? `T${hour.padStart(2, "0")}:${minute}`
      : ""
  const plain = hour && !time ? wanted : words

  const named = namedDays(today)
    .filter(([name]) => name.startsWith(plain) && (reminding || plain))
    // Mengingatkan yang sudah lewat tidak ada gunanya.
    .filter(([, day]) => !reminding || day + (time || MORNING) > now)
    .slice(0, reminding ? 3 : 4)
  const year = today.slice(0, 4)
  const exact =
    readRange(wanted) ??
    readRange(`${wanted} ${year}`) ??
    readRange(`${wanted}/${year}`)

  const found = exact
    ? [{ title: formatRange(exact), date: exact }]
    : named.map(([name, day]) => ({
        title: capital(name) + (time && ` ${time.slice(1).replace(":", ".")}`),
        date: day + time,
      }))
  return found.map(({ title, date }) =>
    reminding ? remindAt(title, date) : { title, date, remind: "" }
  )
}

/** Pengingat tanpa jam jatuh pada jam sembilan pagi. */
function remindAt(title: string, date: string): DateSuggestion {
  const timed = timeOf(parseRange(date)!.start) ? date : date + MORNING
  const clock = timed === date ? "" : " 09.00"
  return {
    title: `Ingatkan ${title[0].toLowerCase()}${title.slice(1)}${clock}`,
    date: timed,
    remind: "0",
  }
}
