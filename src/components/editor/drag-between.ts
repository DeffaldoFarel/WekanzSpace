import { createExtension } from "@blocknote/core"
import { Selection } from "@tiptap/pm/state"
import type { Block } from "./block-actions"

/**
 * Menyeret blok antara halaman dan synced block di dalamnya. Bawaan editor
 * kehilangan pilihannya saat fokus berpindah, sehingga bloknya tersalin.
 */
export const dragBetweenEditors = createExtension(({ editor }) => ({
  key: "dragBetweenEditors",
  mount: ({ dom, signal }) => {
    let dragging = false
    /** Blok yang sedang dipegang gagangnya. */
    const dragged = () => {
      const { doc, selection } = editor.prosemirrorState
      const { from, to } = selection
      const ids: string[] = []
      doc.nodesBetween(from, to, (node, pos) => {
        const whole = pos >= from && pos + node.nodeSize <= to
        if (!whole || !node.attrs.id) return true
        ids.push(String(node.attrs.id))
        return false
      })
      return ids
    }
    const options = { capture: true, signal }
    window.addEventListener(
      "dragstart",
      ({ target }) => {
        if (!(target instanceof Element && target.closest(".bn-side-menu"))) {
          return
        }
        // Gagangnya memilih bloknya, hanya di editor pemiliknya.
        const before = editor.prosemirrorState.selection
        setTimeout(() => {
          const { selection } = editor.prosemirrorState
          dragging = selection !== before && dragged().length > 0
          if (dragging || selection.empty) return
          // Editor yang menerima blok akan menghapus pilihannya sendiri.
          const { doc, tr } = editor.prosemirrorState
          editor.prosemirrorView.dispatch(
            tr.setSelection(Selection.near(doc.resolve(selection.from)))
          )
        })
      },
      options
    )
    window.addEventListener("dragend", () => (dragging = false), options)
    window.addEventListener(
      "drop",
      (event) => {
        if (!dragging || !(event.target instanceof Element)) return
        dragging = false
        const { target } = event
        const other = target.closest(".bn-editor")
        if (!other || other === dom) return
        const ids = dragged()
        const intoItself = ids.some((id) =>
          target.closest(`[data-id="${CSS.escape(id)}"]`)
        )
        if (intoItself) {
          event.preventDefault()
          event.stopImmediatePropagation()
          return
        }
        // Setelah tujuannya menerima salinannya.
        setTimeout(() => {
          if (!event.defaultPrevented) return
          const left = ids.filter((id) => editor.getBlock(id))
          if (left.length > 0) {
            editor.removeBlocks(left as unknown as Block[])
          }
        })
      },
      options
    )
  },
}))
