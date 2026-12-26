import { SyntaxHighlightingExtension } from "@blocknote/core/extensions"

/** Warna di blok kode; pewarnanya baru diunduh saat ada yang diwarnai. */
export const syntaxHighlighter = SyntaxHighlightingExtension({
  createHighlighter: () =>
    import("./highlighter").then(({ createHighlighter }) =>
      createHighlighter()
    ),
})
