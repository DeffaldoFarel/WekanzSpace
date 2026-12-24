import type { Block, PartialBlock } from "@blocknote/core"
import { ClientResponseError } from "@wekanz/baseforge"
import { AutoSaver, type Stored } from "./auto-saver"
import { bf, fetchPrivateFile, onUserChange, saveVersioned } from "./baseforge"
import { blocksToText } from "./block-text"
import { FILE_SCHEME, isBlank } from "./blocks"
import { recordIfDue, recordVersion, type SavedContent } from "./history"

export type Blocks = PartialBlock[] | Block[]
export type OpenedDocument = { saver: AutoSaver<Blocks>; blocks: Blocks }

const contents = () => bf.collection("page_contents")
const userId = () => bf.auth.user?.id ?? ""

// ── Simpanan yang sedang berjalan ────────────────────────────────────────────

type Savable = {
  readonly unsaved: boolean
  subscribe: (listener: () => void) => () => void
  flush: () => Promise<void>
  dispose: () => void
}

/** Yang belum tersimpan, termasuk milik halaman yang sudah ditutup. */
const unsaved = new Set<Savable>()
const documents = new Map<string, AutoSaver<Blocks>>()
const opening = new Map<string, Promise<OpenedDocument>>()

/** Ikutkan `saver` dalam peringatan tutup tab dan penyimpanan saat keluar. */
export function trackSaver<T extends Savable>(saver: T): T {
  saver.subscribe(() => {
    if (saver.unsaved) unsaved.add(saver)
    else unsaved.delete(saver)
  })
  return saver
}

export const hasUnsaved = () => unsaved.size > 0
export const flushAll = () =>
  Promise.all([...unsaved].map((saver) => saver.flush())).then(() => {})

/** Pastikan server punya semua perubahan, sebelum membacanya kembali. */
export async function saveEverything() {
  await flushAll()
  if (hasUnsaved()) {
    throw new Error(
      "Some changes aren’t saved yet. Try again once you’re connected to the server."
    )
  }
}

// ── Cadangan di perangkat ────────────────────────────────────────────────────
// Ditulis saat server tidak bisa dihubungi, supaya menutup tab tidak
// menghilangkan tulisan. Dipulihkan saat halamannya dibuka lagi.

// Tiap tab punya cadangan sendiri. Kuncinya dipegang selama tab hidup, sehingga
// tab lain tidak mengambil tulisan yang masih dikerjakan di sini.

const TAB_ID = crypto.randomUUID()
const tabLock = (tab: string) => `ws-tab:${tab}`
void navigator.locks.request(tabLock(TAB_ID), () => new Promise(() => {}))

const draftPrefix = (user: string, page: string) => `ws-draft:${user}:${page}:`
const draftKey = (user: string, page: string) =>
  draftPrefix(user, page) + TAB_ID

function writeDraft(user: string, page: string, saver: AutoSaver<Blocks>) {
  if (!saver.draft) return
  const draft: Stored<Blocks> = { value: saver.draft, version: saver.version }
  try {
    localStorage.setItem(draftKey(user, page), JSON.stringify(draft))
  } catch {
    // Penyimpanan penuh: peringatan saat menutup tab tetap melindungi.
  }
}

/** Cadangan yang ditinggalkan tab yang sudah tertutup atau dimuat ulang. */
async function findOrphanedDraft(user: string, page: string) {
  const prefix = draftPrefix(user, page)
  const keys = Object.keys(localStorage).filter((k) => k.startsWith(prefix))
  for (const key of keys) {
    const closed = await navigator.locks.request(
      tabLock(key.slice(prefix.length)),
      { ifAvailable: true },
      (lock) => lock !== null
    )
    if (!closed) continue
    try {
      const draft = JSON.parse(localStorage.getItem(key)!) as Stored<Blocks>
      if (draft) return { key, ...draft }
    } catch {
      localStorage.removeItem(key)
    }
  }
  return null
}

/** Buang semua cadangan milik `user` di perangkat ini. */
export function clearDrafts(user: string) {
  Object.keys(localStorage)
    .filter((key) => key.startsWith(`ws-draft:${user}:`))
    .forEach((key) => localStorage.removeItem(key))
}

const writeAllDrafts = (user: string) =>
  documents.forEach((saver, page) => writeDraft(user, page, saver))

