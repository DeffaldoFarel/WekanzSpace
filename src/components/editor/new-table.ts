import { insertOrUpdateBlockForSlashMenu } from "@blocknote/core"
import { DATABASE } from "@/lib/blocks"
import { createDatabase } from "@/lib/databases"
import { askToImport } from "@/lib/importing"
import { deletePage } from "@/lib/pages"
import type { ViewType } from "@/lib/table"
import { asOne } from "@/lib/undo"
import type { Editor } from "./schema"

/** ID blok yang tabel atau isinya sedang dibuat di server. */
const creating = new Set<string>()
export const isCreating = (block: string) => creating.has(block)
/** Tandai `blocks`; hasilnya menghapus tandanya lagi. */
export function markCreating(...blocks: string[]) {
  blocks.forEach((block) => creating.add(block))
  return () => blocks.forEach((block) => creating.delete(block))
}

/** Tabel baru yang namanya belum diketik. */
const unnamed = new Set<string>()
/** Benar sekali saja untuk tiap tabel baru. */
export const takeUnnamed = (id: string) => unnamed.delete(id)

/** Tabel baru langsung jadi di tempat kursor, tanpa bertanya lebih dulu. */
export const insertNewTable = (...args: Parameters<typeof insertTable>) =>
  asOne(() => insertTable(...args))

async function insertTable(editor: Editor, pageId: string, viewType: ViewType) {
  // Baris kosong tempat kursor berubah menjadi blok ini; selain itu bloknya baru.
  // Ditandai lebih dulu, karena langsung digambar.
  const id = crypto.randomUUID()
  const done = markCreating(id, editor.getTextCursorPosition().block.id)
  const { id: block } = insertOrUpdateBlockForSlashMenu(editor, {
    id,
    type: DATABASE,
    props: { viewType },
  })
  const created = await createDatabase(pageId, { type: viewType })
  done()
  // Bloknya bisa saja sudah dihapus atau diurungkan sementara itu.
  if (!editor.getBlock(block)) {
    if (created) await deletePage(created.id)
    return
  }
  if (!created) {
    editor.removeBlocks([block])
    return
  }
  unnamed.add(created.id)
  editor.updateBlock(block, { props: { databaseId: created.id } })
}

/** Tabel dari file, ditaruh di tempat kursor setelah isinya selesai diimpor. */
export function importNewTable(editor: Editor, pageId: string) {
  const { id } = editor.getTextCursorPosition().block
  askToImport({
    parent: pageId,
    onCreated: (databaseId) => {
      const table = { type: DATABASE, props: { databaseId } } as const
      // Bloknya bisa sudah dihapus dari tempat lain selama dialognya terbuka.
      const block = editor.getBlock(id) ?? editor.document.at(-1)!
      const isEmpty =
        block.type === "paragraph" &&
        block.content.length === 0 &&
        block.children.length === 0
      if (isEmpty) editor.updateBlock(block, table)
      else editor.insertBlocks([table], block, "after")
    },
  })
}
