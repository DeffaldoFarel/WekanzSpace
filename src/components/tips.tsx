import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"

const DELAY = 400
const GAP = 6

type Tip = { of: Element; text: string }

/**
 * Keterangan tombol yang hanya berupa ikon, dari atribut `data-tip`-nya. Satu
 * untuk seluruh aplikasi, jadi tabel yang panjang tidak bertambah berat.
 */
export function Tips() {
  const [tip, setTip] = useState<Tip | null>(null)

  useEffect(() => {
    let timer = 0
    let of: Element | null = null
    let tabbed = false
    const hide = () => {
      clearTimeout(timer)
      of = null
      setTip(null)
    }
    const show = (target: EventTarget | null) => {
      const next =
        target instanceof Element ? target.closest("[data-tip]") : null
      if (next === of) return
      hide()
      // Menunya sendiri sudah menjelaskan tombol yang sedang terbuka.
      if (!next || next.matches("[aria-expanded=true]")) return
      of = next
      timer = window.setTimeout(() => {
        const text = next.getAttribute("data-tip")
        if (text && next.isConnected) setTip({ of: next, text })
      }, DELAY)
    }
    const onPointerOver = (event: PointerEvent) => {
      if (event.pointerType !== "touch" && event.buttons === 0)
        show(event.target)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      tabbed = event.key === "Tab"
      hide()
    }
    const onPointerDown = () => {
      tabbed = false
      hide()
    }
    // Hanya saat berpindah dengan Tab, bukan karena menunya baru ditutup.
    const onFocus = (event: FocusEvent) => {
      if (tabbed) show(event.target)
    }
    const listeners = [
      ["pointerover", onPointerOver],
      ["pointerdown", onPointerDown],
      ["keydown", onKeyDown],
      ["focusin", onFocus],
      ["scroll", hide],
    ] as [string, (event: Event) => void][]
    for (const [name, listener] of listeners)
      document.addEventListener(name, listener, true)
    document.documentElement.addEventListener("pointerleave", hide)
    return () => {
      clearTimeout(timer)
      for (const [name, listener] of listeners)
        document.removeEventListener(name, listener, true)
      document.documentElement.removeEventListener("pointerleave", hide)
    }
  }, [])

  return tip && createPortal(<Bubble {...tip} />, document.body)
}

function Bubble({ of, text }: Tip) {
  const box = useRef<HTMLDivElement>(null)
  // Di bawah tombolnya, atau di atasnya bila tidak muat.
  useLayoutEffect(() => {
    const element = box.current!
    const { width, height } = element.getBoundingClientRect()
    const at = of.getBoundingClientRect()
    const below = at.bottom + GAP
    const top =
      below + height > window.innerHeight ? at.top - GAP - height : below
    const left = Math.min(
      Math.max(GAP, at.left + at.width / 2 - width / 2),
      window.innerWidth - width - GAP
    )
    element.style.translate = `${Math.round(left)}px ${Math.round(top)}px`
  }, [of, text])
  return (
    <div
      ref={box}
      // Pembaca layar sudah mendapatkannya dari nama tombolnya.
      aria-hidden
      data-slot="tip"
      className="pointer-events-none fixed top-0 left-0 z-50 w-max max-w-64 animate-in bg-foreground px-2 py-1 text-xs text-background duration-100 fade-in-0 motion-reduce:animate-none"
    >
      {text}
    </div>
  )
}
