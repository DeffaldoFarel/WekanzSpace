import { ranKey, runsOnce } from "./automation"
import { runSteps } from "./buttons"
import {
  cachedValues,
  listenForRules,
  loadTables,
  markRan,
  ruleKey,
  type Fired,
} from "./databases"
import { cachedPages } from "./pages"
import { isInTrash } from "./page-tree"
import { record } from "./undo"
import { plural } from "./utils"

// Aturan mengisi kolom di barisnya sendiri saat itu juga (databases.ts).
// Langkah lainnya menunggu di sini sampai barisnya tersimpan, lalu dijalankan
// seperti tombol di baris itu, satu per satu.

export type Report = {
  message: string
  undo?: () => Promise<void>
  error?: unknown
}

let waiting: Fired[] = []
let start = () => {}
/** `listener` dipanggil setiap kali ada yang baru menunggu. */
export const onWaiting = (listener: typeof start) => {
  start = listener
}
export const isWaiting = () => waiting.length > 0
/** Yang perubahannya gagal disimpan tidak boleh berjalan nanti. */
export const forgetWaiting = () => {
  waiting = []
}
listenForRules((fired) => {
  waiting.push(fired)
  start()
})

/** Barisnya sudah harus tersimpan. */
async function runOne({
  table,
  row,
  rule,
  chain,
}: Fired): Promise<Report | null> {
  await loadTables([table])
  const pages = cachedPages()
  const page = pages.find((p) => p.id === row)
  if (!page || isInTrash(pages, row)) return null
  const once = runsOnce(rule)
  // Perubahannya ditolak server, atau sudah diurungkan.
  if (once && !cachedValues(table, row)?.[ranKey(rule.id)]) return null

  const mark = (on: boolean) => markRan(table, row, rule.id, on)
  const { messages, undo, error } = await runSteps(
    { table, page },
    rule.steps ?? [],
    [...chain, ruleKey(table, rule.id)]
  )
  if (!undo) {
    // Belum ada yang dikerjakan, jadi lain kali boleh dicoba lagi.
    if (once && error !== undefined) mark(false)
    return error === undefined ? null : { message: "", error }
  }
  if (once) record({ from: false, to: true, apply: (_, on) => mark(on) })
  return {
    message: messages.join(" "),
    undo: async () => {
      await undo()
      if (once) mark(false)
    },
    error,
  }
}

/** Yang menunggu paling depan, beserta baris lain dengan aturan yang sama. */
export function nextBatch(): Fired[] {
  const [{ table, rule }] = waiting
  const isSame = (fired: Fired) =>
    fired.table === table && fired.rule.id === rule.id
  const batch = waiting.filter(isSame)
  waiting = waiting.filter((fired) => !isSame(fired))
  return batch
}

/** Satu laporan untuk satu aturan, di berapa pun baris. */
export async function runBatch(batch: Fired[]): Promise<Report | null> {
  const done: Report[] = []
  let failed: unknown
  for (const fired of batch) {
    let error: unknown
    try {
      const report = await runOne(fired)
      if (report?.undo) done.push(report)
      error = report?.error
    } catch (caught) {
      error = caught
    }
    failed ??= error
  }
  if (done.length === 0) {
    return failed === undefined ? null : { message: "", error: failed }
  }
  return {
    message:
      done.length > 1
        ? `Automation ran for ${plural(done.length, "row")}.`
        : `Automation: ${done[0].message || "row updated."}`,
    undo: async () => {
      for (const { undo } of done.toReversed()) await undo!()
    },
    error: failed,
  }
}
