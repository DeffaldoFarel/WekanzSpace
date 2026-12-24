/** Tindakan atas blok yang dipakai menu gagang, bilah teks, dan menu "/". */
import {
  blockTypeSelectItems,
  type BlockTypeSelectItem,
} from "@blocknote/react"
import { LightbulbIcon } from "lucide-react"
import { CALLOUT } from "@/lib/blocks"
import type { Editor } from "./schema"

export type Block = Editor["document"][number]
type NewBlock = Omit<Block, "id" | "children"> & { children: NewBlock[] }

/** Tanpa ID, supaya tiap salinannya mendapat ID sendiri. */
export const withoutId = ({
  type,
  props,
  content,
  children,
}: Block): NewBlock =>
  ({
    type,
    props,
    content,
    children: (children as Block[]).map(withoutId),
  }) as NewBlock

/** Salinan `blocks` tepat di bawahnya. */
export function duplicateBlocks(editor: Editor, blocks: Block[]) {
  editor.insertBlocks(blocks.map(withoutId) as Block[], blocks.at(-1)!, "after")
}

const calloutItem: BlockTypeSelectItem = {
  name: "Callout",
  type: CALLOUT,
  icon: LightbulbIcon as BlockTypeSelectItem["icon"],
}

/** Jenis blok bertulisan yang bisa saling ditukar. */
export const turnIntoItems = (editor: Editor) => [
  ...blockTypeSelectItems(editor),
  calloutItem,
]

export const isKind = (block: Block, type: string, props: object = {}) =>
  block.type === type &&
  Object.entries(props).every(
    ([key, value]) => (block.props as Record<string, unknown>)[key] === value
  )
