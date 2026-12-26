import { useEffect, useState } from "react"
import { Tooltip, TooltipContent } from "@/components/ui/tooltip"

const DELAY = 400

type Tip = { of: Element; text: string }

const plain = (text: string) => text.replace(/\s+/g, " ").trim()

/** Ada tulisan di dalamnya yang tidak muat, jadi terpotong. */
const isCut = (element: Element) =>
  [element, ...element.querySelectorAll("*")].some(
    (part) =>
      part.clientWidth > 0 &&
      (part.scrollWidth > part.clientWidth + 1 ||
        part.scrollHeight > part.clientHeight + 2) &&
      getComputedStyle(part).overflow !== "visible"
  )

/** Yang tulisannya sudah terbaca utuh tidak perlu diulang. */
const isNeeded = ({ of, text }: Tip) =>
  !plain(of.textContent ?? "").endsWith(plain(text)) || isCut(of)

/**
 * Semua keterangan di aplikasi, dari atribut `data-tip` elemennya. Tooltipnya
 * hanya satu dan berpindah-pindah, jadi tabel yang panjang tidak bertambah
 * berat.
 */
export function Tips() {
  const [open, setOpen] = useState(false)
  // Isinya tetap ada selama tooltipnya menghilang.
  const [tip, setTip] = useState<Tip | null>(null)

  useEffect(() => {
    let timer = 0
    let of: Element | null = null
    let tabbed = false
    const hide = () => {
      clearTimeout(timer)
      of = null
      setOpen(false)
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
        if (!text || !next.isConnected || !isNeeded({ of: next, text })) return
        setTip({ of: next, text })
        setOpen(true)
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

  return (
    // Buka tutupnya diatur di atas.
    <Tooltip open={open} disableHoverablePopup>
      <TooltipContent
        anchor={tip?.of}
        side="bottom"
        // Pembaca layar sudah mendapatkannya dari elemennya.
        aria-hidden
        className="pointer-events-none"
      >
        <span className="line-clamp-6 min-w-0 wrap-anywhere">{tip?.text}</span>
      </TooltipContent>
    </Tooltip>
  )
}
