import { useState } from "react"
import { useEditorChange } from "@blocknote/react"
import { PAGE_LINK } from "@/lib/blocks"
import { findHeadings, type Heading } from "@/lib/headings"
import { usePages } from "@/lib/pages"

type Editor = Parameters<typeof useEditorChange>[1] & object

/** Judul bagian di editor ini beserta tulisannya, mengikuti perubahannya. */
export function useHeadings(editor: Editor) {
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
          ? pages.find((p) => p.id === part.pageId)?.title || "Untitled"
          : part.text
      )
      .join("")
      .trim() || "Untitled"
  const top = Math.min(...headings.map((h) => h.level))
  return headings.map((heading) => ({
    id: heading.id,
    depth: heading.level - top,
    label: label(heading),
  }))
}

export const blockElement = (editor: Editor, id: string) =>
  editor.domElement?.querySelector(`[data-id="${CSS.escape(id)}"]`)

/** Dikirim dari blok yang dituju, supaya tab yang memuatnya terbuka dulu. */
export const REVEAL = "reveal-block"

export function scrollToBlock(
  editor: Editor,
  id: string,
  options: ScrollIntoViewOptions = { behavior: "smooth", block: "start" }
) {
  const element = blockElement(editor, id)
  if (!element) return
  element.dispatchEvent(new CustomEvent(REVEAL, { bubbles: true }))
  requestAnimationFrame(() => element.scrollIntoView(options))
}
