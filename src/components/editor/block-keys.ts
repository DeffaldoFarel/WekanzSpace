import { createExtension, type BlockNoteEditor } from "@blocknote/core"
import { TextSelection } from "@tiptap/pm/state"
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

/** Semua blok menurut urutannya, tanpa wadah seperti kolom dan tab. */
const inOrder = (blocks: AnyBlock[]): AnyBlock[] =>
  blocks.flatMap((block) => [
    ...(Array.isArray(block.content) || block.children.length === 0
      ? [block]
      : []),
    ...inOrder(block.children),
  ])

const isText = (block?: AnyBlock) => Array.isArray(block?.content)

/** Hanya bisa dihapus lewat menu bloknya; Backspace terlalu mudah tertekan. */
const isProtected = (block?: AnyBlock) =>
  block !== undefined && [DATABASE, DASHBOARD, SYNCED].includes(block.type)

/** Isinya ditulis di jendela kecil, atau baris demi baris seperti kode. */
const hasOwnText = (block: AnyBlock) =>
  isText(block) && !WRITING_BLOCKS.includes(block.type)

/** Blok yang terlihat tepat di atas dan di bawah kursor. */
function around(editor: AnyEditor, block: AnyBlock) {
  const all = inOrder(editor.document)
  const at = all.findIndex(({ id }) => id === block.id)
  // Isi tab dan toggle yang tertutup dilewati.
  const isShown = ({ id }: AnyBlock) => {
    const element = editor.domElement?.querySelector(`[data-id="${id}"]`)
    return Boolean(element?.getClientRects().length)
  }
  return {
    above: all.slice(0, at).findLast(isShown),
    below: all.slice(at + 1).find(isShown),
  }
}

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

  const { above, below } = around(editor, block)
  const up = prevBlock && above && { block: above, edge: "end" as const }
  const down = nextBlock && below && { block: below, edge: "start" as const }
  // Kursornya hanya pindah ke blok di sebelahnya. Bila melompatinya, tombol
  // yang sama akan memakan tulisan yang jauh dari sana.
  const [near, far] = side === "before" ? [up, down] : [down, up]
  const target =
    near && isProtected(near.block) && far && isText(far.block)
      ? far
      : (near ?? far)
  if (!target) return false
  editor.transact(() => {
    editor.setTextCursorPosition(target.block, target.edge)
    editor.removeBlocks([block])
  })
  return true
}

/**
 * Bawaan editor langsung menghapus blok tanpa teks saat Backspace atau Delete
 * ditekan di sebelahnya, juga kode dan rumus beserta isinya. Di sini bloknya
 * terpilih dulu, dan baru terhapus bila tombolnya ditekan lagi.
 */
function reachNeighbor(editor: AnyEditor, side: Side): boolean {
  const { block, prevBlock, nextBlock, parentBlock } =
    editor.getTextCursorPosition()
  if (!isText(block)) return false
  const { above, below } = around(editor, block)
  if (side === "before") {
    // Judul dan daftar menjadi paragraf dulu.
    if (!prevBlock || !above || block.type !== "paragraph") return false
    if (isProtected(above)) return true
    if (hasOwnText(above) || !isText(above))
      editor.setTextCursorPosition(above, "end")
    // Tulisannya tidak boleh hilang ke toggle atau tab yang tertutup.
    else if (!sameEnd(prevBlock, above)) joinWith(editor, above, block)
    else return false
    return true
  }
  const next = block.children[0] ?? nextBlock
  // Isi toggle yang tertutup tidak ikut tertarik keluar.
  if (block.children.length > 0 && below?.id !== inOrder([next!])[0].id) {
    return true
  }
  const isLastInColumn = !next && [COLUMN, TAB].includes(parentBlock?.type)
  if (!below || isLastInColumn) return false
  if (isProtected(below)) return true
  if (!hasOwnText(below) && isText(below)) return false
  editor.setTextCursorPosition(below, "start")
  return true
}

/** Apakah `above` memang akhir dari `block`, tanpa isi yang tertutup? */
const sameEnd = (block: AnyBlock, above: AnyBlock): boolean => {
  const child = block.children.at(-1)
  return child ? sameEnd(child, above) : block.id === above.id
}

function joinWith(editor: AnyEditor, above: AnyBlock, block: AnyBlock) {
  const { content } = editor.prosemirrorState.selection.$from.parent
  editor.transact((tr) => {
    editor.setTextCursorPosition(above, "end")
    // Isi yang menjorok di bawahnya tidak punya tempat di atas.
    if (block.children.length > 0) return
    const at = tr.selection.from
    tr.insert(at, content)
    editor.removeBlocks([block])
    tr.setSelection(TextSelection.create(tr.doc, at))
  })
}

function press(editor: AnyEditor, side: Side): boolean {
  const { selection } = editor.prosemirrorState
  if (!selection.empty) {
    // Tabel yang terpilih setelah baris di sebelahnya dihapus.
    return (
      "node" in selection && isProtected(editor.getTextCursorPosition().block)
    )
  }
  const { parentOffset, parent } = selection.$from
  if (parentOffset !== (side === "before" ? 0 : parent.content.size)) {
    return false
  }
  return removeEmptyLine(editor, side) || reachNeighbor(editor, side)
}

/**
 * Tab yang tidak bisa menggeser bloknya tidak melakukan apa-apa. Bawaannya
 * memindahkan fokus keluar dari tulisan, sehingga ketikan berikutnya masuk ke
 * judul atau menekan tombol. Escape lalu Tab tetap keluar dari editor.
 */
function stay(editor: AnyEditor, by: "in" | "out"): boolean {
  const { selection } = editor.prosemirrorState
  // Di kode dan tabel sederhana Tab punya arti sendiri, dan dari teks yang
  // terpilih fokusnya berpindah ke bilahnya.
  const { block } = editor.getTextCursorPosition()
  if (!isText(block) || block.type === "codeBlock") return false
  return by === "in"
    ? selection.empty && !editor.canNestBlock()
    : !editor.canUnnestBlock()
}

export const blockKeys = createExtension({
  key: "blockKeys",
  keyboardShortcuts: {
    Backspace: ({ editor }) => press(editor, "before"),
    Delete: ({ editor }) => press(editor, "after"),
    Tab: ({ editor }) => stay(editor, "in"),
    "Shift-Tab": ({ editor }) => stay(editor, "out"),
  },
})
