import { fork, type ChildProcess } from "node:child_process"
import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { dayOf } from "../../src/lib/calendar"
import { dueJobs, dueRepeats } from "../../src/lib/schedule"
import type { FromScheduler, ToScheduler } from "../scheduler"
import type { BaseForgeApi } from "./baseforge"
import { newSecret, type Scheduled, type Store } from "./store"

// Menjalankan jadwal pengguna yang menyalakannya. Tiap menit hanya jadwalnya
// yang dibaca; isi akunnya baru dibuka, di proses sendiri, bila ada yang sudah
// waktunya.

const MINUTE = 60_000
const TIMEOUT_MS = 10 * MINUTE
/** Yang gagal dibuka dicoba lagi setelah ini. */
const RETRY_MS = 10 * MINUTE
const MEMORY_MB = 256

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

export class Schedules {
  private readonly store: Store
  private readonly baseforge: BaseForgeApi
  private readonly server: { baseUrl: string; projectId: string }
  private readonly secret: string
  private timer?: ReturnType<typeof setTimeout>
  private child?: ChildProcess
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

  private all = () => this.store.scheduled(this.secret)
  private find = (user: string) =>
    this.all().find(({ userId }) => userId === user)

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
    if (this.stopped) return
    // Sedikit setelah menitnya berganti.
    const wait = MINUTE - (Date.now() % MINUTE) + 250
    this.timer = setTimeout(async () => {
      for (const scheduled of this.all()) {
        if (this.stopped) return
        try {
          await this.check(scheduled)
        } catch (error) {
          console.error(error)
        }
      }
      this.start()
    }, wait)
  }
  stop() {
    this.stopped = true
    clearTimeout(this.timer)
    this.child?.kill()
  }

  private async check({
    userId,
    key,
    zone,
    since,
  }: Scheduled & { key?: string }) {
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
    const done = await this.run({ ...this.server, key }, zone, since)
    if (!this.find(userId)) return
    this.handled.set(userId, {
      jobs,
      until: done ? Infinity : Date.now() + RETRY_MS,
    })
  }

  /** False bila prosesnya berhenti sebelum selesai. */
  private run(settings: ToScheduler["settings"], zone: string, since: string) {
    return new Promise<boolean>((resolve) => {
      const child = fork(join(import.meta.dirname, "scheduler.js"), {
        env: {
          TZ: zone,
          NODE_ENV: "production",
          // Windows tidak bisa membuka sambungan tanpanya.
          ...(process.env.SystemRoot && {
            SystemRoot: process.env.SystemRoot,
          }),
        },
        execArgv: [`--max-old-space-size=${MEMORY_MB}`],
      })
      this.child = child
      const timer = setTimeout(() => child.kill(), TIMEOUT_MS)
      let done = false
      child.on("message", (message: FromScheduler) => {
        done = message === "done"
      })
      child.on("error", console.error)
      child.on("close", () => {
        clearTimeout(timer)
        this.child = undefined
        resolve(done)
      })
      const message: ToScheduler = { settings, since }
      child.send(message, (error) => error && console.error(error))
    })
  }
}
