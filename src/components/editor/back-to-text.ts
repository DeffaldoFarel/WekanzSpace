import { TextSelection } from "@tiptap/pm/state"
import type { EditorView } from "@tiptap/pm/view"

/**
 * Kembali menulis sesudah rumus di `element`. Letaknya dicari sekarang, karena
 * menyimpan rumusnya bisa mengganti elemennya; hasilnya dipanggil setelah itu.
 */
export function backToText(
  editor: unknown,
  element: HTMLElement,
  { isNew, remove, focus }: { isNew: boolean; remove: boolean; focus: boolean }
): () => void {
  const view = (editor as { prosemirrorView: EditorView }).prosemirrorView
  let at: number | undefined
  view.state.doc.descendants((node, pos) => {
    if (at !== undefined) return false
    if (node.isInline && view.nodeDOM(pos)?.contains(element)) at = pos
  })
  return () => {
    if (at === undefined) return
    const { tr, doc } = view.state
    // Rumus baru disisipkan bersama sebuah spasi.
    const spaced = isNew && doc.resolve(at + 1).nodeAfter?.text?.startsWith(" ")
    const after = at + (spaced ? 2 : 1)
    if (remove) view.dispatch(tr.delete(at, after))
    else if (focus) {
      view.dispatch(tr.setSelection(TextSelection.create(tr.doc, after)))
    }
    if (focus) view.focus()
  }
}
