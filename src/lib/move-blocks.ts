import { DATABASE, fileRefs, rewriteBlocks } from "./blocks"
import { copyFile } from "./copy-pages"
import { appendContent, type Blocks } from "./documents"
import { cachedPages, movePage } from "./pages"
import { resolveDrop } from "./page-tree"

/**
 * Tulis `blocks` di akhir halaman `target`. Filenya disalin, karena file asli
 * terhapus bersama halaman asalnya.
 */
export async function sendBlocks(blocks: Blocks, target: string) {
  const files = new Map<string, string>()
  for (const { url, name } of fileRefs(blocks)) {
    const copy = await copyFile(url, name, target)
    if (copy) files.set(url, copy)
  }
  await appendContent(
    target,
    rewriteBlocks(blocks, { file: (url) => files.get(url) ?? url })
  )
}

const tablesIn = (blocks: Blocks): string[] =>
  (blocks as { type: string; props: object; children: Blocks }[]).flatMap(
    ({ type, props, children }) => [
      ...(type === DATABASE && "databaseId" in props
        ? [String(props.databaseId)]
        : []),
      ...tablesIn(children ?? []),
    ]
  )

/** Tabel milik halaman asal ikut pindah, kecuali masih tampil di sana. */
export async function moveTables(
  moved: Blocks,
  remaining: Blocks,
  source: string,
  target: string
) {
  const kept = new Set(tablesIn(remaining))
  for (const id of new Set(tablesIn(moved))) {
    const pages = cachedPages()
    const table = pages.find((page) => page.id === id)
    if (table?.parent !== source || kept.has(id)) continue
    const place = resolveDrop(pages, id, target, "inside")
    if (place) await movePage(id, place)
  }
}
