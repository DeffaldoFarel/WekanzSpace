import { blocksToText } from "./block-text"
import type { Blocks } from "./documents"

/** Awal isi sebuah halaman, cukup untuk ditampilkan kecil di kartu galeri. */
export type PreviewItem =
  | { kind: "image"; url: string }
  | {
      kind: "text" | "heading" | "bullet" | "number" | "check" | "quote"
      text: string
      /** Urutannya di daftar bernomor. */
      number?: number
      checked?: boolean
    }

const MOST_ITEMS = 14
const MOST_LETTERS = 300

const KINDS: Record<string, Exclude<PreviewItem["kind"], "image">> = {
  heading: "heading",
  bulletListItem: "bullet",
  toggleListItem: "bullet",
  numberedListItem: "number",
  checkListItem: "check",
  quote: "quote",
}

export function previewOf(blocks: Blocks): PreviewItem[] {
  const items: PreviewItem[] = []
  const visit = (list: unknown) => {
    if (!Array.isArray(list)) return
    let number = 0
    for (const block of list as Record<string, unknown>[]) {
      if (items.length >= MOST_ITEMS) return
      const type = String(block.type)
      const props = (block.props ?? {}) as Record<string, unknown>
      number = type === "numberedListItem" ? number + 1 : 0
      if (type === "image") {
        if (props.url) items.push({ kind: "image", url: String(props.url) })
        continue
      }
      const text = blocksToText([{ ...block, children: [] }]).trim()
      if (text) {
        const kind = KINDS[type] ?? "text"
        items.push({
          kind,
          text: text.slice(0, MOST_LETTERS),
          ...(kind === "number" && { number }),
          ...(kind === "check" && { checked: props.checked === true }),
        })
      }
      visit(block.children)
    }
  }
  visit(blocks)
  return items
}
