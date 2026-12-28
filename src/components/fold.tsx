import { useState } from "react"

/**
 * Isi yang membuka dan menutup setinggi isinya. Yang ditutup baru dilepas
 * setelah selesai bergerak. Geraknya ada di index.css.
 */
export function Fold({
  open,
  animated,
  children,
}: {
  open: boolean
  /** Hanya bila pengguna sendiri yang menekannya. */
  animated: boolean
  children: React.ReactNode
}) {
  const [{ shown, move }, setState] = useState<{
    shown: boolean
    move?: "in" | "out"
  }>({ shown: open })
  if (shown !== open) {
    setState({
      shown: open,
      move: animated ? (open ? "in" : "out") : undefined,
    })
  }
  if (!open && move !== "out") return null
  return (
    <div
      className="fold"
      data-move={move}
      inert={!open}
      onAnimationEnd={({ target, currentTarget }) => {
        if (target === currentTarget) setState({ shown: open })
      }}
    >
      <div>{children}</div>
    </div>
  )
}
