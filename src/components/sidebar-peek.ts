import { useEffect, useState } from "react"

const OPEN_AFTER = 120
const CLOSE_AFTER = 300

/** Ada yang sedang dipakai di sidebar, walau kursornya di luar. */
const busy = (sidebar: Element, target: Element) =>
  // Menu dan dialognya digambar di luar aplikasinya.
  !document.getElementById("root")!.contains(target) ||
  sidebar.querySelector("[data-popup-open]") !== null ||
  sidebar.querySelector("input:focus") !== null

/**
 * Sidebar yang ditutup melayang selama kursor berada di sebuah `data-peek`:
 * tepi kiri layar, tombol pembukanya, atau sidebar itu sendiri.
 */
export function useSidebarPeek(closed: boolean): boolean {
  const [peeking, setPeeking] = useState(false)
  useEffect(() => {
    if (!closed) return
    let timer = 0
    let planned = false
    const onPointerMove = ({ target, buttons, pointerType }: PointerEvent) => {
      // Selama ada yang ditarik, biarkan apa adanya.
      if (pointerType === "touch" || buttons !== 0) return
      if (!(target instanceof Element)) return
      const sidebar = document.querySelector("aside[data-peek]")
      const next =
        target.closest("[data-peek]") !== null ||
        (sidebar !== null && busy(sidebar, target))
      if (next === planned) return
      planned = next
      clearTimeout(timer)
      timer = window.setTimeout(
        () => setPeeking(next),
        next ? OPEN_AFTER : CLOSE_AFTER
      )
    }
    document.addEventListener("pointermove", onPointerMove)
    return () => {
      clearTimeout(timer)
      document.removeEventListener("pointermove", onPointerMove)
      setPeeking(false)
    }
  }, [closed])
  return closed && peeking
}

export type SidebarMode = "docked" | "peek" | null

type SidebarMove = "in" | "out" | "pin" | null

/**
 * Menahan sidebar yang baru ditutup sampai animasi keluarnya selesai.
 * `view` adalah yang digambar, `move` geraknya (tidak ada saat pertama dibuka).
 * "pin" untuk yang sedang melayang lalu dibuat menetap.
 */
export function useSidebarMotion(mode: SidebarMode) {
  const [state, setState] = useState<{
    mode: SidebarMode
    view: SidebarMode
    move: SidebarMove
  }>({ mode, view: mode, move: null })

  if (state.mode !== mode) {
    const hidden = state.view === null || state.move === "out"
    setState(
      mode === null
        ? { mode, view: state.view, move: "out" }
        : {
            mode,
            view: mode,
            move: hidden || mode === "peek" ? "in" : "pin",
          }
    )
  }
  return {
    view: state.view,
    move: state.move,
    /** Dipanggil saat animasinya selesai. */
    done: () =>
      setState((now) =>
        now.move === "out" ? { ...now, view: null, move: null } : now
      ),
  }
}
