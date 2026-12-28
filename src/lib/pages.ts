import { useSyncExternalStore } from "react"
import {
  QueryClient,
  queryOptions,
  useQuery,
  type QueryKey,
} from "@tanstack/react-query"
import { ClientResponseError } from "@wekanz/baseforge"
import {
  bf,
  inTransactions,
  loadAll,
  onUserChange,
  saveVersioned,
  showError,
} from "./baseforge"
import { onBeforeOpen } from "./documents"
import { edit, finish, pendingValue } from "./edits"
import { trackLoads, whileLive } from "./freshness"
import { record } from "./undo"
import {
  nameOf,
  isInTrash,
  lastPosition,
  withNames,
  type Page,
} from "./page-tree"

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (count, error) =>
        count < 2 &&
        !(
          error instanceof ClientResponseError &&
          error.status >= 400 &&
          error.status < 500
        ),
    },
  },
})
trackLoads(queryClient)
onUserChange(() => queryClient.clear())

/**
 * Hentikan pemuatan yang akan menimpa perubahan di layar. Pemuatan pertama
 * diulang dari awal: tanpa itu daftarnya tidak pernah tampil.
 */
export async function stopLoading(queryKey: QueryKey) {
  const stopped = queryClient.cancelQueries({ queryKey })
  if (queryClient.getQueryData(queryKey) === undefined) {
    void queryClient.refetchQueries({ queryKey })
  }
  await stopped
}

const collection = () => bf.collection("pages")
const userId = () => bf.auth.user?.id ?? ""

const titleKey = (id: string) => `title:${id}`
const newKey = (id: string) => `new:${id}`

/** Judul yang sedang diketik di halamannya dan belum sampai ke server. */
const typedTitles = new Map<string, string>()
onUserChange(() => typedTitles.clear())

const pagesQuery = () =>
  queryOptions({
    queryKey: ["pages", userId()],
    // Selalu dipakai kerangka aplikasi, dan diperbarui oleh live.ts.
    // Komponen lain yang ikut membacanya tidak perlu memuatnya lagi.
    refetchOnMount: false,
    staleTime: whileLive,
    queryFn: async () => {
      const pages = await loadAll<Page>("pages")
      const known = new Set(pages.map((page) => page.id))
      const creating = allCachedPages().filter(
        ({ id }) => !known.has(id) && pendingValue(newKey(id))
      )
      return [...pages, ...creating].map(withTypedTitle)
    },
  })

const withTypedTitle = (page: Page): Page => ({
  ...page,
  title:
    pendingValue<string>(titleKey(page.id)) ??
    typedTitles.get(page.id) ??
    page.title,
})

const visible = (pages: Page[]) => pages.filter((page) => !page.synced)

// Nama baris dari kolom lain ditempelkan di sini, supaya sama di semua tempat.
let names: ReadonlyMap<string, string> = new Map()
let named = visible
const nameListeners = new Set<() => void>()
/** Pasang nama baris dari `rowNames`. */
export function showRowNames(next: ReadonlyMap<string, string>) {
  const same =
    next.size === names.size &&
    [...next].every(([id, name]) => names.get(id) === name)
  if (same) return
  names = next
  named = (pages) => withNames(visible(pages), next)
  nameListeners.forEach((listener) => listener())
}
onUserChange(() => showRowNames(new Map()))
const onNames = (listener: () => void) => {
  nameListeners.add(listener)
  return () => void nameListeners.delete(listener)
}
const hidden = (pages: Page[]) => pages.filter((page) => page.synced)

export const usePages = () =>
  useQuery({
    ...pagesQuery(),
    select: useSyncExternalStore(onNames, () => named),
  })
export const fetchPages = async () => named(await fetchAllPages())
export const cachedPages = () => named(allCachedPages())
/** Tanpa nama dari kolom lain, untuk menghitung nama itu sendiri. */
export const usePlainPages = () =>
  useQuery({ ...pagesQuery(), select: visible })
export const cachedPlainPages = () => visible(allCachedPages())

/** Tempat isi synced block, yang tidak ikut di daftar-daftar di atas. */
export const useSyncedPages = () =>
  useQuery({ ...pagesQuery(), select: hidden }).data
/** Termasuk tempat isi synced block. */
export const fetchAllPages = () =>
  queryClient.fetchQuery({ ...pagesQuery(), staleTime: 0 })
