import { useQuery } from "@tanstack/react-query"
import { bf, loadAll } from "./baseforge"
import { showsTable } from "./blocks"
import { flushAll, type Blocks } from "./documents"
import { allCachedPages } from "./pages"

const userId = () => bf.auth.user?.id ?? ""
const isSynced = (id: string) =>
  allCachedPages().some((page) => page.id === id && page.synced)

/**
 * ID halaman yang isinya memuat `id`, sebuah halaman atau synced block. Yang
 * memuatnya lewat synced block juga terhitung.
 */
async function findUses(id: string, seen = new Set([id])): Promise<string[]> {
  // ID halaman acak, jadi hanya muncul di isi halaman sebagai tautan.
  const records = await loadAll<{ id: string }>("page_contents", {
    filter: `content ~ "${id}"`,
    fields: "id",
  })
  const found: string[] = []
  for (const { id: page } of records) {
    if (seen.has(page)) continue
    seen.add(page)
    if (isSynced(page)) found.push(...(await findUses(page, seen)))
    else found.push(page)
  }
  return found
}

/** ID halaman yang menampilkan tabel `id`; yang hanya menautkannya tidak. */
export async function findTableHosts(id: string): Promise<string[]> {
  const records = await bf.collection("page_contents").getFullList(50, {
    filter: `content ~ "${id}"`,
    sort: "created",
    fields: "content",
  })
  const hosts = await Promise.all(
    records
      .filter(({ content }) => showsTable((content ?? []) as Blocks, id))
      .map(({ id: page }) => (isSynced(page) ? findUses(page) : [page]))
  )
  return [...new Set(hosts.flat())]
}

/** ID halaman yang isinya menautkan ke `page`. */
export const useBacklinks = (page: string) =>
  useQuery({
    queryKey: ["backlinks", userId(), page],
    queryFn: async () => {
      // Tautan yang baru ditulis di halaman sebelumnya mungkin belum terkirim.
      await flushAll()
      return findUses(page)
    },
  })

/** Halaman yang menampilkan tiap synced block di `ids`. */
export async function findSyncedHosts(ids: string[]) {
  await flushAll()
  const hosts = await Promise.all(ids.map((id) => findUses(id)))
  return new Map(ids.map((id, index) => [id, hosts[index]]))
}
export const useSyncedHosts = (ids: string[]) =>
  useQuery({
    queryKey: ["synced-hosts", userId(), ids],
    enabled: ids.length > 0,
    queryFn: () => findSyncedHosts(ids),
  })

export type ContentMatch = { page: string; text: string }

/** Halaman yang tulisannya cocok, yang paling cocok lebih dulu. */
export async function searchContents(query: string): Promise<ContentMatch[]> {
  const { items } = await bf
    .collection("page_contents")
    .getList<ContentMatch>(1, 20, { search: query, fields: "page,text" })
  const matches = await Promise.all(
    items.map(async ({ page, text }) => {
      const pages = isSynced(page) ? await findUses(page) : [page]
      return pages.map((id) => ({ page: id, text: text ?? "" }))
    })
  )
  // Halaman dan synced block di dalamnya bisa sama-sama cocok.
  const first = new Map<string, ContentMatch>()
  for (const match of matches.flat()) {
    if (!first.has(match.page)) first.set(match.page, match)
  }
  return [...first.values()]
}

export const useContentSearch = (query: string) =>
  useQuery({
    queryKey: ["search", userId(), query],
    enabled: query.length >= 2,
    staleTime: 10_000,
    queryFn: () => searchContents(query),
  })
