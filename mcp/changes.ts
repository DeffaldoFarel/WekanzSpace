import { errorMessage } from "../src/lib/baseforge"
import { device } from "../src/lib/device"
import { saveEverything } from "../src/lib/documents"
import { discardEdits } from "../src/lib/edits"
import {
  forgetWaiting,
  isWaiting,
  nextBatch,
  runBatch,
} from "../src/lib/rule-runner"
import { newId } from "../src/lib/table"
import { ToolError, Workspace } from "./workspace"

// Setiap perubahan dari agen berjalan sendirian, ditunggu sampai tersimpan, dan
// dicatat cara mengurungkannya.

type Undo = () => unknown

/** Satu pemanggilan alat yang mengubah isi. */
export class Change {
  readonly undos: Undo[] = []
  changed = false
  /** Dicatat segera setelah tiap langkah, supaya yang gagal di tengah pun bisa. */
  undoWith(undo: Undo) {
    this.undos.push(undo)
    this.changed = true
  }
}

export type Image = { data: string; mimeType: string }
export type Answer = { text: string; image?: Image; failed?: boolean }
/** `changed` menceritakan apa yang berubah; kosong bila tidak ada. */
export type WriteAnswer = Answer & { changed: string }

// ── Giliran ──────────────────────────────────────────────────────────────────

let writing: Promise<unknown> = Promise.resolve()
const reading = new Set<Promise<unknown>>()

/** Beberapa pembacaan boleh bersamaan, tetapi tidak di tengah perubahan. */
export function reads<T>(run: () => Promise<T>): Promise<T> {
  const result = writing.then(run)
  const settled = result.then(
    () => {},
    () => {}
  )
  reading.add(settled)
  void settled.then(() => reading.delete(settled))
  return result
}

function alone<T>(run: () => Promise<T>): Promise<T> {
  const result = Promise.all([writing, ...reading]).then(run)
  writing = result.catch(() => {})
  return result
}

// ── Menyimpan ────────────────────────────────────────────────────────────────

/** Yang ditolak server. Di aplikasi, ini muncul sebagai pemberitahuan. */
let problems: string[] = []
/** Yang hanya bisa dilakukan di layar, misalnya membuka tautan. */
let notes: string[] = []
device.showError = (message) => {
  console.error(message)
  problems.push(message)
}
device.openLink = (url) => {
  notes.push(`It opens this link: ${url}`)
}
device.copyText = async (text) => {
  notes.push(`It copies this text: ${text}`)
}
device.saveFile = (name) => {
  notes.push(`It downloads ${name}, which only works in the app.`)
}
export const takeNotes = () => notes.splice(0)

const PATIENCE_MS = 10_000
const RETRY_MS = 2_000

/** Tunggu sampai semuanya tersimpan, juga bila koneksinya sempat terputus. */
export async function settle() {
  const end = Date.now() + PATIENCE_MS
  for (;;) {
    try {
      return await saveEverything()
    } catch {
      if (Date.now() > end) {
        throw new ToolError("The server can’t be reached.")
      }
      await new Promise((resolve) => setTimeout(resolve, RETRY_MS))
    }
  }
}

export async function inParts<T>(items: T[], change: (item: T) => void) {
  for (let i = 0; i < items.length; i += 20) {
    items.slice(i, i + 20).forEach(change)
    await settle()
    // Bila ditolak, sisanya juga akan ditolak.
    if (problems.length > 0) return
  }
}

// ── Mengurungkan ─────────────────────────────────────────────────────────────

const MAX_CHANGES = 100
/** ID-nya acak, supaya nomor dari proses yang lama tidak mengenai yang lain. */
const done = new Map<string, { what: string; undos: Undo[] }>()

function remember(what: string, undos: Undo[]) {
  const id = newId()
  done.set(id, { what, undos })
  for (const old of done.keys()) {
    if (done.size <= MAX_CHANGES) break
    done.delete(old)
  }
  return id
}

export async function undoChange(
  { change: id }: { change: string },
  change: Change
) {
  const found = done.get(id)
  if (!found) {
    throw new ToolError(
      `Change “${id}” can’t be undone here: it was already undone, or it’s from an earlier session. The user can still use page history and the Trash in the app.`
    )
  }
  // Yang diurungkan dibandingkan dengan isi terbaru.
  await Workspace.open()
  const { what, undos } = found
  while (undos.length > 0) {
    change.changed = true
    await undos.at(-1)!()
    await settle()
    if (problems.length > 0) return `Undoing “${what}” stopped halfway.`
    undos.pop()
  }
  done.delete(id)
  return `Undone: ${what}`
}

/** Jalankan satu perubahan sampai tersimpan, lalu laporkan hasilnya. */
export const writes = (
  what: string,
  run: (change: Change) => Promise<string>
): Promise<WriteAnswer> =>
  alone(async () => {
    problems = []
    notes = []
    const change = new Change()
    let text = ""
    const ran: string[] = []
    let error: unknown
    try {
      text = await run(change)
      await settle()
      // Yang ditolak server tidak memicu apa-apa.
      while (isWaiting() && problems.length === 0) {
        const report = await runBatch(nextBatch())
        await settle()
        if (!report) continue
        if (report.undo) change.undoWith(report.undo)
        ran.push(report.message)
        if (report.error !== undefined) {
          ran.push(
            `An automation couldn’t finish: ${errorMessage(report.error)}`
          )
        }
      }
    } catch (caught) {
      error = caught
    }
    // Yang gagal tidak boleh dikirim diam-diam nanti.
    discardEdits()
    forgetWaiting()
    if (error !== undefined) {
      // Yang sudah ditolak server lebih menjelaskan daripada akibatnya.
      if (change.undos.length === 0 && problems.length === 0) throw error
      problems.push(errorMessage(error))
    }
    const undo =
      change.undos.length > 0
        ? `To undo this, call undo with change: ${remember(text.split("\n")[0].replace(/:$/, "") || what, change.undos)}`
        : ""
    const failed = problems.length > 0
    const report = [
      text,
      ...ran,
      failed &&
        `${undo || text ? "Not everything was saved" : "Nothing was saved"}: ${[...new Set(problems)].join(" ")}`,
    ].filter(Boolean)
    return {
      text: [...report, undo].filter(Boolean).join("\n"),
      failed,
      changed: change.changed ? report.join("\n") : "",
    }
  })
