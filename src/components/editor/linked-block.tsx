import { useEffect } from "react"
import { useLocation } from "@tanstack/react-router"
import type { Editor } from "./schema"
import { blockElement, scrollToBlock } from "./use-headings"

/** Menuju blok di alamat halaman (`#id`) dan menandainya sebentar. */
export function LinkedBlock({ editor }: { editor: Editor }) {
  const hash = useLocation({ select: (location) => location.hash })
  const id = /^[\w-]+$/.test(hash) ? hash : ""
  useEffect(() => {
    if (!id) return
    const show = () => {
      if (!blockElement(editor, id)) return false
      scrollToBlock(editor, id, { block: "center" })
      return true
    }
    // Isi synced block baru ada setelah dimuat.
    const observer = new MutationObserver(() => show() && observer.disconnect())
    const frame = requestAnimationFrame(() => {
      if (show() || !editor.domElement) return
      observer.observe(editor.domElement, { childList: true, subtree: true })
    })
    const timer = setTimeout(() => observer.disconnect(), 5000)
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(timer)
      observer.disconnect()
    }
  }, [editor, id])
  // Elemen milik editor tidak boleh diubah langsung, jadi ditandai lewat CSS.
  return (
    id && (
      <style>{`.bn-block-outer[data-id="${id}"] { animation: linked-block 2.5s ease-out }`}</style>
    )
  )
}
