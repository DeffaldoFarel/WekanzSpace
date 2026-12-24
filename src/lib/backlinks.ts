import { useQuery } from "@tanstack/react-query"
import { bf } from "./baseforge"
import { flushAll } from "./documents"

/** ID halaman yang isinya menautkan ke `page`. */
export const useBacklinks = (page: string) =>
  useQuery({
    queryKey: ["backlinks", bf.auth.user?.id, page],
    queryFn: async () => {
      // Tautan yang baru ditulis di halaman sebelumnya mungkin belum terkirim.
      await flushAll()
      // ID halaman acak, jadi hanya muncul di isi halaman sebagai tautan.
      const records = await bf.collection("page_contents").getFullList(50, {
        filter: `content ~ "${page}"`,
        sort: "created",
      })
      return records.map((record) => record.id).filter((id) => id !== page)
    },
  })
