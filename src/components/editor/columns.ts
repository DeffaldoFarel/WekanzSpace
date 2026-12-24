import { createBlockSpec } from "@blocknote/core"
import { COLUMN, COLUMNS } from "@/lib/blocks"

const MIN_SHARE = 0.15
const STEP = 0.05

type Resizable = {
  isEditable: boolean
  transact: (change: () => void) => void
  updateBlock: (
    id: string,
    update: { type: typeof COLUMN; props: { width: number } }
  ) => unknown
}

const shareOf = (element: HTMLElement) => Number(element.style.flexGrow) || 1

/** Gagang di antara dua kolom: ditarik, atau digeser dengan panah kiri-kanan. */
function resizeHandle(own: HTMLElement, id: string, editor: Resizable) {
  const handle = document.createElement("div")
  handle.className = "column-resize"
  handle.contentEditable = "false"
  handle.tabIndex = 0
  handle.setAttribute("role", "separator")
  handle.setAttribute("aria-orientation", "vertical")
  handle.setAttribute("aria-label", "Resize columns")
  handle.title = "Drag to resize, double-click to even out"

  const pair = () => {
    const column = own.closest<HTMLElement>(".column")
    const left = column?.previousElementSibling
    return column && left instanceof HTMLElement ? { left, column } : null
  }
  /** Lebar kiri baru; yang kanan mendapat sisanya. */
  const split = (total: number, left: number) => {
    const min = total * MIN_SHARE
    const width = Math.min(Math.max(left, min), total - min)
    return [width, total - width].map(
      (share) => Math.round(share * 1000) / 1000
    )
  }
  const save = (leftId: string, shares: number[]) =>
    editor.transact(() => {
      editor.updateBlock(leftId, { type: COLUMN, props: { width: shares[0] } })
      editor.updateBlock(id, { type: COLUMN, props: { width: shares[1] } })
    })
  const idOf = (element: HTMLElement) => element.dataset.id ?? ""

  handle.addEventListener("pointerdown", (event) => {
    const columns = pair()
    if (!columns || event.button !== 0 || !editor.isEditable) return
    event.preventDefault()
    const { left, column } = columns
    const total = shareOf(left) + shareOf(column)
    const width = left.offsetWidth + column.offsetWidth
    const start = event.clientX
    const before = shareOf(left)
    let shares: number[] | undefined
    handle.setPointerCapture(event.pointerId)
    const move = ({ clientX }: PointerEvent) => {
      shares = split(total, before + ((clientX - start) / width) * total)
      left.style.flexGrow = String(shares[0])
      column.style.flexGrow = String(shares[1])
    }
    const end = ({ type }: PointerEvent) => {
      handle.removeEventListener("pointermove", move)
      handle.removeEventListener("pointerup", end)
      handle.removeEventListener("pointercancel", end)
      if (!shares) return
      if (type === "pointerup") return save(idOf(left), shares)
      left.style.flexGrow = String(before)
      column.style.flexGrow = String(total - before)
    }
    handle.addEventListener("pointermove", move)
    handle.addEventListener("pointerup", end)
    handle.addEventListener("pointercancel", end)
  })
  handle.addEventListener("dblclick", () => {
    const columns = pair()
    if (!columns || !editor.isEditable) return
    const total = shareOf(columns.left) + shareOf(columns.column)
    save(idOf(columns.left), split(total, total / 2))
  })
  handle.addEventListener("keydown", (event) => {
    const by = { ArrowLeft: -STEP, ArrowRight: STEP }[event.key]
    const columns = pair()
    if (!by || !columns || !editor.isEditable) return
    event.preventDefault()
    event.stopPropagation()
    const total = shareOf(columns.left) + shareOf(columns.column)
    save(idOf(columns.left), split(total, shareOf(columns.left) + by * total))
  })
  return handle
}

/** Kolom tidak bisa berada di dalam kolom lain, begitu juga tab. */
export function isInside(
  editor: {
    getParentBlock: (id: string) => { id: string; type: string } | undefined
  },
  id: string,
  type: string
): boolean {
  const parent = editor.getParentBlock(id)
  return parent
    ? parent.type === type || isInside(editor, parent.id, type)
    : false
}

/** Satu kolom. Hanya bisa berada di dalam deretnya. */
export const column = createBlockSpec(
  {
    type: COLUMN,
    // Bagian lebar dibanding kolom di sebelahnya.
    propSchema: { width: { default: 1 } },
    content: "none",
    layoutOnly: true,
    placeable: "namedOnly",
    children: { allow: "blocks", exclude: [COLUMNS] },
  },
  {
    renderFrame: (block, editor) => {
      const dom = document.createElement("div")
      dom.className = "column"
      const slot = document.createElement("div")
      slot.className = "column-body"
      const resize = (width: number) => {
        dom.style.flexGrow = String(width)
      }
      resize(block.props.width)
      dom.append(
        resizeHandle(dom, block.id, editor as unknown as Resizable),
        slot
      )
      return {
        dom,
        slot,
        update: (next) => {
          if (next.id !== block.id) return false
          resize(next.props.width)
        },
      }
    },
  }
)

/** Deret kolom. Bila tinggal satu kolom, isinya kembali menjadi blok biasa. */
export const columns = createBlockSpec(
  {
    type: COLUMNS,
    propSchema: {},
    content: "none",
    layoutOnly: true,
    children: { allow: [COLUMN], min: 2 },
  },
  {
    renderFrame: () => {
      const dom = document.createElement("div")
      dom.className = "columns"
      const slot = document.createElement("div")
      slot.className = "columns-body"
      dom.append(slot)
      return { dom, slot }
    },
  }
)
