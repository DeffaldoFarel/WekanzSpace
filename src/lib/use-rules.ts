import { useEffect } from "react"
import { toast } from "sonner"
import { toastUndo } from "@/components/undo-toast"
import { errorMessage } from "./baseforge"
import { buttonsDone } from "./buttons"
import { rowSaved, type Fired } from "./databases"
import { isWaiting, nextBatch, onWaiting, runBatch } from "./rule-runner"
import { asOne } from "./undo"

const RETRY_MS = 3000

/** Selama koneksinya putus, barisnya ditunggu. */
async function saved(batch: Fired[]) {
  for (const { row } of batch) {
    for (;;) {
      try {
        await rowSaved(row)
        break
      } catch {
        await new Promise((resolve) => setTimeout(resolve, RETRY_MS))
      }
    }
  }
}

let running = false
async function runAll() {
  if (running) return
  running = true
  try {
    // Yang diubah bersama dikumpulkan dulu, supaya laporannya satu.
    await Promise.resolve()
    while (isWaiting()) {
      await buttonsDone()
      const batch = nextBatch()
      // Di luar `asOne`: suntingan pengguna selama menunggu bukan bagiannya.
      await saved(batch)
      const report = await asOne(() => runBatch(batch))
      if (!report) continue
      const { message, undo, error } = report
      if (message) toastUndo(message, { instead: undo, duration: 10_000 })
      if (error !== undefined) {
        toast.error(`An automation couldn’t finish: ${errorMessage(error)}`)
      }
    }
  } finally {
    running = false
  }
}

/** Jalankan langkah-langkah aturan begitu terpicu. */
export function useRules() {
  useEffect(() => {
    const start = () => void runAll()
    onWaiting(start)
    if (isWaiting()) start()
    return () => onWaiting(() => {})
  }, [])
}
