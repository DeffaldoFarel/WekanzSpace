import { fork, type ChildProcess } from "node:child_process"
import { join } from "node:path"
import type { Settings } from "../account"
import type { FromWorker, ToWorker } from "../worker"
import type { Grant } from "./store"

// Proses untuk tiap aplikasi yang tersambung. Dinyalakan saat dibutuhkan, dan
// dimatikan setelah lama tidak dipakai. Mematikannya melupakan daftar undo.

const IDLE_MS = 30 * 60_000
const MAX_WORKERS = 8
const TIMEOUT_MS = 4 * 60_000
const MEMORY_MB = 256

export type Reply = {
  status: number
  headers: Record<string, string>
  body: string
}
type Worker = {
  child: ChildProcess
  used: number
  waiting: Map<number, (reply: Reply | "rejected") => void>
  rejected: boolean
}

export class Busy extends Error {}

export class Workers {
  private readonly all = new Map<string, Worker>()
  private readonly timer = setInterval(() => this.stopIdle(), 60_000)
  private last = 0

  /** "rejected" bila kuncinya sudah dicabut. */
  async ask(
    grant: Grant,
    settings: Settings,
    headers: Record<string, string>,
    body: string
  ): Promise<Reply | "rejected"> {
    const worker = this.all.get(grant.id) ?? this.start(grant, settings)
    worker.used = Date.now()
    const id = ++this.last
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      return await new Promise((resolve) => {
        worker.waiting.set(id, resolve)
        timer = setTimeout(
          () => resolve({ status: 504, headers: {}, body: "" }),
          TIMEOUT_MS
        )
        this.send(worker, { type: "request", id, headers, body })
      })
    } finally {
      clearTimeout(timer)
      worker.waiting.delete(id)
      worker.used = Date.now()
    }
  }

  private send = ({ child }: Worker, message: ToWorker) =>
    child.send(message, (error) => error && console.error(error))

  private start(grant: Grant, settings: Settings): Worker {
    if (this.all.size >= MAX_WORKERS) this.stopOldest()
    const child = fork(join(import.meta.dirname, "worker.js"), {
      // Hanya yang dibutuhkan; pengaturan gerbangnya tidak ikut terbaca.
      env: {
        TZ: grant.zone,
        NODE_ENV: "production",
        // Windows tidak bisa membuka sambungan tanpanya.
        ...(process.env.SystemRoot && { SystemRoot: process.env.SystemRoot }),
      },
      execArgv: [`--max-old-space-size=${MEMORY_MB}`],
    })
    const worker: Worker = {
      child,
      used: Date.now(),
      waiting: new Map(),
      rejected: false,
    }
    this.all.set(grant.id, worker)
    child.on("message", (message: FromWorker) => {
      if (message.type === "rejected") worker.rejected = true
      else {
        const { id, status, headers, body } = message
        worker.waiting.get(id)?.(
          worker.rejected ? "rejected" : { status, headers, body }
        )
      }
    })
    child.on("error", console.error)
    child.on("exit", () => {
      if (this.all.get(grant.id) === worker) this.all.delete(grant.id)
      for (const answer of worker.waiting.values()) {
        answer({ status: 502, headers: {}, body: "" })
      }
    })
    this.send(worker, { type: "open", settings })
    return worker
  }

  private stopOldest() {
    const [oldest] = [...this.all]
      .filter(([, { waiting }]) => waiting.size === 0)
      .sort(([, a], [, b]) => a.used - b.used)
    if (!oldest) throw new Busy()
    this.stop(oldest[0])
  }
  private stopIdle() {
    for (const [id, { used, waiting }] of this.all) {
      if (waiting.size === 0 && Date.now() - used > IDLE_MS) this.stop(id)
    }
  }

  stop(grant: string) {
    const worker = this.all.get(grant)
    this.all.delete(grant)
    worker?.child.kill()
  }
  stopAll() {
    clearInterval(this.timer)
    for (const id of this.all.keys()) this.stop(id)
  }
}
