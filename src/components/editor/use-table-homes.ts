import { useEffect } from "react"
import type { Node } from "@tiptap/pm/model"
import { toast } from "sonner"
import { DATABASE, SYNCED, visitNodes, type ShownRefs } from "@/lib/blocks"
import type { Blocks } from "@/lib/documents"
import { nameOf, type Page } from "@/lib/page-tree"
import { cachedPages, restorePage } from "@/lib/pages"
import { followTables } from "@/lib/table-homes"
import { applyingNow, redoIn, undoIn } from "@/lib/undo"
import { plural } from "@/lib/utils"
import type { Block } from "./block-actions"
import type { Editor } from "./schema"

/** Sama dengan `shownRefs`, tanpa mengubah seluruh isinya menjadi blok. */
export function refsIn(doc: Node): ShownRefs {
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

/** Beri tahu, dan tawarkan menyimpan tabelnya tanpa menampilkannya lagi. */
export const tellTrashed = (tables: Page[], undo?: () => void) =>
  toast(
    tables.length === 1
      ? `“${nameOf(tables[0])}” moved to Trash.`
      : `${plural(tables.length, "table")} moved to Trash.`,
    {
      cancel: {
        label: tables.length === 1 ? "Keep table" : "Keep tables",
        onClick: () => tables.forEach((table) => void restorePage(table)),
      },
      ...(undo && { action: { label: "Undo", onClick: undo } }),
    }
  )

/** Tabel yang sedang disembunyikan; hilangnya bukan karena dihapus. */
let hiding: string | undefined

/** Tabel di blok ini, bila bloknya satu-satunya yang menampilkannya di sini. */
export function hideableTable(
  editor: Editor,
  block: Block,
  page: string
): string | undefined {
  if (block.type !== DATABASE) return undefined
  const { databaseId } = block.props as { databaseId: string }
  // Tabel milik halaman lain cukup dihapus bloknya.
  const table = cachedPages().find(({ id }) => id === databaseId)
  if (table?.parent !== page) return undefined
  let count = 0
  visitNodes(editor.document as Blocks, ({ type, props }) => {
    const { databaseId: id } = (props ?? {}) as { databaseId?: string }
    if (type === DATABASE && id === databaseId) count++
  })
  return count === 1 ? databaseId : undefined
}

/** Hapus bloknya saja; tabelnya tetap ada di halaman ini. */
export function hideTable(editor: Editor, block: Block, table: string) {
  hiding = table
  try {
    editor.replaceBlocks([block], block.children as Block[])
  } finally {
    hiding = undefined
  }
}

/** Tabel mengikuti bloknya saat bloknya dihapus, diurungkan, atau ditempel. */
export function useTableHomes(editor: Editor, page: string) {
  useEffect(() => {
    let before = refsIn(editor.prosemirrorState.doc)
    const toasts: (string | number)[] = []
    let closed = false

    /** Bloknya muncul lagi, dan tabelnya ikut kembali bila ada di Sampah. */
    const bringBack = (doc: Node, tables: string[], undone: boolean) => () => {
      const same = editor.prosemirrorState.doc === doc
      if (same && (undone ? redoIn : undoIn)(editor)) return
      const blocks = tables.map((databaseId) => ({
        type: DATABASE,
        props: { databaseId },
      }))
      editor.insertBlocks(
        blocks as unknown as Block[],
        editor.document.at(-1)!,
        "after"
      )
    }
    const onTrashed = (doc: Node, undone: boolean) => (tables: Page[]) => {
      if (closed) return void tellTrashed(tables)
      const ids = tables.map(({ id }) => id)
      toasts.push(tellTrashed(tables, bringBack(doc, ids, undone)))
    }
    const tellHidden = (doc: Node, id: string) => {
      const table = cachedPages().find((page) => page.id === id)
      toasts.push(
        toast(`“${table ? nameOf(table) : "Untitled"}” is hidden.`, {
          description: "Find it under “Hidden tables” at the end of its page.",
          action: { label: "Undo", onClick: bringBack(doc, [id], false) },
        })
      )
    }

    const stop = editor.onChange(() => {
      const { doc } = editor.prosemirrorState
      const undone = applyingNow() === "undo"
      const after = refsIn(doc)
      const hidden = after.tables.includes(hiding!) ? undefined : hiding
      if (hidden) {
        const tables = before.tables.filter((id) => id !== hidden)
        before = { ...before, tables }
        tellHidden(doc, hidden)
      }
      followTables({ page, before, after, onTrashed: onTrashed(doc, undone) })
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