window.addEventListener("beforeunload", (event) => {
  if (!hasUnsaved()) return
  writeAllDrafts(userId())
  void flushAll()
  event.preventDefault()
})
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "hidden" || !hasUnsaved()) return
  writeAllDrafts(userId())
  void flushAll()
})

// Simpanan milik pengguna sebelumnya tidak boleh dikirim dengan akun lain.
onUserChange((previousId) => {
  writeAllDrafts(previousId)
  unsaved.forEach((saver) => saver.dispose())
  unsaved.clear()
  documents.forEach((saver) => saver.dispose())
  documents.clear()
  opening.clear()
  fileUrls.forEach((url) => void url.then(URL.revokeObjectURL, () => {}))
  fileUrls.clear()
})

// ── Isi halaman ──────────────────────────────────────────────────────────────

export async function loadContent(page: string): Promise<SavedContent> {
  try {
    const record = await contents().getOne(page)
    return {
      value: (record.content as Blocks | null) ?? [],
      version: record.updated,
      created: record.created,
    }
  } catch (error) {
    // Halaman baru belum punya isi; record-nya dibuat pada simpanan pertama.
    if (error instanceof ClientResponseError && error.status === 404) {
      return { value: [], version: "", created: "" }
    }
    throw error
  }
}

/** Isi beberapa halaman sekaligus. */
export async function loadContents(
  pages: string[]
): Promise<Map<string, Blocks>> {
  if (pages.length <= 20) {
    return new Map(
      await Promise.all(
        pages.map(async (id) => [id, (await loadContent(id)).value] as const)
      )
    )
  }
  const wanted = new Set(pages)
  const records = await contents().getFullList(50, { sort: "created" })
  return new Map(
    records
      .filter((record) => wanted.has(record.id))
      .map((record) => [record.id, (record.content as Blocks | null) ?? []])
  )
}

let contentListener:
  ((page: string, blocks: Blocks, saved: boolean) => void) | undefined
/** Dipanggil dengan isi halaman yang baru dibuka atau disimpan. */
export const onContent = (listener: typeof contentListener) => {
  contentListener = listener
}

const contentData = (value: Blocks) => ({
  content: value,
  text: blocksToText(value),
})

/** Record isi untuk halaman yang belum punya isi. ID-nya sama dengan halamannya. */
export const newContent = (page: string, value: Blocks) => ({
  ...contentData(value),
  userId: userId(),
  page,
})

export async function saveContent(
  page: string,
  value: Blocks,
  version: string
): Promise<string> {
  const record = await saveVersioned(() =>
    version
      ? contents().update(page, contentData(value), {
          expectedUpdated: version,
        })
      : contents().createWithId(page, newContent(page, value))
  )
  return record.updated
}

let beforeOpen: ((page: string) => Promise<void>) | undefined
/** Ditunggu sebelum sebuah halaman dibuka. */
export const onBeforeOpen = (wait: typeof beforeOpen) => {
  beforeOpen = wait
}

async function open(page: string): Promise<OpenedDocument> {
  await beforeOpen?.(page)
  const user = userId()
  const existing = documents.get(page)
  if (existing) {
    await existing.flush()
    if (existing.draft) return { saver: existing, blocks: existing.draft }
  }
  const stored = await loadContent(page)
  contentListener?.(page, stored.value, false)
  if (existing) closeDocument(page, existing)

  const draft = await findOrphanedDraft(user, page)
  const restore =
    draft && JSON.stringify(draft.value) !== JSON.stringify(stored.value)
  if (draft && !restore) localStorage.removeItem(draft.key)

  let known = stored
  const save = async (value: Blocks, version: string) => {
    const previous = known
    const updated = await saveContent(page, value, version)
    contentListener?.(page, value, true)
    known = {
      value,
      version: updated,
      created: previous.created || updated,
    }
    // Hanya bila isi yang baru saja ditimpa memang yang kita kenal.
    if (previous.version === version) {
      recordIfDue(page, previous, known).catch((error) =>
        console.warn("Couldn’t record history", error)
      )
    }
    return updated
  }
  const saver = trackSaver(
    new AutoSaver<Blocks>({
      version: restore ? draft.version : stored.version,
      save,
      load: () => loadContent(page),
    })
  )
  documents.set(page, saver)
  saver.subscribe(() => {
    if (saver.status === "saved") {
      localStorage.removeItem(draftKey(user, page))
    } else if (saver.status === "error" || saver.status === "conflict") {
      writeDraft(user, page, saver)
    }
  })
  if (!restore) return { saver, blocks: stored.value }
  saver.change(draft.value)
  writeDraft(user, page, saver)
  localStorage.removeItem(draft.key)
  return { saver, blocks: draft.value }
}

