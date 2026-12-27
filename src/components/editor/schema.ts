import { createReactDiagramBlockSpec } from "@blocknote/diagram-block"
import { createReactMathBlockSpec } from "@blocknote/math-block"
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
  CONTROL,
  DASHBOARD,
  DATABASE,
  DATE,
  DIAGRAM,
  DIVIDER,
  EMBED,
  FORMULA,
  MATH,
  MATH_BLOCK,
  PAGE_LINK,
  SYNCED,
  TAB,
  TABS,
  TOC,
} from "@/lib/blocks"
import type { Blocks } from "@/lib/documents"
import { actionButton } from "./action-button"
import { callout } from "./callout"
import { checkListItem } from "./check-list"
import { supportedLanguages } from "./code-languages"
import { column, columns } from "./columns"
import { inlineControl } from "./control"
import { dashboardBlock } from "./dashboard-block"
import { databaseBlock } from "./database-block"
import { dateMention } from "./date-mention"
import { bookmarkBlock, embedBlock } from "./link-block"
import { divider } from "./divider"
import { inlineMath } from "./math"
import { pageFormula } from "./page-formula"
import { pageLink } from "./page-link"
import { syncedBlock } from "./synced-block"
import { tab, tabs } from "./tabs"
import { toc } from "./toc"

/** Dipakai semua editor: isi dengan blok sendiri tidak terbaca tanpanya. */
export const schema = BlockNoteSchema.create({
  blockSpecs: {
    ...defaultBlockSpecs,
    checkListItem,
    [DIVIDER]: divider,
    // Bahasa bawaan tetap "text", supaya blok lama tidak berubah warnanya.
    codeBlock: createCodeBlockSpec({
      supportedLanguages,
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
    [TABS]: tabs(),
    [TAB]: tab(),
    [SYNCED]: syncedBlock(),
    [MATH_BLOCK]: createReactMathBlockSpec(),
    [DIAGRAM]: createReactDiagramBlockSpec(),
  },
  inlineContentSpecs: {
    ...defaultInlineContentSpecs,
    [PAGE_LINK]: pageLink,
    [DATE]: dateMention,
    [MATH]: inlineMath,
    [FORMULA]: pageFormula,
    [CONTROL]: inlineControl,
  },
})

export type Editor = typeof schema.BlockNoteEditor

/** Isi tersimpan untuk membuka editor; halaman kosong berarti undefined. */
export const initialContent = (blocks: Blocks) =>
  blocks.length > 0 ? (blocks as (typeof schema.PartialBlock)[]) : undefined
