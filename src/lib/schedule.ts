import { describeRepeat, dueDay, occursOn } from "./automation"
import { dayOf, formatTime, shiftDay, timeOf } from "./calendar"
import type { PageHost } from "./buttons"
import type { Automations, Schedule } from "./table"

// Jadwal menjalankan langkah-langkah seperti tombol, tetapi di server: lihat
// mcp/scheduler.ts. Semua waktunya jam dinding di zona waktu pemiliknya.

/** Lebih dari ini pasti sudah melewati satu kali jadwal bulanan. */
const LONGEST = 31

const startOfHour = (moment: string) => `${moment.slice(0, 13)}:00`
function nextHour(moment: string) {
  const hour = Number(timeOf(moment).slice(0, 2)) + 1
  return hour === 24
    ? `${shiftDay(dayOf(moment), 1)}T00:00`
    : `${dayOf(moment)}T${String(hour).padStart(2, "0")}:00`
}

/**
 * Waktu yang harus dijalankan sekarang. Bila servernya sempat mati, yang
 * terlewat dijalankan sekali saja, yaitu yang paling akhir.
 */
export function dueMoment(
  { every, days, time, last, off }: Schedule,
  now: string,
  /** Sejak kapan jadwal dinyalakan; yang sebelumnya tidak disusul. */
  since = ""
): string | null {
  if (off) return null
  const after = last > since ? last : since
  const fresh = (moment: string) => (moment > after ? moment : null)
  if (every === "hour") return fresh(startOfHour(now))
  for (let back = 0; back <= LONGEST; back++) {
    const day = shiftDay(dayOf(now), -back)
    const moment = `${day}T${time}`
    if (moment <= now && occursOn({ every, days }, day)) return fresh(moment)
  }
  return null
}

export function nextMoment(
  { every, days, time }: Pick<Schedule, "every" | "days" | "time">,
  now: string
): string | null {
  if (every === "hour") return nextHour(now)
  for (let ahead = 0; ahead <= LONGEST; ahead++) {
    const day = shiftDay(dayOf(now), ahead)
    const moment = `${day}T${time}`
    if (moment > now && occursOn({ every, days }, day)) return moment
  }
  return null
}

export const describeSchedule = ({
  every,
  days,
  time,
}: Pick<Schedule, "every" | "days" | "time">) =>
  every === "hour"
    ? "Every hour"
    : `${describeRepeat({ every, days })} at ${formatTime(time)}`

type Source = { id: string; automations?: Automations | null }
export type Job = { table: string; schedule: Schedule; moment: string }

/** Jadwal yang sudah waktunya di semua tabel, yang lebih awal lebih dulu. */
export const dueJobs = (tables: Source[], now: string, since: string): Job[] =>
  tables
    .flatMap(({ id: table, automations }) =>
      (automations?.schedules ?? []).flatMap((schedule) => {
        const moment = dueMoment(schedule, now, since)
        return moment ? [{ table, schedule, moment }] : []
      })
    )
    .sort((a, b) => (a.moment < b.moment ? -1 : a.moment > b.moment ? 1 : 0))

/** Template berulang yang barisnya sudah waktunya dibuat, beserta harinya. */
export const dueRepeats = (tables: Source[], today: string): string[] =>
  tables.flatMap(({ automations }) =>
    (automations?.repeats ?? []).flatMap((repeat) => {
      const day = dueDay(repeat, today)
      return day ? [`${repeat.template} ${day}`] : []
    })
  )

/** Jadwal tidak berdiri di halaman mana pun. */
export const NOWHERE: PageHost = {
  buttons: () => [],
  controls: () => [],
  setControl: () => {},
}
