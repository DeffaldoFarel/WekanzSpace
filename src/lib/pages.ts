import { QueryClient, queryOptions, useQuery } from "@tanstack/react-query"
import { ClientResponseError } from "@wekanz/baseforge"
import { toast } from "sonner"
import { bf, errorMessage, onUserChange } from "./baseforge"
import { saveContent, type Blocks } from "./documents"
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

const pagesQuery = () =>
  queryOptions({
    queryKey: ["pages", userId()],
    queryFn: async () => {
      const pages = await collection().getFullList<Page>(500, {
        sort: "created",
      })
      return pages.map((page) => ({
        ...page,
        title: pendingValue<string>(titleKey(page.id)) ?? page.title,
      }))
    },
  })

export const usePages = () => useQuery(pagesQuery())

const cachedPages = () => queryClient.getQueryData(pagesQuery().queryKey) ?? []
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
async function updatePage(id: string, patch: Partial<Page>) {
  // Pemuatan daftar yang sedang berjalan akan menimpa perubahan ini.
  await queryClient.cancelQueries({ queryKey: pagesQuery().queryKey })
  patchCachedPage(id, patch)
  try {
    patchCachedPage(id, await collection().update<Page>(id, patch))
    return true
  } catch (error) {
    toast.error(errorMessage(error))
    void refreshPages()
    return false
  }
}

export const saveTitle = async (id: string, title: string) =>
  (await collection().update<Page>(id, { title })).updated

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
  title = ""
): Promise<Page | null> {
  try {
    const page = await collection().create<Page>({
      userId: userId(),
      title,
      parent,
      position: lastPosition(cachedPages(), parent),
    })
    setPages((pages) => [...pages.filter((p) => p.id !== page.id), page])
    return page
  } catch (error) {
    toast.error(errorMessage(error))
    return null
  }
}

/** Menyimpan `blocks` sebagai halaman baru di sebelah halaman asalnya. */
export async function createCopy(source: Page, blocks: Blocks) {
  const page = await createPage(
    source.parent,
    `${source.title || "Tanpa judul"} (salinan)`
  )
  if (!page) return null
  try {
    await saveContent(page.id, blocks, "")
    return page
  } catch (error) {
    toast.error(errorMessage(error))
    void deletePage(page.id)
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
