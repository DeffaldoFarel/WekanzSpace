export type SaveStatus = "saved" | "dirty" | "saving" | "error" | "conflict"

export class ConflictError extends Error {}

export type Stored<T> = { value: T; version: string }

type Options<T> = {
  version: string
  /** Menyimpan dan mengembalikan versi baru. Lempar ConflictError bila `version` usang. */
  save: (value: T, version: string) => Promise<string>
  /** Membaca yang tersimpan di server, untuk memeriksa konflik. */
  load?: () => Promise<Stored<T>>
  debounceMs?: number
  retryMs?: number
}

/**
 * Menyimpan otomatis satu nilai: menunggu jeda mengetik, mengirim satu per satu
 * secara berurutan, mencoba lagi saat gagal, dan berhenti saat ada konflik.
 */
export class AutoSaver<T> {
  status: SaveStatus = "saved"
  version: string
  private value: T | undefined
  private dirty = false
  /** Pernah dikirim tetapi jawabannya tidak sampai: mungkin sudah tersimpan. */
  private uncertain: T | undefined
  private timer: ReturnType<typeof setTimeout> | undefined
  private running: Promise<void> | undefined
  private listeners = new Set<() => void>()
  private options: Options<T>
  private disposed = false

  constructor(options: Options<T>) {
    this.options = options
    this.version = options.version
  }

  get unsaved() {
    return this.status !== "saved"
  }

  /** Nilai yang belum tersimpan, atau undefined bila semuanya sudah aman. */
  get draft(): T | undefined {
    return this.unsaved ? this.value : undefined
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  getStatus = () => this.status

  change(value: T) {
    this.value = value
    this.dirty = true
    if (this.status === "conflict") return
    if (!this.running) this.setStatus("dirty")
    this.schedule(this.options.debounceMs ?? 800)
  }

  /** Simpan sekarang juga. Selesai setelah tersimpan atau gagal. */
  flush(): Promise<void> {
    clearTimeout(this.timer)
    if (this.status === "conflict") return Promise.resolve()
    this.running ??= this.run().finally(() => {
      this.running = undefined
    })
    return this.running
  }

  /** Setelah konflik: tetap simpan nilai ini di atas `version`. */
  overwrite(version: string) {
    if (this.status !== "conflict") return Promise.resolve()
    this.version = version
    this.setStatus("dirty")
    return this.flush()
  }

  /** Hentikan selamanya; perubahan yang belum terkirim tidak akan dikirim. */
  dispose() {
    this.disposed = true
    clearTimeout(this.timer)
    this.listeners.clear()
  }

  private schedule(ms: number) {
    clearTimeout(this.timer)
    if (this.disposed) return
    this.timer = setTimeout(() => void this.flush(), ms)
  }

  private async run() {
    while (this.dirty && !this.disposed) {
      const value = this.value as T
      this.dirty = false
      this.setStatus("saving")
      try {
        this.version = await this.options.save(value, this.version)
        this.uncertain = undefined
      } catch (error) {
        this.dirty = true
        if (!(error instanceof ConflictError)) {
          this.uncertain = value
          this.setStatus("error")
          this.schedule(this.options.retryMs ?? 5000)
          return
        }
        if (await this.causedByOwnSave()) continue
        // Pengecekan gagal karena jaringan: status sudah "error", coba lagi.
        if (this.status !== "saving") return
        this.setStatus("conflict")
        return
      }
    }
    if (!this.dirty) this.setStatus("saved")
  }

  /**
   * Simpanan yang jawabannya hilang di jaringan bisa saja sudah masuk, dan
   * percobaan berikutnya lalu ditolak oleh tulisan kita sendiri.
   */
  private async causedByOwnSave() {
    if (this.uncertain === undefined || !this.options.load) return false
    try {
      const stored = await this.options.load()
      if (JSON.stringify(stored.value) !== JSON.stringify(this.uncertain)) {
        return false
      }
      this.version = stored.version
      this.uncertain = undefined
      return true
    } catch {
      this.setStatus("error")
      this.schedule(this.options.retryMs ?? 5000)
      return false
    }
  }

  private setStatus(status: SaveStatus) {
    if (this.status === status) return
    this.status = status
    for (const listener of this.listeners) listener()
  }
}
