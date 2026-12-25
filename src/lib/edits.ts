import { useSyncExternalStore } from "react"
import { ClientResponseError } from "@wekanz/baseforge"
import type { SaveStatus, Stored } from "./auto-saver"
import { showError, onUserChange } from "./baseforge"
import { trackSaver } from "./documents"
import { EditQueue, type Edit } from "./edit-queue"

type Target<T> = Stored<T> & {
  save: (value: T, version: string) => Promise<string>
  load: () => Promise<Stored<T>>
  onChange: (stored: Stored<T>) => void
}

/** Antrean hanya ada selama perubahannya belum tersimpan. */
const queues = new Map<string, EditQueue<unknown>>()
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((listener) => listener())

/** Lupakan yang belum tersimpan, tanpa mencobanya lagi. */
export function discardEdits() {
  queues.forEach((queue) => queue.dispose())
  queues.clear()
  notify()
}
onUserChange(discardEdits)

function isTemporary(error: unknown) {
  if (!(error instanceof ClientResponseError)) return false
  // 401: sesi sedang diperpanjang atau server tak terjangkau. Bila sesinya
  // memang berakhir, antrean ini dihentikan oleh onUserChange.
  return [0, 401, 408, 429].includes(error.status) || error.status >= 500
}

/** Ubah satu record; langsung tampil lalu disimpan berurutan. */
export function edit<T>(key: string, target: () => Target<T>, change: Edit<T>) {
  let queue = queues.get(key) as EditQueue<T> | undefined
  if (!queue) {
    const created = trackSaver(
      new EditQueue<T>({
        ...target(),
        isTemporary,
        onRejected: (error) => showError(error),
      })
    )
    queue = created
    queues.set(key, created as unknown as EditQueue<unknown>)
    created.subscribe(() => {
      if (!created.unsaved) queues.delete(key)
      notify()
    })
  }
  queue.edit(change)
}

/** Nilai yang belum tersimpan, supaya pemuatan ulang tidak menimpanya. */
export const pendingValue = <T>(key: string): T | undefined =>
  queues.get(key)?.value as T | undefined

/** Tunggu sampai perubahan `key` tersimpan. Gagal bila server tak terjangkau. */
export async function finish(key: string) {
  const queue = queues.get(key)
  if (!queue) return
  await queue.flush()
  if (queue.unsaved) throw new ClientResponseError(0, "Not saved yet.")
}

function currentStatus(): SaveStatus {
  const statuses = [...queues.values()].map((queue) => queue.status)
  if (statuses.includes("error")) return "error"
  return statuses.length > 0 ? "saving" : "saved"
}

export const useEditStatus = () =>
  useSyncExternalStore((listener) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }, currentStatus)
