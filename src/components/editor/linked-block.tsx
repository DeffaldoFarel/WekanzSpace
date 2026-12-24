import { useEffect } from "react"
import { useLocation } from "@tanstack/react-router"
import type { Editor } from "./schema"
import { blockElement } from "./use-headings"

/** Menuju blok di alamat halaman (`#id`) dan menandainya sebentar. */
export function LinkedBlock({ editor }: { editor: Editor }) {
  const hash = useLocation({ select: (location) => location.hash })
  const id = /^[\w-]+$/.test(hash) ? hash : ""
  useEffect(() => {
    if (!id) return
    const frame = requestAnimationFrame(() =>
      blockElement(editor, id)?.scrollIntoView({ block: "center" })
    )
    return () => cancelAnimationFrame(frame)
  }, [editor, id])
  // Elemen milik editor tidak boleh diubah langsung, jadi ditandai lewat CSS.
  return (
    id && (
      <style>{`.bn-block-outer[data-id="${id}"] { animation: linked-block 2.5s ease-out }`}</style>
    )
  )
}
