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
import { cn } from "@/lib/utils"

/** Tab yang ditarik jatuh di salah satu sisi tab `id`. */
type Target = { id: string; side: "left" | "right"; before: string | null }

const TabOrderContext = createContext<{
  dragged: string | null
  target: Target | null
}>({ dragged: null, target: null })

/** Deret tab yang urutannya diubah dengan ditarik. */
export function TabOrderArea({
  ids,
  onPlace,
  lifted,
  children,
}: {
  ids: string[]
  /** `before` null berarti paling akhir. */
  onPlace: (id: string, before: string | null) => void
  /** Isi bayangan tab `id` di kursor. */
  lifted: (id: string) => React.ReactNode
  children: React.ReactNode
}) {
  const sensors = useDragSensors()
  const [id, setId] = useState<string | null>(null)
  const [target, setTarget] = useState<Target | null>(null)
  const tabs = useRef<HTMLElement[]>([])

  // Tabnya bisa lebih dari satu baris, jadi dicari yang terdekat ke segala arah.
  const detect: CollisionDetection = ({ pointerCoordinates: at }) => {
    if (!at) return []
    let nearest = { index: -1, distance: Infinity, after: false }
    for (const [index, tab] of tabs.current.entries()) {
      const box = tab.getBoundingClientRect()
      const distance = Math.hypot(
        Math.max(box.left - at.x, at.x - box.right, 0),
        Math.max(box.top - at.y, at.y - box.bottom, 0)
      )
      if (distance >= nearest.distance) continue
      nearest = {
        index,
        distance,
        after: at.x > (box.left + box.right) / 2,
      }
    }
    const { index, after } = nearest
    if (!ids[index]) return []
    const data: Target = {
      id: ids[index],
      side: after ? "right" : "left",
      before: ids[after ? index + 1 : index] ?? null,
    }
    return [{ id: "view", data }]
  }
  const targetOf = ({ active, collisions }: DragMoveEvent): Target | null => {
    const found = collisions?.[0]?.data as Target | undefined
    if (!found) return null
    const from = ids.indexOf(String(active.id))
    // Di kedua sisinya sendiri berarti tidak berpindah.
    return found.before === active.id ||
      found.before === (ids[from + 1] ?? null)
      ? null
      : found
  }
  const reset = () => {
    setId(null)
    setTarget(null)
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={detect}
      autoScroll={{ threshold: { x: 0.1, y: 0 }, acceleration: 3 }}
      accessibility={{ container: document.body }}
      onDragStart={({ active, activatorEvent }) => {
        const area = (activatorEvent.target as Element).closest(
          "[data-tab-order]"
        )
        tabs.current = [
          ...(area?.querySelectorAll<HTMLElement>("[data-tab-place]") ?? []),
        ]
        setId(String(active.id))
      }}
      onDragMove={(event) => {
        const next = targetOf(event)
        setTarget((now) =>
          now?.id === next?.id && now?.side === next?.side ? now : next
        )
      }}
      onDragCancel={(event) => {
        settleDrop(event, { axis: "x" })
        reset()
      }}
      onDragEnd={(event) => {
        settleDrop(event, { axis: "x" })
        const dropped = targetOf(event)
        if (dropped) onPlace(String(event.active.id), dropped.before)
        reset()
      }}
    >
      <TabOrderContext value={{ dragged: id, target: id ? target : null }}>
        {children}
      </TabOrderContext>
      {createPortal(
        <DragOverlay dropAnimation={null}>
          {id && ids.includes(id) && (
            <div className="flex w-fit max-w-48 items-center gap-1.5 border bg-popover px-2 py-1 text-sm shadow-md">
              {lifted(id)}
            </div>
          )}
        </DragOverlay>,
        document.body
      )}
    </DndContext>
  )
}

/**
 * Satu tab di dalam TabOrderArea, dengan garis tempat jatuhnya. Deretnya diberi
 * `data-tab-order` dan `data-settle-area`.
 */
export function OrderedTab({
  id,
  disabled,
  gap,
  className,
  onMouseDown,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  id: string
  disabled: boolean
  /** Jarak antar tab, supaya garisnya jatuh di tengahnya. */
  gap: number
}) {
  const { dragged, target } = useContext(TabOrderContext)
  const { setNodeRef, listeners } = useDraggable({ id, disabled })
  const side = target?.id === id ? target.side : null
  // Pengaturannya melayang di luar tab, tetapi ketukannya tetap sampai sini.
  const own =
    (name: "onMouseDown" | "onTouchStart") => (event: React.SyntheticEvent) => {
      if (event.currentTarget.contains(event.target as Node))
        listeners?.[name]?.(event)
    }
  return (
    <div
      {...props}
      ref={setNodeRef}
      data-tab-place
      data-settle={id}
      className={cn(
        "relative flex shrink-0",
        className,
        dragged === id && "opacity-40"
      )}
      onMouseDown={(event) => {
        own("onMouseDown")(event)
        // Sesudahnya, karena tekanan yang sudah dicegah tidak bisa menarik.
        onMouseDown?.(event)
      }}
      onTouchStart={own("onTouchStart")}
    >
      {children}
      {side && (
        <div
          data-drop-line
          className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-ring"
          style={{ [side]: -(gap / 2 + 1) }}
        />
      )}
    </div>
  )
}
