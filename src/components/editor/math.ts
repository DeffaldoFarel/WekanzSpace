import { createExtension } from "@blocknote/core"
import {
  MathRenderExtension,
  createReactInlineMathSpec,
} from "@blocknote/math-block"
import { MATH } from "@/lib/blocks"

/**
 * Rumus di tengah kalimat ditulis `$$x^2$$` seperti di Notion, atau `\(x^2\)`.
 * Bawaan paketnya `$x^2$`, yang mengubah "$5 dan $10" menjadi rumus.
 */
const typedMath = createExtension({
  key: "typed-math",
  inputRules: [/\$\$([^$]+)\$\$$/, /\\\((.+?)\\\)$/].map((find) => ({
    find,
    replace: ({ match }: { match: RegExpMatchArray }) => {
      const source = match[1].trim()
      return source ? [{ type: MATH, content: source }] : undefined
    },
  })),
})

export const inlineMath = {
  ...createReactInlineMathSpec(),
  extensions: [typedMath, MathRenderExtension],
}
