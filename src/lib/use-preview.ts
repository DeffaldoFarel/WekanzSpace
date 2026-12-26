import { useQuery } from "@tanstack/react-query"
import { bf } from "./baseforge"
import { onContent, onStoredContent, type Blocks } from "./documents"
import { queryClient } from "./pages"
import { previewOf, type PreviewItem } from "./preview"

const KEY = "page-preview"
const PER_REQUEST = 25

type Waiting = {
  page: string
  resolve: (items: PreviewItem[]) => void
  reject: (error: unknown) => void
}
let waiting: Waiting[] = []

async function load(list: Waiting[]) {
  try {
    const records = await bf
      .collection("page_contents")
      .getFullList(PER_REQUEST, {
        filter: list.map(({ page }) => `id = "${page}"`).join(" || "),
        fields: "content",
      })
    const found = new Map(records.map((r) => [r.id, r.content as Blocks]))
    // Halaman yang belum pernah ditulisi tidak punya record isi.
    for (const { page, resolve } of list)
      resolve(previewOf(found.get(page) ?? []))
  } catch (error) {
    list.forEach(({ reject }) => reject(error))
  }
}

/** Kartu yang tampil bersamaan dibaca dengan beberapa permintaan saja. */
const loadPreview = (page: string) =>
  new Promise<PreviewItem[]>((resolve, reject) => {
    if (waiting.length === 0) {
      setTimeout(() => {
        const list = waiting
        waiting = []
        for (let i = 0; i < list.length; i += PER_REQUEST)
          void load(list.slice(i, i + PER_REQUEST))
      })
    }
    waiting.push({ page, resolve, reject })
  })

export const usePreview = (page: string) =>
  useQuery({
    queryKey: [KEY, page],
    queryFn: () => loadPreview(page),
    staleTime: 60_000,
  })

// Yang ditulis di sini maupun di tempat lain langsung terlihat di kartunya.
onContent((page, blocks) => {
  queryClient.setQueryData<PreviewItem[]>(
    [KEY, page],
    (known) => known && previewOf(blocks)
  )
})
onStoredContent((page) => {
  void queryClient.invalidateQueries({ queryKey: page ? [KEY, page] : [KEY] })
})
