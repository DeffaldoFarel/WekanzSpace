import { useEffect } from "react"
import { closeHistory, undoDepth } from "@tiptap/pm/history"
import { addEditor, applyingNow, recordText } from "@/lib/undo"
import type { Editor } from "./schema"

/** Daftarkan yang ditulis di editor ini ke riwayat halamannya. */
export function useTextUndo(editor: Editor) {
  useEffect(() => {
    const tiptap = editor._tiptapEditor
    let depth = undoDepth(tiptap.state)
    const text = { undo: () => editor.undo(), redo: () => editor.redo() }
    const remove = addEditor(editor, () =>
      tiptap.view.dispatch(closeHistory(tiptap.state.tr))
    )
    const onTransaction = () => {
      const now = undoDepth(tiptap.state)
      if (now !== depth && !applyingNow()) {
        // Berkurang berarti yang terlalu lama baru saja dibuang editornya.
        const added = Math.max(1, now - depth)
        for (let i = 0; i < added; i++) recordText(editor, text)
      }
      depth = now
    }
    tiptap.on("transaction", onTransaction)
    return () => {
      tiptap.off("transaction", onTransaction)
      remove()
    }
  }, [editor])
}
