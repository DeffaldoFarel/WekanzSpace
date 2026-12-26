/**
 * Synced block: satu isi yang tampil di beberapa tempat. Isinya disimpan di
 * halaman tersembunyi (`synced`), jadi penyimpanan, cadangan, dan filenya sama
 * dengan halaman biasa.
 */
import { useSyncExternalStore } from "react"
import type { SaveStatus } from "./auto-saver"
import { bf, onUserChange } from "./baseforge"
import { copyFiles } from "./copy-files"
import {
  discardDocument,
  hasNewerVersion,
  onOutsideChange,
  openDocument,
  overwriteDocument,
  saveContent,
  type Blocks,
  type OpenedDocument,
} from "./documents"
import { allCachedPages, createPage, deletePage, fetchAllPages } from "./pages"

type BlocksListener = (blocks: Blocks, from: unknown) => void

export type SyncedState =
  | { state: "loading" }
  | { state: "missing" }
  | { state: "error"; error: unknown }
  | ({ state: "ready"; status: SaveStatus } & Pick<OpenedDocument, "blocks">)

/** Satu isi yang sedang tampil, dipakai bersama oleh semua tempatnya. */
class Shared {
  current: SyncedState = { state: "loading" }
  users = 0
  private saver: OpenedDocument["saver"] | undefined
  private readonly blockListeners = new Set<BlocksListener>()
  private readonly id: string

  constructor(id: string) {
    this.id = id
    void this.load()
  }

  load = async () => {
    this.set({ state: "loading" })
    try {
      const exists = () => allCachedPages().some((p) => p.id === this.id)
      // Bisa saja baru dibuat di tab atau perangkat lain.
      if (!exists()) await fetchAllPages()
      if (!exists()) return this.set({ state: "missing" })
      this.use(await openDocument(this.id))
    } catch (error) {
      this.set({ state: "error", error })
    }
  }

  private use({ saver, blocks }: OpenedDocument) {
    this.saver = saver
    const update = () => {
      if (this.saver !== saver || this.current.state !== "ready") return
      this.set({ ...this.current, status: saver.status })
    }
    saver.subscribe(update)
    this.set({ state: "ready", blocks, status: saver.status })
  }

  private set(next: SyncedState) {
    this.current = next
    notify()
  }

  change(blocks: Blocks, from: unknown) {
    if (this.current.state !== "ready") return
    // Isinya dipakai editor yang dibuka kemudian; yang sudah ada diberi tahu.
    this.current = { ...this.current, blocks }
    this.saver?.change(blocks)
    this.blockListeners.forEach((listener) => listener(blocks, from))
  }

  onBlocks(listener: BlocksListener) {
    this.blockListeners.add(listener)
    return () => {
      this.blockListeners.delete(listener)
    }
  }

  /** Muat ulang dari server dan perbarui semua tempatnya. */
  private async reload() {
    const opened = await openDocument(this.id)
    this.use(opened)
    this.blockListeners.forEach((listener) => listener(opened.blocks, null))
  }

  async check() {
    if (!this.saver || !(await hasNewerVersion(this.id, this.saver))) return
    await this.reload()
  }

  async resolve(keep: "mine" | "theirs") {
    if (!this.saver) return
    if (keep === "mine") return overwriteDocument(this.id, this.saver)
    discardDocument(this.id, this.saver)
    await this.reload()
  }

  close() {
    void this.saver?.flush()
  }
}

const shared = new Map<string, Shared>()
/** Yang pernah tampil di tab ini; penghapusannya masih bisa diurungkan. */
const seen = new Set<string>()
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((listener) => listener())
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

onUserChange(() => {
  shared.clear()
  seen.clear()
  notify()
})

onOutsideChange((page) =>
  shared.forEach((entry, id) => {
    if (page === undefined || page === id) void entry.check().catch(() => {})
  })
)

/** Pakai isi `id` selama komponennya tampil. */
export function holdSynced(id: string) {
  seen.add(id)
  let entry = shared.get(id)
  if (!entry) shared.set(id, (entry = new Shared(id)))
  entry.users++
  notify()
  return () => {
    entry.users--
    // Blok yang digambar ulang melepas lalu langsung memakainya lagi.
    setTimeout(() => {
      if (entry.users > 0 || shared.get(id) !== entry) return
      entry.close()
      shared.delete(id)
      notify()
    })
  }
}

const LOADING: SyncedState = { state: "loading" }
export const useSynced = (id: string) =>
  useSyncExternalStore(subscribe, () => shared.get(id)?.current ?? LOADING)

export const synced = (id: string) => shared.get(id)

const ORDER: SaveStatus[] = ["conflict", "error", "saving", "dirty"]
/** Status simpan dari semua yang sedang tampil, untuk kepala halaman. */
export const useSyncedStatus = () =>
  useSyncExternalStore(subscribe, (): SaveStatus => {
    const statuses = [...shared.values()].map(({ current }) =>
      current.state === "ready" ? current.status : "saved"
    )
    return ORDER.find((status) => statuses.includes(status)) ?? "saved"
  })

/**
 * Tempat baru untuk `blocks`. File di dalamnya disalin, karena file asli
 * terhapus bersama halaman asalnya. Null bila gagal.
 */
export async function createSynced(blocks: Blocks = []) {
  const page = await createPage(null, "", { synced: true })
  if (!page) return null
  if (blocks.length > 0) {
    try {
      await saveContent(page.id, await copyFiles(blocks, page.id), "")
    } catch (error) {
      void deletePage(page.id)
      throw error
    }
  }
  return page.id
}

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Hapus isi yang sudah tidak ditampilkan di mana pun, termasuk di riwayat
 * halaman. Dijalankan setelah sebuah halaman dihapus permanen. Yang masih baru
 * dibiarkan: halamannya mungkin sedang disimpan di perangkat lain.
 */
export async function removeUnusedSynced() {
  const candidates = allCachedPages().filter(
    (page) =>
      page.synced &&
      !seen.has(page.id) &&
      Date.now() - Date.parse(page.created) > DAY_MS
  )
  for (const { id } of candidates) {
    const uses = await Promise.all(
      ["page_contents", "page_snapshots"].map((collection) =>
        bf.collection(collection).getList(1, 1, {
          filter: `content ~ "${id}"`,
          // Batas halaman untuk agen memeriksa kolom ini.
          fields: "page",
        })
      )
    )
    if (uses.every(({ items }) => items.length === 0)) await deletePage(id)
  }
}
