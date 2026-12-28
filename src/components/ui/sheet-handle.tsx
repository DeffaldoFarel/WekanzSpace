import { useRef } from "react"
import { closeLayer } from "@/lib/back-closes"

/** Tarikan sejauh ini cukup untuk menutup lembarnya. */
const FAR = 80

/**
 * Pegangan di atas menu yang di ponsel menjadi lembar dari bawah; menariknya ke
 * bawah menutup lembarnya. Tampilannya diatur di index.css (`data-sheet`).
 */
export function SheetHandle() {
  const from = useRef<number | null>(null)
  const sheetOf = (event: React.PointerEvent<HTMLElement>) =>
    event.currentTarget.parentElement!
  const moved = (event: React.PointerEvent) =>
    from.current === null ? 0 : Math.max(0, event.clientY - from.current)
  return (
    <div
      aria-hidden
      data-sheet-handle
      onPointerDown={(event) => {
        from.current = event.clientY
        event.currentTarget.setPointerCapture(event.pointerId)
      }}
      onPointerMove={(event) => {
        if (from.current !== null)
          sheetOf(event).style.translate = `0 ${moved(event)}px`
      }}
      onPointerUp={(event) => {
        const sheet = sheetOf(event)
        const far = moved(event) > FAR
        from.current = null
        if (!far) return void (sheet.style.translate = "")
        closeLayer(sheet)
        // Bisa tetap terbuka, misalnya karena bertanya dulu.
        setTimeout(() => {
          if (sheet.hasAttribute("data-open")) sheet.style.translate = ""
        }, 50)
      }}
      onPointerCancel={(event) => {
        from.current = null
        sheetOf(event).style.translate = ""
      }}
    />
  )
}
