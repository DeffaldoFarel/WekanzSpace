import { shownRefs } from "./blocks"
import { copyFiles } from "./copy-files"
import { appendContent, type Blocks } from "./documents"
import { cachedPages, movePage } from "./pages"
import { resolveDrop } from "./page-tree"

/**
 * Tulis `blocks` di akhir halaman `target`. Filenya disalin, karena file asli
 * terhapus bersama halaman asalnya.
 */
export async function sendBlocks(blocks: Blocks, target: string) {
  await appendContent(target, await copyFiles(blocks, target))
}

/** Tabel milik halaman asal ikut pindah, kecuali masih tampil di sana. */
export async function moveTables(
  moved: Blocks,
  remaining: Blocks,
  source: string,
  target: string
) {
  const kept = new Set(shownRefs(remaining).tables)
  for (const id of shownRefs(moved).tables) {
    const pages = cachedPages()
    const table = pages.find((page) => page.id === id)
    if (table?.parent !== source || kept.has(id)) continue
    const place = resolveDrop(pages, id, target, "inside")
    if (place) await movePage(id, place)
  }
}