export function openDocument(page: string): Promise<OpenedDocument> {
  let result = opening.get(page)
  if (!result) {
    result = open(page).finally(() => opening.delete(page))
    opening.set(page, result)
  }
  return result
}

/**
 * Tambahkan `added` di akhir halaman yang tidak sedang terbuka. Gagal berarti
 * tidak ada yang berubah di sana.
 */
export async function appendContent(page: string, added: Blocks) {
  const { saver, blocks } = await openDocument(page)
  if (saver.unsaved) {
    throw new Error("The destination page still has unsaved changes.")
  }
  const list = [...blocks] as PartialBlock[]
  // Editor selalu menyisakan baris kosong di akhir halaman.
  while (list.length > 0 && isBlank([list.at(-1)!])) list.pop()
  const next = [...list, ...added] as Blocks
  saver.version = await saveContent(page, next, saver.version)
  contentListener?.(page, next, true)
}

function closeDocument(page: string, saver: AutoSaver<Blocks>) {
  saver.dispose()
  unsaved.delete(saver)
  if (documents.get(page) === saver) documents.delete(page)
}

/** Buang perubahan lokal; pembukaan berikutnya memuat versi server. */
export function discardDocument(page: string, saver: AutoSaver<Blocks>) {
  closeDocument(page, saver)
  localStorage.removeItem(draftKey(userId(), page))
}

/** Timpa versi terbaru di server, setelah mencatatnya di riwayat. */
export async function overwriteDocument(
  page: string,
  saver: AutoSaver<Blocks>
) {
  const current = await loadContent(page)
  await recordVersion(page, current)
  await saver.overwrite(current.version)
}

/** Ganti isi halaman dengan versi lama. Isi sekarang dicatat lebih dulu. */
export async function restoreVersion(
  page: string,
  saver: AutoSaver<Blocks>,
  blocks: Blocks
) {
  await saver.flush()
  if (saver.unsaved) {
    throw new Error("Your last changes aren’t saved yet. Try again later.")
  }
  const current = await loadContent(page)
  await recordVersion(page, current)
  saver.version = current.version
  saver.change(blocks)
  await saver.flush()
  return !saver.unsaved
}

/** Apakah tab atau perangkat lain sudah menyimpan versi yang lebih baru? */
export async function hasNewerVersion(page: string, saver: AutoSaver<Blocks>) {
  const known = saver.version
  if (saver.unsaved) return false
  const stored = await loadContent(page)
  return !saver.unsaved && saver.version === known && stored.version !== known
}

// ── File ─────────────────────────────────────────────────────────────────────

const fileUrls = new Map<string, Promise<string>>()

// Jenis lain (termasuk SVG dan HTML) bisa berisi skrip yang akan berjalan
// dengan hak akses aplikasi ini bila dibuka, jadi hanya bisa diunduh.
const INLINE_TYPES =
  /^(image\/(png|jpeg|gif|webp|avif|bmp)|video\/[\w.+-]+|audio\/[\w.+-]+|application\/pdf)$/

export async function uploadFile(page: string, file: File): Promise<string> {
  const form = new FormData()
  form.append("userId", userId())
  form.append("page", page)
  form.append("file", file)
  const record = await bf.collection("page_files").create(form)
  return `${FILE_SCHEME}${record.id}/${encodeURIComponent(String(record.file))}`
}

export function downloadFile(url: string): Promise<Blob> {
  const [id, name] = url.slice(FILE_SCHEME.length).split("/")
  return fetchPrivateFile(
    bf.files.getUrl("page_files", id, decodeURIComponent(name))
  )
}

export function resolveFileUrl(url: string): Promise<string> {
  if (!url.startsWith(FILE_SCHEME)) return Promise.resolve(url)
  let result = fileUrls.get(url)
  if (!result) {
    result = downloadFile(url).then((blob) =>
      URL.createObjectURL(
        INLINE_TYPES.test(blob.type)
          ? blob
          : new Blob([blob], { type: "application/octet-stream" })
      )
    )
    result.catch(() => fileUrls.delete(url))
    fileUrls.set(url, result)
  }
  return result
}