export const allCachedPages = (): Page[] =>
  queryClient.getQueryData<Page[]>(["pages", userId()]) ?? []

function setPages(update: (pages: Page[]) => Page[]) {
  queryClient.setQueryData(pagesQuery().queryKey, (pages) =>
    pages ? update(pages) : pages
  )
}
export const refreshPages = () =>
  queryClient.invalidateQueries({ queryKey: pagesQuery().queryKey })

/** Mengubah halaman di layar saja, tanpa menyimpan. */
export const patchCachedPage = (id: string, patch: Partial<Page>) =>
  setPages((pages) => pages.map((p) => (p.id === id ? { ...p, ...patch } : p)))

/**
 * Halaman dari `startPage` harus ada di server sebelum apa pun disimpan
 * untuknya. Halaman lain tidak perlu menunggu.
 */
export const pageCreated = (id: string) => finish(newKey(id))
onBeforeOpen(pageCreated)

/** Halaman yang perubahannya sedang dikirim, dan berapa banyak. */
const sending = new Map<string, number>()

/** Tampilkan perubahan dari tempat lain. Lihat live.ts. */
export function receivePage(record: Page, deleted: boolean): boolean {
  const { id, updated } = record
  const { queryKey } = pagesQuery()
  const busy =
    queryClient.isFetching({ queryKey }) > 0 ||
    sending.has(id) ||
    pendingValue(newKey(id)) !== undefined
  if (busy) return false
  const known = allCachedPages().find((page) => page.id === id)
  if (deleted) {
    if (known) setPages((pages) => pages.filter((page) => page.id !== id))
  } else if (!known) {
    setPages((pages) => [...pages, withTypedTitle(record)])
  } else if (known.updated < updated) {
    patchCachedPage(id, withTypedTitle(record))
  }
  return true
}

/** Langsung tampil di layar; dikembalikan ke data server bila gagal disimpan. */
export async function updatePage(id: string, patch: Partial<Page>) {
  sending.set(id, (sending.get(id) ?? 0) + 1)
  try {
    return await sendPage(id, patch)
  } finally {
    const others = sending.get(id)! - 1
    if (others > 0) sending.set(id, others)
    else sending.delete(id)
  }
}

async function sendPage(id: string, patch: Partial<Page>) {
  // Pemuatan daftar yang sedang berjalan akan menimpa perubahan ini.
  await stopLoading(pagesQuery().queryKey)
  patchCachedPage(id, patch)
  try {
    await pageCreated(id)
    const { updated } = await collection().update<Page>(id, patch)
    // Hanya yang diubah: judul di server bisa lebih lama dari yang diketik.
    patchCachedPage(id, { ...patch, updated })
    return true
  } catch (error) {
    showError(error)
    void refreshPages()
    return false
  }
}

export function typeTitle(id: string, title: string) {
  typedTitles.set(id, title)
  patchCachedPage(id, { title })
}

export async function saveTitle(id: string, title: string) {
  await pageCreated(id)
  const { updated } = await collection().update<Page>(id, { title })
  if (typedTitles.get(id) === title) {
    // Pemuatan yang dimulai sebelum ini bisa membawa judul lama.
    await stopLoading(pagesQuery().queryKey)
    typedTitles.delete(id)
  }
  return updated
}

/**
 * Ganti judul dari luar halamannya, misalnya dari sel tabel. `typing` bila
 * dipanggil untuk setiap hurufnya.
 */
export function renamePage(id: string, title: string, typing = false) {
  const titleNow = () => allCachedPages().find((p) => p.id === id)?.title ?? ""
  const from = titleNow()
  setTitle(id, title)
  if (from === title) return
  record({
    from,
    to: title,
    place: typing ? titleKey(id) : undefined,
    apply: (from, to) => {
      // Yang sudah diganti lagi setelahnya dibiarkan.
      if (titleNow() === from) setTitle(id, to)
    },
  })
}

function setTitle(id: string, title: string) {
  void stopLoading(pagesQuery().queryKey)
  const current = cachedPages().find((p) => p.id === id)?.title ?? ""
  edit<string>(
    titleKey(id),
    () => ({
      value: current,
      version: "",
      save: (value) => saveTitle(id, value),
      load: async () => ({
        value: (await collection().getOne<Page>(id)).title ?? "",
        version: "",
      }),
      onChange: ({ value }) => patchCachedPage(id, { title: value }),
    }),
    () => title
  )
}

