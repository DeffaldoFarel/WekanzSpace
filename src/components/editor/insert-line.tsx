import { useEffect, useRef, useState } from "react"
import { SuggestionMenu } from "@blocknote/core/extensions"
import { PlusIcon } from "lucide-react"
import { COLUMN, TAB, WRITING_BLOCKS } from "@/lib/blocks"
import type { Block } from "./block-actions"
import type { Editor } from "./schema"

/** Sejauh ini dari batas dua blok, garisnya muncul. */
const REACH = 7

type Side = "before" | "after"
type Gap = {
  block: string
  side: Side
  top: number
  left: number
  width: number
}

/** Baris baru di sebelah `block`, dengan menu "/" yang langsung terbuka. */
export function addBlock(editor: Editor, block: string, side: Side) {
  const [line] = editor.insertBlocks([{ type: "paragraph" }], block, side)
  editor.setTextCursorPosition(line)
  editor.focus()
  editor.getExtension(SuggestionMenu)?.openSuggestionMenu("/")
}

const isEmpty = ({ type, content }: Block) =>
  type === "paragraph" && Array.isArray(content) && content.length === 0

/** Blok di titik ini beserta induknya, dari yang terluar. */
function blocksAt(root: HTMLElement, own: Element, x: number, y: number) {
  const target = document
    .elementsFromPoint(x, y)
    .find((element) => !own.contains(element))
  if (!target || !root.contains(target)) return undefined
  const found: HTMLElement[] = []
  for (
    let element: Element | null = target;
    element && element !== root;
    element = element.parentElement
  ) {
    // Blok di dalam synced block milik editornya sendiri.
    if (element.classList.contains("bn-editor")) found.length = 0
    else if (element instanceof HTMLElement && element.dataset.id) {
      if (found[0]?.dataset.id === element.dataset.id) found[0] = element
      else found.unshift(element)
    }
  }
  return found
}

/** Batas dua blok di dekat titik ini, bila di sana susah menambah baris. */
function gapAt(
  editor: Editor,
  own: Element,
  x: number,
  y: number
): (Omit<Gap, "top" | "left"> & { x: number; y: number }) | undefined {
  const root = editor.domElement
  if (!root) return undefined
  const above = blocksAt(root, own, x, y - REACH)
  const below = blocksAt(root, own, x, y + REACH)
  if (!below?.length) return undefined
  const at = below.findIndex(
    ({ dataset }, i) => above?.[i]?.dataset.id !== dataset.id
  )
  const lower = below[at]
  const upper = above?.[at]
  if (!lower) return undefined
  const next = editor.getBlock(lower.dataset.id!)
  if (!next) return undefined
  if (!upper) {
    // Di atas blok pertama halaman atau tab tidak ada blok lain untuk ditekan
    // Enter.
    const parent = editor.getParentBlock(next)
    const siblings = parent?.type === TAB ? parent.children : editor.document
    const isFirst = siblings[0]?.id === next.id
    if (!isFirst || WRITING_BLOCKS.includes(next.type)) return undefined
    const { top, left, width } = lower.getBoundingClientRect()
    return { block: next.id, side: "before", x: left, y: top, width }
  }
  const block = editor.getBlock(upper.dataset.id!)
  if (!block || [COLUMN, TAB].includes(block.type)) return undefined
  if (isEmpty(block) || isEmpty(next)) return undefined
  // Di antara dua tulisan, Enter sudah cukup untuk menambah baris.
  if ([block, next].every(({ type }) => WRITING_BLOCKS.includes(type))) {
    return undefined
  }
  const [a, b] = [upper, lower].map((e) => e.getBoundingClientRect())
  const { left, width } = b
  return {
    block: block.id,
    side: "after",
    x: left,
    y: (a.bottom + b.top) / 2,
    width,
  }
}

/**
 * Celah di antara tabel, kolom, dan blok lain yang bukan tulisan: disorot
 * menampilkan garis, dan diklik menambah baris di sana.
 */
export function InsertLine({ editor }: { editor: Editor }) {
  const anchor = useRef<HTMLDivElement>(null)
  const [gap, setGap] = useState<Gap>()

  useEffect(() => {
    const own = anchor.current
    if (!own) return
    const stop = new AbortController()
    const { signal } = stop
    let frame = 0
    const hide = () => {
      cancelAnimationFrame(frame)
      setGap(undefined)
    }
    const look = ({ clientX, clientY, buttons }: PointerEvent) => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const found =
          buttons === 0 && editor.isEditable
            ? gapAt(editor, own, clientX, clientY)
            : undefined
        if (!found) return setGap(undefined)
        const { x, y, ...rest } = found
        const origin = own.getBoundingClientRect()
        const next = { ...rest, top: y - origin.top, left: x - origin.left }
        setGap((old) =>
          old &&
          old.block === next.block &&
          old.side === next.side &&
          old.top === next.top &&
          old.width === next.width
            ? old
            : next
        )
      })
    }
    // Wadahnya memuat editor dan garisnya sendiri.
    const box = own.parentElement!
    box.addEventListener("pointermove", look, { signal })
    box.addEventListener("pointerleave", hide, { signal })
    window.addEventListener("keydown", hide, { signal, capture: true })
    window.addEventListener("scroll", hide, { signal, capture: true })
    return () => {
      stop.abort()
      cancelAnimationFrame(frame)
    }
  }, [editor])

  return (
    <div ref={anchor} className="absolute">
      {gap && (
        <button
          type="button"
          tabIndex={-1}
          aria-label="Add block here"
          className="insert-line"
          style={{ top: gap.top, left: gap.left, width: gap.width }}
          // Fokusnya pindah ke baris baru, bukan ke tombolnya.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            setGap(undefined)
            addBlock(editor, gap.block, gap.side)
          }}
        >
          <span>
            <PlusIcon />
          </span>
        </button>
      )}
    </div>
  )
}
