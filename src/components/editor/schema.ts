import { codeBlockOptions } from "@blocknote/code-block"
import {
  BlockNoteSchema,
  createCodeBlockSpec,
  defaultBlockSpecs,
  defaultInlineContentSpecs,
} from "@blocknote/core"
import {
  BOOKMARK,
  BUTTON,
  CALLOUT,
  COLUMN,
  COLUMNS,
  DASHBOARD,
  DATABASE,
  DATE,
  EMBED,
  PAGE_LINK,
  TOC,
} from "@/lib/blocks"
import type { Blocks } from "@/lib/documents"
import { actionButton } from "./action-button"
import { callout } from "./callout"
import { column, columns } from "./columns"
import { dashboardBlock } from "./dashboard-block"
import { databaseBlock } from "./database-block"
import { dateMention } from "./date-mention"
import { bookmarkBlock, embedBlock } from "./link-block"
import { pageLink } from "./page-link"
import { toc } from "./toc"

/** Dipakai semua editor: isi dengan blok sendiri tidak terbaca tanpanya. */
export const schema = BlockNoteSchema.create({
  blockSpecs: {
    ...defaultBlockSpecs,
    // Bahasa bawaan tetap "text", supaya blok lama tidak berubah warnanya.
    codeBlock: createCodeBlockSpec({
      ...codeBlockOptions,
      defaultLanguage: "text",
    }),
    [CALLOUT]: callout(),
    [TOC]: toc(),
    [DATABASE]: databaseBlock(),
    [DASHBOARD]: dashboardBlock(),
    [BUTTON]: actionButton(),
    [BOOKMARK]: bookmarkBlock(),
    [EMBED]: embedBlock(),
    [COLUMNS]: columns(),
    [COLUMN]: column(),
  },
  inlineContentSpecs: {
    ...defaultInlineContentSpecs,
    [PAGE_LINK]: pageLink,
    [DATE]: dateMention,
  },
})

export type Editor = typeof schema.BlockNoteEditor

/** Isi tersimpan untuk membuka editor; halaman kosong berarti undefined. */
export const initialContent = (blocks: Blocks) =>
  blocks.length > 0 ? (blocks as (typeof schema.PartialBlock)[]) : undefined
