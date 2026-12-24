import { queryOptions, useQuery } from "@tanstack/react-query"
import { ClientResponseError } from "@wekanz/baseforge"
import { toast } from "sonner"
import { bf, errorMessage } from "./baseforge"
import { queryClient } from "./pages"

const favorites = () => bf.collection("favorites")
const userId = () => bf.auth.user?.id ?? ""

const favoritesQuery = () =>
  queryOptions({
    queryKey: ["favorites", userId()],
    refetchOnMount: false,
    queryFn: async () =>
      // ID record sama dengan ID halamannya.
      (await favorites().getFullList(500, { sort: "created" })).map(
        (f) => f.id
      ),
  })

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
    toast.error(errorMessage(error))
    void queryClient.invalidateQueries({ queryKey })
  }
}
