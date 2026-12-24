import { expect, test } from "vitest"
import { blocksToText } from "./block-text"
import { plainBlocks, rewriteBlocks } from "./blocks"
import type { Blocks } from "./documents"
import { withMath } from "./markdown-math"

const text = (value: string) => ({ type: "text", text: value, styles: {} })
const math = (source: string) => ({ type: "math", content: [text(source)] })
const block = (type: string, content: unknown[], children: unknown[] = []) => ({
  type,
  props: {},
  content,
  children,
})
const page = (...blocks: unknown[]) => blocks as Blocks

/** Meniru pengubah Markdown: karakter khusus diberi garis miring. */
const escaping = (blocks: Blocks) =>
  blocksToText(blocks).replace(/[\\_*{}]/g, "\\$&")

test("rumus diekspor utuh, sedangkan tulisan biasa tetap diamankan", () => {
  const blocks = page(
    block("paragraph", [text("luas_ "), math("\\pi r_1^{2}"), text("!")]),
    block("mathBlock", [text("a_1\n+ b\\\\*c")])
  )
  expect(withMath(blocks, escaping)).toBe(
    "luas\\_ $\\pi r_1^{2}$!\n$$\na_1\n+ b\\\\*c\n$$"
  )
})

test("rumus di dalam daftar ikut menjorok, dan yang kosong hilang", () => {
  const blocks = page(
    block("mathBlock", [text("x\ny")]),
    block("mathBlock", []),
    block("paragraph", [text("a"), math(" ")])
  )
  const indented = (value: Blocks) => blocksToText(value).replace(/^/gm, "  ")
  expect(withMath(blocks, indented)).toBe("  $$\n  x\n  y\n  $$\n  a")
})

test("diagram diekspor sebagai kode Mermaid", () => {
  const source = [text("graph TD\n  A --> B")]
  expect(plainBlocks(page(block("diagram", source)))).toEqual([
    {
      type: "codeBlock",
      props: { language: "mermaid" },
      content: source,
      children: [],
    },
  ])
})

test("isian template tidak menyentuh rumus dan diagram", () => {
  const blocks = page(
    block("paragraph", [text("{day} "), math("\\text{day}")]),
    block(
      "mathBlock",
      [text("\\frac{day}{2}")],
      [block("paragraph", [text("{day}")])]
    ),
    block("diagram", [text("graph TD\n  A{day} --> B")])
  )
  const filled = rewriteBlocks(blocks, {
    text: (value) => value.replaceAll("{day}", "Senin"),
  })
  expect(blocksToText(filled)).toBe(
    "Senin \\text{day}\n\\frac{day}{2}\nSenin\ngraph TD\n  A{day} --> B"
  )
})