/**
 * Halaman kosong yang langsung tampil dan bisa diisi, sementara pembuatannya di
 * server menyusul dan dicoba lagi bila koneksinya terputus.
 */
export function startPage(
  parent: string,
  position = lastPosition(cachedPages(), parent)
): string {
  const id = crypto.randomUUID()
  const now = new Date().toISOString()
  const page: Page = {
    id,
    title: "",
    parent,
    position,
    trashedAt: null,
    created: now,
    updated: now,
  }
  const { title } = page
  edit<Page | null>(
    newKey(id),
    () => ({
      value: null,
      version: "",
      save: async (_, version) => {
        // Percobaan sebelumnya ternyata sampai, hanya jawabannya yang hilang.
        if (version) return version
        await pageCreated(parent)
        const { created, updated } = await saveVersioned(() =>
          collection().createWithId<Page>(id, {
            userId: userId(),
            title,
            parent,
            position,
          })
        )
        // Pemuatan yang dimulai sebelum ini belum berisi halamannya.
        await stopLoading(pagesQuery().queryKey)
        patchCachedPage(id, { created, updated })
        return updated
      },
      load: async () => {
        const stored = await collection().getOne<Page>(id)
        return { value: stored, version: stored.updated }
      },
      // Judulnya bisa sudah diketik; yang sudah tampil tidak ditimpa.
      onChange: ({ value }) =>
        setPages((pages) => {
          if (!value) return pages.filter((p) => p.id !== id)
          return pages.some((p) => p.id === id) ? pages : [...pages, value]
        }),
    }),
    () => page
  )
  return id
}

export async function createPage(
  parent: string | null,
  title = "",
  look: Pick<Page, "icon" | "cover" | "template" | "layout" | "synced"> = {}
): Promise<Page | null> {
  try {
    if (parent) await pageCreated(parent)
    const page = await collection().create<Page>({
      userId: userId(),
      title,
      parent,
      ...look,
      position: lastPosition(cachedPages(), parent),
    })
    // Pemuatan yang dimulai sebelum ini belum berisi halamannya.
    await stopLoading(pagesQuery().queryKey)
    setPages((pages) => [...pages.filter((p) => p.id !== page.id), page])
    return page
  } catch (error) {
    showError(error)
    return null
  }
}

export const movePage = (
  id: string,
  target: Pick<Page, "parent" | "position">
) => updatePage(id, target)

/** Yang dikunci harus dibuka kuncinya dulu. */
export async function trashPage(id: string) {
  const page = cachedPages().find((p) => p.id === id)
  if (page?.locked) {
    showError(
      new Error(
        `“${nameOf(page)}” is locked. Unlock it before moving it to the Trash.`
      )
    )
    return false
  }
  return updatePage(id, { trashedAt: new Date().toISOString() })
}

/** Banyak halaman ke Sampah atau kembali, dengan sedikit permintaan. */
export async function trashPages(ids: string[], trashed: boolean) {
  await stopLoading(pagesQuery().queryKey)
  const wanted = new Set(ids)
  const found = cachedPages().filter((p) => wanted.has(p.id) && !p.locked)
  const moved = new Set(found.map((page) => page.id))
  const trashedAt = trashed ? new Date().toISOString() : null
  setPages((pages) =>
    pages.map((page) => (moved.has(page.id) ? { ...page, trashedAt } : page))
  )
  try {
    await inTransactions(
      found.map(({ id }) => ({
        action: "update",
        collection: "pages",
        id,
        data: { trashedAt },
      }))
    )
  } catch (error) {
    showError(error)
  }
  await refreshPages()
}

export function restorePage(page: Page) {
  const pages = cachedPages()
  // Induk yang hilang atau masih di sampah akan membuatnya tetap tersembunyi.
  const reachable =
    page.parent === null ||
    (pages.some((p) => p.id === page.parent) && !isInTrash(pages, page.parent))
  return updatePage(page.id, {
    trashedAt: null,
    ...(!reachable && { parent: null, position: lastPosition(pages, null) }),
  })
}

export async function deletePage(id: string) {
  try {
    await pageCreated(id)
    await collection().delete(id)
    setPages((pages) => pages.filter((p) => p.id !== id))
  } catch (error) {
    showError(error)
  }
  // Sub-halamannya ikut terhapus di server.
  await refreshPages()
}
