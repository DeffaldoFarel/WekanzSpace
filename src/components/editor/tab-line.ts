import { createExtension } from "@blocknote/core"
import type { Node } from "@tiptap/pm/model"
import { Plugin, PluginKey } from "@tiptap/pm/state"
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view"
import { TAB } from "@/lib/blocks"

const KEY = new PluginKey<DecorationSet>("tabLine")

/** Tab ini sudah diakhiri baris kosong, yang bisa langsung ditulisi. */
const endsEmpty = ({ lastChild }: Node) => {
  const content = lastChild?.firstChild
  return (
    lastChild?.childCount === 1 &&
    content?.type.name === "paragraph" &&
    content.content.size === 0
  )
}

/**
 * Tempat mengetik di bawah isi tiap tab. Bawaan editor hanya memberinya ke
 * halaman dan kolom, sehingga klik di bawah tabel di dalam tab jatuh ke luar
 * tabnya. Barisnya baru menjadi bagian dari halaman setelah diklik.
 */
export const tabLine = createExtension(({ editor }) => {
  const draw = (view: EditorView, getPos: () => number | undefined) => {
    const dom = document.createElement("div")
    dom.className = "bn-trailing-block"
    dom.contentEditable = "false"
    dom.addEventListener("mousedown", (event) => {
      if (event.button !== 0) return
      event.preventDefault()
      const pos = getPos()
      if (pos === undefined) return
      const last = view.state.doc.resolve(pos).parent.lastChild?.attrs.id
      if (!last) return
      editor.transact((tr) => {
        const [line] = editor.insertBlocks(
          [{ type: "paragraph" }],
          last,
          "after"
        )
        editor.setTextCursorPosition(line, "start")
        tr.scrollIntoView()
      })
      editor.focus()
    })
    return dom
  }
  const find = (doc: Node) => {
    const lines: Decoration[] = []
    doc.descendants((node, pos) => {
      if (node.type.name === TAB && !endsEmpty(node)) {
        const end = pos + node.nodeSize - 1
        lines.push(Decoration.widget(end, draw, { side: 1, key: "tab-line" }))
      }
      return !node.isTextblock
    })
    return DecorationSet.create(doc, lines)
  }
  return {
    key: "tabLine",
    prosemirrorPlugins: [
      new Plugin({
        key: KEY,
        state: {
          init: (_, { doc }) => find(doc),
          apply: (tr, old) => (tr.docChanged ? find(tr.doc) : old),
        },
        props: {
          decorations: (state) =>
            editor.isEditable ? KEY.getState(state) : undefined,
        },
      }),
    ],
  }
})
