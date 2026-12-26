import { useRef, useState } from "react"

const KEY = "ws-sidebar-width"
const DEFAULT = 256
const MIN = 200
const MAX = 480
const clamp = (width: number) =>
  Math.round(Math.min(MAX, Math.max(MIN, width || DEFAULT)))

export function useSidebarWidth() {
  const [width, setWidth] = useState(() =>
    clamp(Number(localStorage.getItem(KEY)))
  )
  const change = (next: number) => {
    setWidth(clamp(next))
    localStorage.setItem(KEY, String(clamp(next)))
  }
  return [width, change] as const
}

/** Tepi kanan sidebar: ditarik, atau digeser dengan panah kiri dan kanan. */
export function SidebarResizer({
  width,
  onResize,
}: {
  width: number
  onResize: (width: number) => void
}) {
  const drag = useRef<{ start: number; width: number } | null>(null)
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize sidebar"
      aria-valuenow={width}
      aria-valuemin={MIN}
      aria-valuemax={MAX}
      tabIndex={0}
      data-tip="Drag to resize, double-click to reset"
      className="absolute inset-y-0 -right-1 z-10 hidden w-2 cursor-col-resize touch-none outline-none hover:bg-ring/50 focus-visible:bg-ring/50 md:block"
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId)
        drag.current = { start: event.clientX, width }
      }}
      onPointerMove={(event) => {
        if (!drag.current) return
        onResize(drag.current.width + event.clientX - drag.current.start)
      }}
      onLostPointerCapture={() => {
        drag.current = null
      }}
      onDoubleClick={() => onResize(DEFAULT)}
      onKeyDown={(event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return
        event.preventDefault()
        onResize(width + (event.key === "ArrowLeft" ? -16 : 16))
      }}
    />
  )
}
