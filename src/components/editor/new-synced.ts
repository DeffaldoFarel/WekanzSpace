import { insertOrUpdateBlockForSlashMenu } from "@blocknote/core"
import { toast } from "sonner"
import { errorMessage } from "@/lib/baseforge"
import { SYNCED } from "@/lib/blocks"
import type { Blocks } from "@/lib/documents"
import { createSynced } from "@/lib/synced"
import type { Block } from "./block-actions"
import { markCreating } from "./new-table"
import type { Editor } from "./schema"

/** Synced block baru yang kursornya belum masuk ke dalamnya. */
const unfocused = new Set<string>()
/** Benar sekali saja untuk tiap synced block baru. */
export const takeUnfocused = (id: string) => unfocused.delete(id)

const block = (syncedId = "", id?: string) =>
  ({ id, type: SYNCED, props: { syncedId } }) as unknown as Block

/** Synced block kosong di tempat kursor. */
export async function insertSynced(editor: Editor) {
  const id = crypto.randomUUID()
  const done = markCreating(id, editor.getTextCursorPosition().block.id)
  const inserted = insertOrUpdateBlockForSlashMenu(editor, block("", id))
  const synced = await createSynced()
  done()
  if (!editor.getBlock(inserted.id)) return
  if (!synced) {
    editor.removeBlocks([inserted.id])
    return
  }
  unfocused.add(synced)
  editor.updateBlock(inserted.id, block(synced))
}

/** Pindahkan `blocks` ke dalam synced block baru di tempatnya. */
export async function turnIntoSynced(editor: Editor, blocks: Block[]) {
  const current = () => blocks.flatMap(({ id }) => editor.getBlock(id) ?? [])
  const before = JSON.stringify(current())
  const toastId = toast.loading("Creating a synced block…")
  try {
    const synced = await createSynced(current() as Blocks)
    // Yang ditulis selagi menunggu tidak boleh hilang.
    if (!synced || JSON.stringify(current()) !== before) {
      toast.error("The blocks changed in the meantime. Try again.", {
        id: toastId,
      })
      return
    }
    editor.replaceBlocks(blocks, [block(synced)])
    toast.dismiss(toastId)
  } catch (error) {
    toast.error(errorMessage(error), { id: toastId })
  }
}
