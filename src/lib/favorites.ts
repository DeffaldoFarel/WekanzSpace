import { queryOptions, useQuery } from "@tanstack/react-query"
import { ClientResponseError } from "@wekanz/baseforge"
import { bf, loadAll, showError } from "./baseforge"
import { whileLive } from "./freshness"
import { queryClient } from "./pages"

const favorites = () => bf.collection("favorites")
const userId = () => bf.auth.user?.id ?? ""

const favoritesQuery = () =>
  queryOptions({
    queryKey: ["favorites", userId()],
    refetchOnMount: false,
    staleTime: whileLive,
    queryFn: async () =>
      // ID record sama dengan ID halamannya.
      (await loadAll<{ id: string }>("favorites")).map((f) => f.id),
  })

export const fetchFavorites = () =>
  queryClient.fetchQuery({ ...favoritesQuery(), staleTime: 0 })
export const refreshFavorites = () =>
  queryClient.invalidateQueries(favoritesQuery())

/** Tampilkan perubahan dari tempat lain. Lihat live.ts. */
export function receiveFavorite(
  { id }: { id: string },
  deleted: boolean
): boolean {
  const query = favoritesQuery()
  const known = queryClient.getQueryData(query.queryKey)
  if (known && known.includes(id) === deleted) {
    void refreshFavorites()
  }
  return true
}

const NONE: string[] = []
/** ID halaman favorit, yang terlama lebih dulu. */
export const useFavorites = () => useQuery(favoritesQuery()).data ?? NONE

/** Langsung tampil di layar; dikembalikan bila gagal disimpan. */
export async function setFavorite(page: string, favorite: boolean) {
  const { queryKey } = favoritesQuery()
  await queryClient.cancelQueries({ queryKey })
  queryClient.setQueryData(queryKey, (ids = []) => {
    const others = ids.filter((id) => id !== page)
    return favorite ? [...others, page] : others
  })
  try {
    if (favorite) {
      await favorites().createWithId(page, { userId: userId(), page })
    } else {
      await favorites().delete(page)
    }
  } catch (error) {
    // Tab lain sudah melakukannya lebih dulu.
    const done =
      error instanceof ClientResponseError &&
      (favorite ? error.code === "DOCUMENT_ID_TAKEN" : error.status === 404)
    if (done) return
    showError(error)
    void queryClient.invalidateQueries({ queryKey })
  }
}
