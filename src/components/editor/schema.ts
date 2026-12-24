import {
  BlockNoteSchema,
  defaultBlockSpecs,
  defaultInlineContentSpecs,
} from "@blocknote/core"
import {
  BUTTON,
  CALLOUT,
  DASHBOARD,
  DATABASE,
  PAGE_LINK,
  TOC,
} from "@/lib/blocks"
import type { Blocks } from "@/lib/documents"
import { actionButton } from "./action-button"
import { callout } from "./callout"
import { dashboardBlock } from "./dashboard-block"
import { databaseBlock } from "./database-block"
import { pageLink } from "./page-link"
import { toc } from "./toc"

/** Dipakai semua editor: isi dengan blok sendiri tidak terbaca tanpanya. */
export const schema = BlockNoteSchema.create({
  blockSpecs: {
    ...defaultBlockSpecs,
    [CALLOUT]: callout(),
    [TOC]: toc(),
    [DATABASE]: databaseBlock(),
    [DASHBOARD]: dashboardBlock(),
    [BUTTON]: actionButton(),
  },
  inlineContentSpecs: { ...defaultInlineContentSpecs, [PAGE_LINK]: pageLink },
})

export type Editor = typeof schema.BlockNoteEditor

/** Isi tersimpan untuk membuka editor; halaman kosong berarti undefined. */
export const initialContent = (blocks: Blocks) =>
  blocks.length > 0 ? (blocks as (typeof schema.PartialBlock)[]) : undefined
