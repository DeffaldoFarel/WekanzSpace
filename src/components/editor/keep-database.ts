import { createExtension, type BlockNoteEditor } from "@blocknote/core"
import { DASHBOARD, DATABASE, SYNCED } from "@/lib/blocks"

type AnyBlock = { type: string; children: AnyBlock[] }

/** Blok yang terlihat tepat di atas akhir `block`. */
function lastInside(block: AnyBlock): AnyBlock {
  const child = block.children.at(-1)
  return child ? lastInside(child) : block
}

/**
 * Bawaan editor menghapus blok tanpa teks saat Backspace atau Delete ditekan di
 * sebelahnya. Untuk tabel dan synced block itu terlalu mudah terjadi tanpa
 * sengaja, jadi keduanya hanya bisa dihapus lewat menu bloknya. Baris kosong di sebelahnya tetap
 * terhapus.
 */
function guard(
  editor: BlockNoteEditor<any, any, any>, // eslint-disable-line @typescript-eslint/no-explicit-any
  side: "before" | "after"
): boolean {
  const { selection } = editor.prosemirrorState
  if (!selection.empty) return false
  const { parentOffset, parent } = selection.$from
  if (parentOffset !== (side === "before" ? 0 : parent.content.size)) {
    return false
  }
  const { block, prevBlock, nextBlock } = editor.getTextCursorPosition()
  const neighbor =
    side === "before" ? prevBlock && lastInside(prevBlock) : nextBlock
  if (!neighbor || ![DATABASE, DASHBOARD, SYNCED].includes(neighbor.type)) {
    return false
  }
  if (side === "after" && block.children.length > 0) return false

  const empty = parent.content.size === 0 && block.children.length === 0
  const target = [nextBlock, prevBlock].find((b) => Array.isArray(b?.content))
  if (empty && target) {
    editor.setTextCursorPosition(target, target === nextBlock ? "start" : "end")
    editor.removeBlocks([block])
  }
  return true
}

export const keepDatabase = createExtension({
  key: "keepDatabase",
  keyboardShortcuts: {
    Backspace: ({ editor }) => guard(editor, "before"),
    Delete: ({ editor }) => guard(editor, "after"),
  },
})
