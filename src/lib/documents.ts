import type { Block, PartialBlock } from "@blocknote/core"
import { ClientResponseError } from "@wekanz/baseforge"
import { AutoSaver, ConflictError, type Stored } from "./auto-saver"
import { bf, fetchPrivateFile, onUserChange } from "./baseforge"
import { blocksToText } from "./block-text"
import { recordIfDue, recordVersion, type SavedContent } from "./history"

export type Blocks = PartialBlock[] | Block[]
export type OpenedDocument = { saver: AutoSaver<Blocks>; blocks: Blocks }

const contents = () => bf.collection("page_contents")
const userId = () => bf.auth.user?.id ?? ""

// ── Simpanan yang sedang berjalan ────────────────────────────────────────────

/** Yang belum tersimpan, termasuk milik halaman yang sudah ditutup. */
const unsaved = new Set<AutoSaver<unknown>>()
const documents = new Map<string, AutoSaver<Blocks>>()
const opening = new Map<string, Promise<OpenedDocument>>()

/** Ikutkan `saver` dalam peringatan tutup tab dan penyimpanan saat keluar. */
export function trackSaver<T>(saver: AutoSaver<T>): AutoSaver<T> {
  const entry = saver as unknown as AutoSaver<unknown>
  saver.subscribe(() => {
    if (saver.unsaved) unsaved.add(entry)
    else unsaved.delete(entry)
  })
  return saver
}

export const hasUnsaved = () => unsaved.size > 0
export const flushAll = () =>
  Promise.all([...unsaved].map((saver) => saver.flush())).then(() => {})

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

export async function saveContent(
  page: string,
  value: Blocks,
  version: string
): Promise<string> {
  const data = { content: value, text: blocksToText(value) }
  try {
    const record = version
      ? await contents().update(page, data, { expectedUpdated: version })
      : await contents().createWithId(page, { ...data, userId: userId(), page })
    return record.updated
  } catch (error) {
    if (
      error instanceof ClientResponseError &&
      (error.code === "VERSION_CONFLICT" || error.code === "DOCUMENT_ID_TAKEN")
    ) {
      throw new ConflictError()
    }
    throw error
  }
}

async function open(page: string): Promise<OpenedDocument> {
  const user = userId()
  const existing = documents.get(page)
  if (existing) {
    await existing.flush()
    if (existing.draft) return { saver: existing, blocks: existing.draft }
  }
  const stored = await loadContent(page)
  if (existing) closeDocument(page, existing)

  const draft = await findOrphanedDraft(user, page)
  const restore =
    draft && JSON.stringify(draft.value) !== JSON.stringify(stored.value)
  if (draft && !restore) localStorage.removeItem(draft.key)

  let known = stored
  const save = async (value: Blocks, version: string) => {
    const previous = known
    const updated = await saveContent(page, value, version)
    known = {
      value,
      version: updated,
      created: previous.created || updated,
    }
    // Hanya bila isi yang baru saja ditimpa memang yang kita kenal.
    if (previous.version === version) {
      recordIfDue(page, previous, known).catch((error) =>
        console.warn("Riwayat gagal dicatat", error)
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

function closeDocument(page: string, saver: AutoSaver<Blocks>) {
  saver.dispose()
  unsaved.delete(saver as unknown as AutoSaver<unknown>)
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
    throw new Error("Perubahan terakhir belum tersimpan. Coba lagi nanti.")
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

const FILE_SCHEME = "wekanz-file:"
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

export function resolveFileUrl(url: string): Promise<string> {
  if (!url.startsWith(FILE_SCHEME)) return Promise.resolve(url)
  let result = fileUrls.get(url)
  if (!result) {
    const [id, name] = url.slice(FILE_SCHEME.length).split("/")
    result = fetchPrivateFile(
      bf.files.getUrl("page_files", id, decodeURIComponent(name))
    ).then((blob) =>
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
