import { ConflictError, type SaveStatus, type Stored } from "./auto-saver"

export type Edit<T> = (value: T) => T

type Options<T> = Stored<T> & {
  /** Menyimpan dan mengembalikan versi baru. Lempar ConflictError bila `version` usang. */
  save: (value: T, version: string) => Promise<string>
  load: () => Promise<Stored<T>>
  /** Dipanggil setiap kali nilai yang harus tampil berubah. */
  onChange: (stored: Stored<T>) => void
  /** Server menolak perubahan; nilainya sudah dikembalikan. */
  onRejected: (error: unknown) => void
  /** Gangguan sementara dicoba lagi, selain itu perubahan dibatalkan. */
  isTemporary: (error: unknown) => boolean
  retryMs?: number
}

/**
 * Menyimpan perubahan kecil pada satu record. Berbeda dari AutoSaver, konflik
 * diselesaikan sendiri: perubahan diterapkan ulang di atas versi terbaru, jadi
 * dua tab yang mengubah sel berbeda di baris yang sama sama-sama tersimpan.
 */
export class EditQueue<T> {
  status: SaveStatus = "saved"
  private stored: Stored<T>
  private pending: Edit<T>[] = []
  private timer: ReturnType<typeof setTimeout> | undefined
  private running: Promise<void> | undefined
  private listeners = new Set<() => void>()
  private options: Options<T>
  private disposed = false

  constructor(options: Options<T>) {
    this.options = options
    this.stored = { value: options.value, version: options.version }
  }

  get value(): T {
    return this.pending.reduce((value, edit) => edit(value), this.stored.value)
  }

  get unsaved() {
    return this.pending.length > 0
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  edit(edit: Edit<T>) {
    this.pending.push(edit)
    this.show()
    void this.flush()
  }

  flush(): Promise<void> {
    clearTimeout(this.timer)
    this.running ??= this.run().finally(() => {
      this.running = undefined
    })
    return this.running
  }

  dispose() {
    this.disposed = true
    clearTimeout(this.timer)
    this.listeners.clear()
  }

  private async run() {
    while (this.pending.length > 0 && !this.disposed) {
      const count = this.pending.length
      const value = this.value
      this.setStatus("saving")
      try {
        const version = await this.options.save(value, this.stored.version)
        this.pending.splice(0, count)
        this.stored = { value, version }
      } catch (error) {
        if (this.disposed) return
        const problem =
          error instanceof ConflictError ? await this.reload() : error
        if (problem !== undefined) {
          if (this.options.isTemporary(problem)) {
            this.setStatus("error")
            this.timer = setTimeout(
              () => void this.flush(),
              this.options.retryMs ?? 5000
            )
            return
          }
          this.pending.splice(0, count)
          this.options.onRejected(problem)
        }
      }
      if (!this.disposed) this.show()
    }
    if (!this.disposed) this.setStatus("saved")
  }

  /** Ambil versi terbaru; mengembalikan masalahnya bila gagal. */
  private async reload(): Promise<unknown> {
    try {
      this.stored = await this.options.load()
      return undefined
    } catch (error) {
      return error
    }
  }

  private show() {
    this.options.onChange({ value: this.value, version: this.stored.version })
  }

  private setStatus(status: SaveStatus) {
    if (this.status === status) return
    this.status = status
    for (const listener of [...this.listeners]) listener()
  }
}
