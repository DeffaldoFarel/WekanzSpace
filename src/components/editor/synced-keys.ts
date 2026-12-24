import type { Editor } from "./schema"
import { blockElement } from "./use-headings"

export type Direction = "up" | "down"

/** Dikirim ke editor di dalam synced block saat kursor masuk dari luar. */
export const ENTER_SYNCED = "enter-synced"
/** Dikirim dari dalam saat kursor melewati tepi isinya. */
export const LEAVE_SYNCED = "leave-synced"

export function enterSynced(
  editor: Editor,
  block: string,
  direction: Direction
) {
  blockElement(editor, block)
    ?.querySelector(".synced-body")
    ?.dispatchEvent(new CustomEvent(ENTER_SYNCED, { detail: direction }))
}
