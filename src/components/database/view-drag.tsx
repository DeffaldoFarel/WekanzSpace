import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from "react"
import { createPortal } from "react-dom"
import {
  DndContext,
  DragOverlay,
  useDraggable,
  type CollisionDetection,
  type DragMoveEvent,
} from "@dnd-kit/core"
import { useDragSensors } from "@/lib/drag"
import { settleDrop, stretchFrom } from "@/lib/settle"
import type { View } from "@/lib/table"
import { cn } from "@/lib/utils"
import { useTableLock } from "./table-lock"
import { viewTypes } from "./view-types"

/** Tab yang ditarik jatuh di salah satu sisi tab `id`. */
type Target = { id: string; side: "left" | "right"; before: string | null }

const ViewOrderContext = createContext<{
  dragged: string | null
  target: Target | null
}>({ dragged: null, target: null })

/** Tab tampilan yang urutannya diubah dengan ditarik. */
export function ViewOrderArea({
  views,
  onPlace,
  children,
}: {
  views: View[]
  onPlace: (id: string, before: string | null) => void
  children: React.ReactNode
}) {
  const sensors = useDragSensors()
  const [id, setId] = useState<string | null>(null)
  const [target, setTarget] = useState<Target | null>(null)
  const tabs = useRef<HTMLElement[]>([])
  const dragged = views.find((v) => v.id === id)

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
    if (!views[index]) return []
    const data: Target = {
      id: views[index].id,
      side: after ? "right" : "left",
      before: views[after ? index + 1 : index]?.id ?? null,
    }
    return [{ id: "view", data }]
  }
  const targetOf = ({ active, collisions }: DragMoveEvent): Target | null => {
    const found = collisions?.[0]?.data as Target | undefined
    if (!found) return null
    const from = views.findIndex((v) => v.id === active.id)
    // Di kedua sisinya sendiri berarti tidak berpindah.
    return found.before === active.id ||
      found.before === (views[from + 1]?.id ?? null)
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
        const area = (activatorEvent.target as Element).closest("[data-views]")
        tabs.current = [
          ...(area?.querySelectorAll<HTMLElement>("[data-view]") ?? []),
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
      <ViewOrderContext value={{ dragged: id, target: id ? target : null }}>
        {children}
      </ViewOrderContext>
      {createPortal(
        <DragOverlay dropAnimation={null}>
          {dragged && <Lifted view={dragged} />}
        </DragOverlay>,
        document.body
      )}
    </DndContext>
  )
}

function Lifted({ view }: { view: View }) {
  const { label, icon: Icon } = viewTypes[view.type]
  return (
    <div className="flex w-fit max-w-48 items-center gap-1.5 border bg-popover px-2 py-1 text-sm shadow-md">
      <Icon className="size-3.5 shrink-0" />
      <span className="truncate">{view.name || label}</span>
    </div>
  )
}

/** Latar tab yang aktif, yang bergeser dari tab sebelumnya. */
function Marker({ previous }: { previous: string | null }) {
  const marker = useRef<HTMLSpanElement>(null)
  const from = useRef(previous)
  useLayoutEffect(() => {
    const tabs = marker.current?.closest("[data-views]")
    const last = [
      ...(tabs?.querySelectorAll<HTMLElement>("[data-view]") ?? []),
    ].find((tab) => tab.dataset.settle === from.current)
    if (marker.current && last) stretchFrom(marker.current, last)
    from.current = null
  }, [])
  return (
    <span
      ref={marker}
      aria-hidden
      data-marker
      className="absolute inset-0 -z-1 bg-secondary"
    />
  )
}

/** Satu tab di dalam ViewOrderArea, dengan garis tempat jatuhnya. */
export function ViewTab({
  id,
  active,
  previous,
  children,
}: {
  id: string
  active: boolean
  /** Tab yang aktif sebelumnya, tempat penandanya berangkat. */
  previous: string | null
  children: React.ReactNode
}) {
  const { dragged, target } = useContext(ViewOrderContext)
  const { setNodeRef, listeners } = useDraggable({
    id,
    disabled: useTableLock().setup,
  })
  const side = target?.id === id ? target.side : null
  // Pengaturannya melayang di luar tab, tetapi ketukannya tetap sampai sini.
  const own =
    (name: "onMouseDown" | "onTouchStart") => (event: React.SyntheticEvent) => {
      if (event.currentTarget.contains(event.target as Node))
        listeners?.[name]?.(event)
    }
  return (
    <div
      ref={setNodeRef}
      data-view
      data-settle={id}
      className={cn(
        "relative flex shrink-0",
        // Penandanya lewat di belakang tab lain.
        active && "isolate -z-1",
        dragged === id && "opacity-40"
      )}
      onMouseDown={own("onMouseDown")}
      onTouchStart={own("onTouchStart")}
    >
      {active && <Marker previous={previous} />}
      {children}
      {side && (
        <div
          data-drop-line
          className={cn(
            "pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-ring",
            side === "left" ? "-left-[3px]" : "-right-[3px]"
          )}
        />
      )}
    </div>
  )
}
