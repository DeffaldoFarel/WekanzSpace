import { createContext, useContext, useRef, useState } from "react"
import { createPortal } from "react-dom"
import {
  DndContext,
  DragOverlay,
  useDraggable,
  type CollisionDetection,
  type DragMoveEvent,
} from "@dnd-kit/core"
import { useDragSensors } from "@/lib/drag"
import { settleDrop } from "@/lib/settle"
import type { Column } from "@/lib/table"
import { cn } from "@/lib/utils"
import { ColumnIcon } from "./column-icon"
import { useTableLock } from "./table-lock"

/** Kolom yang ditarik akan berada di sebelah kiri `before`; null: paling kanan. */
type Target = { before: string | null }
type Side = "left" | "right" | "top" | "bottom"

const ColumnOrderContext = createContext<{
  dragged: string | null
  /** Garis tempat jatuhnya, di tepi salah satu kolom. */
  line: { id: string; side: Side } | null
}>({ dragged: null, line: null })

/** Judul kolom yang berjajar di tabel, atau bertumpuk di halaman barisnya. */
export function ColumnOrderArea({
  columns,
  stacked = false,
  onPlace,
  children,
}: {
  /** Hanya yang tampil. */
  columns: Column[]
  stacked?: boolean
  onPlace: (id: string, before: string | null) => void
  children: React.ReactElement
}) {
  const sensors = useDragSensors()
  const [id, setId] = useState<string | null>(null)
  const [target, setTarget] = useState<Target | null>(null)
  const heads = useRef<HTMLElement[]>([])
  const dragged = columns.find((c) => c.id === id)

  // Diukur langsung: kolom beku diam saat tabelnya digulir, dan menutupi
  // kolom lain. Yang beku ada di depan, jadi ditemukan lebih dulu.
  const detect: CollisionDetection = ({ pointerCoordinates }) => {
    if (!pointerCoordinates) return []
    const at = stacked ? pointerCoordinates.y : pointerCoordinates.x
    let nearest: { index: number; distance: number; after: boolean } | null =
      null
    for (const [index, head] of heads.current.entries()) {
      const box = head.getBoundingClientRect()
      const [from, to] = stacked ? [box.top, box.bottom] : [box.left, box.right]
      const distance = Math.max(from - at, at - to, 0)
      if (nearest && nearest.distance <= distance) continue
      nearest = { index, distance, after: at > (from + to) / 2 }
    }
    if (!nearest) return []
    const index = nearest.index + (nearest.after ? 1 : 0)
    return [{ id: "column", data: { before: columns[index]?.id ?? null } }]
  }
  const targetOf = ({ active, collisions }: DragMoveEvent): Target | null => {
    const before = collisions?.[0]?.data?.before as string | null | undefined
    if (before === undefined) return null
    const from = columns.findIndex((c) => c.id === active.id)
    const next = columns[from + 1]?.id ?? null
    // Di kedua sisinya sendiri berarti tidak berpindah.
    return before === active.id || before === next ? null : { before }
  }
  /** Kolomnya bergeser utuh, beserta isinya. */
  const land = (event: Parameters<typeof settleDrop>[0]) =>
    settleDrop(
      event,
      stacked
        ? { axis: "y", items: "[data-column]" }
        : {
            axis: "x",
            items: "th, td",
            is: ({ dataset }) => dataset.column === event.active.id,
          }
    )
  const reset = () => {
    setId(null)
    setTarget(null)
  }

  const last = columns.at(-1)
  // Gerakan terakhir bisa baru tercatat setelah tarikannya selesai.
  const line: { id: string; side: Side } | null =
    !target || !id
      ? null
      : target.before
        ? { id: target.before, side: stacked ? "top" : "left" }
        : last
          ? { id: last.id, side: stacked ? "bottom" : "right" }
          : null

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={detect}
      // Hanya ke samping: judul kolom biasanya dekat tepi atas layar.
      autoScroll={stacked || { threshold: { x: 0.1, y: 0 }, acceleration: 3 }}
      // Bawaannya menaruh teks bantuannya di sini, di dalam tabel.
      accessibility={{ container: document.body }}
      onDragStart={({ active, activatorEvent }) => {
        const area = (activatorEvent.target as Element).closest(
          stacked ? "[data-columns]" : "tr"
        )
        heads.current = [
          ...(area?.querySelectorAll<HTMLElement>("[data-column]") ?? []),
        ]
        setId(String(active.id))
      }}
      onDragMove={(event) => {
        const next = targetOf(event)
        setTarget((now) => (now?.before === next?.before ? now : next))
      }}
      onDragCancel={(event) => {
        land(event)
        reset()
      }}
      onDragEnd={(event) => {
        land(event)
        const dropped = targetOf(event)
        if (dropped) onPlace(String(event.active.id), dropped.before)
        reset()
      }}
    >
      <ColumnOrderContext value={{ dragged: id, line }}>
        {children}
      </ColumnOrderContext>
      {createPortal(
        <DragOverlay dropAnimation={null}>
          {dragged && (
            <div className="flex w-fit max-w-64 items-center gap-1.5 border bg-popover px-2 py-1 text-sm shadow-md">
              <ColumnIcon {...dragged} />
              <span className="truncate">{dragged.name || "Untitled"}</span>
            </div>
          )}
        </DragOverlay>,
        document.body
      )}
    </DndContext>
  )
}

/** Judul kolom yang bisa ditarik, di dalam ColumnOrderArea. */
export function useColumnDrag({ id }: Column) {
  const { dragged } = useContext(ColumnOrderContext)
  const lock = useTableLock()
  const { setNodeRef, listeners } = useDraggable({
    id,
    disabled: lock.setup,
  })
  return { setDragRef: setNodeRef, listeners, isDragging: dragged === id }
}

/** Sel judul sebuah kolom, dengan garis tempat jatuhnya setinggi tabel. */
export function ColumnHead({
  id,
  className,
  children,
  ...props
}: React.ComponentProps<"th"> & { id: string }) {
  const { line } = useContext(ColumnOrderContext)
  const side = line?.id === id ? line.side : null
  return (
    <th
      {...props}
      data-column
      scope="col"
      className={cn(className, side && "z-20")}
    >
      {children}
      {side && (
        <div
          ref={(element) => {
            const table = element?.closest("table")
            if (element && table) {
              element.style.height = `${table.offsetHeight}px`
            }
          }}
          data-drop-line
          className={cn(
            "pointer-events-none absolute top-0 z-10 w-0.5 bg-ring",
            side === "left" ? "-left-px" : "-right-px"
          )}
        />
      )}
    </th>
  )
}

/** Satu kolom di halaman barisnya, di dalam elemen `data-columns`. */
export function StackedColumn({
  id,
  className,
  children,
}: {
  id: string
  className?: string
  children: React.ReactNode
}) {
  const { line } = useContext(ColumnOrderContext)
  const side = line?.id === id ? line.side : null
  return (
    <div data-column className={cn("relative", className)}>
      {children}
      {side && (
        <div
          data-drop-line
          className={cn(
            "pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-ring",
            side === "top" ? "-top-px" : "-bottom-px"
          )}
        />
      )}
    </div>
  )
}
