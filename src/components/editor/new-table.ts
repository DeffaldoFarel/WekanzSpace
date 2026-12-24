import { insertOrUpdateBlockForSlashMenu } from "@blocknote/core"
import { DATABASE } from "@/lib/blocks"
import { createDatabase } from "@/lib/databases"
import type { ViewType } from "@/lib/table"
import type { Editor } from "./schema"

/** ID blok yang tabelnya sedang dibuat di server. */
const creating = new Set<string>()
export const isCreating = (block: string) => creating.has(block)

/** Tabel baru yang namanya belum diketik. */
const unnamed = new Set<string>()
/** Benar sekali saja untuk tiap tabel baru. */
export const takeUnnamed = (id: string) => unnamed.delete(id)

/** Tabel baru langsung jadi di tempat kursor, tanpa bertanya lebih dulu. */
export async function insertNewTable(
  editor: Editor,
  pageId: string,
  viewType: ViewType
) {
  // Baris kosong tempat kursor berubah menjadi blok ini; selain itu bloknya baru.
  // Ditandai lebih dulu, karena langsung digambar.
  const id = crypto.randomUUID()
  const marks = [id, editor.getTextCursorPosition().block.id]
  marks.forEach((mark) => creating.add(mark))
  const { id: block } = insertOrUpdateBlockForSlashMenu(editor, {
    id,
    type: DATABASE,
    props: { viewType },
  })
  const created = await createDatabase(pageId, { type: viewType })
  marks.forEach((mark) => creating.delete(mark))
  // Bloknya bisa saja sudah dihapus atau diurungkan sementara itu.
  if (!editor.getBlock(block)) return
  if (!created) {
    editor.removeBlocks([block])
    return
  }
  unnamed.add(created.id)
  editor.updateBlock(block, { props: { databaseId: created.id } })
}
