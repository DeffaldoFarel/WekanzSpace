import { fork, type ChildProcess } from "node:child_process"
import { join } from "node:path"

const MEMORY_MB = 256
const TIMEOUT_MS = 10 * 60_000

/**
 * Menjalankan satu tugas di proses sendiri, dengan zona waktu pemilik akunnya,
 * karena membuka seluruh isi akun butuh memori.
 */
export class Children<Question extends object, Answer> {
  private readonly file: string
  private readonly running = new Set<ChildProcess>()
  constructor(file: string) {
    this.file = file
  }

  /** Undefined bila prosesnya berhenti sebelum menjawab. */
  ask(zone: string, question: Question): Promise<Answer | undefined> {
    return new Promise((resolve) => {
      const child = fork(join(import.meta.dirname, this.file), {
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
      this.running.add(child)
      const timer = setTimeout(() => child.kill(), TIMEOUT_MS)
      let answer: Answer | undefined
      child.on("message", (message) => {
        answer = message as Answer
      })
      child.on("error", console.error)
      child.on("close", () => {
        clearTimeout(timer)
        this.running.delete(child)
        resolve(answer)
      })
      child.send(question, (error) => error && console.error(error))
    })
  }

  stop() {
    for (const child of this.running) child.kill()
  }
}

const MINUTE = 60_000

/** Jalankan `run` sedikit setelah tiap menit berganti, tidak pernah bersamaan. */
export function everyMinute(run: () => Promise<void>): () => void {
  let timer: ReturnType<typeof setTimeout>
  let stopped = false
  const wait = () => {
    if (stopped) return
    timer = setTimeout(
      () => void run().catch(console.error).finally(wait),
      MINUTE - (Date.now() % MINUTE) + 250
    )
  }
  wait()
  return () => {
    stopped = true
    clearTimeout(timer)
  }
}
