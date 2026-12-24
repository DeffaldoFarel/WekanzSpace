import { useEffect } from "react"
import type { Node } from "@tiptap/pm/model"
import { toast } from "sonner"
import { DATABASE, SYNCED, type ShownRefs } from "@/lib/blocks"
import type { Page } from "@/lib/page-tree"
import { followTables } from "@/lib/table-homes"
import { plural } from "@/lib/utils"
import type { Block } from "./block-actions"
import type { Editor } from "./schema"

/** Sama dengan `shownRefs`, tanpa mengubah seluruh isinya menjadi blok. */
function refsIn(doc: Node): ShownRefs {
  const tables = new Set<string>()
  const synced = new Set<string>()
  doc.descendants((node) => {
    const { databaseId, syncedId } = node.attrs
    if (node.type.name === DATABASE && databaseId) tables.add(databaseId)
    if (node.type.name === SYNCED && syncedId) synced.add(syncedId)
    return !node.isTextblock
  })
  return { tables: [...tables], synced: [...synced] }
}

export const trashedMessage = (tables: Page[]) =>
  tables.length === 1
    ? `“${tables[0].title || "Untitled"}” moved to Trash.`
    : `${plural(tables.length, "table")} moved to Trash.`

/** Tabel mengikuti bloknya saat bloknya dihapus, diurungkan, atau ditempel. */
export function useTableHomes(editor: Editor, page: string) {
  useEffect(() => {
    let before = refsIn(editor.prosemirrorState.doc)
    const toasts: (string | number)[] = []
    let closed = false

    const onTrashed = (doc: Node) => (tables: Page[]) => {
      if (closed) return void toast(trashedMessage(tables))
      const undo = () => {
        // Bloknya muncul lagi, dan tabelnya ikut kembali dari Sampah.
        if (editor.prosemirrorState.doc === doc) return void editor.undo()
        const blocks = tables.map(({ id }) => ({
          type: DATABASE,
          props: { databaseId: id },
        }))
        editor.insertBlocks(
          blocks as unknown as Block[],
          editor.document.at(-1)!,
          "after"
        )
      }
      toasts.push(
        toast(trashedMessage(tables), {
          action: { label: "Undo", onClick: undo },
        })
      )
    }

    const stop = editor.onChange(() => {
      const { doc } = editor.prosemirrorState
      const after = refsIn(doc)
      followTables({ page, before, after, onTrashed: onTrashed(doc) })
      before = after
    })
    return () => {
      closed = true
      stop?.()
      // Tanpa editornya, bloknya tidak bisa dikembalikan dari sana.
      toasts.forEach((id) => toast.dismiss(id))
    }
  }, [editor, page])
}
