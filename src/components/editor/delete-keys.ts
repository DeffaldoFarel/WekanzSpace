import { createExtension, type BlockNoteEditor } from "@blocknote/core"
import {
  COLUMN,
  DASHBOARD,
  DATABASE,
  SYNCED,
  TAB,
  WRITING_BLOCKS,
} from "@/lib/blocks"

type AnyEditor = BlockNoteEditor<any, any, any> // eslint-disable-line @typescript-eslint/no-explicit-any
type AnyBlock = {
  id: string
  type: string
  content?: unknown
  children: AnyBlock[]
}
type Side = "before" | "after"

/** Blok yang terlihat tepat di atas akhir `block`. */
function lastInside(block: AnyBlock): AnyBlock {
  const child = block.children.at(-1)
  return child ? lastInside(child) : block
}

/** Semua blok menurut urutannya, tanpa wadah seperti kolom dan tab. */
const inOrder = (blocks: AnyBlock[]): AnyBlock[] =>
  blocks.flatMap((block) => [
    ...(Array.isArray(block.content) || block.children.length === 0
      ? [block]
      : []),
    ...inOrder(block.children),
  ])

/**
 * Hapus baris kosong tempat kursor berada, dan hanya baris itu. Bawaan editor
 * juga menghapus atau membongkar blok di sebelahnya bila isinya bukan tulisan.
 */
function removeEmptyLine(editor: AnyEditor, side: Side): boolean {
  const { block, prevBlock, nextBlock, parentBlock } =
    editor.getTextCursorPosition()
  if (!Array.isArray(block.content) || block.content.length > 0) return false
  if (block.children.length > 0) return false
  if (side === "before") {
    // Judul dan daftar menjadi paragraf dulu.
    if (block.type !== "paragraph") return false
    const nested = parentBlock && ![COLUMN, TAB].includes(parentBlock.type)
    // Baris yang menjorok mundur dulu, dan baris satu-satunya tetap ada.
    if (!prevBlock && (nested || !nextBlock)) return false
  } else if (!nextBlock || !WRITING_BLOCKS.includes(block.type)) return false

  const all = inOrder(editor.document)
  const at = all.findIndex(({ id }) => id === block.id)
  const isShown = ({ id }: AnyBlock) => {
    const element = editor.domElement?.querySelector(`[data-id="${id}"]`)
    return Boolean(element?.getClientRects().length)
  }
  const isText = (b?: AnyBlock) => Array.isArray(b?.content)
  // Isi tab dan toggle yang tertutup dilewati.
  const above = all.slice(0, at).reverse().filter(isShown)
  const below = all.slice(at + 1).filter(isShown)
  const up = { block: above.find(isText), edge: "end" as const }
  const down = { block: below.find(isText), edge: "start" as const }
  const isNear = {
    up: prevBlock && up.block === above[0],
    down: nextBlock && down.block === below[0],
  }
  // Tanpa tulisan di sebelahnya, kursornya melompati tabel ke arah yang membuat
  // tombol yang sama tidak menghapus apa-apa bila ditekan lagi.
  const [target] = (
    side === "before"
      ? [isNear.up && up, down, up]
      : [isNear.down && down, up, down]
  ).flatMap((spot) => (spot && spot.block ? [spot] : []))
  if (!target) return false
  editor.transact(() => {
    editor.setTextCursorPosition(target.block!, target.edge)
    editor.removeBlocks([block])
  })
  return true
}

/**
 * Bawaan editor menghapus blok tanpa teks saat Backspace atau Delete ditekan di
 * sebelahnya. Untuk tabel dan synced block itu terlalu mudah terjadi tanpa
 * sengaja, jadi keduanya hanya bisa dihapus lewat menu bloknya.
 */
function keepNeighbor(editor: AnyEditor, side: Side): boolean {
  const { block, prevBlock, nextBlock } = editor.getTextCursorPosition()
  const neighbor =
    side === "before" ? prevBlock && lastInside(prevBlock) : nextBlock
  if (!neighbor || ![DATABASE, DASHBOARD, SYNCED].includes(neighbor.type)) {
    return false
  }
  return side === "before"
    ? // Judul dan daftar hanya menjadi paragraf.
      block.type === "paragraph" || !WRITING_BLOCKS.includes(block.type)
    : block.children.length === 0
}

function press(editor: AnyEditor, side: Side): boolean {
  const { selection } = editor.prosemirrorState
  if (!selection.empty) return false
  const { parentOffset, parent } = selection.$from
  if (parentOffset !== (side === "before" ? 0 : parent.content.size)) {
    return false
  }
  return removeEmptyLine(editor, side) || keepNeighbor(editor, side)
}

export const deleteKeys = createExtension({
  key: "deleteKeys",
  keyboardShortcuts: {
    Backspace: ({ editor }) => press(editor, "before"),
    Delete: ({ editor }) => press(editor, "after"),
  },
})
