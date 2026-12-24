import { CONTROL, DATE, PAGE_LINK } from "./blocks"
import { formatRange } from "./calendar"
import { controlText, readControl } from "./controls"

type Part =
  { type: "text"; text: string } | { type: "pageLink"; pageId: string }
export type Heading = { id: string; level: number; parts: Part[] }

type Node = Record<string, unknown>

function parts(content: unknown): Part[] {
  if (!Array.isArray(content)) return []
  return content.flatMap((item: Node): Part[] => {
    if (item.type === PAGE_LINK) {
      const { pageId } = item.props as { pageId: string }
      return [{ type: PAGE_LINK, pageId }]
    }
    if (item.type === DATE) {
      const { date } = item.props as { date: string }
      return [{ type: "text", text: formatRange(date) }]
    }
    if (item.type === CONTROL) {
      return [{ type: "text", text: controlText(readControl(item.props)) }]
    }
    if (typeof item.text === "string")
      return [{ type: "text", text: item.text }]
    return parts(item.content)
  })
}

/** Semua judul bagian, termasuk yang ada di dalam blok lain. Yang kosong tidak. */
export function findHeadings(blocks: readonly unknown[]): Heading[] {
  return (blocks as Node[]).flatMap((block) => {
    const inside = findHeadings((block.children as unknown[]) ?? [])
    if (block.type !== "heading") return inside
    const content = parts(block.content)
    const blank = content.every((p) => p.type === "text" && !p.text.trim())
    if (blank) return inside
    const { level } = block.props as { level: number }
    return [{ id: String(block.id), level, parts: content }, ...inside]
  })
}
