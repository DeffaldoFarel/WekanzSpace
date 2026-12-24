import { useState } from "react"
import { createReactBlockSpec, useEditorChange } from "@blocknote/react"
import { PAGE_LINK, TOC } from "@/lib/blocks"
import { findHeadings, type Heading } from "@/lib/headings"
import { usePages } from "@/lib/pages"

type Editor = Parameters<typeof useEditorChange>[1] & object

function Contents({ editor }: { editor: Editor }) {
  const pages = usePages().data ?? []
  const [headings, setHeadings] = useState(() => findHeadings(editor.document))
  useEditorChange(() => {
    const next = findHeadings(editor.document)
    setHeadings((current) =>
      JSON.stringify(current) === JSON.stringify(next) ? current : next
    )
  }, editor)

  const label = ({ parts }: Heading) =>
    parts
      .map((part) =>
        part.type === PAGE_LINK
          ? pages.find((p) => p.id === part.pageId)?.title || "Tanpa judul"
          : part.text
      )
      .join("")
      .trim() || "Tanpa judul"
  const top = Math.min(...headings.map((h) => h.level))

  return (
    <nav
      aria-label="Daftar isi"
      contentEditable={false}
      className="w-full py-1 text-sm"
    >
      {headings.length === 0 ? (
        <p className="text-muted-foreground">
          Daftar isi muncul di sini setelah halaman ini punya judul bagian.
        </p>
      ) : (
        <ul>
          {headings.map((heading) => (
            <li
              key={heading.id}
              style={{ paddingLeft: `${(heading.level - top) * 1.25}rem` }}
            >
              <button
                type="button"
                className="max-w-full truncate py-0.5 text-left text-muted-foreground underline decoration-border underline-offset-4 outline-none hover:text-foreground focus-visible:text-foreground"
                onClick={() =>
                  editor.domElement
                    ?.querySelector(`[data-id="${heading.id}"]`)
                    ?.scrollIntoView({ behavior: "smooth", block: "start" })
                }
              >
                {label(heading)}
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
