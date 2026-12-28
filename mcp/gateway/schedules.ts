import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { dayOf } from "../../src/lib/calendar"
import { dueJobs, dueRepeats } from "../../src/lib/schedule"
import type { FromScheduler, ToScheduler } from "../scheduler"
import type { BaseForgeApi } from "./baseforge"
import { Children, everyMinute } from "./children"
import { newSecret, type Scheduled, type Store } from "./store"

// Menjalankan jadwal pengguna yang menyalakannya. Tiap menit hanya jadwalnya
// yang dibaca; isi akunnya baru dibuka, di proses sendiri, bila ada yang sudah
// waktunya.

const MINUTE = 60_000
/** Yang gagal dibuka dicoba lagi setelah ini. */
const RETRY_MS = 10 * MINUTE

const formats = new Map<string, Intl.DateTimeFormat>()
/** Jam dinding di sebuah zona waktu, "2026-12-26T07:00". */
export function wallTime(zone: string, date = new Date()): string {
  let format = formats.get(zone)
  if (!format) {
    // Bentuk Swedia sama dengan ISO.
    format = new Intl.DateTimeFormat("sv-SE", {
      timeZone: zone,
      dateStyle: "short",
      timeStyle: "short",
    })
    formats.set(zone, format)
  }
  return format.format(date).replace(" ", "T")
}

/** Rahasia pengunci kunci-kuncinya, dibuat sekali. */
function readSecret(file: string): string {
  try {
    return readFileSync(file, "utf8")
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error
    const secret = newSecret()
    writeFileSync(file, secret, { mode: 0o600, flag: "wx" })
    return secret
  }
}

export type Account = Scheduled & { key?: string }

export class Schedules {
  private readonly store: Store
  private readonly baseforge: BaseForgeApi
  private readonly server: { baseUrl: string; projectId: string }
  private readonly secret: string
  private readonly children = new Children<ToScheduler, FromScheduler>(
    "scheduler.js"
  )
  private stopLoop?: () => void
  private stopped = false
  /**
   * Yang sudah diserahkan untuk tiap pengguna. Tabel yang ada di Trash tetap
   * terbaca di sini, dan tidak perlu dicoba tiap menit.
   */
  private readonly handled = new Map<string, { jobs: string; until: number }>()

  constructor(
    store: Store,
    baseforge: BaseForgeApi,
    server: { baseUrl: string; projectId: string },
    folder: string
  ) {
    this.store = store
    this.baseforge = baseforge
    this.server = server
    this.secret = readSecret(join(folder, "schedules.key"))
  }

  /** Yang mengizinkan servernya bekerja selama aplikasinya tertutup. */
  accounts = (): Account[] => this.store.scheduled(this.secret)
  private find = (user: string) =>
    this.accounts().find(({ userId }) => userId === user)

  async status(user: string): Promise<{ on: boolean; zone?: string }> {
    const found = this.find(user)
    if (!found) return { on: false }
    if (!found.key || !(await this.baseforge.isAccepted(found.key))) {
      this.forget(user)
      return { on: false }
    }
    return { on: true, zone: found.zone }
  }

  async turnOn(scheduled: Scheduled, key: string) {
    const before = this.find(scheduled.userId)
    this.store.saveScheduled(scheduled, key, this.secret)
    this.handled.delete(scheduled.userId)
    if (before?.key && before.keyId !== scheduled.keyId) {
      await this.baseforge.retire(before.key).catch(console.error)
    }
  }

  async turnOff(user: string) {
    const found = this.find(user)
    this.forget(user)
    if (found?.key) await this.baseforge.retire(found.key).catch(console.error)
  }

  private forget(user: string) {
    this.store.removeScheduled(user)
    this.handled.delete(user)
  }

  // ── Tiap menit ─────────────────────────────────────────────────────────────

  start() {
    this.stopLoop = everyMinute(async () => {
      for (const account of this.accounts()) {
        if (this.stopped) return
        try {
          await this.check(account)
        } catch (error) {
          console.error(error)
        }
      }
    })
  }
  stop() {
    this.stopped = true
    this.stopLoop?.()
    this.children.stop()
  }

  private async check({ userId, key, zone, since }: Account) {
    const tables = key && (await this.baseforge.automations(key))
    // Kuncinya dicabut, misalnya lewat Settings atau karena ganti password.
    if (!tables) {
      if (this.find(userId)?.key === key) this.forget(userId)
      return
    }
    const now = wallTime(zone)
    const jobs = [
      ...dueRepeats(tables, dayOf(now)),
      ...dueJobs(tables, now, since).map(
        ({ schedule, moment }) => `${schedule.id} ${moment}`
      ),
    ].join("\n")
    if (!jobs) return
    const before = this.handled.get(userId)
    if (before?.jobs === jobs && before.until > Date.now()) return
    const done = await this.children.ask(zone, {
      settings: { ...this.server, key },
      since,
    })
    if (!this.find(userId)) return
    this.handled.set(userId, {
      jobs,
      until: done ? Infinity : Date.now() + RETRY_MS,
    })
  }
}
