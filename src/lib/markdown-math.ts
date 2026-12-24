import { MATH, MATH_BLOCK } from "./blocks"
import type { Blocks } from "./documents"

type Node = Record<string, unknown>
const isNode = (value: unknown): value is Node =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const sourceOf = (content: unknown): string =>
  typeof content === "string"
    ? content
    : Array.isArray(content)
      ? content
          .map((part) => sourceOf(isNode(part) ? part.text : part))
          .join("")
      : ""

/**
 * Ubah `blocks` ke Markdown dengan rumusnya sebagai `$…$` dan `$$…$$`. Selama
 * diubah, rumus diganti penanda supaya `\`, `_`, dan `*` di dalamnya utuh.
 */
export function withMath(
  blocks: Blocks,
  toMarkdown: (blocks: Blocks) => string
): string {
  const held: string[] = []
  const hold = (node: Node, kind: string) => {
    const source = sourceOf(node.content).trim()
    if (!source) return []
    held.push(source)
    const text = `WEKANZ${kind}${held.length - 1}END`
    return [{ type: "text", text, styles: {} }]
  }
  const replace = (value: unknown): unknown => {
    if (Array.isArray(value)) {
      return value.flatMap((item) =>
        isNode(item) && item.type === MATH
          ? hold(item, "INLINE")
          : [replace(item)]
      )
    }
    if (!isNode(value)) return value
    if (value.type === MATH_BLOCK) {
      const content = hold(value, "BLOCK")
      const children = replace(value.children ?? [])
      return { type: "paragraph", props: {}, content, children }
    }
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, replace(item)])
    )
  }
  return toMarkdown(replace(blocks) as Blocks)
    .replace(/^([ \t]*)WEKANZBLOCK(\d+)END$/gm, (_, indent: string, index) =>
      ["$$", ...held[Number(index)].split("\n"), "$$"]
        .map((line) => indent + line)
        .join("\n")
    )
    .replace(
      /WEKANZ(?:INLINE|BLOCK)(\d+)END/g,
      (_, index) => `$${held[Number(index)].replace(/\s*\n\s*/g, " ")}$`
    )
}
