import { shiftRange } from "../../src/lib/calendar"
import type { FromUpcoming, ToUpcoming } from "../upcoming"
import type { BaseForgeApi } from "./baseforge"
import { Children, everyMinute } from "./children"
import type { Fcm } from "./fcm"
import { noticesBetween, type Notice } from "./notice"
import { wallTime, type Account, type Schedules } from "./schedules"
import type { Store } from "./store"

// Mengirim pengingat ke ponsel. Tiap menit hanya ditanya apakah ada yang
// berubah; isi akunnya baru dibaca bila ada, untuk sehari ke depan.

/** Yang gagal dihitung dicoba lagi setelah ini. */
const RETRY_MS = 5 * 60_000

type Plan = FromUpcoming & { version: string; zone: string }

/** Isi pesan yang dibaca Notices.kt di aplikasinya. */
const dataOf = ({ key, title, text, path }: Notice) => ({
  key,
  title: title.slice(0, 200),
  text,
  path,
})

export class Reminders {
  private readonly store: Store
  private readonly baseforge: BaseForgeApi
  private readonly schedules: Schedules
  private readonly server: { baseUrl: string; projectId: string }
  private readonly fcm: Fcm
  private readonly children = new Children<ToUpcoming, FromUpcoming>(
    "upcoming.js"
  )
  private readonly plans = new Map<string, Plan>()
  private readonly waiting = new Map<string, number>()
  private stopLoop?: () => void

  constructor(
    store: Store,
    baseforge: BaseForgeApi,
    schedules: Schedules,
    server: { baseUrl: string; projectId: string },
    fcm: Fcm
  ) {
    this.store = store
    this.baseforge = baseforge
    this.schedules = schedules
    this.server = server
    this.fcm = fcm
  }

  start() {
    if (!this.fcm.available) return
    this.stopLoop = everyMinute(async () => {
      for (const account of this.schedules.accounts()) {
        try {
          await this.check(account)
        } catch (error) {
          console.error(error)
        }
      }
    })
  }
  stop() {
    this.stopLoop?.()
    this.children.stop()
  }

  /** Yang sudah lewat sebelum dinyalakan tidak dikirim. */
  add(device: string, user: string) {
    this.store.saveDevice(device, user)
    const account = this.schedules.accounts().find((a) => a.userId === user)
    if (account && this.store.reminded(user) === undefined) {
      this.store.setReminded(user, wallTime(account.zone))
    }
  }

  /** Untuk memastikan ponselnya menerima pemberitahuan. */
  async test(device: string) {
    const result = await this.fcm.send(device, {
      key: "test",
      title: "Reminders work on this phone",
      text: "You’ll get them here, even when WekanzSpace is closed.",
      path: "/",
    })
    if (result === "gone") this.store.removeDevice(device)
    return result === "sent"
  }

  private async check({ userId, key, zone, since }: Account) {
    const devices = this.store.devices(userId)
    if (!key || devices.length === 0) {
      this.plans.delete(userId)
      return
    }
    const now = wallTime(zone)
    const plan = await this.plan({ userId, key, zone }, now)
    if (!plan) return
    // Yang terlewat saat servernya mati menyusul, paling lama sehari.
    const from = [
      this.store.reminded(userId) ?? since,
      since,
      shiftRange(now, -1),
    ].reduce((a, b) => (a > b ? a : b))
    for (const notice of noticesBetween(plan.notices, from, now)) {
      for (const device of devices) {
        const result = await this.fcm.send(device, dataOf(notice))
        if (result === "gone") this.store.removeDevice(device)
      }
    }
    this.store.setReminded(userId, now)
  }

  private async plan(
    { userId, key, zone }: { userId: string; key: string; zone: string },
    now: string
  ): Promise<Plan | undefined> {
    const version = await this.baseforge.version(key)
    // Kuncinya dicabut; Schedules yang melupakannya.
    if (version === undefined) return undefined
    const before = this.plans.get(userId)
    if (
      before?.version === version &&
      before.zone === zone &&
      before.until > now
    ) {
      return before
    }
    if ((this.waiting.get(userId) ?? 0) > Date.now()) return undefined
    const answer = await this.children.ask(zone, {
      settings: { ...this.server, key },
    })
    if (!answer) {
      this.waiting.set(userId, Date.now() + RETRY_MS)
      return undefined
    }
    this.waiting.delete(userId)
    const plan = { ...answer, version, zone }
    this.plans.set(userId, plan)
    return plan
  }
}
