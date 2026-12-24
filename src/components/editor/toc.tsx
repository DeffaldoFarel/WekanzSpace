import { createReactBlockSpec } from "@blocknote/react"
import { TOC } from "@/lib/blocks"
import { scrollToBlock, useHeadings } from "./use-headings"

function Contents({ editor }: { editor: Parameters<typeof useHeadings>[0] }) {
  const headings = useHeadings(editor)
  return (
    <nav
      aria-label="Table of contents"
      contentEditable={false}
      className="w-full py-1 text-sm"
    >
      {headings.length === 0 ? (
        <p className="text-muted-foreground">
          The table of contents appears here once this page has headings.
        </p>
      ) : (
        <ul>
          {headings.map(({ id, depth, label }) => (
            <li key={id} style={{ paddingLeft: `${depth * 1.25}rem` }}>
              <button
                type="button"
                className="max-w-full truncate py-0.5 text-left text-muted-foreground underline decoration-border underline-offset-4 outline-none hover:text-foreground focus-visible:text-foreground"
                onClick={() => scrollToBlock(editor, id)}
              >
                {label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </nav>
  )
}

export const toc = createReactBlockSpec(
  { type: TOC, propSchema: {}, content: "none" },
  {
    render: ({ editor }) => <Contents editor={editor} />,
    // Tidak berarti apa-apa di luar halamannya.
    toExternalHTML: () => null,
  }
)
