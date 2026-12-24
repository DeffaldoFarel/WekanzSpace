import { QueryClient, queryOptions, useQuery } from "@tanstack/react-query"
import { ClientResponseError } from "@wekanz/baseforge"
import { toast } from "sonner"
import { bf, errorMessage, onUserChange } from "./baseforge"
import { edit, pendingValue } from "./edits"
import { isInTrash, lastPosition, type Page } from "./page-tree"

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
onUserChange(() => queryClient.clear())

const collection = () => bf.collection("pages")
const userId = () => bf.auth.user?.id ?? ""

const titleKey = (id: string) => `title:${id}`

/** Judul yang sedang diketik di halamannya dan belum sampai ke server. */
const typedTitles = new Map<string, string>()
onUserChange(() => typedTitles.clear())

const pagesQuery = () =>
  queryOptions({
    queryKey: ["pages", userId()],
    // Selalu dipakai kerangka aplikasi, dan diperbarui saat kembali ke tab ini.
    // Komponen lain yang ikut membacanya tidak perlu memuatnya lagi.
    refetchOnMount: false,
    queryFn: async () => {
      const pages = await collection().getFullList<Page>(500, {
        sort: "created",
      })
      return pages.map((page) => ({
        ...page,
        title:
          pendingValue<string>(titleKey(page.id)) ??
          typedTitles.get(page.id) ??
          page.title,
      }))
    },
  })

export const usePages = () => useQuery(pagesQuery())
export const fetchPages = () => queryClient.fetchQuery(pagesQuery())

export const cachedPages = () =>
  queryClient.getQueryData(pagesQuery().queryKey) ?? []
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

/** Langsung tampil di layar; dikembalikan ke data server bila gagal disimpan. */
export async function updatePage(id: string, patch: Partial<Page>) {
  // Pemuatan daftar yang sedang berjalan akan menimpa perubahan ini.
  await queryClient.cancelQueries({ queryKey: pagesQuery().queryKey })
  patchCachedPage(id, patch)
  try {
    const { updated } = await collection().update<Page>(id, patch)
    // Hanya yang diubah: judul di server bisa lebih lama dari yang diketik.
    patchCachedPage(id, { ...patch, updated })
    return true
  } catch (error) {
    toast.error(errorMessage(error))
    void refreshPages()
    return false
  }
}

export function typeTitle(id: string, title: string) {
  typedTitles.set(id, title)
  patchCachedPage(id, { title })
}

export async function saveTitle(id: string, title: string) {
  const { updated } = await collection().update<Page>(id, { title })
  if (typedTitles.get(id) === title) {
    // Pemuatan yang dimulai sebelum ini bisa membawa judul lama.
    await queryClient.cancelQueries({ queryKey: pagesQuery().queryKey })
    typedTitles.delete(id)
  }
  return updated
}

/** Ganti judul dari luar halamannya, misalnya dari sel tabel. */
export function renamePage(id: string, title: string) {
  void queryClient.cancelQueries({ queryKey: pagesQuery().queryKey })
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

export async function createPage(
  parent: string | null,
  title = "",
  look: Pick<Page, "icon" | "cover" | "template" | "layout"> = {}
): Promise<Page | null> {
  try {
    const page = await collection().create<Page>({
      userId: userId(),
      title,
      parent,
      ...look,
      position: lastPosition(cachedPages(), parent),
    })
    setPages((pages) => [...pages.filter((p) => p.id !== page.id), page])
    return page
  } catch (error) {
    toast.error(errorMessage(error))
    return null
  }
}

export const movePage = (
  id: string,
  target: Pick<Page, "parent" | "position">
) => updatePage(id, target)

export const trashPage = (id: string) =>
  updatePage(id, { trashedAt: new Date().toISOString() })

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
    await collection().delete(id)
    setPages((pages) => pages.filter((p) => p.id !== id))
  } catch (error) {
    toast.error(errorMessage(error))
  }
  // Sub-halamannya ikut terhapus di server.
  await refreshPages()
}

export type ContentMatch = { page: string; text: string }

export const useContentSearch = (query: string) =>
  useQuery({
    queryKey: ["search", userId(), query],
    enabled: query.length >= 2,
    staleTime: 10_000,
    queryFn: async () => {
      const result = await bf
        .collection("page_contents")
        .getList<ContentMatch>(1, 20, { search: query })
      return result.items.map(({ page, text }) => ({ page, text: text ?? "" }))
    },
  })
